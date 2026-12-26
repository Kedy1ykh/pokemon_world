import { computeSaveChecksum } from '../save/checksum';
import type { ItemStack } from '../save/sections/bag';
import type {
  PokemonInstance,
  PokemonStatus,
} from '../save/records';
import {
  saveSnapshotBodyV2Schema,
  type SaveSnapshot,
} from '../save/snapshot';
import { changeInstanceForm, isFormChangeItem } from './form-change';
import {
  findInstance,
  findInstanceLocation,
  replaceInstance,
} from './storage';
import {
  applyMaxHpChange,
  maxHpForInstance,
} from './stats';
import { experienceForLevel } from './exp';
import {
  canLearnMoveByMachine,
  moveReminderMoveIds,
  resolveMoveLearn,
} from './moves';
import { acquire } from '../save/acquisition';
import { computeItemEvolutionOffers } from './evolution';
import type {
  EvolutionContext,
  GameContent,
  ProgressionContent,
} from './types';

/**
 * Field item effects are code-owned rules keyed by the canonical item id, the
 * same handler pattern the battle engine uses. Content supplies the id, name,
 * and record flags; these numbers are game rules, not content data. Medicine,
 * TMs, mints, Ability Capsule/Patch, and Rare Candy all resolve here; the
 * reusable TM effect follows the target's current form.
 */
export type FieldItemEffect =
  | { readonly kind: 'heal-hp'; readonly amount: number | 'max' }
  | {
      readonly kind: 'heal-hp-and-cure';
      readonly amount: number | 'max';
      readonly statuses: readonly PokemonStatus[] | 'all';
    }
  | { readonly kind: 'revive'; readonly fraction: number }
  | {
      readonly kind: 'cure-status';
      readonly statuses: readonly PokemonStatus[] | 'all';
    }
  | {
      readonly kind: 'restore-pp';
      readonly amount: number | 'max';
      readonly scope: 'one' | 'all';
    }
  | { readonly kind: 'evolution' }
  | { readonly kind: 'teach-move'; readonly moveId: string }
  | { readonly kind: 'change-nature'; readonly nature: string }
  | { readonly kind: 'ability-capsule' }
  | { readonly kind: 'ability-patch' }
  | { readonly kind: 'rare-candy' };

const ALL_STATUSES: readonly PokemonStatus[] = [
  'brn',
  'par',
  'psn',
  'tox',
  'slp',
  'frz',
];

const FIELD_ITEM_EFFECTS: Record<string, FieldItemEffect> = {
  potion: { kind: 'heal-hp', amount: 20 },
  'super-potion': { kind: 'heal-hp', amount: 60 },
  'hyper-potion': { kind: 'heal-hp', amount: 120 },
  'max-potion': { kind: 'heal-hp', amount: 'max' },
  'full-restore': {
    kind: 'heal-hp-and-cure',
    amount: 'max',
    statuses: ALL_STATUSES,
  },
  revive: { kind: 'revive', fraction: 0.5 },
  'max-revive': { kind: 'revive', fraction: 1 },
  antidote: { kind: 'cure-status', statuses: ['psn', 'tox'] },
  'burn-heal': { kind: 'cure-status', statuses: ['brn'] },
  'ice-heal': { kind: 'cure-status', statuses: ['frz'] },
  awakening: { kind: 'cure-status', statuses: ['slp'] },
  'paralyze-heal': { kind: 'cure-status', statuses: ['par'] },
  'full-heal': { kind: 'cure-status', statuses: 'all' },
  ether: { kind: 'restore-pp', amount: 10, scope: 'one' },
  'max-ether': { kind: 'restore-pp', amount: 'max', scope: 'one' },
  elixir: { kind: 'restore-pp', amount: 10, scope: 'all' },
  'max-elixir': { kind: 'restore-pp', amount: 'max', scope: 'all' },
  'ability-capsule': { kind: 'ability-capsule' },
  'ability-patch': { kind: 'ability-patch' },
  'rare-candy': { kind: 'rare-candy' },
};

/**
 * The 45 consumable evolution items a player uses on a party Pokémon. The
 * Everstone is an evolution-control item, not a use-item, and is handled by
 * the suppression rule instead.
 */
const EVOLUTION_USE_ITEM_IDS = [
  'auspicious-armor',
  'black-augurite',
  'cracked-pot',
  'dawn-stone',
  'deep-sea-scale',
  'deep-sea-tooth',
  'dragon-scale',
  'dubious-disc',
  'dusk-stone',
  'electirizer',
  'fire-stone',
  'galarica-cuff',
  'galarica-wreath',
  'gimmighoul-coin',
  'ice-stone',
  'kings-rock',
  'leaf-stone',
  'linking-cord',
  'magmarizer',
  'malicious-armor',
  'meltan-candy',
  'metal-alloy',
  'metal-coat',
  'moon-stone',
  'oval-stone',
  'peat-block',
  'prism-scale',
  'protector',
  'razor-claw',
  'razor-fang',
  'reaper-cloth',
  'sachet',
  'scroll-of-darkness',
  'scroll-of-waters',
  'shiny-stone',
  'strawberry-sweet',
  'sun-stone',
  'sweet-apple',
  'syrupy-apple',
  'tart-apple',
  'thunder-stone',
  'unremarkable-teacup',
  'up-grade',
  'water-stone',
  'whipped-dream',
] as const;

for (const itemId of EVOLUTION_USE_ITEM_IDS) {
  FIELD_ITEM_EFFECTS[itemId] = { kind: 'evolution' };
}

/** The field effect for an item, or null when it has none outside battle. */
export function fieldItemEffect(itemId: string): FieldItemEffect | null {
  const fixed = FIELD_ITEM_EFFECTS[itemId];
  if (fixed !== undefined) return fixed;
  // Canonical TM ids are tm-<moveSlug>; content validation enforces this, so
  // the overlaid move resolves without a parallel per-TM rules table.
  if (itemId.startsWith('tm-') && itemId.length > 'tm-'.length) {
    return { kind: 'teach-move', moveId: itemId.slice('tm-'.length) };
  }
  // Every canonical mint is <nature>-mint and changes the nature it names.
  if (itemId.endsWith('-mint') && itemId.length > '-mint'.length) {
    return {
      kind: 'change-nature',
      nature: itemId.slice(0, -'-mint'.length),
    };
  }
  return null;
}

export function hasFieldItemEffect(itemId: string): boolean {
  return fieldItemEffect(itemId) !== null;
}

export type BagPocketId = 'items' | 'keyItems' | 'tms';

export type ItemUseFailure =
  | 'item-not-found'
  | 'item-not-usable'
  | 'target-not-found'
  | 'target-not-in-party'
  | 'target-fainted'
  | 'not-fainted'
  | 'no-effect'
  | 'move-required'
  | 'move-not-found'
  | 'move-unknown'
  | 'move-not-legal'
  | 'moves-full'
  | 'forget-move-not-known'
  | 'level-cap'
  | 'form-target-required';

export type ItemUseResult =
  | { readonly ok: true; readonly snapshot: SaveSnapshot }
  | { readonly ok: false; readonly reason: ItemUseFailure };

export interface ItemUseTarget {
  readonly instanceId: string;
  readonly moveId?: string;
  /** The known move replaced when a move-learning target already has four. */
  readonly forgetMoveId?: string;
  /** Target form for a reusable form-change item. */
  readonly formKey?: string;
}

function withSnapshot(
  snapshot: SaveSnapshot,
  changes: {
    readonly bag?: SaveSnapshot['bag'];
    readonly party?: SaveSnapshot['party'];
    readonly boxes?: SaveSnapshot['boxes'];
  },
): SaveSnapshot {
  const { checksum: _checksum, ...rest } = snapshot;
  const body = saveSnapshotBodyV2Schema.parse({ ...rest, ...changes });
  return { ...body, checksum: computeSaveChecksum(body) };
}

function totalInPocket(
  stacks: readonly ItemStack[],
  itemId: string,
): number {
  return stacks
    .filter((stack) => stack.itemId === itemId)
    .reduce((sum, stack) => sum + stack.quantity, 0);
}

function removeFromPocket(
  stacks: readonly ItemStack[],
  itemId: string,
  quantity: number,
): ItemStack[] {
  let remaining = quantity;
  const next: ItemStack[] = [];
  for (const stack of stacks) {
    if (stack.itemId !== itemId || remaining <= 0) {
      next.push({ ...stack });
      continue;
    }
    const taken = Math.min(stack.quantity, remaining);
    remaining -= taken;
    const left = stack.quantity - taken;
    if (left > 0) next.push({ ...stack, quantity: left });
  }
  return next;
}

function addToPocket(
  stacks: readonly ItemStack[],
  itemId: string,
  quantity: number,
): ItemStack[] {
  const found = stacks.find((stack) => stack.itemId === itemId);
  if (found === undefined) {
    return [...stacks.map((stack) => ({ ...stack })), { itemId, quantity }];
  }
  return stacks.map((stack) =>
    stack.itemId === itemId
      ? { ...stack, quantity: stack.quantity + quantity }
      : { ...stack },
  );
}

function consumeFromBag(
  snapshot: SaveSnapshot,
  itemId: string,
): SaveSnapshot | null {
  if (totalInPocket(snapshot.bag.items, itemId) < 1) return null;
  return withSnapshot(snapshot, {
    bag: {
      ...snapshot.bag,
      items: removeFromPocket(snapshot.bag.items, itemId, 1),
    },
  });
}

/** Every Bag pocket counts as owning an item; TMs may sit in the TM pocket. */
function totalInBag(snapshot: SaveSnapshot, itemId: string): number {
  return (
    totalInPocket(snapshot.bag.items, itemId) +
    totalInPocket(snapshot.bag.keyItems, itemId) +
    totalInPocket(snapshot.bag.tms, itemId)
  );
}

function abilitySlots(
  instance: PokemonInstance,
  content: ProgressionContent,
): readonly { readonly slot: number; readonly abilityId: string; readonly hidden: boolean }[] {
  const form = content.forms[instance.formKey];
  if (form === undefined) throw new Error(`Unknown form "${instance.formKey}".`);
  return [...form.abilitySlots].sort((left, right) => left.slot - right.slot);
}

function replaceOwnedInstance(
  snapshot: SaveSnapshot,
  updated: PokemonInstance,
): SaveSnapshot {
  const replaced = replaceInstance(snapshot, updated);
  if (!replaced.ok) return snapshot;
  return replaced.snapshot;
}

function maxPp(moveId: string, content: ProgressionContent): number {
  return content.moves[moveId]?.pp ?? 0;
}

function applyEffect(
  instance: PokemonInstance,
  effect: FieldItemEffect,
  target: ItemUseTarget,
  content: ProgressionContent,
): { readonly ok: true; readonly instance: PokemonInstance } | { readonly ok: false; readonly reason: ItemUseFailure } {
  const maxHp = maxHpForInstance(instance, content);
  switch (effect.kind) {
    case 'heal-hp': {
      if (instance.currentHp <= 0) return { ok: false, reason: 'target-fainted' };
      if (instance.currentHp >= maxHp) return { ok: false, reason: 'no-effect' };
      const amount = effect.amount === 'max' ? maxHp : effect.amount;
      return {
        ok: true,
        instance: {
          ...instance,
          currentHp: Math.min(maxHp, instance.currentHp + amount),
        },
      };
    }
    case 'heal-hp-and-cure': {
      if (instance.currentHp <= 0) return { ok: false, reason: 'target-fainted' };
      const amount = effect.amount === 'max' ? maxHp : effect.amount;
      const cured =
        instance.status !== 'none' &&
        (effect.statuses === 'all' || effect.statuses.includes(instance.status));
      if (instance.currentHp >= maxHp && !cured) {
        return { ok: false, reason: 'no-effect' };
      }
      return {
        ok: true,
        instance: {
          ...instance,
          currentHp: Math.min(maxHp, instance.currentHp + amount),
          status: cured ? 'none' : instance.status,
        },
      };
    }
    case 'revive': {
      if (instance.currentHp > 0) return { ok: false, reason: 'not-fainted' };
      const restored = Math.max(1, Math.floor(maxHp * effect.fraction));
      return {
        ok: true,
        instance: { ...instance, currentHp: Math.min(maxHp, restored) },
      };
    }
    case 'cure-status': {
      if (instance.status === 'none') {
        return { ok: false, reason: 'no-effect' };
      }
      if (
        effect.statuses !== 'all' &&
        !effect.statuses.includes(instance.status)
      ) {
        return { ok: false, reason: 'no-effect' };
      }
      return { ok: true, instance: { ...instance, status: 'none' } };
    }
    case 'restore-pp': {
      if (effect.scope === 'all') {
        let changed = false;
        const moves = instance.moves.map((slot) => {
          const max = maxPp(slot.moveId, content);
          if (max <= slot.currentPp) return { ...slot };
          changed = true;
          const amount = effect.amount === 'max' ? max : effect.amount;
          return {
            ...slot,
            currentPp: Math.min(max, slot.currentPp + amount),
          };
        });
        if (!changed) return { ok: false, reason: 'no-effect' };
        return { ok: true, instance: { ...instance, moves } };
      }
      if (target.moveId === undefined) {
        return { ok: false, reason: 'move-required' };
      }
      const index = instance.moves.findIndex(
        (slot) => slot.moveId === target.moveId,
      );
      if (index < 0) return { ok: false, reason: 'move-not-found' };
      const slot = instance.moves[index]!;
      const max = maxPp(slot.moveId, content);
      if (slot.currentPp >= max) return { ok: false, reason: 'no-effect' };
      const amount = effect.amount === 'max' ? max : effect.amount;
      const moves = instance.moves.map((entry, entryIndex) =>
        entryIndex === index
          ? { ...entry, currentPp: Math.min(max, entry.currentPp + amount) }
          : { ...entry },
      );
      return { ok: true, instance: { ...instance, moves } };
    }
    case 'evolution':
      return { ok: false, reason: 'item-not-usable' };
    case 'teach-move': {
      if (content.moves[effect.moveId] === undefined) {
        return { ok: false, reason: 'move-unknown' };
      }
      if (!canLearnMoveByMachine(content, instance, effect.moveId)) {
        return { ok: false, reason: 'move-not-legal' };
      }
      if (instance.moves.some((slot) => slot.moveId === effect.moveId)) {
        return { ok: false, reason: 'no-effect' };
      }
      const resolution = resolveMoveLearn(
        instance,
        effect.moveId,
        target.forgetMoveId === undefined
          ? { kind: 'learn' }
          : { kind: 'learn', forgetMoveId: target.forgetMoveId },
        content,
      );
      if (!resolution.ok) return { ok: false, reason: resolution.reason };
      if (!resolution.learned) return { ok: false, reason: 'no-effect' };
      return { ok: true, instance: resolution.instance };
    }
    case 'change-nature': {
      if (content.natures[effect.nature] === undefined) {
        return { ok: false, reason: 'item-not-usable' };
      }
      if (instance.nature === effect.nature) {
        return { ok: false, reason: 'no-effect' };
      }
      return {
        ok: true,
        instance: { ...instance, nature: effect.nature },
      };
    }
    case 'ability-capsule': {
      const slots = abilitySlots(instance, content);
      const current = slots.find((slot) => slot.abilityId === instance.abilityId);
      if (current === undefined || current.hidden) {
        return { ok: false, reason: 'no-effect' };
      }
      const normal = slots.filter((slot) => !slot.hidden);
      if (normal.length < 2) return { ok: false, reason: 'no-effect' };
      const index = normal.findIndex(
        (slot) => slot.abilityId === current.abilityId,
      );
      const next = normal[(index + 1) % normal.length]!;
      if (next.abilityId === current.abilityId) {
        return { ok: false, reason: 'no-effect' };
      }
      return { ok: true, instance: { ...instance, abilityId: next.abilityId } };
    }
    case 'ability-patch': {
      const slots = abilitySlots(instance, content);
      const current = slots.find((slot) => slot.abilityId === instance.abilityId);
      if (current === undefined) return { ok: false, reason: 'no-effect' };
      const hidden = slots.find((slot) => slot.hidden);
      if (hidden === undefined) return { ok: false, reason: 'no-effect' };
      if (current.hidden) {
        const normal = slots.find((slot) => !slot.hidden);
        if (normal === undefined) return { ok: false, reason: 'no-effect' };
        return {
          ok: true,
          instance: { ...instance, abilityId: normal.abilityId },
        };
      }
      return {
        ok: true,
        instance: { ...instance, abilityId: hidden.abilityId },
      };
    }
    case 'rare-candy': {
      const cap = content.rules.levelCap;
      if (instance.level >= cap) {
        return { ok: false, reason: 'level-cap' };
      }
      const species = content.species[instance.speciesId];
      if (species === undefined) return { ok: false, reason: 'no-effect' };
      const nextLevel = instance.level + 1;
      const raised: PokemonInstance = {
        ...instance,
        level: nextLevel,
        experience: Math.max(
          instance.experience,
          experienceForLevel(species.growthRate, nextLevel),
        ),
        friendship: Math.min(255, instance.friendship + 10),
      };
      const newMaxHp = maxHpForInstance(raised, content);
      return {
        ok: true,
        instance: {
          ...raised,
          currentHp: applyMaxHpChange(instance.currentHp, maxHp, newMaxHp),
        },
      };
    }
  }
}

/**
 * Use a field item on one party Pokémon. Consumables are consumed only when
 * the effect actually applies; reusable TMs never consume their stack. A
 * rejected use changes nothing. `moveId` is required only for the single-move
 * PP restore items (Ether/Max Ether); `forgetMoveId` chooses the replaced move
 * when learning a move with four already known.
 */
export function useItemOnParty(
  snapshot: SaveSnapshot,
  itemId: string,
  target: ItemUseTarget,
  content: ProgressionContent | GameContent,
  options: {
    readonly game?: GameContent;
    readonly context?: EvolutionContext;
  } = {},
): ItemUseResult {
  const progression = 'progression' in content ? content.progression : content;
  const game =
    options.game ?? ('save' in content ? content : undefined);
  if (isFormChangeItem(progression, itemId)) {
    const location = findInstanceLocation(snapshot, target.instanceId);
    if (location === null) return { ok: false, reason: 'target-not-found' };
    if (location.area !== 'party') {
      return { ok: false, reason: 'target-not-in-party' };
    }
    const changed = changeInstanceForm(
      snapshot,
      target.instanceId,
      itemId,
      target.formKey,
      progression,
    );
    if (!changed.ok) {
      switch (changed.reason) {
        case 'instance-not-found':
          return { ok: false, reason: 'target-not-found' };
        case 'item-not-owned':
          return { ok: false, reason: 'item-not-found' };
        case 'form-target-required':
          return { ok: false, reason: 'form-target-required' };
        case 'item-not-form-change':
          return { ok: false, reason: 'item-not-usable' };
        case 'form-target-not-reachable':
        case 'dex-record-missing':
          return { ok: false, reason: 'no-effect' };
      }
    }
    return { ok: true, snapshot: changed.snapshot };
  }
  if (totalInBag(snapshot, itemId) < 1) {
    return { ok: false, reason: 'item-not-found' };
  }
  const effect = fieldItemEffect(itemId);
  if (effect === null) return { ok: false, reason: 'item-not-usable' };
  const location = findInstanceLocation(snapshot, target.instanceId);
  if (location === null) return { ok: false, reason: 'target-not-found' };
  if (location.area !== 'party') {
    return { ok: false, reason: 'target-not-in-party' };
  }
  const instance = findInstance(snapshot, target.instanceId);
  if (instance === null) return { ok: false, reason: 'target-not-found' };
  if (effect.kind === 'evolution') {
    if (game === undefined) return { ok: false, reason: 'item-not-usable' };
    const offers = computeItemEvolutionOffers({
      snapshot,
      itemId,
      instanceId: target.instanceId,
      content: game,
      ...(options.context === undefined
        ? {}
        : { context: options.context }),
    });
    const option = offers
      .flatMap((offer) => offer.options)
      .find((candidate) => !candidate.disabled);
    if (option === undefined) return { ok: false, reason: 'no-effect' };
    const acquired = acquire(
      snapshot,
      {
        kind: 'evolution',
        instanceId: target.instanceId,
        outcomeId: option.outcomeId,
      },
      game,
    );
    if (!acquired.ok) return { ok: false, reason: 'no-effect' };
    return { ok: true, snapshot: acquired.snapshot };
  }
  const applied = applyEffect(instance, effect, target, progression);
  if (!applied.ok) return applied;
  const replaced = replaceOwnedInstance(snapshot, applied.instance);
  if (effect.kind === 'teach-move') {
    return { ok: true, snapshot: replaced };
  }
  const consumed = consumeFromBag(replaced, itemId);
  if (consumed === null) return { ok: false, reason: 'item-not-found' };
  return { ok: true, snapshot: consumed };
}

/**
 * Teach one move through the free, unlimited Move Reminder service. Only a
 * non-machine move in the target's current form learnset is legal; the
 * service never touches money or the Bag. `forgetMoveId` resolves a full set.
 */
export function useMoveReminder(
  snapshot: SaveSnapshot,
  target: ItemUseTarget,
  content: ProgressionContent,
): ItemUseResult {
  const location = findInstanceLocation(snapshot, target.instanceId);
  if (location === null) return { ok: false, reason: 'target-not-found' };
  if (location.area !== 'party') {
    return { ok: false, reason: 'target-not-in-party' };
  }
  const instance = findInstance(snapshot, target.instanceId);
  if (instance === null) return { ok: false, reason: 'target-not-found' };
  if (target.moveId === undefined) {
    return { ok: false, reason: 'move-required' };
  }
  if (content.moves[target.moveId] === undefined) {
    return { ok: false, reason: 'move-unknown' };
  }
  if (!moveReminderMoveIds(content, instance).includes(target.moveId)) {
    return { ok: false, reason: 'move-not-legal' };
  }
  if (instance.moves.some((slot) => slot.moveId === target.moveId)) {
    return { ok: false, reason: 'no-effect' };
  }
  const resolution = resolveMoveLearn(
    instance,
    target.moveId,
    target.forgetMoveId === undefined
      ? { kind: 'learn' }
      : { kind: 'learn', forgetMoveId: target.forgetMoveId },
    content,
  );
  if (!resolution.ok) return { ok: false, reason: resolution.reason };
  if (!resolution.learned) return { ok: false, reason: 'no-effect' };
  return {
    ok: true,
    snapshot: replaceOwnedInstance(snapshot, resolution.instance),
  };
}

export type HeldItemFailure =
  | 'item-not-found'
  | 'target-not-found'
  | 'already-holds-item'
  | 'no-held-item'
  | 'item-not-holdable';

export type HeldItemResult =
  | { readonly ok: true; readonly snapshot: SaveSnapshot }
  | { readonly ok: false; readonly reason: HeldItemFailure };

/** Give one Bag item to an owned Pokémon that is not already holding one. */
export function giveHeldItem(
  snapshot: SaveSnapshot,
  itemId: string,
  instanceId: string,
): HeldItemResult {
  if (totalInPocket(snapshot.bag.items, itemId) < 1) {
    return { ok: false, reason: 'item-not-found' };
  }
  const instance = findInstance(snapshot, instanceId);
  if (instance === null) return { ok: false, reason: 'target-not-found' };
  if (instance.heldItemId !== null) {
    return { ok: false, reason: 'already-holds-item' };
  }
  const updated = { ...instance, heldItemId: itemId };
  const replaced = replaceOwnedInstance(snapshot, updated);
  return {
    ok: true,
    snapshot: withSnapshot(replaced, {
      bag: {
        ...replaced.bag,
        items: removeFromPocket(replaced.bag.items, itemId, 1),
      },
    }),
  };
}

/** Take a held item off an owned Pokémon and put it back in the Bag. */
export function takeHeldItem(
  snapshot: SaveSnapshot,
  instanceId: string,
): HeldItemResult {
  const instance = findInstance(snapshot, instanceId);
  if (instance === null) return { ok: false, reason: 'target-not-found' };
  if (instance.heldItemId === null) {
    return { ok: false, reason: 'no-held-item' };
  }
  const itemId = instance.heldItemId;
  const replaced = replaceOwnedInstance(snapshot, {
    ...instance,
    heldItemId: null,
  });
  return {
    ok: true,
    snapshot: withSnapshot(replaced, {
      bag: {
        ...replaced.bag,
        items: addToPocket(replaced.bag.items, itemId, 1),
      },
    }),
  };
}

export type TossFailure =
  | 'key-item-not-tossable'
  | 'item-not-found'
  | 'invalid-quantity';

export type TossResult =
  | { readonly ok: true; readonly snapshot: SaveSnapshot }
  | { readonly ok: false; readonly reason: TossFailure };

/**
 * Toss items from a Bag pocket. Key items are never tossable; the caller
 * supplies the pocket so the key-item rule is enforced here, not in the UI.
 */
export function tossBagItem(
  snapshot: SaveSnapshot,
  pocket: BagPocketId,
  itemId: string,
  quantity = 1,
): TossResult {
  if (pocket === 'keyItems') {
    return { ok: false, reason: 'key-item-not-tossable' };
  }
  if (!Number.isInteger(quantity) || quantity <= 0) {
    return { ok: false, reason: 'invalid-quantity' };
  }
  if (totalInPocket(snapshot.bag[pocket], itemId) < quantity) {
    return { ok: false, reason: 'item-not-found' };
  }
  return {
    ok: true,
    snapshot: withSnapshot(snapshot, {
      bag: {
        ...snapshot.bag,
        [pocket]: removeFromPocket(snapshot.bag[pocket], itemId, quantity),
      },
    }),
  };
}

/** Add a stack to a Bag pocket; used by held-item return and rewards. */
export function addBagItem(
  snapshot: SaveSnapshot,
  pocket: BagPocketId,
  itemId: string,
  quantity = 1,
): SaveSnapshot {
  if (!Number.isInteger(quantity) || quantity <= 0) return snapshot;
  return withSnapshot(snapshot, {
    bag: {
      ...snapshot.bag,
      [pocket]: addToPocket(snapshot.bag[pocket], itemId, quantity),
    },
  });
}
