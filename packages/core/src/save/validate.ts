import { z } from 'zod';
import {
  validationIssue as shapeIssue,
  type ValidationIssue,
} from '../content/report';
import {
  POKEDEX_SPECIES_COUNT,
  dexRecordSchema,
  pokemonInstanceSchema,
  uniqueSlotSchema,
  type DexRecord,
  type PokemonInstance,
  type SaveContentFacts,
  type SaveValidationState,
  type UniqueSlot,
} from './records';

interface ContentIndex {
  speciesById: ReadonlyMap<string, SaveContentFacts['species'][number]>;
  formsByKey: ReadonlyMap<string, SaveContentFacts['forms'][number]>;
  abilityIds: ReadonlySet<string>;
  natureIds: ReadonlySet<string>;
  moveIds: ReadonlySet<string>;
  itemIds: ReadonlySet<string>;
  uniqueSpeciesIds: ReadonlySet<string>;
  variantFlagFormKeys: ReadonlySet<string>;
  uniqueEvolutionRoutes: ReadonlyMap<string, readonly string[]>;
}

function buildIndex(facts: SaveContentFacts): ContentIndex {
  const uniqueEvolutionRoutes = new Map<string, string[]>();
  for (const route of facts.uniqueEvolutionRoutes ?? []) {
    const targets = uniqueEvolutionRoutes.get(route.sourceSpeciesId) ?? [];
    targets.push(route.targetSpeciesId);
    uniqueEvolutionRoutes.set(route.sourceSpeciesId, targets);
  }
  return {
    speciesById: new Map(facts.species.map((species) => [species.id, species])),
    formsByKey: new Map(facts.forms.map((form) => [form.key, form])),
    abilityIds: new Set(facts.abilityIds),
    natureIds: new Set(facts.natureIds),
    moveIds: new Set(facts.moveIds),
    itemIds: new Set(facts.itemIds),
    uniqueSpeciesIds: new Set(facts.uniqueSpeciesIds),
    variantFlagFormKeys: new Set(facts.variantFlagFormKeys),
    uniqueEvolutionRoutes,
  };
}

/**
 * #43 ledger chain: an acquired slot may be owned by a descendant instance
 * reached through evolution, provided every unique species on that chain is
 * also acquired by the same owner instance. A path is accepted only when each
 * unique node on it carries the owner (the source is validated by the caller).
 */
function hasOwnedEvolutionChain(
  sourceSpeciesId: string,
  ownerInstanceId: string,
  ownerSpeciesId: string,
  index: ContentIndex,
  slotsBySpecies: ReadonlyMap<string, readonly UniqueSlot[]>,
): boolean {
  const queue: string[] = [sourceSpeciesId];
  const visited = new Set<string>([sourceSpeciesId]);
  const slotOwnedBy = (speciesId: string): boolean => {
    if (!index.uniqueSpeciesIds.has(speciesId)) return true;
    const slot = slotsBySpecies.get(speciesId)?.at(0);
    return slot?.state === 'acquired' && slot.ownerInstanceId === ownerInstanceId;
  };
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const next of index.uniqueEvolutionRoutes.get(current) ?? []) {
      if (next === ownerSpeciesId) {
        if (slotOwnedBy(next)) return true;
        continue;
      }
      if (visited.has(next)) continue;
      if (!slotOwnedBy(next)) continue;
      visited.add(next);
      queue.push(next);
    }
  }
  return false;
}

function schemaIssues(
  prefix: string,
  error: z.ZodError,
  root: string,
): ValidationIssue[] {
  return error.issues.map((issue) =>
    shapeIssue(
      `${prefix}-SCHEMA`,
      [root, ...issue.path.map(String)].join('.').replace(/\.$/, ''),
      issue.message,
    ),
  );
}

function parsePokemonInstance(
  input: unknown,
  index: ContentIndex,
  location: string,
  issues: ValidationIssue[],
): PokemonInstance | null {
  const parsed = pokemonInstanceSchema.safeParse(input);
  if (!parsed.success) {
    issues.push(...schemaIssues('SAVE-INSTANCE', parsed.error, location));
    return null;
  }
  const instance = parsed.data;
  const species = index.speciesById.get(instance.speciesId);
  if (species === undefined) {
    issues.push(
      shapeIssue(
        'SAVE-INSTANCE-SPECIES-UNKNOWN',
        `${location}.speciesId`,
        `Instance species "${instance.speciesId}" is not admitted content.`,
        'an admitted species id',
        instance.speciesId,
      ),
    );
  }
  const form = index.formsByKey.get(instance.formKey);
  if (form === undefined) {
    issues.push(
      shapeIssue(
        'SAVE-INSTANCE-FORM-UNKNOWN',
        `${location}.formKey`,
        `Instance form "${instance.formKey}" is not an admitted form.`,
        'an admitted form key',
        instance.formKey,
      ),
    );
  } else {
    if (form.kind === 'battle') {
      issues.push(
        shapeIssue(
          'SAVE-INSTANCE-BATTLE-FORM',
          `${location}.formKey`,
          `Battle form "${instance.formKey}" is a derived state and is never persisted.`,
          'a default, regional, or persistent form',
          instance.formKey,
        ),
      );
    }
    const belongsToSpecies =
      form.speciesId === instance.speciesId &&
      (species === undefined || species.formKeys.includes(instance.formKey));
    if (!belongsToSpecies) {
      issues.push(
        shapeIssue(
          'SAVE-INSTANCE-FORM-SPECIES',
          `${location}.formKey`,
          `Form "${instance.formKey}" does not belong to species "${instance.speciesId}".`,
          instance.speciesId,
          form.speciesId,
        ),
      );
    }
  }
  if (!index.abilityIds.has(instance.abilityId)) {
    issues.push(
      shapeIssue(
        'SAVE-INSTANCE-ABILITY-UNKNOWN',
        `${location}.abilityId`,
        `Instance ability "${instance.abilityId}" is not admitted content.`,
        'an admitted ability id',
        instance.abilityId,
      ),
    );
  }
  if (!index.natureIds.has(instance.nature)) {
    issues.push(
      shapeIssue(
        'SAVE-INSTANCE-NATURE-UNKNOWN',
        `${location}.nature`,
        `Instance nature "${instance.nature}" is not admitted content.`,
        'an admitted nature id',
        instance.nature,
      ),
    );
  }
  instance.moves.forEach((slot, moveIndex) => {
    if (!index.moveIds.has(slot.moveId)) {
      issues.push(
        shapeIssue(
          'SAVE-INSTANCE-MOVE-UNKNOWN',
          `${location}.moves[${moveIndex}].moveId`,
          `Instance move "${slot.moveId}" is not admitted content.`,
          'an admitted move id',
          slot.moveId,
        ),
      );
    }
  });
  if (instance.heldItemId !== null && !index.itemIds.has(instance.heldItemId)) {
    issues.push(
      shapeIssue(
        'SAVE-INSTANCE-ITEM-UNKNOWN',
        `${location}.heldItemId`,
        `Instance held item "${instance.heldItemId}" is not admitted content.`,
        'an admitted item id',
        instance.heldItemId,
      ),
    );
  }
  return instance;
}

function parseDexRecord(
  input: unknown,
  index: ContentIndex,
  location: string,
  issues: ValidationIssue[],
): DexRecord | null {
  const parsed = dexRecordSchema.safeParse(input);
  if (!parsed.success) {
    issues.push(...schemaIssues('SAVE-DEX', parsed.error, location));
    return null;
  }
  const record = parsed.data;
  const species = index.speciesById.get(record.speciesId);
  if (species === undefined) {
    issues.push(
      shapeIssue(
        'SAVE-DEX-SPECIES-UNKNOWN',
        `${location}.speciesId`,
        `Dex record species "${record.speciesId}" is not admitted content.`,
        'an admitted species id',
        record.speciesId,
      ),
    );
  }
  if (record.caught && !record.seen) {
    issues.push(
      shapeIssue(
        'SAVE-DEX-CAUGHT-NOT-SEEN',
        location,
        `Dex record "${record.speciesId}" is caught without being seen.`,
        'seen true when caught is true',
        record.seen,
      ),
    );
  }
  record.obtainedVariantFlags.forEach((flag, flagIndex) => {
    const form = index.formsByKey.get(flag);
    const admittedPersistent =
      index.variantFlagFormKeys.has(flag) &&
      form !== undefined &&
      (form.kind === 'regional' || form.kind === 'persistent');
    if (!admittedPersistent) {
      issues.push(
        shapeIssue(
          'SAVE-DEX-VARIANT-NOT-ADMITTED',
          `${location}.obtainedVariantFlags[${flagIndex}]`,
          `Variant flag "${flag}" is not one of the admitted persistent forms.`,
          'an admitted variant-flag form',
          flag,
        ),
      );
      return;
    }
    const belongsToSpecies =
      form.speciesId === record.speciesId &&
      (species === undefined || species.formKeys.includes(flag));
    if (!belongsToSpecies) {
      issues.push(
        shapeIssue(
          'SAVE-DEX-VARIANT-SPECIES',
          `${location}.obtainedVariantFlags[${flagIndex}]`,
          `Variant flag "${flag}" belongs to species "${form.speciesId}", not "${record.speciesId}".`,
          record.speciesId,
          form.speciesId,
        ),
      );
    }
  });
  return record;
}

function parseUniqueSlot(
  input: unknown,
  index: ContentIndex,
  location: string,
  issues: ValidationIssue[],
): UniqueSlot | null {
  const parsed = uniqueSlotSchema.safeParse(input);
  if (!parsed.success) {
    issues.push(...schemaIssues('SAVE-UNIQUE-SLOT', parsed.error, location));
    return null;
  }
  const slot = parsed.data;
  if (!index.uniqueSpeciesIds.has(slot.speciesId)) {
    issues.push(
      shapeIssue(
        'SAVE-UNIQUE-SLOT-SPECIES-NOT-UNIQUE',
        `${location}.speciesId`,
        `Unique slot species "${slot.speciesId}" is not a Legendary or Mythical species.`,
        'a unique species id',
        slot.speciesId,
      ),
    );
  }
  return slot;
}

export function validatePokemonInstance(
  input: unknown,
  facts: SaveContentFacts,
  location = 'instance',
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  parsePokemonInstance(input, buildIndex(facts), location, issues);
  return issues;
}

export function validateDexRecord(
  input: unknown,
  facts: SaveContentFacts,
  location = 'dexRecord',
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  parseDexRecord(input, buildIndex(facts), location, issues);
  return issues;
}

export function validateUniqueSlot(
  input: unknown,
  facts: SaveContentFacts,
  location = 'uniqueSlot',
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  parseUniqueSlot(input, buildIndex(facts), location, issues);
  return issues;
}

const saveStateShapeSchema = z.object({
  instances: z.array(z.unknown()),
  dexRecords: z.array(z.unknown()),
  uniqueSlots: z.array(z.unknown()),
});

/**
 * Validates a save's Pokémon instances, dex records, and unique slots against
 * content facts. It enforces cross-record invariants but performs no storage,
 * migration, recovery, or write.
 */
export function validateSaveState(
  input: unknown,
  facts: SaveContentFacts,
): ValidationIssue[] {
  const structured = saveStateShapeSchema.safeParse(input);
  if (!structured.success) {
    return schemaIssues('SAVE-STATE', structured.error, 'state');
  }
  const index = buildIndex(facts);
  const issues: ValidationIssue[] = [];
  const state = structured.data;
  const instances: PokemonInstance[] = [];
  const dexRecords: DexRecord[] = [];
  const uniqueSlots: UniqueSlot[] = [];

  state.instances.forEach((entry, instanceIndex) => {
    const parsed = parsePokemonInstance(
      entry,
      index,
      `instances[${instanceIndex}]`,
      issues,
    );
    if (parsed !== null) instances.push(parsed);
  });
  state.dexRecords.forEach((entry, recordIndex) => {
    const parsed = parseDexRecord(
      entry,
      index,
      `dexRecords[${recordIndex}]`,
      issues,
    );
    if (parsed !== null) dexRecords.push(parsed);
  });
  state.uniqueSlots.forEach((entry, slotIndex) => {
    const parsed = parseUniqueSlot(
      entry,
      index,
      `uniqueSlots[${slotIndex}]`,
      issues,
    );
    if (parsed !== null) uniqueSlots.push(parsed);
  });

  const instancesById = new Map<string, PokemonInstance>();
  for (const instance of instances) {
    if (instancesById.has(instance.id)) {
      issues.push(
        shapeIssue(
          'SAVE-INSTANCE-ID-DUPLICATE',
          'instances',
          `Instance id "${instance.id}" is used more than once.`,
          'unique instance ids',
          instance.id,
        ),
      );
      continue;
    }
    instancesById.set(instance.id, instance);
  }

  const dexBySpecies = new Map<string, DexRecord>();
  for (const record of dexRecords) {
    if (dexBySpecies.has(record.speciesId)) {
      issues.push(
        shapeIssue(
          'SAVE-DEX-DUPLICATE',
          'dexRecords',
          `Dex record "${record.speciesId}" appears more than once.`,
          'one dex record per species',
          record.speciesId,
        ),
      );
      continue;
    }
    dexBySpecies.set(record.speciesId, record);
  }

  const instancesBySpecies = new Map<string, PokemonInstance[]>();
  for (const instance of instances) {
    const bucket = instancesBySpecies.get(instance.speciesId) ?? [];
    bucket.push(instance);
    instancesBySpecies.set(instance.speciesId, bucket);
  }

  const slotsBySpecies = new Map<string, UniqueSlot[]>();
  for (const slot of uniqueSlots) {
    const bucket = slotsBySpecies.get(slot.speciesId) ?? [];
    bucket.push(slot);
    slotsBySpecies.set(slot.speciesId, bucket);
  }

  for (const speciesId of [...index.uniqueSpeciesIds].sort()) {
    const slots = slotsBySpecies.get(speciesId) ?? [];
    if (slots.length === 0) {
      issues.push(
        shapeIssue(
          'SAVE-UNIQUE-SLOT-MISSING',
          'uniqueSlots',
          `Unique species "${speciesId}" has no unique slot.`,
          'one unique slot per unique species',
          speciesId,
        ),
      );
      continue;
    }
    if (slots.length > 1) {
      issues.push(
        shapeIssue(
          'SAVE-UNIQUE-SLOT-DUPLICATE',
          'uniqueSlots',
          `Unique species "${speciesId}" has ${slots.length} unique slots.`,
          'one unique slot per unique species',
          slots.length,
        ),
      );
    }
    const owned = instancesBySpecies.get(speciesId) ?? [];
    for (const slot of slots) {
      if (slot.state === 'unacquired') {
        if (owned.length > 0) {
          issues.push(
            shapeIssue(
              'SAVE-UNIQUE-SLOT-UNACQUIRED-OWNED',
              'uniqueSlots',
              `Unique species "${speciesId}" still has an owned instance while its slot is unacquired.`,
              'no owned instance',
              owned.map((instance) => instance.id).sort(),
            ),
          );
        }
        continue;
      }
      const owner = instancesById.get(slot.ownerInstanceId);
      if (owner === undefined) {
        issues.push(
          shapeIssue(
            'SAVE-UNIQUE-SLOT-OWNER-MISSING',
            'uniqueSlots',
            `Unique slot "${speciesId}" names owner instance "${slot.ownerInstanceId}" which does not exist.`,
            'an owned instance id',
            slot.ownerInstanceId,
          ),
        );
        continue;
      }
      if (owner.speciesId !== speciesId) {
        if (
          !hasOwnedEvolutionChain(
            speciesId,
            owner.id,
            owner.speciesId,
            index,
            slotsBySpecies,
          )
        ) {
          issues.push(
            shapeIssue(
              'SAVE-UNIQUE-SLOT-OWNER-SPECIES',
              'uniqueSlots',
              `Unique slot "${speciesId}" is owned by instance "${owner.id}" of species "${owner.speciesId}", which is not an owned evolution descendant.`,
              speciesId,
              owner.speciesId,
            ),
          );
        }
      }
      if (
        (owner.speciesId === speciesId && owned.length !== 1) ||
        (owner.speciesId !== speciesId && owned.length > 0)
      ) {
        issues.push(
          shapeIssue(
            'SAVE-UNIQUE-SLOT-EXTRA-INSTANCE',
            'uniqueSlots',
            owner.speciesId === speciesId
              ? `Unique species "${speciesId}" has ${owned.length} owned instances; exactly one may be held.`
              : `Unique species "${speciesId}" has ${owned.length} owned instances while its slot is owned by a descendant of another species.`,
            'one owned instance',
            owned.map((instance) => instance.id).sort(),
          ),
        );
      }
    }
  }

  const ownedFormsBySpecies = new Map<string, Set<string>>();
  for (const instance of instances) {
    const forms = ownedFormsBySpecies.get(instance.speciesId) ?? new Set<string>();
    forms.add(instance.formKey);
    ownedFormsBySpecies.set(instance.speciesId, forms);
  }
  for (const alternative of facts.perSaveAlternatives) {
    const alternativeForm = index.formsByKey.get(alternative.alternativeFormKey);
    if (alternativeForm === undefined) continue;
    const ownedForms = ownedFormsBySpecies.get(alternativeForm.speciesId);
    if (
      ownedForms?.has(alternative.baseFormKey) === true &&
      ownedForms.has(alternative.alternativeFormKey)
    ) {
      issues.push(
        shapeIssue(
          'SAVE-ALTERNATIVE-BOTH-BRANCHES',
          'instances',
          `Save owns both branches of the "${alternative.baseFormKey}" per-save form alternative.`,
          'one branch',
          [
            alternative.baseFormKey,
            alternative.alternativeFormKey,
          ].sort(),
        ),
      );
    }
  }

  return issues;
}

export function countCaughtSpecies(records: readonly DexRecord[]): number {
  return new Set(
    records.filter((record) => record.caught).map((record) => record.speciesId),
  ).size;
}

export function isPokedexComplete(
  records: readonly DexRecord[],
  requiredSpeciesCount: number = POKEDEX_SPECIES_COUNT,
): boolean {
  return countCaughtSpecies(records) === requiredSpeciesCount;
}

export type { SaveValidationState };
