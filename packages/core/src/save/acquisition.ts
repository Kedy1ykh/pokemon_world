import type { CompletionMarkId } from '../content/records/quests';
import type { EvolutionOutcome } from '../content/records/evolutions';
import {
  completionMarkIdSchema,
  flagIdSchema,
  questIdSchema,
} from '../content/records/quests';
import {
  evolutionConditionsMet,
  evolveInstance,
} from '../progression/evolution';
import { defaultMoveSlotsForLevel } from '../progression/moves';
import { calculateInstanceStats } from '../progression/stats';
import {
  allOwnedInstances,
  findInstance,
  placeNewInstance,
  replaceInstance,
} from '../progression/storage';
import type {
  GameContent,
  NewPokemonInstance,
  ProgressionFormFacts,
  ProgressionSpeciesFacts,
} from '../progression/types';
import { computeSaveChecksum } from './checksum';
import {
  POKEDEX_SPECIES_COUNT,
  pokemonInstanceSchema,
  type DexRecord,
  type PokemonInstance,
  type SaveContentFacts,
  type UniqueSlot,
} from './records';
import type { ItemStack } from './sections/bag';
import {
  questSaveEntrySchema,
  type QuestSaveEntry,
} from './sections/quests';
import {
  saveSnapshotBodyV2Schema,
  type SaveSnapshot,
  type SaveSnapshotV2Body,
} from './snapshot';
import { validateSaveSnapshot } from './invariants';
import { experienceForLevel } from '../progression/exp';

export type AcquisitionSource = 'capture' | 'gift' | 'evolution';

export interface AcquisitionMetadata {
  /** Caller-computed quest state deltas committed with the acquisition. */
  readonly questUpdates?: Readonly<Record<string, QuestSaveEntry>>;
  /** Completion marks unlocked by the same event. */
  readonly completionMarks?: readonly CompletionMarkId[];
  /** World/quest flags written by the same event. */
  readonly flags?: readonly string[];
}

export type AcquisitionRequest =
  | (AcquisitionMetadata & {
      readonly kind: 'capture' | 'gift';
      readonly instance: NewPokemonInstance;
      readonly storageBoxId?: string;
    })
  | (AcquisitionMetadata & {
      readonly kind: 'evolution';
      readonly instanceId: string;
      readonly outcomeId: string;
    });

export type AcquisitionFailure =
  | 'unknown-species'
  | 'unknown-form'
  | 'form-species-mismatch'
  | 'battle-form-refused'
  | 'unknown-ability'
  | 'unknown-nature'
  | 'unknown-move'
  | 'unknown-item'
  | 'item-not-found'
  | 'invalid-instance'
  | 'instance-id-exists'
  | 'unique-slot-missing'
  | 'unique-slot-filled'
  | 'form-alternative-taken'
  | 'unknown-instance'
  | 'unknown-outcome'
  | 'outcome-source-mismatch'
  | 'invalid-quest-update'
  | 'invalid-flag'
  | 'invalid-completion-mark'
  | 'storage-failed'
  | 'snapshot-invalid';

export interface AcquiredSummary {
  readonly method: AcquisitionSource;
  readonly instanceId: string;
  readonly speciesId: string;
  readonly formKey: string;
  readonly previousSpeciesId?: string;
  readonly previousFormKey?: string;
  readonly pokedexSeenAdded: boolean;
  readonly pokedexCaughtAdded: boolean;
  readonly variantFlagsAdded: readonly string[];
  readonly uniqueSlotFilled: boolean;
  readonly uniqueSpeciesId: string | null;
  readonly placed: 'party' | 'storage' | 'in-place';
  readonly storageBoxId?: string;
}

export interface AcquisitionSuccess {
  readonly ok: true;
  readonly snapshot: SaveSnapshot;
  readonly acquired: AcquiredSummary;
}

export interface AcquisitionFailureResult {
  readonly ok: false;
  readonly reason: AcquisitionFailure;
  readonly detail?: string;
}

export type AcquisitionResult =
  | AcquisitionSuccess
  | AcquisitionFailureResult;

function failure(
  reason: AcquisitionFailure,
  detail?: string,
): AcquisitionFailureResult {
  return detail === undefined
    ? { ok: false, reason }
    : { ok: false, reason, detail };
}

function validateMetadata(
  metadata: AcquisitionMetadata,
): AcquisitionFailureResult | null {
  for (const flag of metadata.flags ?? []) {
    if (!flagIdSchema.safeParse(flag).success) {
      return failure('invalid-flag', `"${flag}" is not a declared flag id.`);
    }
  }
  for (const mark of metadata.completionMarks ?? []) {
    if (!completionMarkIdSchema.safeParse(mark).success) {
      return failure(
        'invalid-completion-mark',
        `"${mark}" is not a completion mark id.`,
      );
    }
  }
  for (const [questId, entry] of Object.entries(metadata.questUpdates ?? {})) {
    if (
      !questIdSchema.safeParse(questId).success ||
      !questSaveEntrySchema.safeParse(entry).success
    ) {
      return failure(
        'invalid-quest-update',
        `"${questId}" is not a valid quest state update.`,
      );
    }
  }
  return null;
}

function alternativeBranch(
  formKey: string,
  facts: SaveContentFacts,
): string | null {
  for (const alternative of facts.perSaveAlternatives) {
    if (formKey === alternative.alternativeFormKey) {
      return alternative.baseFormKey;
    }
    if (formKey === alternative.baseFormKey) {
      return alternative.alternativeFormKey;
    }
  }
  return null;
}

function variantFlagFor(
  form: ProgressionFormFacts,
  facts: SaveContentFacts,
): string | null {
  return form.variantFlag && facts.variantFlagFormKeys.includes(form.key)
    ? form.key
    : null;
}

function catchRecord(
  record: DexRecord,
  variantFlag: string | null,
): {
  readonly record: DexRecord;
  readonly seenAdded: boolean;
  readonly caughtAdded: boolean;
  readonly variantFlagsAdded: readonly string[];
} {
  const seenAdded = !record.seen;
  const caughtAdded = !record.caught;
  const flags = [...record.obtainedVariantFlags];
  const variantFlagsAdded: string[] = [];
  if (variantFlag !== null && !flags.includes(variantFlag)) {
    flags.push(variantFlag);
    variantFlagsAdded.push(variantFlag);
  }
  return {
    record: {
      ...record,
      seen: true,
      caught: true,
      obtainedVariantFlags: flags,
    },
    seenAdded,
    caughtAdded,
    variantFlagsAdded,
  };
}

interface MetadataSections {
  readonly quests: SaveSnapshot['quests'];
  readonly flags: SaveSnapshot['flags'];
  readonly completion: SaveSnapshot['completion'];
}

function mergeMetadata(
  snapshot: SaveSnapshot,
  metadata: AcquisitionMetadata,
  dexRecords: readonly DexRecord[],
): MetadataSections {
  const quests: Record<string, QuestSaveEntry> = {
    ...snapshot.quests,
    ...(metadata.questUpdates ?? {}),
  };
  const flags = [...snapshot.flags];
  for (const flag of metadata.flags ?? []) {
    if (!flags.includes(flag)) flags.push(flag);
  }
  const marks = [...snapshot.completion.marks];
  const addMark = (mark: CompletionMarkId): void => {
    if (!marks.includes(mark)) marks.push(mark);
  };
  const caughtCount = dexRecords.filter((record) => record.caught).length;
  if (caughtCount >= POKEDEX_SPECIES_COUNT) addMark('pokedex-complete');
  for (const mark of metadata.completionMarks ?? []) addMark(mark);
  return {
    quests,
    flags,
    completion: { ...snapshot.completion, marks },
  };
}

interface SnapshotChanges {
  readonly party?: SaveSnapshot['party'];
  readonly boxes?: SaveSnapshot['boxes'];
  readonly dexRecords?: SaveSnapshot['dexRecords'];
  readonly uniqueSlots?: SaveSnapshot['uniqueSlots'];
  readonly quests?: SaveSnapshot['quests'];
  readonly flags?: SaveSnapshot['flags'];
  readonly completion?: SaveSnapshot['completion'];
}

type SnapshotFinishResult =
  | { readonly ok: true; readonly snapshot: SaveSnapshot }
  | AcquisitionFailureResult;

function finishSnapshot(
  snapshot: SaveSnapshot,
  changes: SnapshotChanges,
  facts: SaveContentFacts,
): SnapshotFinishResult {
  const { checksum: _checksum, ...rest } = snapshot;
  let body: SaveSnapshotV2Body;
  try {
    body = saveSnapshotBodyV2Schema.parse({ ...rest, ...changes });
  } catch (error) {
    return failure(
      'snapshot-invalid',
      error instanceof Error ? error.message : 'The save snapshot is invalid.',
    );
  }
  const candidate: SaveSnapshot = {
    ...body,
    checksum: computeSaveChecksum(body),
  };
  const issues = validateSaveSnapshot(candidate, facts);
  if (issues.length > 0) {
    const issue = issues[0]!;
    return failure(
      'snapshot-invalid',
      `${issue.code}: ${issue.message}`,
    );
  }
  return { ok: true, snapshot: candidate };
}

function resolvedMoves(
  draft: NewPokemonInstance,
  form: ProgressionFormFacts,
  content: GameContent,
): { readonly moves: PokemonInstance['moves'] } | AcquisitionFailureResult {
  const level = draft.level;
  if (draft.moves === undefined) {
    try {
      return {
        moves: defaultMoveSlotsForLevel(
          content.progression,
          form,
          draft.gender,
          level,
        ),
      };
    } catch (error) {
      return failure(
        'unknown-move',
        error instanceof Error ? error.message : 'A learnset move is unknown.',
      );
    }
  }
  if (draft.moves.length > 4) {
    return failure('invalid-instance', 'A Pokémon knows at most four moves.');
  }
  const seen = new Set<string>();
  const moves: PokemonInstance['moves'] = [];
  for (const move of draft.moves) {
    const facts = content.progression.moves[move.moveId];
    if (
      facts === undefined ||
      !content.save.moveIds.includes(move.moveId)
    ) {
      return failure('unknown-move', `Unknown move "${move.moveId}".`);
    }
    if (seen.has(move.moveId)) {
      return failure(
        'invalid-instance',
        `A Pokémon cannot know "${move.moveId}" twice.`,
      );
    }
    seen.add(move.moveId);
    const currentPp = move.currentPp ?? facts.pp;
    if (!Number.isInteger(currentPp) || currentPp < 0) {
      return failure(
        'invalid-instance',
        `Move "${move.moveId}" needs a non-negative integer PP.`,
      );
    }
    moves.push({ moveId: move.moveId, currentPp });
  }
  return { moves };
}

function acquireNew(
  snapshot: SaveSnapshot,
  request: Extract<AcquisitionRequest, { kind: 'capture' | 'gift' }>,
  content: GameContent,
): AcquisitionResult {
  const draft = request.instance;
  const species = content.save.species.find(
    (entry) => entry.id === draft.speciesId,
  );
  if (species === undefined) {
    return failure('unknown-species', `Unknown species "${draft.speciesId}".`);
  }
  const formKey = draft.formKey ?? species.defaultFormKey;
  const form = content.progression.forms[formKey];
  if (form === undefined) {
    return failure('unknown-form', `Unknown form "${formKey}".`);
  }
  if (form.speciesId !== draft.speciesId) {
    return failure(
      'form-species-mismatch',
      `Form "${formKey}" does not belong to "${draft.speciesId}".`,
    );
  }
  if (form.kind === 'battle') {
    return failure('battle-form-refused', 'A battle form cannot be stored.');
  }
  if (
    !Number.isInteger(draft.level) ||
    draft.level < 1 ||
    draft.level > 100
  ) {
    return failure('invalid-instance', 'Levels run from 1 to 100.');
  }
  if (
    !form.abilitySlots.some((slot) => slot.abilityId === draft.abilityId)
  ) {
    return failure(
      'unknown-ability',
      `Ability "${draft.abilityId}" is not available to form "${formKey}".`,
    );
  }
  if (!content.save.natureIds.includes(draft.nature)) {
    return failure(
      'unknown-nature',
      `Nature "${draft.nature}" is not admitted content.`,
    );
  }
  if (
    draft.heldItemId !== undefined &&
    draft.heldItemId !== null &&
    !content.save.itemIds.includes(draft.heldItemId)
  ) {
    return failure('unknown-item', `Unknown held item "${draft.heldItemId}".`);
  }
  const moves = resolvedMoves(draft, form, content);
  if ('ok' in moves) return moves;
  const speciesFacts = content.progression.species[draft.speciesId];
  if (speciesFacts === undefined) {
    return failure('unknown-species', `Unknown species "${draft.speciesId}".`);
  }
  let experience: number;
  try {
    experience = experienceForLevel(speciesFacts.growthRate, draft.level);
  } catch (error) {
    return failure(
      'invalid-instance',
      error instanceof Error ? error.message : 'Invalid level.',
    );
  }
  let base: PokemonInstance = {
    id: draft.id,
    nickname: draft.nickname ?? null,
    speciesId: draft.speciesId,
    formKey,
    level: draft.level,
    experience,
    abilityId: draft.abilityId,
    nature: draft.nature,
    gender: draft.gender,
    friendship: content.progression.rules.friendship.starting,
    currentHp: 0,
    status: draft.status ?? 'none',
    moves: moves.moves,
    heldItemId: draft.heldItemId ?? null,
    evolutionCounters: { recoilDamage: 0, partySteps: 0 },
  };
  let maxHp: number;
  try {
    maxHp = calculateInstanceStats(base, content.progression).maxHp;
  } catch (error) {
    return failure(
      'invalid-instance',
      error instanceof Error ? error.message : 'Could not compute stats.',
    );
  }
  const requestedHp = draft.currentHp ?? maxHp;
  if (
    !Number.isInteger(requestedHp) ||
    requestedHp < 1 ||
    requestedHp > maxHp
  ) {
    return failure(
      'invalid-instance',
      `Current HP must be an integer from 1 to ${maxHp}.`,
    );
  }
  base = { ...base, currentHp: requestedHp };
  let instance: PokemonInstance;
  try {
    instance = pokemonInstanceSchema.parse(base);
  } catch (error) {
    return failure(
      'invalid-instance',
      error instanceof Error ? error.message : 'The instance is invalid.',
    );
  }
  if (findInstance(snapshot, instance.id) !== null) {
    return failure(
      'instance-id-exists',
      `Instance "${instance.id}" is already owned.`,
    );
  }
  const unique = content.save.uniqueSpeciesIds.includes(species.id);
  if (unique) {
    const slot = snapshot.uniqueSlots.find(
      (entry) => entry.speciesId === species.id,
    );
    if (slot === undefined) {
      return failure('unique-slot-missing', `No unique slot for "${species.id}".`);
    }
    if (slot.state === 'acquired') {
      return failure(
        'unique-slot-filled',
        `Unique species "${species.id}" is already owned.`,
      );
    }
  }
  const otherBranch = alternativeBranch(formKey, content.save);
  if (
    otherBranch !== null &&
    allOwnedInstances(snapshot).some(
      (owned) => owned.formKey === otherBranch,
    )
  ) {
    return failure(
      'form-alternative-taken',
      `The other branch "${otherBranch}" is already owned.`,
    );
  }
  const placed = placeNewInstance(snapshot, instance, {
    ...(request.storageBoxId === undefined
      ? {}
      : { boxId: request.storageBoxId }),
  });
  if (!placed.ok) {
    return failure(
      placed.reason === 'instance-id-exists'
        ? 'instance-id-exists'
        : 'storage-failed',
      placed.reason,
    );
  }
  const originalRecord = snapshot.dexRecords.find(
    (record) => record.speciesId === species.id,
  );
  if (originalRecord === undefined) {
    return failure(
      'snapshot-invalid',
      `Missing DexRecord for "${species.id}".`,
    );
  }
  const caught = catchRecord(originalRecord, variantFlagFor(form, content.save));
  const dexRecords = snapshot.dexRecords.map((record) =>
    record.speciesId === species.id ? caught.record : record,
  );
  const uniqueSlots: UniqueSlot[] = unique
    ? snapshot.uniqueSlots.map((slot) =>
        slot.speciesId === species.id
          ? {
              speciesId: species.id,
              state: 'acquired' as const,
              ownerInstanceId: instance.id,
            }
          : slot,
      )
    : snapshot.uniqueSlots;
  const metadata = mergeMetadata(snapshot, request, dexRecords);
  const final = finishSnapshot(
    snapshot,
    {
      party: placed.snapshot.party,
      boxes: placed.snapshot.boxes,
      dexRecords,
      uniqueSlots,
      ...metadata,
    },
    content.save,
  );
  if (!final.ok) return final;
  return {
    ok: true,
    snapshot: final.snapshot,
    acquired: {
      method: request.kind,
      instanceId: instance.id,
      speciesId: species.id,
      formKey,
      pokedexSeenAdded: caught.seenAdded,
      pokedexCaughtAdded: caught.caughtAdded,
      variantFlagsAdded: caught.variantFlagsAdded,
      uniqueSlotFilled: unique,
      uniqueSpeciesId: unique ? species.id : null,
      placed: placed.placement,
      ...(placed.boxId === undefined
        ? {}
        : { storageBoxId: placed.boxId }),
    },
  };
}

function updateSnapshotFields(
  snapshot: SaveSnapshot,
  changes: Partial<
    Pick<
      SaveSnapshot,
      'party' | 'boxes' | 'bag' | 'dexRecords' | 'uniqueSlots'
    >
  >,
): SaveSnapshot {
  const { checksum: _checksum, ...rest } = snapshot;
  const body = saveSnapshotBodyV2Schema.parse({ ...rest, ...changes });
  return { ...body, checksum: computeSaveChecksum(body) };
}

function evolutionItemQuantity(outcome: EvolutionOutcome): number {
  if (outcome.itemUse === undefined) return 0;
  const coins = outcome.conditions.find(
    (condition) =>
      condition.kind === 'coins' &&
      condition.itemId === outcome.itemUse!.itemId,
  );
  if (coins !== undefined && coins.kind === 'coins') return coins.minimum;
  return 1;
}

function itemCountInStacks(
  stacks: readonly ItemStack[],
  itemId: string,
): number {
  return stacks
    .filter((stack) => stack.itemId === itemId)
    .reduce((sum, stack) => sum + stack.quantity, 0);
}

function removeItemsFromStacks(
  stacks: readonly ItemStack[],
  itemId: string,
  quantity: number,
): ItemStack[] | null {
  if (itemCountInStacks(stacks, itemId) < quantity) return null;
  let remaining = quantity;
  const next: ItemStack[] = [];
  for (const stack of stacks) {
    if (stack.itemId !== itemId || remaining <= 0) {
      next.push({ ...stack });
      continue;
    }
    const taken = Math.min(stack.quantity, remaining);
    remaining -= taken;
    if (stack.quantity - taken > 0) {
      next.push({ ...stack, quantity: stack.quantity - taken });
    }
  }
  return next;
}

function consumeEvolutionItem(
  snapshot: SaveSnapshot,
  outcome: EvolutionOutcome,
): { readonly ok: true; readonly snapshot: SaveSnapshot } | AcquisitionFailureResult {
  if (outcome.itemUse === undefined) return { ok: true, snapshot };
  const quantity = evolutionItemQuantity(outcome);
  const items = removeItemsFromStacks(
    snapshot.bag.items,
    outcome.itemUse.itemId,
    quantity,
  );
  if (items === null) {
    return failure(
      'item-not-found',
      `The Bag does not hold ${quantity} × "${outcome.itemUse.itemId}".`,
    );
  }
  return {
    ok: true,
    snapshot: updateSnapshotFields(snapshot, {
      bag: { ...snapshot.bag, items },
    }),
  };
}

function isAddOnEvolutionOutcome(outcome: EvolutionOutcome): boolean {
  return outcome.method !== 'use-item' && outcome.itemUse !== undefined;
}

function addOnGender(
  sourceInstance: PokemonInstance,
  genderRatio:
    | { readonly male: number; readonly female: number }
    | null
    | undefined,
): PokemonInstance['gender'] {
  if (genderRatio === null) return 'genderless';
  if (genderRatio === undefined) return sourceInstance.gender;
  if (genderRatio.male === 0) return 'female';
  if (genderRatio.female === 0) return 'male';
  return sourceInstance.gender === 'genderless'
    ? 'male'
    : sourceInstance.gender;
}

function addOnInstanceId(
  snapshot: SaveSnapshot,
  sourceInstance: PokemonInstance,
  targetFormKey: string,
): string {
  const base = `${sourceInstance.id}-${targetFormKey}`;
  let candidate = base;
  let suffix = 2;
  while (findInstance(snapshot, candidate) !== null) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
  return candidate;
}

function createAddOnInstance(
  sourceInstance: PokemonInstance,
  targetForm: ProgressionFormFacts,
  targetSpecies: ProgressionSpeciesFacts,
  snapshot: SaveSnapshot,
  content: GameContent,
): { readonly ok: true; readonly instance: PokemonInstance } | AcquisitionFailureResult {
  const level = sourceInstance.level;
  const gender = addOnGender(sourceInstance, targetSpecies.genderRatio);
  const abilityId =
    targetForm.abilitySlots.find((slot) => !slot.hidden)?.abilityId ??
    targetForm.abilitySlots[0]?.abilityId;
  if (abilityId === undefined) {
    return failure(
      'unknown-ability',
      `Form "${targetForm.key}" has no ability slots.`,
    );
  }
  let moves: PokemonInstance['moves'];
  let experience: number;
  try {
    moves = defaultMoveSlotsForLevel(
      content.progression,
      targetForm,
      gender,
      level,
    );
    experience = experienceForLevel(targetSpecies.growthRate, level);
  } catch (error) {
    return failure(
      'invalid-instance',
      error instanceof Error ? error.message : 'The add-on instance is invalid.',
    );
  }
  let base: PokemonInstance = {
    id: addOnInstanceId(snapshot, sourceInstance, targetForm.key),
    nickname: null,
    speciesId: targetForm.speciesId,
    formKey: targetForm.key,
    level,
    experience,
    abilityId,
    nature: sourceInstance.nature,
    gender,
    friendship: content.progression.rules.friendship.starting,
    currentHp: 1,
    status: 'none',
    moves,
    heldItemId: null,
    evolutionCounters: { recoilDamage: 0, partySteps: 0 },
  };
  try {
    const maxHp = calculateInstanceStats(base, content.progression).maxHp;
    base = { ...base, currentHp: maxHp };
    return { ok: true, instance: pokemonInstanceSchema.parse(base) };
  } catch (error) {
    return failure(
      'invalid-instance',
      error instanceof Error ? error.message : 'The add-on instance is invalid.',
    );
  }
}

interface AppliedAddOn {
  readonly snapshot: SaveSnapshot;
  readonly instance: PokemonInstance;
  readonly targetForm: ProgressionFormFacts;
  readonly caught: ReturnType<typeof catchRecord>;
  readonly uniqueSlotFilled: boolean;
  readonly uniqueSpeciesId: string | null;
  readonly placement: 'party' | 'storage';
  readonly boxId?: string;
}

function applyAddOnOutcome(
  snapshot: SaveSnapshot,
  sourceInstance: PokemonInstance,
  outcome: EvolutionOutcome,
  content: GameContent,
): { readonly ok: true; readonly applied: AppliedAddOn } | AcquisitionFailureResult {
  const targetForm = content.progression.forms[outcome.targetFormKey];
  if (targetForm === undefined) {
    return failure(
      'unknown-form',
      `Unknown evolution target form "${outcome.targetFormKey}".`,
    );
  }
  if (targetForm.kind === 'battle') {
    return failure('battle-form-refused', 'A battle form cannot be stored.');
  }
  if (
    !content.save.species.some(
      (species) => species.id === targetForm.speciesId,
    )
  ) {
    return failure(
      'unknown-species',
      `Unknown target species "${targetForm.speciesId}".`,
    );
  }
  const targetSpecies = content.progression.species[targetForm.speciesId];
  if (targetSpecies === undefined) {
    return failure(
      'unknown-species',
      `Unknown target species "${targetForm.speciesId}".`,
    );
  }
  const otherBranch = alternativeBranch(targetForm.key, content.save);
  if (
    otherBranch !== null &&
    allOwnedInstances(snapshot).some((owned) => owned.formKey === otherBranch)
  ) {
    return failure(
      'form-alternative-taken',
      `The other branch "${otherBranch}" is already owned.`,
    );
  }
  const targetUnique = content.save.uniqueSpeciesIds.includes(
    targetForm.speciesId,
  );
  let fillsUniqueSlot = false;
  if (targetUnique) {
    const slot = snapshot.uniqueSlots.find(
      (entry) => entry.speciesId === targetForm.speciesId,
    );
    if (slot === undefined) {
      return failure(
        'unique-slot-missing',
        `No unique slot for "${targetForm.speciesId}".`,
      );
    }
    if (slot.state === 'acquired') {
      return failure(
        'unique-slot-filled',
        `Unique species "${targetForm.speciesId}" is already owned.`,
      );
    }
    fillsUniqueSlot = true;
  }
  const consumed = consumeEvolutionItem(snapshot, outcome);
  if (!consumed.ok) return consumed;
  const created = createAddOnInstance(
    sourceInstance,
    targetForm,
    targetSpecies,
    consumed.snapshot,
    content,
  );
  if (!created.ok) return created;
  const placed = placeNewInstance(consumed.snapshot, created.instance);
  if (!placed.ok) {
    return failure(
      placed.reason === 'instance-id-exists'
        ? 'instance-id-exists'
        : 'storage-failed',
      placed.reason,
    );
  }
  const originalRecord = placed.snapshot.dexRecords.find(
    (record) => record.speciesId === targetForm.speciesId,
  );
  if (originalRecord === undefined) {
    return failure(
      'snapshot-invalid',
      `Missing DexRecord for "${targetForm.speciesId}".`,
    );
  }
  const caught = catchRecord(
    originalRecord,
    variantFlagFor(targetForm, content.save),
  );
  const dexRecords = placed.snapshot.dexRecords.map((record) =>
    record.speciesId === targetForm.speciesId ? caught.record : record,
  );
  const uniqueSlots: UniqueSlot[] = fillsUniqueSlot
    ? placed.snapshot.uniqueSlots.map((slot) =>
        slot.speciesId === targetForm.speciesId
          ? {
              speciesId: targetForm.speciesId,
              state: 'acquired' as const,
              ownerInstanceId: created.instance.id,
            }
          : slot,
      )
    : placed.snapshot.uniqueSlots;
  const next = updateSnapshotFields(placed.snapshot, {
    dexRecords,
    uniqueSlots,
  });
  return {
    ok: true,
    applied: {
      snapshot: next,
      instance: created.instance,
      targetForm,
      caught,
      uniqueSlotFilled: fillsUniqueSlot,
      uniqueSpeciesId: targetUnique ? targetForm.speciesId : null,
      placement: placed.placement,
      ...(placed.boxId === undefined ? {} : { boxId: placed.boxId }),
    },
  };
}

function acquireEvolutionAddOn(
  snapshot: SaveSnapshot,
  instance: PokemonInstance,
  outcome: EvolutionOutcome,
  content: GameContent,
  metadata: AcquisitionMetadata,
): AcquisitionResult {
  if (
    !evolutionConditionsMet({
      outcome,
      instance,
      snapshot,
      content,
    })
  ) {
    return failure(
      'invalid-instance',
      `Evolution outcome "${outcome.id}" conditions are not met.`,
    );
  }
  const applied = applyAddOnOutcome(snapshot, instance, outcome, content);
  if (!applied.ok) return applied;
  const merged = mergeMetadata(
    applied.applied.snapshot,
    metadata,
    applied.applied.snapshot.dexRecords,
  );
  const final = finishSnapshot(
    applied.applied.snapshot,
    merged,
    content.save,
  );
  if (!final.ok) return final;
  return {
    ok: true,
    snapshot: final.snapshot,
    acquired: {
      method: 'evolution',
      instanceId: applied.applied.instance.id,
      speciesId: applied.applied.targetForm.speciesId,
      formKey: applied.applied.targetForm.key,
      previousSpeciesId: instance.speciesId,
      previousFormKey: instance.formKey,
      pokedexSeenAdded: applied.applied.caught.seenAdded,
      pokedexCaughtAdded: applied.applied.caught.caughtAdded,
      variantFlagsAdded: applied.applied.caught.variantFlagsAdded,
      uniqueSlotFilled: applied.applied.uniqueSlotFilled,
      uniqueSpeciesId: applied.applied.uniqueSpeciesId,
      placed: applied.applied.placement,
      ...(applied.applied.boxId === undefined
        ? {}
        : { storageBoxId: applied.applied.boxId }),
    },
  };
}

function acquireEvolution(
  snapshot: SaveSnapshot,
  request: Extract<AcquisitionRequest, { kind: 'evolution' }>,
  content: GameContent,
): AcquisitionResult {
  const instance = findInstance(snapshot, request.instanceId);
  if (instance === null) {
    return failure('unknown-instance', `Unknown instance "${request.instanceId}".`);
  }
  const outcome = content.progression.evolutionOutcomes.find(
    (entry) => entry.id === request.outcomeId,
  );
  if (outcome === undefined) {
    return failure(
      'unknown-outcome',
      `Unknown evolution outcome "${request.outcomeId}".`,
    );
  }
  if (outcome.sourceFormKey !== instance.formKey) {
    return failure(
      'outcome-source-mismatch',
      `Outcome "${outcome.id}" starts at "${outcome.sourceFormKey}", not "${instance.formKey}".`,
    );
  }
  const targetForm = content.progression.forms[outcome.targetFormKey];
  if (targetForm === undefined) {
    return failure(
      'unknown-form',
      `Unknown evolution target form "${outcome.targetFormKey}".`,
    );
  }
  if (targetForm.kind === 'battle') {
    return failure('battle-form-refused', 'A battle form cannot be stored.');
  }
  if (
    !content.save.species.some(
      (species) => species.id === targetForm.speciesId,
    )
  ) {
    return failure(
      'unknown-species',
      `Unknown target species "${targetForm.speciesId}".`,
    );
  }
  if (isAddOnEvolutionOutcome(outcome)) {
    return acquireEvolutionAddOn(snapshot, instance, outcome, content, request);
  }
  const otherBranch = alternativeBranch(targetForm.key, content.save);
  if (
    otherBranch !== null &&
    allOwnedInstances(snapshot).some(
      (owned) => owned.id !== instance.id && owned.formKey === otherBranch,
    )
  ) {
    return failure(
      'form-alternative-taken',
      `The other branch "${otherBranch}" is already owned.`,
    );
  }
  const targetUnique = content.save.uniqueSpeciesIds.includes(
    targetForm.speciesId,
  );
  let fillsUniqueSlot = false;
  if (targetUnique) {
    const slot = snapshot.uniqueSlots.find(
      (entry) => entry.speciesId === targetForm.speciesId,
    );
    if (slot === undefined) {
      return failure(
        'unique-slot-missing',
        `No unique slot for "${targetForm.speciesId}".`,
      );
    }
    if (targetForm.speciesId === instance.speciesId) {
      if (slot.state !== 'acquired' || slot.ownerInstanceId !== instance.id) {
        return failure(
          'unique-slot-missing',
          `The unique slot for "${targetForm.speciesId}" is not owned by this instance.`,
        );
      }
    } else if (slot.state === 'acquired') {
      return failure(
        'unique-slot-filled',
        `Unique species "${targetForm.speciesId}" is already owned.`,
      );
    } else {
      fillsUniqueSlot = true;
    }
  }
  let working = snapshot;
  if (outcome.itemUse !== undefined) {
    const consumed = consumeEvolutionItem(working, outcome);
    if (!consumed.ok) return consumed;
    working = consumed.snapshot;
  }
  let evolved;
  try {
    evolved = evolveInstance(instance, outcome, content.progression);
  } catch (error) {
    return failure(
      'invalid-instance',
      error instanceof Error ? error.message : 'The evolution is invalid.',
    );
  }
  const replaced = replaceInstance(working, evolved.instance);
  if (!replaced.ok) {
    return failure('unknown-instance', replaced.reason);
  }
  working = replaced.snapshot;
  const originalRecord = working.dexRecords.find(
    (record) => record.speciesId === targetForm.speciesId,
  );
  if (originalRecord === undefined) {
    return failure(
      'snapshot-invalid',
      `Missing DexRecord for "${targetForm.speciesId}".`,
    );
  }
  const caught = catchRecord(
    originalRecord,
    variantFlagFor(targetForm, content.save),
  );
  const dexRecords = working.dexRecords.map((record) =>
    record.speciesId === targetForm.speciesId ? caught.record : record,
  );
  const uniqueSlots: UniqueSlot[] = fillsUniqueSlot
    ? working.uniqueSlots.map((slot) =>
        slot.speciesId === targetForm.speciesId
          ? {
              speciesId: targetForm.speciesId,
              state: 'acquired' as const,
              ownerInstanceId: instance.id,
            }
          : slot,
      )
    : working.uniqueSlots;
  working = updateSnapshotFields(working, { dexRecords, uniqueSlots });
  const addOnOutcomes = content.progression.evolutionOutcomes.filter(
    (entry) =>
      entry.id !== outcome.id &&
      isAddOnEvolutionOutcome(entry) &&
      entry.sourceFormKey === instance.formKey &&
      entry.targetFormKey !== outcome.targetFormKey &&
      evolutionConditionsMet({
        outcome: entry,
        instance,
        snapshot: working,
        content,
      }),
  );
  for (const addOn of addOnOutcomes) {
    if (
      addOn.itemUse !== undefined &&
      itemCountInStacks(working.bag.items, addOn.itemUse.itemId) <
        evolutionItemQuantity(addOn)
    ) {
      continue;
    }
    const applied = applyAddOnOutcome(working, instance, addOn, content);
    if (!applied.ok) continue;
    working = applied.applied.snapshot;
  }
  const metadata = mergeMetadata(working, request, working.dexRecords);
  const final = finishSnapshot(working, metadata, content.save);
  if (!final.ok) return final;
  return {
    ok: true,
    snapshot: final.snapshot,
    acquired: {
      method: 'evolution',
      instanceId: instance.id,
      speciesId: targetForm.speciesId,
      formKey: targetForm.key,
      previousSpeciesId: evolved.previousSpeciesId,
      previousFormKey: evolved.previousFormKey,
      pokedexSeenAdded: caught.seenAdded,
      pokedexCaughtAdded: caught.caughtAdded,
      variantFlagsAdded: caught.variantFlagsAdded,
      uniqueSlotFilled: fillsUniqueSlot,
      uniqueSpeciesId: targetUnique ? targetForm.speciesId : null,
      placed: 'in-place',
    },
  };
}

/**
 * The one domain-level acquisition operation shared by capture, quest gift,
 * and evolution. It returns a complete candidate snapshot that commits the
 * new/evolved instance, placement, Dex update, variant flag, UniqueSlot,
 * quest state, flags, and completion state together. The caller writes that
 * snapshot once; the operation itself never writes a save.
 */
export function acquire(
  snapshot: SaveSnapshot,
  request: AcquisitionRequest,
  content: GameContent,
): AcquisitionResult {
  const metadataProblem = validateMetadata(request);
  if (metadataProblem !== null) return metadataProblem;
  if (request.kind === 'evolution') {
    return acquireEvolution(snapshot, request, content);
  }
  return acquireNew(snapshot, request, content);
}

/** Mark a species seen on its existing DexRecord; no record is ever created. */
export function markSpeciesSeen(
  snapshot: SaveSnapshot,
  speciesId: string,
): SaveSnapshot {
  const record = snapshot.dexRecords.find(
    (entry) => entry.speciesId === speciesId,
  );
  if (record === undefined || record.seen) return snapshot;
  const dexRecords = snapshot.dexRecords.map((entry) =>
    entry.speciesId === speciesId ? { ...entry, seen: true } : entry,
  );
  const { checksum: _checksum, ...rest } = snapshot;
  const body = saveSnapshotBodyV2Schema.parse({ ...rest, dexRecords });
  return { ...body, checksum: computeSaveChecksum(body) };
}
