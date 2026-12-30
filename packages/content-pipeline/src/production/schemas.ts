import { z } from 'zod';
import {
  acquisitionPlanSchema,
  abilityRecordSchema,
  assetIdSchema,
  battleRulesSchema,
  canonicalEvolutionGraphRecordSchema,
  evolutionOutcomeSchema,
  formDesignRuleSchema,
  formKeySchema,
  formRecordSchema,
  glasshouseExhibitRecordSchema,
  habitatRecordSchema,
  itemBallModifiersSchema,
  itemEconomyRecordSchema,
  itemIdSchema,
  itemRecordSchema,
  learnsetRecordSchema,
  moveRecordSchema,
  natureSchema,
  saveLimitRecordSchema,
  speciesIdSchema,
  speciesRecordSchema,
  sliceDesignSchema,
  starterPoolEntrySchema,
  starterSelectionConfigSchema,
  typeChartRowSchema,
  typeRecordSchema,
  wildEntryRecordSchema,
  zoneAppearanceRecordSchema,
  zoneIdSchema,
  zoneRecordSchema,
} from '@pokeworld/core';
import { upstreamDateSchema } from './upstream';

export const CANONICAL_SCHEMA_VERSION = 1;
export const DESIGN_SCHEMA_VERSION = 1;
export const CROSSWALK_SCHEMA_VERSION = 1;
export const REJECTION_REPORT_SCHEMA_VERSION = 1;

export const canonicalTypesFileSchema = z.object({
  schemaVersion: z.literal(CANONICAL_SCHEMA_VERSION),
  family: z.literal('types'),
  records: z.record(z.string().min(1), typeRecordSchema),
});

export const canonicalTypeChartFileSchema = z.object({
  schemaVersion: z.literal(CANONICAL_SCHEMA_VERSION),
  family: z.literal('type-chart'),
  records: z.record(z.string().min(1), typeChartRowSchema),
});

export const canonicalNaturesFileSchema = z.object({
  schemaVersion: z.literal(CANONICAL_SCHEMA_VERSION),
  family: z.literal('natures'),
  records: z.record(z.string().min(1), natureSchema),
});

export const canonicalMovesFileSchema = z.object({
  schemaVersion: z.literal(CANONICAL_SCHEMA_VERSION),
  family: z.literal('moves'),
  records: z.record(z.string().min(1), moveRecordSchema),
});

export const canonicalAbilitiesFileSchema = z.object({
  schemaVersion: z.literal(CANONICAL_SCHEMA_VERSION),
  family: z.literal('abilities'),
  records: z.record(z.string().min(1), abilityRecordSchema),
});

export const canonicalSpeciesFileSchema = z.object({
  schemaVersion: z.literal(CANONICAL_SCHEMA_VERSION),
  family: z.literal('species'),
  generation: z.number().int().min(1).max(9),
  records: z.record(z.string().min(1), speciesRecordSchema),
});

export const canonicalFormsFileSchema = z.object({
  schemaVersion: z.literal(CANONICAL_SCHEMA_VERSION),
  family: z.literal('forms'),
  generation: z.number().int().min(1).max(9),
  records: z.record(z.string().min(1), formRecordSchema),
});

export const canonicalLearnsetsFileSchema = z.object({
  schemaVersion: z.literal(CANONICAL_SCHEMA_VERSION),
  family: z.literal('learnsets'),
  generation: z.number().int().min(1).max(9),
  records: z.record(z.string().min(1), learnsetRecordSchema),
});

export const crosswalkEntrySchema = z
  .object({
    pokeapi: z.union([z.string().min(1), z.number().int()]).optional(),
    showdown: z.string().min(1).optional(),
  })
  .refine((entry) => entry.pokeapi !== undefined || entry.showdown !== undefined, {
    message: 'A crosswalk entry needs at least one upstream source id.',
  });

export const crosswalkTypesFileSchema = z.object({
  schemaVersion: z.literal(CROSSWALK_SCHEMA_VERSION),
  family: z.literal('types'),
  records: z.record(z.string().min(1), crosswalkEntrySchema),
});

export const crosswalkNaturesFileSchema = z.object({
  schemaVersion: z.literal(CROSSWALK_SCHEMA_VERSION),
  family: z.literal('natures'),
  records: z.record(z.string().min(1), crosswalkEntrySchema),
});

export const crosswalkMoveEntrySchema = z.object({
  pokeapi: z.object({
    id: z.number().int().positive(),
    identifier: z.string().min(1),
  }),
  showdown: z.object({
    key: z.string().min(1),
    num: z.number().int().positive(),
  }),
});

export const crosswalkMovesFileSchema = z.object({
  schemaVersion: z.literal(CROSSWALK_SCHEMA_VERSION),
  family: z.literal('moves'),
  records: z.record(z.string().min(1), crosswalkMoveEntrySchema),
});

export const crosswalkAbilityEntrySchema = z.object({
  pokeapi: z.object({
    id: z.number().int().positive(),
    identifier: z.string().min(1),
  }),
  showdown: z.object({
    key: z.string().min(1),
    num: z.number().int().positive(),
  }),
});

export const crosswalkAbilitiesFileSchema = z.object({
  schemaVersion: z.literal(CROSSWALK_SCHEMA_VERSION),
  family: z.literal('abilities'),
  records: z.record(z.string().min(1), crosswalkAbilityEntrySchema),
});

export const crosswalkPokeapiRecordSchema = z.object({
  id: z.number().int().positive(),
  identifier: z.string().min(1),
});

export const crosswalkShowdownRecordSchema = z.object({
  key: z.string().min(1),
  name: z.string().min(1),
});

export const crosswalkSpeciesEntrySchema = z.object({
  pokeapi: crosswalkPokeapiRecordSchema,
  showdown: crosswalkShowdownRecordSchema,
});

export const crosswalkSpeciesFileSchema = z.object({
  schemaVersion: z.literal(CROSSWALK_SCHEMA_VERSION),
  family: z.literal('species'),
  records: z.record(z.string().min(1), crosswalkSpeciesEntrySchema),
});

export const crosswalkFormsFileSchema = z.object({
  schemaVersion: z.literal(CROSSWALK_SCHEMA_VERSION),
  family: z.literal('forms'),
  records: z.record(
    z.string().min(1),
    z.object({
      pokeapi: crosswalkPokeapiRecordSchema.optional(),
      showdown: crosswalkShowdownRecordSchema,
    }),
  ),
});

export const crosswalkLearnsetEntrySchema = z.strictObject({
  showdown: z.string().min(1),
});

export const crosswalkLearnsetsFileSchema = z.object({
  schemaVersion: z.literal(CROSSWALK_SCHEMA_VERSION),
  family: z.literal('learnsets'),
  records: z.record(z.string().min(1), crosswalkLearnsetEntrySchema),
});

export const typeAllowlistEntrySchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
});

export const typeOutOfScopeEntrySchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  reason: z.string().regex(/^[A-Z][A-Z0-9-]*$/),
  detail: z.string().min(1).optional(),
});

export const typesDesignFileSchema = z.object({
  schemaVersion: z.literal(DESIGN_SCHEMA_VERSION),
  family: z.literal('types'),
  records: z.array(typeAllowlistEntrySchema).min(1),
  outOfScope: z.array(typeOutOfScopeEntrySchema).optional(),
});

export const MOVE_METHOD_FLAGS = ['E', 'L', 'M', 'R', 'S', 'T', 'V'] as const;

export const moveAllowlistEntrySchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  methods: z.array(z.enum(MOVE_METHOD_FLAGS)).min(1),
  tm: z.boolean(),
  machineOnly: z.boolean(),
  reminder: z.boolean(),
});

export const moveOutOfScopeEntrySchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  reason: z.string().regex(/^[A-Z][A-Z0-9-]*$/),
  detail: z.string().min(1).optional(),
});

export const movesDesignFileSchema = z.object({
  schemaVersion: z.literal(DESIGN_SCHEMA_VERSION),
  family: z.literal('moves'),
  records: z.array(moveAllowlistEntrySchema).min(1),
  outOfScope: z.array(moveOutOfScopeEntrySchema).optional(),
});

export const abilityAllowlistEntrySchema = z.strictObject({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  inertInSingles: z.literal(true).optional(),
});

export const abilityOutOfScopeEntrySchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  reason: z.string().regex(/^[A-Z][A-Z0-9-]*$/),
  detail: z.string().min(1).optional(),
});

export const abilitiesDesignFileSchema = z.object({
  schemaVersion: z.literal(DESIGN_SCHEMA_VERSION),
  family: z.literal('abilities'),
  records: z.array(abilityAllowlistEntrySchema).min(1),
  outOfScope: z.array(abilityOutOfScopeEntrySchema).optional(),
});

export const rosterEntrySchema = z.strictObject({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
});

export const rosterDesignFileSchema = z.object({
  schemaVersion: z.literal(DESIGN_SCHEMA_VERSION),
  family: z.literal('roster'),
  records: z.array(rosterEntrySchema).min(1),
});

export const formOutOfScopeEntrySchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  reason: z.string().regex(/^[A-Z][A-Z0-9-]*$/),
  detail: z.string().min(1).optional(),
});

export const formsDesignFileSchema = z.object({
  schemaVersion: z.literal(DESIGN_SCHEMA_VERSION),
  family: z.literal('forms'),
  records: z.array(formDesignRuleSchema).min(1),
  outOfScope: z.array(formOutOfScopeEntrySchema).optional(),
});

export const battleRulesDesignFileSchema = z.object({
  schemaVersion: z.literal(DESIGN_SCHEMA_VERSION),
  family: z.literal('battle-rules'),
  records: z.array(battleRulesSchema).min(1),
});

export const startersDesignFileSchema = z.object({
  schemaVersion: z.literal(DESIGN_SCHEMA_VERSION),
  family: z.literal('starters'),
  records: z.array(starterPoolEntrySchema).min(1),
  selection: starterSelectionConfigSchema,
});

/**
 * The checked-in M1 gate pin. The design starter selection may move on to the
 * full pool (`{ "kind": "all" }`) for M2, so the M1 gate reads the starter
 * configuration it was accepted with from this file instead.
 */
export const m1GateConfigFileSchema = z.strictObject({
  schemaVersion: z.literal(DESIGN_SCHEMA_VERSION),
  family: z.literal('m1-gate'),
  starterSelection: z.strictObject({
    kind: z.literal('subset'),
    speciesIds: z
      .array(speciesIdSchema)
      .min(1)
      .refine((ids) => new Set(ids).size === ids.length, {
        message: 'M1 gate pin species ids must be unique.',
      }),
  }),
});

export const sliceDesignFileSchema = sliceDesignSchema;

const uniqueIdList = <T extends z.ZodTypeAny>(schema: T, message: string) =>
  z
    .array(schema)
    .min(1)
    .refine((ids) => new Set(ids).size === ids.length, { message });

const uint32SeedSchema = z.number().int().min(0).max(0xffffffff);
const sha256DigestSchema = z.string().regex(/^sha256-[0-9a-f]{64}$/);

const assetCoverageScopeSchema = z.strictObject({
  zoneIds: uniqueIdList(zoneIdSchema, 'Asset coverage zone ids must be unique.'),
  formKeys: uniqueIdList(formKeySchema, 'Asset coverage form keys must be unique.'),
  followEvolutions: z.boolean(),
});

const acceptanceManifestPinSchema = z.strictObject({
  manifestVersion: z.literal(1),
  contentVersion: sha256DigestSchema,
  contentFormatVersion: z.number().int().positive(),
  saveSchemaVersion: z.number().int().positive(),
  seeds: z.strictObject({
    bootstrap: uint32SeedSchema,
    completion: uint32SeedSchema,
    uniqueness: uint32SeedSchema,
    'save-integrity': uint32SeedSchema,
  }),
  planHash: sha256DigestSchema,
  plan: acquisitionPlanSchema,
});

/**
 * The checked-in M2 gate pin. M3 changes the live content scope, the
 * M2-required asset scope, and the acceptance plan, so the M2 gate reads the
 * configuration it was accepted with from this file instead.
 */
export const m2GateConfigFileSchema = z.strictObject({
  schemaVersion: z.literal(DESIGN_SCHEMA_VERSION),
  family: z.literal('m2-gate'),
  contentScope: sliceDesignFileSchema,
  starterSelection: z.strictObject({
    kind: z.literal('all'),
  }),
  starterSpeciesIds: uniqueIdList(
    speciesIdSchema,
    'M2 gate pin starter species ids must be unique.',
  ),
  assetScope: z.strictObject({
    coverage: assetCoverageScopeSchema,
    requiredArtSlots: uniqueIdList(
      assetIdSchema,
      'M2 gate pin required art slots must be unique.',
    ),
    requiredAudioSlots: uniqueIdList(
      assetIdSchema,
      'M2 gate pin required audio slots must be unique.',
    ),
  }),
  acceptance: acceptanceManifestPinSchema,
});

const m3FamilyCountSchema = z.number().int().positive();
const m3FamilyCountsSchema = z.strictObject({
  zones: m3FamilyCountSchema,
  'wild-entries': m3FamilyCountSchema,
  'zone-appearances': m3FamilyCountSchema,
  'glasshouse-exhibits': m3FamilyCountSchema,
  'field-tasks': m3FamilyCountSchema,
  gyms: m3FamilyCountSchema,
  'trainer-classes': m3FamilyCountSchema,
  'trainer-rosters': m3FamilyCountSchema,
  'rival-battles': m3FamilyCountSchema,
  league: m3FamilyCountSchema,
});

/**
 * The checked-in M3 corpus expectations. These are the accepted content
 * quantities, kept as design data so the gate derives counts from content and
 * the accepted design rather than from rules, scenes, or UI.
 */
export const m3GateConfigFileSchema = z.strictObject({
  schemaVersion: z.literal(DESIGN_SCHEMA_VERSION),
  family: z.literal('m3-gate'),
  familyCounts: m3FamilyCountsSchema,
  world: z.strictObject({
    subAreas: z.number().int().positive(),
    lairs: z.number().int().positive(),
    seamZoneId: zoneIdSchema,
    seamLayers: z.number().int().positive(),
    waypoints: z.number().int().positive(),
  }),
  quests: z
    .strictObject({
      legendaryMythical: z.number().int().positive(),
      side: z.number().int().positive(),
      maxSide: z.number().int().positive(),
      standardPerZone: z.number().int().nonnegative(),
      main: z.number().int().positive(),
      mainBeats: z.number().int().positive(),
      miniBosses: z.number().int().nonnegative(),
    })
    .refine((quests) => quests.maxSide >= quests.side, {
      message: 'The M3 side-quest ceiling cannot be below the required count.',
    }),
  cast: z.strictObject({
    supporting: z.number().int().positive(),
    supportingStates: z.number().int().positive(),
    battle: z.number().int().positive(),
  }),
  trainers: z.strictObject({
    rosterRows: z.number().int().positive(),
  }),
  assets: z.strictObject({
    documentedFallbackIds: z.array(assetIdSchema),
  }),
});

export const limitsDesignFileSchema = z.object({
  schemaVersion: z.literal(DESIGN_SCHEMA_VERSION),
  family: z.literal('limits'),
  records: z.array(saveLimitRecordSchema).min(1),
});


export const canonicalEvolutionFactRecordSchema = z.strictObject({
  id: z.string().regex(/^pe-[0-9]+$/),
  sourceFormKey: speciesIdSchema,
  targetFormKey: speciesIdSchema,
  trigger: z.string().regex(/^[a-z][a-z0-9-]*$/),
  raw: z.record(z.string(), z.string()),
});

export const canonicalEvolutionFactsFileSchema = z.object({
  schemaVersion: z.literal(CANONICAL_SCHEMA_VERSION),
  family: z.literal('evolutions'),
  records: z.record(z.string().min(1), canonicalEvolutionFactRecordSchema),
});

export const canonicalEvolutionGraphFileSchema = z.object({
  schemaVersion: z.literal(CANONICAL_SCHEMA_VERSION),
  family: z.literal('evolution-graph'),
  records: z.record(z.string().min(1), canonicalEvolutionGraphRecordSchema),
});

export const evolutionsDesignFileSchema = z.object({
  schemaVersion: z.literal(DESIGN_SCHEMA_VERSION),
  family: z.literal('evolutions'),
  records: z.array(evolutionOutcomeSchema).min(1),
});

export const canonicalItemsFileSchema = z.object({
  schemaVersion: z.literal(CANONICAL_SCHEMA_VERSION),
  family: z.literal('items'),
  records: z.record(z.string().min(1), itemRecordSchema),
});

export const crosswalkItemEntrySchema = z.strictObject({
  pokeapi: z
    .strictObject({
      id: z.number().int().positive(),
      identifier: z.string().min(1),
    })
    .optional(),
  showdown: z
    .strictObject({
      key: z.string().min(1),
    })
    .optional(),
});

export const crosswalkItemsFileSchema = z.object({
  schemaVersion: z.literal(CROSSWALK_SCHEMA_VERSION),
  family: z.literal('items'),
  records: z.record(z.string().min(1), crosswalkItemEntrySchema),
});

export const ITEM_ROLE_IDS = [
  'ability',
  'ball',
  'battle_use',
  'evolution',
  'form_change',
  'held',
  'medicine',
  'nature',
  'tm',
] as const;

export const ITEM_GROUP_IDS = [
  'ability',
  'ball',
  'battle_use',
  'evolution',
  'form_change',
  'held',
  'medicine',
  'nature',
  'tm',
] as const;

export const itemDesignEntrySchema = z.strictObject({
  id: itemIdSchema,
  roles: z.array(z.enum(ITEM_ROLE_IDS)).min(1),
  group: z.enum(ITEM_GROUP_IDS),
  holdable: z.boolean(),
  consumable: z.boolean(),
  /**
   * True when the item can be used from the Battle Bag. The runtime use-item
   * rules are code-owned handlers keyed by the item id; this marker makes
   * slice coverage include those handlers without changing the item's held
   * behavior.
   */
  battleUse: z.literal(true).optional(),
  name: z.string().min(1).optional(),
  ball: itemBallModifiersSchema.optional(),
});

export const itemsDesignFileSchema = z.object({
  schemaVersion: z.literal(DESIGN_SCHEMA_VERSION),
  family: z.literal('items'),
  records: z.array(itemDesignEntrySchema).min(1),
  outOfScope: z.array(typeOutOfScopeEntrySchema).optional(),
});

export const itemEconomyDesignFileSchema = z.object({
  schemaVersion: z.literal(DESIGN_SCHEMA_VERSION),
  family: z.literal('item-economy'),
  records: z.array(itemEconomyRecordSchema).min(1),
});

export const habitatsDesignFileSchema = z.object({
  schemaVersion: z.literal(DESIGN_SCHEMA_VERSION),
  family: z.literal('habitats'),
  records: z.array(habitatRecordSchema).min(1),
});

export const wildEntriesDesignFileSchema = z.object({
  schemaVersion: z.literal(DESIGN_SCHEMA_VERSION),
  family: z.literal('wild-entries'),
  records: z.array(wildEntryRecordSchema).min(1),
});

export const zoneDesignFileSchema = z.object({
  schemaVersion: z.literal(DESIGN_SCHEMA_VERSION),
  family: z.literal('zones'),
  records: z.array(zoneRecordSchema).length(1),
  appearances: z.array(zoneAppearanceRecordSchema),
});

export const glasshouseDesignFileSchema = z.object({
  schemaVersion: z.literal(DESIGN_SCHEMA_VERSION),
  family: z.literal('glasshouse-exhibits'),
  records: z.array(glasshouseExhibitRecordSchema),
});

export const zoneAppearanceCrosswalkRecordSchema = z.strictObject({
  appearanceId: z.string().regex(/^[a-z][a-z0-9-]*$/),
  researchAppearanceId: z.string().min(1),
});

export const zoneAppearanceCrosswalkFileSchema = z.object({
  schemaVersion: z.literal(DESIGN_SCHEMA_VERSION),
  family: z.literal('zone-appearance-crosswalk'),
  records: z.array(zoneAppearanceCrosswalkRecordSchema),
});

export const rejectionRecordSchema = z.object({
  family: z.string().regex(/^[a-z][a-z0-9-]*$/),
  source: z.string().regex(/^[a-z][a-z0-9-]*$/),
  id: z.string().min(1),
  reason: z.string().regex(/^[A-Z][A-Z0-9-]*$/),
  detail: z.string().min(1),
});

export const rejectionReportSchema = z.object({
  schemaVersion: z.literal(REJECTION_REPORT_SCHEMA_VERSION),
  family: z.literal('rejection-report'),
  counts: z.object({
    total: z.number().int().nonnegative(),
    byFamily: z.record(z.string().min(1), z.number().int().nonnegative()),
    bySource: z.record(z.string().min(1), z.number().int().nonnegative()),
    byReason: z.record(z.string().min(1), z.number().int().nonnegative()),
  }),
  records: z.array(rejectionRecordSchema),
});

export const overrideSourceSchema = z.object({
  name: z.string().min(1),
  url: z.string().min(1).optional(),
  retrievedAt: upstreamDateSchema,
});

const overrideBase = {
  entity: z.string().min(1),
  path: z.string(),
  source: overrideSourceSchema,
  reason: z.string().min(1),
};

export const overrideSchema = z.discriminatedUnion('operation', [
  z.object({ ...overrideBase, operation: z.literal('set'), value: z.unknown() }),
  z.object({ ...overrideBase, operation: z.literal('remove') }),
]);

export const overridesFileSchema = z.object({
  schemaVersion: z.literal(CANONICAL_SCHEMA_VERSION),
  family: z.string().min(1),
  overrides: z.array(overrideSchema),
});

export type RejectionRecord = z.infer<typeof rejectionRecordSchema>;
export type RejectionReport = z.infer<typeof rejectionReportSchema>;
export type TypesDesignFile = z.infer<typeof typesDesignFileSchema>;
export type ItemDesignEntry = z.infer<typeof itemDesignEntrySchema>;
export type ItemsDesignFile = z.infer<typeof itemsDesignFileSchema>;
export type ItemEconomyDesignFile = z.infer<typeof itemEconomyDesignFileSchema>;
export type HabitatsDesignFile = z.infer<typeof habitatsDesignFileSchema>;
export type WildEntriesDesignFile = z.infer<typeof wildEntriesDesignFileSchema>;
export type ZoneDesignFile = z.infer<typeof zoneDesignFileSchema>;
export type GlasshouseDesignFile = z.infer<typeof glasshouseDesignFileSchema>;
export type ZoneAppearanceCrosswalkFile = z.infer<
  typeof zoneAppearanceCrosswalkFileSchema
>;
export type MovesDesignFile = z.infer<typeof movesDesignFileSchema>;
export type AbilitiesDesignFile = z.infer<typeof abilitiesDesignFileSchema>;
export type RosterDesignFile = z.infer<typeof rosterDesignFileSchema>;
export type FormsDesignFile = z.infer<typeof formsDesignFileSchema>;
export type BattleRulesDesignFile = z.infer<typeof battleRulesDesignFileSchema>;
export type StartersDesignFile = z.infer<typeof startersDesignFileSchema>;
export type M1GateConfigFile = z.infer<typeof m1GateConfigFileSchema>;
export type M2GateConfigFile = z.infer<typeof m2GateConfigFileSchema>;
export type M3GateConfigFile = z.infer<typeof m3GateConfigFileSchema>;
export type SliceDesignFile = z.infer<typeof sliceDesignFileSchema>;
export type LimitsDesignFile = z.infer<typeof limitsDesignFileSchema>;
export type EvolutionsDesignFile = z.infer<typeof evolutionsDesignFileSchema>;
export type CanonicalEvolutionFactsFile = z.infer<typeof canonicalEvolutionFactsFileSchema>;
export type Override = z.infer<typeof overrideSchema>;
export type OverridesFile = z.infer<typeof overridesFileSchema>;
