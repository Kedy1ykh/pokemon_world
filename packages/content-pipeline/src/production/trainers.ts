import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  BASE_TABLE_FAMILY_IDS,
  EVOLUTION_FAMILY_ID,
  FORM_FAMILY_ID,
  ITEM_ECONOMY_FAMILY_ID,
  ITEM_FAMILY_ID,
  MAPS_FAMILY_ID,
  QUEST_FAMILY_IDS,
  itemIdSchema,
  ordinaryTrainerLevel,
  ordinaryTrainerFlags,
  ROSTER_TIERS,
  ROSTER_VARIANTS,
  SPECIES_FAMILY_ID,
  TRAINER_CLASSES_FAMILY_ID,
  TRAINER_CLASS_SCHEMA_VERSION,
  TRAINER_PLACEMENTS_FAMILY_ID,
  TRAINER_PLACEMENT_SCHEMA_VERSION,
  TRAINER_ROSTERS_FAMILY_ID,
  TRAINER_ROSTER_SCHEMA_VERSION,
  WILD_ENTRY_FAMILY_ID,
  ZONE_APPEARANCE_FAMILY_ID,
  ZONE_FAMILY_ID,
  trainerClassSpriteId,
  trainerClassRecordSchema,
  trainerPlacementRecordSchema,
  trainerRosterKey,
  trainerRosterRecordSchema,
  typeIdSchema,
  validationIssue,
  zoneIdSchema,
  type Interaction,
  type RosterTier,
  type TrainerClassRecord,
  type TrainerPlacementRecord,
  type TrainerRosterRecord,
  type ValidationIssue,
} from '@pokeworld/core';
import {
  asRecord,
  recordsOf,
  type FamilyRecords,
  type RawRecord,
} from './familyRecords';
import { isOrdinarySpecies, legalAtLevel } from './rosterLegality';
import { targetMatchesSite } from './gyms';

const TRAINER_CLASSES_DESIGN_FILE = 'design/trainer-classes.json';
const TRAINER_ROSTERS_DESIGN_FILE = 'design/trainer-rosters.json';
const TRAINER_PLACEMENTS_DESIGN_FILE = 'design/trainer-placements.json';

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

/**
 * The accepted Kingambit evolution requires defeating three Bisharp in one
 * battle. The T4 Duelist roster is the authored production opponent: its
 * Deepreach placement fields level-62/64 Bisharp, where the species is
 * obtainable. This is the only trainer roster that may repeat a species and
 * field Bisharp outside the tier's wild-root locality.
 */
const KINGAMBIT_OPPONENT_CLASS_ID = 'duelist';
const KINGAMBIT_OPPONENT_TIER: RosterTier = 'T4';
const KINGAMBIT_OPPONENT_SPECIES_ID = 'bisharp';
const KINGAMBIT_OPPONENT_COUNT = 3;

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

const trainerPlacementsDesignFileSchema = z.strictObject({
  family: z.literal(TRAINER_PLACEMENTS_FAMILY_ID),
  schemaVersion: z.literal(TRAINER_PLACEMENT_SCHEMA_VERSION),
  records: z.array(trainerPlacementRecordSchema),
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
  readonly trainerPlacements: number;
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
): {
  readonly families: Map<string, FamilyRecords>;
  readonly counts: TrainerContentCounts;
  readonly zoneTiers: ReadonlyMap<string, RosterTier>;
} {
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
      counts: { trainerClasses: 0, trainerRosters: 0, trainerPlacements: 0 },
      zoneTiers: new Map(),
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
  const zoneTiers = new Map<string, RosterTier>();
  for (const tier of rosterDesign.tiers) {
    for (const zoneId of tier.zoneIds) {
      if (!zoneTiers.has(zoneId)) zoneTiers.set(zoneId, tier.id);
    }
  }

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

  const placementDesign = readDesignFile(
    contentDir,
    TRAINER_PLACEMENTS_DESIGN_FILE,
    trainerPlacementsDesignFileSchema,
    'TRAINER-SCHEMA',
    issues,
  );
  const placementRecords: Record<string, RawRecord> = {};
  placementDesign?.records.forEach((record, index) => {
    if (placementRecords[record.id] !== undefined) {
      issues.push(
        validationIssue(
          'TRAINER-PLACEMENT-DUPLICATE',
          `${TRAINER_PLACEMENTS_DESIGN_FILE}.records[${index}].id`,
          `Duplicate trainer placement "${record.id}".`,
          'a unique trainer placement id',
          record.id,
        ),
      );
      return;
    }
    placementRecords[record.id] = record as unknown as RawRecord;
  });

  const familyEntries: Array<[string, FamilyRecords]> = [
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
  ];
  if (placementDesign !== null) {
    familyEntries.push([
      TRAINER_PLACEMENTS_FAMILY_ID,
      {
        schemaVersion: TRAINER_PLACEMENT_SCHEMA_VERSION,
        records: placementRecords,
      },
    ]);
  }
  return {
    families: new Map(familyEntries),
    counts: {
      trainerClasses: Object.keys(classRecords).length,
      trainerRosters: Object.keys(rosterRecords).length,
      trainerPlacements: Object.keys(placementRecords).length,
    },
    zoneTiers,
  };
}

/**
 * Validate placed ordinary trainers against the maps, quest flags, and battle
 * domain. Placements are optional content: a content tree with no placements
 * validates exactly as before. A placement must bind one visible map NPC, one
 * unconditioned `world.trainer` interaction, its class's shared sprite, its
 * zone's ordinary-trainer tier, and both rest-refreshed rematch flags.
 */
export function validateTrainerPlacements(
  families: ReadonlyMap<string, FamilyRecords>,
  zoneTiers: ReadonlyMap<string, RosterTier>,
  issues: ValidationIssue[],
): void {
  const placements = recordsOf(families, TRAINER_PLACEMENTS_FAMILY_ID);
  const placementIds = Object.keys(placements).sort();
  if (placementIds.length === 0) return;

  const classes = recordsOf(families, TRAINER_CLASSES_FAMILY_ID);
  const rosters = recordsOf(families, TRAINER_ROSTERS_FAMILY_ID);
  const maps = recordsOf(families, MAPS_FAMILY_ID);
  const interactions = recordsOf(families, QUEST_FAMILY_IDS.interactions);
  const flags = recordsOf(families, QUEST_FAMILY_IDS.flags);

  const mapByLocation = new Map<string, RawRecord>();
  for (const map of Object.values(maps)) {
    if (
      typeof map['zoneId'] !== 'string' ||
      typeof map['subAreaId'] !== 'string'
    ) {
      continue;
    }
    mapByLocation.set(`${map['zoneId']}/${map['subAreaId']}`, map);
  }
  for (const id of placementIds) {
    const placement = placements[id] as unknown as TrainerPlacementRecord;
    const base = `${TRAINER_PLACEMENTS_DESIGN_FILE}.records.${id}`;

    if (classes[placement.trainerClassId] === undefined) {
      issues.push(
        validationIssue(
          'TRAINER-PLACEMENT-CLASS',
          `${base}.trainerClassId`,
          `Placement "${id}" refers to unknown trainer class "${placement.trainerClassId}".`,
          'an authored trainer class id',
          placement.trainerClassId,
        ),
      );
    }
    for (const variant of ROSTER_VARIANTS) {
      const rosterKey = trainerRosterKey(
        placement.trainerClassId,
        placement.tier,
        variant,
      );
      if (rosters[rosterKey] === undefined) {
        issues.push(
          validationIssue(
            'TRAINER-PLACEMENT-ROSTER',
            `${base}.tier`,
            `Placement "${id}" needs the ${rosterKey} roster.`,
            rosterKey,
            null,
          ),
        );
      }
    }

    const zoneTier = zoneTiers.get(placement.zoneId);
    if (zoneTier === undefined) {
      issues.push(
        validationIssue(
          'TRAINER-PLACEMENT-TIER',
          `${base}.zoneId`,
          `Placement "${id}" is in a zone with no ordinary-trainer tier.`,
          'a zone assigned to an ordinary-trainer tier',
          placement.zoneId,
        ),
      );
    } else if (zoneTier !== placement.tier) {
      issues.push(
        validationIssue(
          'TRAINER-PLACEMENT-TIER',
          `${base}.tier`,
          `Placement "${id}" must use its zone's ordinary-trainer tier.`,
          zoneTier,
          placement.tier,
        ),
      );
    }

    const map = mapByLocation.get(
      `${placement.zoneId}/${placement.subAreaId}`,
    );
    const objects = Array.isArray(map?.['objects'])
      ? (map['objects'] as RawRecord[])
      : [];
    const site = {
      zoneId: placement.zoneId,
      subAreaId: placement.subAreaId,
    };
    const npc = objects.find(
      (object) =>
        object['kind'] === 'npc' && object['id'] === placement.objectId,
    );
    if (npc === undefined) {
      issues.push(
        validationIssue(
          'TRAINER-PLACEMENT-SITE',
          `${base}.objectId`,
          `Placement "${id}" needs one authored NPC "${placement.objectId}" in ${placement.zoneId}/${placement.subAreaId}.`,
          'an authored NPC in the placement site',
          placement.objectId,
        ),
      );
    } else if (
      npc['assetId'] !== trainerClassSpriteId(placement.trainerClassId)
    ) {
      issues.push(
        validationIssue(
          'TRAINER-PLACEMENT-ASSET',
          `${base}.trainerClassId`,
          `Placed trainer "${id}" must use the shared sprite of class "${placement.trainerClassId}".`,
          trainerClassSpriteId(placement.trainerClassId),
          npc['assetId'] ?? null,
        ),
      );
    }

    const bindings = Object.values(interactions).filter((raw) => {
      const interaction = raw as unknown as Interaction;
      return (
        interaction.handlerId === 'world.trainer' &&
        interaction.event === 'interact' &&
        targetMatchesSite(
          interaction,
          site.zoneId,
          site.subAreaId,
          placement.objectId,
        )
      );
    });
    if (bindings.length !== 1) {
      issues.push(
        validationIssue(
          'TRAINER-PLACEMENT-INTERACTION',
          `${base}.objectId`,
          `Placement "${id}" needs exactly one world.trainer interaction at its NPC, found ${bindings.length}.`,
          1,
          bindings.length,
        ),
      );
    } else {
      const binding = bindings[0]!;
      if (binding['condition'] !== undefined) {
        issues.push(
          validationIssue(
            'TRAINER-PLACEMENT-INTERACTION',
            `${base}.objectId`,
            `Ordinary trainer "${id}" is optional and always available, so its interaction must be unconditioned.`,
            'no condition',
            binding['condition'],
          ),
        );
      }
      if (npc !== undefined && npc['interactionId'] !== binding['id']) {
        issues.push(
          validationIssue(
            'TRAINER-PLACEMENT-INTERACTION',
            `${base}.objectId`,
            `NPC "${placement.objectId}" must trigger placement "${id}" through interaction "${String(binding['id'])}".`,
            binding['id'],
            npc['interactionId'] ?? null,
          ),
        );
      }
    }

    const flagIds = ordinaryTrainerFlags(id);
    const defeated = flags[flagIds.defeated];
    if (defeated === undefined) {
      issues.push(
        validationIssue(
          'TRAINER-PLACEMENT-FLAG',
          `${base}.id`,
          `Placement "${id}" needs its persistent defeat flag "${flagIds.defeated}".`,
          flagIds.defeated,
          null,
        ),
      );
    } else {
      if (defeated['owner'] !== 'world') {
        issues.push(
          validationIssue(
            'TRAINER-PLACEMENT-FLAG',
            `${base}.id`,
            `Placement "${id}" defeat flag must be owned by the world.`,
            'world',
            defeated['owner'],
          ),
        );
      }
      if (defeated['refreshOnRest'] === true) {
        issues.push(
          validationIssue(
            'TRAINER-PLACEMENT-FLAG',
            `${base}.id`,
            `Placement "${id}" defeat flag must persist across rests.`,
            false,
            true,
          ),
        );
      }
    }
    const rematch = flags[flagIds.rematch];
    if (rematch === undefined) {
      issues.push(
        validationIssue(
          'TRAINER-PLACEMENT-FLAG',
          `${base}.id`,
          `Placement "${id}" needs its rest-refreshed rematch flag "${flagIds.rematch}".`,
          flagIds.rematch,
          null,
        ),
      );
    } else {
      if (rematch['owner'] !== 'world') {
        issues.push(
          validationIssue(
            'TRAINER-PLACEMENT-FLAG',
            `${base}.id`,
            `Placement "${id}" rematch flag must be owned by the world.`,
            'world',
            rematch['owner'],
          ),
        );
      }
      if (rematch['refreshOnRest'] !== true) {
        issues.push(
          validationIssue(
            'TRAINER-PLACEMENT-FLAG',
            `${base}.id`,
            `Placement "${id}" rematch flag must refresh on rest.`,
            true,
            rematch['refreshOnRest'] ?? false,
          ),
        );
      }
    }
  }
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
  const kingambitOpponent =
    roster.classId === KINGAMBIT_OPPONENT_CLASS_ID &&
    roster.tier === KINGAMBIT_OPPONENT_TIER;
  const bisharpCount = roster.rows.filter(
    (row) => row.speciesId === KINGAMBIT_OPPONENT_SPECIES_ID,
  ).length;
  const isKingambitBisharp = (speciesId: string): boolean =>
    kingambitOpponent &&
    speciesId === KINGAMBIT_OPPONENT_SPECIES_ID &&
    bisharpCount === KINGAMBIT_OPPONENT_COUNT;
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
    if (seenSpecies.has(row.speciesId) && !isKingambitBisharp(row.speciesId)) {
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
    if (
      tier !== undefined &&
      !tier.localSpecies.has(row.speciesId) &&
      !isKingambitBisharp(row.speciesId)
    ) {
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
      !legalAtLevel(locality.evolutions, row.speciesId, minLevel) &&
      !isKingambitBisharp(row.speciesId)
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
