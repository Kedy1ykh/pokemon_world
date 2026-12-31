import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  BASE_TABLE_FAMILY_IDS,
  EVOLUTION_FAMILY_ID,
  FORM_FAMILY_ID,
  ITEM_ECONOMY_FAMILY_ID,
  ITEM_FAMILY_ID,
  itemIdSchema,
  ordinaryTrainerLevel,
  ROSTER_TIERS,
  ROSTER_VARIANTS,
  SPECIES_FAMILY_ID,
  TRAINER_CLASSES_FAMILY_ID,
  TRAINER_CLASS_SCHEMA_VERSION,
  TRAINER_ROSTERS_FAMILY_ID,
  TRAINER_ROSTER_SCHEMA_VERSION,
  WILD_ENTRY_FAMILY_ID,
  ZONE_APPEARANCE_FAMILY_ID,
  ZONE_FAMILY_ID,
  trainerClassRecordSchema,
  trainerRosterKey,
  trainerRosterRecordSchema,
  typeIdSchema,
  validationIssue,
  zoneIdSchema,
  type RosterTier,
  type TrainerClassRecord,
  type TrainerRosterRecord,
  type ValidationIssue,
} from '@pokeworld/core';
import {
  asRecord,
  recordsOf,
  type FamilyRecords,
  type RawRecord,
} from './familyRecords';

const TRAINER_CLASSES_DESIGN_FILE = 'design/trainer-classes.json';
const TRAINER_ROSTERS_DESIGN_FILE = 'design/trainer-rosters.json';

/** Base sizes per tier: 2/2/3/3; rematch sizes: 3/3/4/4 (#40). */
const TIER_BASE_SIZES: Readonly<Record<RosterTier, number>> = {
  T1: 2,
  T2: 2,
  T3: 3,
  T4: 3,
};
const TIER_REMATCH_SIZES: Readonly<Record<RosterTier, number>> = {
  T1: 3,
  T2: 3,
  T3: 4,
  T4: 4,
};
const TIER_RANK: Readonly<Record<RosterTier, number>> = {
  T1: 1,
  T2: 2,
  T3: 3,
  T4: 4,
};

const trainerClassesDesignFileSchema = z.strictObject({
  family: z.literal(TRAINER_CLASSES_FAMILY_ID),
  schemaVersion: z.literal(TRAINER_CLASS_SCHEMA_VERSION),
  records: z.array(trainerClassRecordSchema),
});

const uniqueZoneIdListSchema = z
  .array(zoneIdSchema)
  .min(1)
  .refine((ids) => new Set(ids).size === ids.length, {
    message: 'A trainer tier lists the same zone more than once.',
  });

const trainerRosterTierSchema = z.strictObject({
  id: z.enum(ROSTER_TIERS),
  zoneIds: uniqueZoneIdListSchema,
});

const typeBoostItemSchema = z.strictObject({
  typeId: typeIdSchema,
  itemId: itemIdSchema,
});

const trainerRostersDesignFileSchema = z.strictObject({
  family: z.literal(TRAINER_ROSTERS_FAMILY_ID),
  schemaVersion: z.literal(TRAINER_ROSTER_SCHEMA_VERSION),
  tiers: z.array(trainerRosterTierSchema),
  typeBoostItems: z.array(typeBoostItemSchema),
  records: z.array(trainerRosterRecordSchema),
});

type TrainerRosterTier = z.infer<typeof trainerRosterTierSchema>;
type TrainerRostersDesignFile = z.infer<typeof trainerRostersDesignFileSchema>;
function readDesignFile<T>(
  contentDir: string,
  relative: string,
  schema: z.ZodType<T>,
  code: string,
  issues: ValidationIssue[],
): T | null {
  const filePath = path.join(contentDir, relative);
  if (!existsSync(filePath)) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(filePath, 'utf8'));
  } catch {
    issues.push(
      validationIssue(code, relative, 'The file is not valid JSON.'),
    );
    return null;
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      issues.push(
        validationIssue(
          code,
          [relative, ...issue.path.map(String)].join('.'),
          issue.message,
        ),
      );
    }
    return null;
  }
  return parsed.data;
}

function isOrdinarySpecies(species: RawRecord | undefined): boolean {
  if (species === undefined) return false;
  return (
    species['isLegendary'] !== true &&
    species['isMythical'] !== true &&
    species['isUltraBeast'] !== true &&
    species['isParadox'] !== true
  );
}

interface LocalityFacts {
  readonly zones: Record<string, RawRecord>;
  readonly wildEntries: Record<string, RawRecord>;
  readonly zoneAppearances: Record<string, RawRecord>;
  readonly evolutions: Record<string, RawRecord>;
  readonly species: Record<string, RawRecord>;
  readonly forms: Record<string, RawRecord>;
}

/**
 * The default-form species reachable in one zone from its wild roots and
 * evolutions, ordinary-only, following only evolution outcomes whose zone
 * condition (when present) names this zone. Wild forms seed the walk too, so
 * a default-form evolution of a regional wild root (for example a Galarian
 * Farfetch'd into Sirfetch'd) is local, matching the accepted validator.
 */
function localSpeciesForZone(
  zoneId: string,
  facts: LocalityFacts,
): Set<string> {
  const localForms = new Set<string>();
  const queue: string[] = [];
  const addForm = (formKey: string): void => {
    if (localForms.has(formKey)) return;
    const form = facts.forms[formKey];
    const speciesId = form?.['speciesId'];
    if (typeof speciesId !== 'string') return;
    if (!isOrdinarySpecies(facts.species[speciesId])) return;
    localForms.add(formKey);
    queue.push(formKey);
  };
  for (const appearance of Object.values(facts.zoneAppearances)) {
    if (appearance['zoneId'] !== zoneId) continue;
    const entryId = appearance['entryId'];
    if (typeof entryId !== 'string') continue;
    const entry = facts.wildEntries[entryId];
    if (entry === undefined) continue;
    const formKey = entry['formKey'];
    if (typeof formKey === 'string') addForm(formKey);
  }
  const bySource = new Map<string, RawRecord[]>();
  for (const raw of Object.values(facts.evolutions)) {
    const outcome = asRecord(raw);
    const source = outcome?.['sourceFormKey'];
    if (outcome === null || typeof source !== 'string') continue;
    const bucket = bySource.get(source) ?? [];
    bucket.push(outcome);
    bySource.set(source, bucket);
  }
  while (queue.length > 0) {
    const source = queue.pop()!;
    for (const outcome of bySource.get(source) ?? []) {
      const conditions = Array.isArray(outcome['conditions'])
        ? (outcome['conditions'] as unknown[])
        : [];
      const zoneConditioned = conditions.some((condition) => {
        const record = asRecord(condition);
        return (
          record?.['kind'] === 'zone' &&
          record['zoneId'] !== zoneId
        );
      });
      if (zoneConditioned) continue;
      const target = outcome['targetFormKey'];
      if (typeof target !== 'string') continue;
      addForm(target);
    }
  }
  const localSpecies = new Set<string>();
  for (const formKey of localForms) {
    const form = facts.forms[formKey];
    const speciesId = form?.['speciesId'];
    if (
      typeof speciesId === 'string' &&
      facts.species[speciesId]?.['defaultFormKey'] === formKey
    ) {
      localSpecies.add(speciesId);
    }
  }
  return localSpecies;
}

/**
 * Whether a form can legally exist at a level: every level-up evolution on
 * some path into it must be available at or below that level. Non-level
 * methods are legal at any level, mirroring the accepted roster validator.
 */
function legalAtLevel(
  facts: LocalityFacts,
  formKey: string,
  level: number,
  visited: ReadonlySet<string> = new Set(),
): boolean {
  if (visited.has(formKey)) return true;
  const nextVisited = new Set(visited);
  nextVisited.add(formKey);
  const incoming = Object.values(facts.evolutions).filter(
    (raw) => raw['targetFormKey'] === formKey,
  );
  if (incoming.length === 0) return true;
  for (const outcome of incoming) {
    if (outcome['method'] === 'level-up') {
      const conditions = Array.isArray(outcome['conditions'])
        ? (outcome['conditions'] as unknown[])
        : [];
      const levelBlocked = conditions.some((condition) => {
        const record = asRecord(condition);
        return (
          record?.['kind'] === 'level' &&
          typeof record['level'] === 'number' &&
          record['level'] > level
        );
      });
      if (levelBlocked) continue;
    }
    const source = outcome['sourceFormKey'];
    if (
      typeof source === 'string' &&
      legalAtLevel(facts, source, level, nextVisited)
    ) {
      return true;
    }
  }
  return false;
}

interface TierFacts {
  readonly tier: TrainerRosterTier;
  readonly minBandTop: number;
  readonly localSpecies: ReadonlySet<string>;
}

function collectTierFacts(
  design: TrainerRostersDesignFile,
  facts: LocalityFacts,
  issues: ValidationIssue[],
): Map<RosterTier, TierFacts> {
  const byTier = new Map<RosterTier, TierFacts>();
  const zoneOwner = new Map<string, RosterTier>();
  const location = `${TRAINER_ROSTERS_DESIGN_FILE}.tiers`;
  const seenTiers = new Set<string>();
  design.tiers.forEach((tier, index) => {
    const tierLocation = `${location}[${index}]`;
    if (seenTiers.has(tier.id)) {
      issues.push(
        validationIssue(
          'TRAINER-TIER-DUPLICATE',
          `${tierLocation}.id`,
          `Tier "${tier.id}" is declared more than once.`,
          'one tier record per tier id',
          tier.id,
        ),
      );
      return;
    }
    seenTiers.add(tier.id);
    for (const [zoneIndex, zoneId] of tier.zoneIds.entries()) {
      const zone = facts.zones[zoneId];
      if (zone === undefined) {
        issues.push(
          validationIssue(
            'TRAINER-TIER-ZONE-UNKNOWN',
            `${tierLocation}.zoneIds[${zoneIndex}]`,
            `Tier "${tier.id}" names unknown zone "${zoneId}".`,
            'an admitted zone id',
            zoneId,
          ),
        );
        continue;
      }
      const owner = zoneOwner.get(zoneId);
      if (owner !== undefined) {
        issues.push(
          validationIssue(
            'TRAINER-TIER-ZONE-DUPLICATE',
            `${tierLocation}.zoneIds[${zoneIndex}]`,
            `Zone "${zoneId}" is already assigned to tier "${owner}".`,
            'one tier per zone',
            zoneId,
          ),
        );
        continue;
      }
      zoneOwner.set(zoneId, tier.id);
    }
  });
  for (const tierId of ROSTER_TIERS) {
    if (!seenTiers.has(tierId)) {
      issues.push(
        validationIssue(
          'TRAINER-TIER-MISSING',
          location,
          `Ordinary-trainer tier "${tierId}" is not declared.`,
          ROSTER_TIERS,
          [...seenTiers],
        ),
      );
    }
  }
  for (const zoneId of Object.keys(facts.zones)) {
    if (!zoneOwner.has(zoneId)) {
      issues.push(
        validationIssue(
          'TRAINER-TIER-ZONE-UNASSIGNED',
          location,
          `Zone "${zoneId}" is not assigned to any ordinary-trainer tier.`,
          'one tier per zone',
          zoneId,
        ),
      );
    }
  }
  for (const tier of design.tiers) {
    const bandTops = tier.zoneIds
      .map((zoneId) => asRecord(facts.zones[zoneId]?.['levelBand']))
      .map((band) => (typeof band?.['max'] === 'number' ? band['max'] : null))
      .filter((max): max is number => max !== null);
    if (bandTops.length === 0) continue;
    const localSpecies = new Set<string>();
    for (const zoneId of tier.zoneIds) {
      for (const speciesId of localSpeciesForZone(zoneId, facts)) {
        localSpecies.add(speciesId);
      }
    }
    byTier.set(tier.id, {
      tier,
      minBandTop: Math.min(...bandTops),
      localSpecies,
    });
  }
  return byTier;
}

function collectTypeBoostItems(
  design: TrainerRostersDesignFile,
  families: ReadonlyMap<string, FamilyRecords>,
  issues: ValidationIssue[],
): Map<string, string> {
  const location = `${TRAINER_ROSTERS_DESIGN_FILE}.typeBoostItems`;
  const typeRecords = recordsOf(families, BASE_TABLE_FAMILY_IDS.types);
  const items = recordsOf(families, ITEM_FAMILY_ID);
  const economy = recordsOf(families, ITEM_ECONOMY_FAMILY_ID);
  const byType = new Map<string, string>();
  const usedItems = new Map<string, string>();
  design.typeBoostItems.forEach((entry, index) => {
    const entryLocation = `${location}[${index}]`;
    if (typeRecords[entry.typeId] === undefined) {
      issues.push(
        validationIssue(
          'TRAINER-TYPE-BOOST-UNKNOWN',
          `${entryLocation}.typeId`,
          `Type-boost mapping uses unknown type "${entry.typeId}".`,
          'an admitted type id',
          entry.typeId,
        ),
      );
    }
    if (byType.has(entry.typeId)) {
      issues.push(
        validationIssue(
          'TRAINER-TYPE-BOOST-DUPLICATE',
          `${entryLocation}.typeId`,
          `Type "${entry.typeId}" has more than one type-boost item.`,
          'one item per type',
          entry.typeId,
        ),
      );
    }
    const itemOwner = usedItems.get(entry.itemId);
    if (itemOwner !== undefined) {
      issues.push(
        validationIssue(
          'TRAINER-TYPE-BOOST-DUPLICATE',
          `${entryLocation}.itemId`,
          `Item "${entry.itemId}" boosts both "${itemOwner}" and "${entry.typeId}".`,
          'one type per boost item',
          entry.itemId,
        ),
      );
    }
    validateHeldItem(
      entry.itemId,
      `${entryLocation}.itemId`,
      items,
      economy,
      issues,
    );
    byType.set(entry.typeId, entry.itemId);
    usedItems.set(entry.itemId, entry.typeId);
  });
  for (const typeId of Object.keys(typeRecords)) {
    if (!byType.has(typeId)) {
      issues.push(
        validationIssue(
          'TRAINER-TYPE-BOOST-MISSING',
          location,
          `Type "${typeId}" has no type-boost held item.`,
          'one item per admitted type',
          typeId,
        ),
      );
    }
  }
  return byType;
}

interface TrainerContentCounts {
  readonly trainerClasses: number;
  readonly trainerRosters: number;
}

/**
 * Load and validate the ordinary-trainer content family. The classes and
 * rosters are ordinary content records: quest mini-boss references and the
 * runtime session resolve them through the generic pipeline.
 */
export function loadTrainersContent(
  contentDir: string,
  families: ReadonlyMap<string, FamilyRecords>,
  issues: ValidationIssue[],
): { readonly families: Map<string, FamilyRecords>; readonly counts: TrainerContentCounts } {
  const classDesign = readDesignFile(
    contentDir,
    TRAINER_CLASSES_DESIGN_FILE,
    trainerClassesDesignFileSchema,
    'TRAINER-SCHEMA',
    issues,
  );
  const rosterDesign = readDesignFile(
    contentDir,
    TRAINER_ROSTERS_DESIGN_FILE,
    trainerRostersDesignFileSchema,
    'TRAINER-SCHEMA',
    issues,
  );
  if (classDesign === null || rosterDesign === null) {
    return {
      families: new Map(),
      counts: { trainerClasses: 0, trainerRosters: 0 },
    };
  }

  const classRecords: Record<string, RawRecord> = {};
  const classById = new Map<string, TrainerClassRecord>();
  classDesign.records.forEach((record, index) => {
    if (classRecords[record.id] !== undefined) {
      issues.push(
        validationIssue(
          'TRAINER-CLASS-DUPLICATE',
          `${TRAINER_CLASSES_DESIGN_FILE}.records[${index}].id`,
          `Duplicate trainer class "${record.id}".`,
          'a unique trainer class id',
          record.id,
        ),
      );
      return;
    }
    classRecords[record.id] = record as unknown as RawRecord;
    classById.set(record.id, record);
  });

  const locality: LocalityFacts = {
    zones: recordsOf(families, ZONE_FAMILY_ID),
    wildEntries: recordsOf(families, WILD_ENTRY_FAMILY_ID),
    zoneAppearances: recordsOf(families, ZONE_APPEARANCE_FAMILY_ID),
    evolutions: recordsOf(families, EVOLUTION_FAMILY_ID),
    species: recordsOf(families, SPECIES_FAMILY_ID),
    forms: recordsOf(families, FORM_FAMILY_ID),
  };
  const items = recordsOf(families, ITEM_FAMILY_ID);
  const economy = recordsOf(families, ITEM_ECONOMY_FAMILY_ID);
  const tierFacts = collectTierFacts(rosterDesign, locality, issues);
  const typeBoostItems = collectTypeBoostItems(rosterDesign, families, issues);

  const rosterRecords: Record<string, RawRecord> = {};
  const claimedKeys = new Set<string>();
  rosterDesign.records.forEach((roster, index) => {
    const base = `${TRAINER_ROSTERS_DESIGN_FILE}.records.${roster.id}`;
    const expectedKey = trainerRosterKey(
      roster.classId,
      roster.tier,
      roster.variant,
    );
    if (rosterRecords[roster.id] !== undefined || claimedKeys.has(expectedKey)) {
      issues.push(
        validationIssue(
          'TRAINER-ROSTER-DUPLICATE',
          `${TRAINER_ROSTERS_DESIGN_FILE}.records[${index}].id`,
          `Duplicate trainer roster "${roster.id}".`,
          'a unique trainer roster record',
          roster.id,
        ),
      );
      return;
    }
    if (roster.id !== expectedKey) {
      issues.push(
        validationIssue(
          'TRAINER-ROSTER-KEY',
          `${TRAINER_ROSTERS_DESIGN_FILE}.records[${index}].id`,
          `Roster id "${roster.id}" must be "${expectedKey}" for class/tier/variant.`,
          expectedKey,
          roster.id,
        ),
      );
    }
    rosterRecords[roster.id] = roster as unknown as RawRecord;
    claimedKeys.add(expectedKey);
    validateRoster(roster, {
      base,
      classById,
      tierFacts,
      typeBoostItems,
      locality,
      items,
      economy,
      issues,
    });
  });

  for (const classId of classById.keys()) {
    for (const tier of ROSTER_TIERS) {
      for (const variant of ROSTER_VARIANTS) {
        if (claimedKeys.has(trainerRosterKey(classId, tier, variant))) continue;
        issues.push(
          validationIssue(
            'TRAINER-ROSTER-MISSING',
            `${TRAINER_ROSTERS_DESIGN_FILE}.records`,
            `Class "${classId}" is missing its ${tier} ${variant} roster.`,
            trainerRosterKey(classId, tier, variant),
            null,
          ),
        );
      }
    }
  }

  return {
    families: new Map([
      [
        TRAINER_CLASSES_FAMILY_ID,
        {
          schemaVersion: TRAINER_CLASS_SCHEMA_VERSION,
          records: classRecords,
        },
      ],
      [
        TRAINER_ROSTERS_FAMILY_ID,
        {
          schemaVersion: TRAINER_ROSTER_SCHEMA_VERSION,
          records: rosterRecords,
        },
      ],
    ]),
    counts: {
      trainerClasses: Object.keys(classRecords).length,
      trainerRosters: Object.keys(rosterRecords).length,
    },
  };
}

interface RosterValidationContext {
  readonly base: string;
  readonly classById: ReadonlyMap<string, TrainerClassRecord>;
  readonly tierFacts: ReadonlyMap<RosterTier, TierFacts>;
  readonly typeBoostItems: ReadonlyMap<string, string>;
  readonly locality: LocalityFacts;
  readonly items: Record<string, RawRecord>;
  readonly economy: Record<string, RawRecord>;
  readonly issues: ValidationIssue[];
}

function validateRoster(
  roster: TrainerRosterRecord,
  context: RosterValidationContext,
): void {
  const { base, classById, tierFacts, locality, issues } =
    context;
  if (!classById.has(roster.classId)) {
    issues.push(
      validationIssue(
        'TRAINER-CLASS-UNKNOWN',
        `${base}.classId`,
        `Roster "${roster.id}" refers to unknown trainer class "${roster.classId}".`,
        'an authored trainer class id',
        roster.classId,
      ),
    );
  }
  const expectedSize =
    roster.variant === 'base'
      ? TIER_BASE_SIZES[roster.tier]
      : TIER_REMATCH_SIZES[roster.tier];
  if (roster.rows.length !== expectedSize) {
    issues.push(
      validationIssue(
        'TRAINER-ROSTER-SIZE',
        `${base}.rows`,
        `Roster "${roster.id}" must have ${expectedSize} members, found ${roster.rows.length}.`,
        expectedSize,
        roster.rows.length,
      ),
    );
  }
  const tier = tierFacts.get(roster.tier);
  const tierTop = tier?.minBandTop ?? null;
  const minLevel =
    tierTop === null ? null : ordinaryTrainerLevel(tierTop, roster.variant);
  const seenSpecies = new Set<string>();
  const aceIsItemized =
    roster.variant === 'rematch' &&
    (roster.tier === 'T2' || roster.tier === 'T3' || roster.tier === 'T4');
  roster.rows.forEach((row, rowIndex) => {
    const location = `${base}.rows[${rowIndex}]`;
    const species = locality.species[row.speciesId];
    if (species === undefined) {
      issues.push(
        validationIssue(
          'TRAINER-SPECIES-UNKNOWN',
          `${location}.speciesId`,
          `Roster "${roster.id}" uses unknown species "${row.speciesId}".`,
          'an admitted species id',
          row.speciesId,
        ),
      );
      return;
    }
    if (seenSpecies.has(row.speciesId)) {
      issues.push(
        validationIssue(
          'TRAINER-SPECIES-DUPLICATE',
          `${location}.speciesId`,
          `Roster "${roster.id}" uses species "${row.speciesId}" more than once.`,
          'no repeated species within a roster',
          row.speciesId,
        ),
      );
    }
    seenSpecies.add(row.speciesId);
    const formKey = species['defaultFormKey'];
    if (
      typeof formKey !== 'string' ||
      formKey !== row.speciesId ||
      locality.forms[formKey] === undefined
    ) {
      issues.push(
        validationIssue(
          'TRAINER-SPECIES-FORM',
          `${location}.speciesId`,
          `Species "${row.speciesId}" has no default form for an ordinary-trainer roster.`,
          'a species with its default form',
          formKey ?? null,
        ),
      );
    }
    if (!isOrdinarySpecies(species)) {
      issues.push(
        validationIssue(
          'TRAINER-SPECIES-NON-ORDINARY',
          `${location}.speciesId`,
          `Species "${row.speciesId}" is not an ordinary species.`,
          'an ordinary species',
          row.speciesId,
        ),
      );
    }
    if (tier !== undefined && !tier.localSpecies.has(row.speciesId)) {
      issues.push(
        validationIssue(
          'TRAINER-SPECIES-NOT-LOCAL',
          `${location}.speciesId`,
          `Species "${row.speciesId}" is not local to tier ${roster.tier}.`,
          'a tier-local wild root or evolution',
          row.speciesId,
        ),
      );
    }
    if (
      minLevel !== null &&
      !legalAtLevel(locality, row.speciesId, minLevel)
    ) {
      issues.push(
        validationIssue(
          'TRAINER-SPECIES-ILLEGAL-LEVEL',
          `${location}.speciesId`,
          `Species "${row.speciesId}" cannot be obtained by level ${minLevel} for ${roster.tier} ${roster.variant}.`,
          `legal at level ${minLevel}`,
          row.speciesId,
        ),
      );
    }
    const isAce = rowIndex === roster.rows.length - 1;
    if (aceIsItemized && isAce) {
      if (row.heldItemId === undefined) {
        issues.push(
          validationIssue(
            'TRAINER-ITEM-RULE',
            `${location}.heldItemId`,
            `The ${roster.tier} rematch ace of "${roster.id}" must hold its type-boosting item.`,
            'one type-boosting item on the ace',
            null,
          ),
        );
      } else {
        validateAceItem({
          itemId: row.heldItemId,
          speciesId: row.speciesId,
          formKey: typeof formKey === 'string' ? formKey : row.speciesId,
          tier: roster.tier,
          location,
          ctx: context,
        });
      }
    } else if (row.heldItemId !== undefined) {
      issues.push(
        validationIssue(
          'TRAINER-ITEM-RULE',
          `${location}.heldItemId`,
          `Roster "${roster.id}" must be itemless on this member.`,
          'no held item',
          row.heldItemId,
        ),
      );
    }
  });
}

interface AceItemValidationInput {
  readonly itemId: string;
  readonly speciesId: string;
  readonly formKey: string;
  readonly tier: RosterTier;
  readonly location: string;
  readonly ctx: RosterValidationContext;
}

/**
 * Check that an item can be held in the overworld economy: it exists, is
 * holdable, and is obtainable. Returns false when the item id is unknown.
 */
function validateHeldItem(
  itemId: string,
  location: string,
  items: Record<string, RawRecord>,
  economy: Record<string, RawRecord>,
  issues: ValidationIssue[],
): boolean {
  const item = items[itemId];
  if (item === undefined) {
    issues.push(
      validationIssue(
        'TRAINER-ITEM-UNKNOWN',
        location,
        `Unknown held item "${itemId}".`,
        'an admitted item id',
        itemId,
      ),
    );
    return false;
  }
  if (item['holdable'] !== true) {
    issues.push(
      validationIssue(
        'TRAINER-ITEM-ILLEGAL',
        location,
        `Item "${itemId}" cannot be held.`,
        'a holdable item',
        itemId,
      ),
    );
  }
  const economyRow = economy[itemId];
  if (economyRow?.['obtainable'] !== true) {
    issues.push(
      validationIssue(
        'TRAINER-ITEM-ILLEGAL',
        location,
        `Item "${itemId}" is not obtainable.`,
        'an obtainable item',
        economyRow?.['obtainable'] ?? null,
      ),
    );
  }
  return true;
}

function validateAceItem(input: AceItemValidationInput): void {
  const { itemId, formKey, tier, location, ctx } = input;
  const { items, economy, issues } = ctx;
  if (
    !validateHeldItem(
      itemId,
      `${location}.heldItemId`,
      items,
      economy,
      issues,
    )
  ) {
    return;
  }
  const economyRow = economy[itemId];
  const shopTier = economyRow?.['shopTier'];
  if (typeof shopTier === 'string' && shopTier in TIER_RANK) {
    if (TIER_RANK[shopTier as RosterTier] > TIER_RANK[tier]) {
      issues.push(
        validationIssue(
          'TRAINER-ITEM-TIER',
          `${location}.heldItemId`,
          `Ace's item "${itemId}" is a ${shopTier} shop item, above the ${tier} roster's shops.`,
          `a T1-T${tier.slice(1)} item`,
          shopTier,
        ),
      );
    }
  }
  const form = ctx.locality.forms[formKey];
  const types = Array.isArray(form?.['types']) ? (form['types'] as unknown[]) : [];
  const primaryType = types[0];
  if (typeof primaryType !== 'string') return;
  const expected = ctx.typeBoostItems.get(primaryType);
  if (expected === undefined) return;
  if (itemId !== expected) {
    issues.push(
      validationIssue(
        'TRAINER-ITEM-TYPE',
        `${location}.heldItemId`,
        `Ace's item "${itemId}" is not the ${primaryType} type-boost item "${expected}".`,
        expected,
        itemId,
      ),
    );
  }
}
