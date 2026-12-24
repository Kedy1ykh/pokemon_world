import type { CompletionMarkId } from '../content/records/quests';
import {
  completionMarkIdSchema,
  flagIdSchema,
  questIdSchema,
} from '../content/records/quests';
import { evolveInstance } from '../progression/evolution';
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
import {
  questSaveEntrySchema,
  type QuestSaveEntry,
} from './sections/quests';
import {
  saveSnapshotBodyV1Schema,
  type SaveSnapshotV1,
  type SaveSnapshotV1Body,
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
  readonly snapshot: SaveSnapshotV1;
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
  readonly quests: SaveSnapshotV1['quests'];
  readonly flags: SaveSnapshotV1['flags'];
  readonly completion: SaveSnapshotV1['completion'];
}

function mergeMetadata(
  snapshot: SaveSnapshotV1,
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
  readonly party?: SaveSnapshotV1['party'];
  readonly boxes?: SaveSnapshotV1['boxes'];
  readonly dexRecords?: SaveSnapshotV1['dexRecords'];
  readonly uniqueSlots?: SaveSnapshotV1['uniqueSlots'];
  readonly quests?: SaveSnapshotV1['quests'];
  readonly flags?: SaveSnapshotV1['flags'];
  readonly completion?: SaveSnapshotV1['completion'];
}

type SnapshotFinishResult =
  | { readonly ok: true; readonly snapshot: SaveSnapshotV1 }
  | AcquisitionFailureResult;

function finishSnapshot(
  snapshot: SaveSnapshotV1,
  changes: SnapshotChanges,
  facts: SaveContentFacts,
): SnapshotFinishResult {
  const { checksum: _checksum, ...rest } = snapshot;
  let body: SaveSnapshotV1Body;
  try {
    body = saveSnapshotBodyV1Schema.parse({ ...rest, ...changes });
  } catch (error) {
    return failure(
      'snapshot-invalid',
      error instanceof Error ? error.message : 'The save snapshot is invalid.',
    );
  }
  const candidate: SaveSnapshotV1 = {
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
  snapshot: SaveSnapshotV1,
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

function acquireEvolution(
  snapshot: SaveSnapshotV1,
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
  let evolved;
  try {
    evolved = evolveInstance(instance, outcome, content.progression);
  } catch (error) {
    return failure(
      'invalid-instance',
      error instanceof Error ? error.message : 'The evolution is invalid.',
    );
  }
  const replaced = replaceInstance(snapshot, evolved.instance);
  if (!replaced.ok) {
    return failure('unknown-instance', replaced.reason);
  }
  const originalRecord = snapshot.dexRecords.find(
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
  const dexRecords = snapshot.dexRecords.map((record) =>
    record.speciesId === targetForm.speciesId ? caught.record : record,
  );
  const uniqueSlots: UniqueSlot[] = fillsUniqueSlot
    ? snapshot.uniqueSlots.map((slot) =>
        slot.speciesId === targetForm.speciesId
          ? {
              speciesId: targetForm.speciesId,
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
      party: replaced.snapshot.party,
      boxes: replaced.snapshot.boxes,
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
  snapshot: SaveSnapshotV1,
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
  snapshot: SaveSnapshotV1,
  speciesId: string,
): SaveSnapshotV1 {
  const record = snapshot.dexRecords.find(
    (entry) => entry.speciesId === speciesId,
  );
  if (record === undefined || record.seen) return snapshot;
  const dexRecords = snapshot.dexRecords.map((entry) =>
    entry.speciesId === speciesId ? { ...entry, seen: true } : entry,
  );
  const { checksum: _checksum, ...rest } = snapshot;
  const body = saveSnapshotBodyV1Schema.parse({ ...rest, dexRecords });
  return { ...body, checksum: computeSaveChecksum(body) };
}
