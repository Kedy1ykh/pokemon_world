import { computeSaveChecksum } from '../save/checksum';
import type { PokemonInstance } from '../save/records';
import { saveSnapshotBodyV2Schema, type SaveSnapshot } from '../save/snapshot';
import { selectFormAbility } from './evolution';
import { applyMaxHpChange, calculateInstanceStats } from './stats';
import { findInstance, replaceInstance } from './storage';
import type { ProgressionContent, ProgressionFormFacts } from './types';

/** One form reachable with one owned form-change item. */
export interface FormChangeOption {
  readonly itemId: string;
  readonly formKey: string;
  readonly label: string;
}

export type FormChangeFailure =
  | 'instance-not-found'
  | 'item-not-form-change'
  | 'item-not-owned'
  | 'form-target-required'
  | 'form-target-not-reachable'
  | 'dex-record-missing';

export type FormChangeResult =
  | {
      readonly ok: true;
      readonly snapshot: SaveSnapshot;
      readonly instanceId: string;
      readonly previousFormKey: string;
      readonly formKey: string;
      readonly variantFlagAdded: string | null;
    }
  | { readonly ok: false; readonly reason: FormChangeFailure };

function switchItemIds(form: ProgressionFormFacts): readonly string[] {
  return form.switchItemIds ?? [];
}

function formChangeItemIdsOf(form: ProgressionFormFacts): readonly string[] {
  return form.formChangeItemIds ?? [];
}

/**
 * Every item that appears in a form switch rule. This is derived from content
 * so no item id is hardcoded in the switching rules.
 */
export function formChangeItemIds(content: ProgressionContent): string[] {
  const ids = new Set<string>();
  for (const form of Object.values(content.forms)) {
    for (const itemId of switchItemIds(form)) ids.add(itemId);
  }
  return [...ids].sort();
}

export function isFormChangeItem(
  content: ProgressionContent,
  itemId: string,
): boolean {
  return formChangeItemIds(content).includes(itemId);
}

/**
 * Non-battle forms of the instance's species that this item can switch to.
 * A persistent form is only reachable with the item that its acquisition
 * names (Ogerpon's masks); a default form is reachable with any item its
 * switch rule lists. Battle forms are never candidates.
 */
export function formChangeTargetsForItem(
  content: ProgressionContent,
  instance: PokemonInstance,
  itemId: string,
): readonly FormChangeOption[] {
  const current = content.forms[instance.formKey];
  if (current === undefined || current.kind === 'battle') return [];
  if (!switchItemIds(current).includes(itemId)) return [];
  return Object.values(content.forms)
    .filter(
      (form) =>
        form.speciesId === instance.speciesId &&
        form.key !== instance.formKey &&
        form.kind !== 'battle' &&
        switchItemIds(form).includes(itemId) &&
        (form.kind === 'default' ||
          formChangeItemIdsOf(form).includes(itemId)),
    )
    .map((form) => ({ itemId, formKey: form.key, label: form.label }))
    .sort((left, right) => left.formKey.localeCompare(right.formKey));
}

/**
 * Every form the owned form-change items can reach from the current form,
 * one option per target form. Used by the Party/Summary form-change UI.
 */
export function formChangeOptions(
  content: ProgressionContent,
  instance: PokemonInstance,
  ownedItemIds: Iterable<string>,
): readonly FormChangeOption[] {
  const owned = new Set(ownedItemIds);
  const chosen = new Map<string, FormChangeOption>();
  for (const itemId of formChangeItemIds(content)) {
    if (!owned.has(itemId)) continue;
    for (const target of formChangeTargetsForItem(content, instance, itemId)) {
      if (!chosen.has(target.formKey)) chosen.set(target.formKey, target);
    }
  }
  return [...chosen.values()].sort((left, right) =>
    left.formKey.localeCompare(right.formKey),
  );
}

function itemOwned(
  snapshot: SaveSnapshot,
  itemId: string,
  instance: PokemonInstance,
): boolean {
  if (instance.heldItemId === itemId) return true;
  return [...snapshot.bag.items, ...snapshot.bag.keyItems].some(
    (stack) => stack.itemId === itemId && stack.quantity > 0,
  );
}

function switchedInstance(
  instance: PokemonInstance,
  source: ProgressionFormFacts,
  target: ProgressionFormFacts,
  content: ProgressionContent,
): PokemonInstance {
  const updated: PokemonInstance = {
    ...instance,
    formKey: target.key,
    abilityId: selectFormAbility(instance, source, target),
    moves: instance.moves.map((slot) => ({ ...slot })),
    evolutionCounters: { ...instance.evolutionCounters },
  };
  const oldMaxHp = calculateInstanceStats(instance, content).maxHp;
  const newMaxHp = calculateInstanceStats(updated, content).maxHp;
  return {
    ...updated,
    currentHp: applyMaxHpChange(instance.currentHp, oldMaxHp, newMaxHp),
  };
}

/**
 * Apply one persistent form change. The instance keeps its id and species, so
 * unique-slot ownership and per-save alternatives need no second ledger. Type,
 * stats, and ability follow the target form; HP damage, status, stat stages,
 * PP, friendship, held item, nickname, and gender carry over. The item is
 * never consumed, and the target form's variant flag registers once.
 */
export function changeInstanceForm(
  snapshot: SaveSnapshot,
  instanceId: string,
  itemId: string,
  targetFormKey: string | undefined,
  content: ProgressionContent,
): FormChangeResult {
  if (!isFormChangeItem(content, itemId)) {
    return { ok: false, reason: 'item-not-form-change' };
  }
  const instance = findInstance(snapshot, instanceId);
  if (instance === null) return { ok: false, reason: 'instance-not-found' };
  if (!itemOwned(snapshot, itemId, instance)) {
    return { ok: false, reason: 'item-not-owned' };
  }
  const source = content.forms[instance.formKey];
  if (source === undefined) {
    return { ok: false, reason: 'form-target-not-reachable' };
  }
  const candidates = formChangeTargetsForItem(content, instance, itemId);
  if (candidates.length === 0) {
    return { ok: false, reason: 'form-target-not-reachable' };
  }
  const targetKey =
    targetFormKey ??
    (candidates.length === 1 ? candidates[0]!.formKey : undefined);
  if (targetKey === undefined) {
    return { ok: false, reason: 'form-target-required' };
  }
  if (!candidates.some((candidate) => candidate.formKey === targetKey)) {
    return { ok: false, reason: 'form-target-not-reachable' };
  }
  const target = content.forms[targetKey];
  if (target === undefined || target.kind === 'battle') {
    return { ok: false, reason: 'form-target-not-reachable' };
  }

  let dexRecords = snapshot.dexRecords;
  let variantFlagAdded: string | null = null;
  if (target.variantFlag) {
    const record = snapshot.dexRecords.find(
      (entry) => entry.speciesId === instance.speciesId,
    );
    if (record === undefined) {
      return { ok: false, reason: 'dex-record-missing' };
    }
    if (!record.obtainedVariantFlags.includes(target.key)) {
      const obtainedVariantFlags = [...record.obtainedVariantFlags, target.key];
      variantFlagAdded = target.key;
      dexRecords = snapshot.dexRecords.map((entry) =>
        entry.speciesId === instance.speciesId
          ? { ...entry, obtainedVariantFlags }
          : entry,
      );
    }
  }

  const updated = switchedInstance(instance, source, target, content);
  const replaced = replaceInstance(snapshot, updated);
  if (!replaced.ok) return { ok: false, reason: 'instance-not-found' };
  let next = replaced.snapshot;
  if (variantFlagAdded !== null) {
    const { checksum: _checksum, ...rest } = next;
    const body = saveSnapshotBodyV2Schema.parse({ ...rest, dexRecords });
    next = { ...body, checksum: computeSaveChecksum(body) };
  }
  return {
    ok: true,
    snapshot: next,
    instanceId: instance.id,
    previousFormKey: instance.formKey,
    formKey: target.key,
    variantFlagAdded,
  };
}
