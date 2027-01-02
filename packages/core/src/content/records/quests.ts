import { z } from 'zod';
import { speciesIdSchema as canonicalSpeciesIdSchema } from './species';
import { weatherStateIdSchema } from './encounters';
import { badgeIdSchema } from '../../save/sections/progress';

/**
 * Quest and dialogue content family.
 *
 * Zod is the single source of truth for the authored JSON shapes. The schemas
 * keep the condition, effect, reward, and statement vocabularies closed:
 * anything outside the accepted union fails parsing rather than being ignored.
 */

export const QUEST_FAMILY_IDS = {
  quests: 'quests',
  cast: 'cast',
  flags: 'flags',
  dialogue: 'dialogue',
  discoveries: 'discoveries',
  interactions: 'interactions',
} as const;

export const QUEST_SCHEMA_VERSION = 1 as const;

const kebabSegment = '[a-z0-9][a-z0-9-]*';
const scopedPattern = new RegExp(`^${kebabSegment}(?:\\.${kebabSegment})*$`);
const kebabPattern = new RegExp(`^${kebabSegment}$`);

export const questIdSchema = z
  .string()
  .regex(/^(main|side|legendary|mythical)\.[a-z][a-z0-9-]*$/, 'expected a namespaced quest id');
export const beatIdSchema = z.string().regex(kebabPattern, 'expected a kebab-case beat id');
export const objectiveIdSchema = z
  .string()
  .regex(kebabPattern, 'expected a kebab-case objective id');
export const leadIdSchema = z.string().regex(kebabPattern, 'expected a kebab-case lead id');
export const castIdSchema = z.string().regex(kebabPattern, 'expected a kebab-case cast id');
export const scriptIdSchema = z.string().regex(kebabPattern, 'expected a kebab-case script id');
export const discoveryIdSchema = z
  .string()
  .regex(kebabPattern, 'expected a kebab-case discovery id');
export const interactionIdSchema = z
  .string()
  .regex(kebabPattern, 'expected a kebab-case interaction id');
export const objectIdSchema = z.string().regex(kebabPattern, 'expected a kebab-case object id');
export const zoneIdSchema = z.string().regex(kebabPattern, 'expected a kebab-case zone id');
export const subAreaIdSchema = z.string().regex(kebabPattern, 'expected a kebab-case sub-area id');
export const lairIdSchema = z.string().regex(kebabPattern, 'expected a kebab-case lair id');
export const waypointIdSchema = z.string().regex(kebabPattern, 'expected a kebab-case waypoint id');
export const speciesIdSchema = canonicalSpeciesIdSchema;
export const formKeySchema = z.string().regex(kebabPattern, 'expected a kebab-case form key');
export const itemIdSchema = z.string().regex(kebabPattern, 'expected a kebab-case item id');
export const moveIdSchema = z.string().regex(kebabPattern, 'expected a kebab-case move id');
export const abilityIdSchema = z.string().regex(kebabPattern, 'expected a kebab-case ability id');
export const trainerClassIdSchema = z
  .string()
  .regex(kebabPattern, 'expected a kebab-case trainer class id');
/**
 * Weather ids are the authored zone weather-state ids (`clear`, `ashfall`,
 * `cloud_sea`, ...), so they use the encounter weather-state grammar rather
 * than the kebab-case id grammar.
 */
export const weatherIdSchema = weatherStateIdSchema;
export const poiIdSchema = z.string().regex(kebabPattern, 'expected a kebab-case poi id');
export const flagIdSchema = z
  .string()
  .regex(
    new RegExp(`${kebabSegment}(?:\\.${kebabSegment})+`),
    'expected a flag id with an owner namespace',
  );
export const handlerIdSchema = z
  .string()
  .regex(scopedPattern, 'expected a handler id');
export const signatureIdSchema = z
  .string()
  .regex(scopedPattern, 'expected a signature id');
export const groupIdSchema = z.string().regex(kebabPattern, 'expected a kebab-case group id');
export const variantIdSchema = z.string().regex(kebabPattern, 'expected a kebab-case variant id');
export const rosterRefSchema = z.string().min(1);

export const FIELD_ABILITY_IDS = ['bike-dash', 'climb', 'swim-dive', 'glide'] as const;
export const fieldAbilityIdSchema = z.enum(FIELD_ABILITY_IDS);
export type FieldAbilityId = z.infer<typeof fieldAbilityIdSchema>;

export const COMPLETION_MARK_IDS = ['renewed-bargain', 'champion', 'pokedex-complete'] as const;
export const completionMarkIdSchema = z.enum(COMPLETION_MARK_IDS);
export type CompletionMarkId = z.infer<typeof completionMarkIdSchema>;

export const TIME_PHASES = ['dawn', 'day', 'dusk', 'night'] as const;
export const timePhaseSchema = z.enum(TIME_PHASES);
export type TimePhase = z.infer<typeof timePhaseSchema>;

export const QUEST_KINDS = ['main', 'side', 'legendary-mythical'] as const;
export type QuestKind = (typeof QUEST_KINDS)[number];

export const SIDE_QUEST_SHAPES = ['request', 'mystery', 'site-trial'] as const;
export type SideQuestShape = (typeof SIDE_QUEST_SHAPES)[number];

export const BEAT_ROLES = ['lead', 'trial', 'confrontation', 'chapter', 'epilogue'] as const;
export type BeatRole = (typeof BEAT_ROLES)[number];

export const LEAD_KINDS = ['social', 'environmental'] as const;
export type LeadKind = (typeof LEAD_KINDS)[number];

export const ACQUISITION_METHODS = ['capture', 'gift', 'choice', 'evolution'] as const;
export type AcquisitionMethod = (typeof ACQUISITION_METHODS)[number];

export const SEAM_LAYERS = ['warp', 'rift', 'inverse'] as const;
export type SeamLayer = (typeof SEAM_LAYERS)[number];

export const ROSTER_TIERS = ['T1', 'T2', 'T3', 'T4'] as const;
export type RosterTier = (typeof ROSTER_TIERS)[number];
export const ROSTER_VARIANTS = ['base', 'rematch'] as const;
export type RosterVariant = (typeof ROSTER_VARIANTS)[number];

export const CAST_KINDS = ['supporting', 'battle', 'core', 'one-off'] as const;
export type CastKind = (typeof CAST_KINDS)[number];

export const SUPPORTING_CAST_ROLES = ['zone-local', 'site-resident', 'arc-role'] as const;
export type SupportingCastRole = (typeof SUPPORTING_CAST_ROLES)[number];

export const subAreaRefSchema = z.strictObject({
  zoneId: zoneIdSchema,
  subAreaId: subAreaIdSchema,
});
export type SubAreaRef = z.infer<typeof subAreaRefSchema>;

export const journalSchema = z.strictObject({
  lead: z.string().min(1),
});
export type QuestJournal = z.infer<typeof journalSchema>;

export type Condition =
  | { all: Condition[] }
  | { any: Condition[] }
  | { not: Condition }
  | { flag: string }
  | { questStatus: string; status?: 'active' | 'complete'; beatId?: string }
  | { itemAtLeast: { itemId: string; count: number } }
  | { moneyAtLeast: number }
  | { dex: { speciesId: string; state: 'seen' | 'caught' } }
  | { variantFlag: { speciesId: string; formKey: string } }
  | { uniqueSlot: { speciesId: string; state: 'acquired' | 'unacquired' } }
  | { owned: { speciesId: string; formKey?: string } }
  | { fieldAbility: FieldAbilityId }
  | { badgeAtLeast: number }
  | { badge: string }
  | { completionMark: CompletionMarkId }
  | { zone: string }
  | { subArea: SubAreaRef }
  | { timePhase: TimePhase }
  | { weather: string }
  | { countAtLeast: { flags?: string[]; objectives?: string[]; n: number } };

export const CONDITION_KINDS = [
  'all',
  'any',
  'not',
  'flag',
  'questStatus',
  'itemAtLeast',
  'moneyAtLeast',
  'dex',
  'variantFlag',
  'uniqueSlot',
  'owned',
  'fieldAbility',
  'badgeAtLeast',
  'badge',
  'completionMark',
  'zone',
  'subArea',
  'timePhase',
  'weather',
  'countAtLeast',
] as const;
export type ConditionKind = (typeof CONDITION_KINDS)[number];

export const conditionSchema: z.ZodType<Condition> = z.lazy(() =>
  z.union([
    z.strictObject({ all: z.array(conditionSchema) }),
    z.strictObject({ any: z.array(conditionSchema) }),
    z.strictObject({ not: conditionSchema }),
    z.strictObject({ flag: flagIdSchema }),
    z.strictObject({
      questStatus: questIdSchema,
      status: z.enum(['active', 'complete']).optional(),
      beatId: beatIdSchema.optional(),
    }),
    z.strictObject({
      itemAtLeast: z.strictObject({ itemId: itemIdSchema, count: z.number().int().nonnegative() }),
    }),
    z.strictObject({ moneyAtLeast: z.number().int().nonnegative() }),
    z.strictObject({
      dex: z.strictObject({
        speciesId: speciesIdSchema,
        state: z.enum(['seen', 'caught']),
      }),
    }),
    z.strictObject({
      variantFlag: z.strictObject({ speciesId: speciesIdSchema, formKey: formKeySchema }),
    }),
    z.strictObject({
      uniqueSlot: z.strictObject({
        speciesId: speciesIdSchema,
        state: z.enum(['acquired', 'unacquired']),
      }),
    }),
    z.strictObject({
      owned: z.strictObject({ speciesId: speciesIdSchema, formKey: formKeySchema.optional() }),
    }),
    z.strictObject({ fieldAbility: fieldAbilityIdSchema }),
    z.strictObject({ badgeAtLeast: z.number().int().nonnegative() }),
    z.strictObject({ badge: badgeIdSchema }),
    z.strictObject({ completionMark: completionMarkIdSchema }),
    z.strictObject({ zone: zoneIdSchema }),
    z.strictObject({ subArea: subAreaRefSchema }),
    z.strictObject({ timePhase: timePhaseSchema }),
    z.strictObject({ weather: weatherIdSchema }),
    z.strictObject({
      countAtLeast: z.strictObject({
        flags: z.array(flagIdSchema).optional(),
        objectives: z.array(objectiveIdSchema).optional(),
        n: z.number().int().nonnegative(),
      }),
    }),
  ]),
);

export const EFFECT_KINDS = [
  'setFlag',
  'choose',
  'grantItem',
  'grantMoney',
  'discoverWaypoint',
  'grantFieldAbility',
  'recordDiscovery',
  'acquireUnique',
  'setCompletionMark',
  'discoverQuest',
] as const;
export type EffectKind = (typeof EFFECT_KINDS)[number];
export const effectKindSchema = z.enum(EFFECT_KINDS);

export const effectSchema = z.union([
  z.strictObject({ setFlag: flagIdSchema }),
  z.strictObject({ choose: flagIdSchema }),
  z.strictObject({
    grantItem: z.strictObject({
      itemId: itemIdSchema,
      quantity: z.number().int().positive().optional(),
    }),
  }),
  z.strictObject({ grantMoney: z.number().int().nonnegative() }),
  z.strictObject({ discoverWaypoint: waypointIdSchema }),
  z.strictObject({ grantFieldAbility: fieldAbilityIdSchema }),
  z.strictObject({ recordDiscovery: discoveryIdSchema }),
  z.strictObject({ acquireUnique: z.strictObject({ speciesId: speciesIdSchema }) }),
  z.strictObject({ setCompletionMark: completionMarkIdSchema }),
  z.strictObject({ discoverQuest: questIdSchema }),
]);
export type Effect = z.infer<typeof effectSchema>;

export const progressSchema = z.strictObject({
  flags: z.array(flagIdSchema).min(1),
  target: z.number().int().positive(),
});
export type ObjectiveProgress = z.infer<typeof progressSchema>;

export const objectiveSchema = z.strictObject({
  id: objectiveIdSchema,
  text: z.string().min(1),
  doneWhen: conditionSchema,
  progress: progressSchema.optional(),
  assistHint: z.string().min(1).optional(),
});
export type Objective = z.infer<typeof objectiveSchema>;

export const leadSourceSchema = z.union([
  z.strictObject({ interactionId: interactionIdSchema }),
  z.strictObject({ discoveryId: discoveryIdSchema }),
]);
export type LeadSource = z.infer<typeof leadSourceSchema>;

export const leadSchema = z.strictObject({
  id: leadIdSchema,
  kind: z.enum(LEAD_KINDS),
  source: leadSourceSchema,
  condition: conditionSchema.optional(),
});
export type Lead = z.infer<typeof leadSchema>;

export const beatSchema = z.strictObject({
  id: beatIdSchema,
  role: z.enum(BEAT_ROLES).optional(),
  title: z.string().min(1),
  goal: z.string().min(1),
  journalLead: z.string().min(1).optional(),
  objectives: z.array(objectiveSchema),
  completeWhen: conditionSchema.optional(),
  effects: z.array(effectSchema).optional(),
  handlerId: handlerIdSchema.optional(),
  signatureId: signatureIdSchema.optional(),
});
export type Beat = z.infer<typeof beatSchema>;

export const miniBossSchema = z.strictObject({
  castId: castIdSchema,
  trainerClassId: trainerClassIdSchema,
  roster: z.strictObject({
    tier: z.enum(ROSTER_TIERS),
    variant: z.enum(ROSTER_VARIANTS),
  }),
  level: z.number().int().positive(),
  aiTier: z.literal('boss'),
});
export type MiniBoss = z.infer<typeof miniBossSchema>;

export const uniqueSlotSiteSchema = z.union([
  z.strictObject({ lairId: lairIdSchema }),
  z.strictObject({ seamLayer: z.enum(SEAM_LAYERS) }),
]);
export type UniqueSlotSite = z.infer<typeof uniqueSlotSiteSchema>;

export const formChoiceSchema = z.strictObject({
  groupId: groupIdSchema,
  options: z
    .array(z.strictObject({ formKey: formKeySchema, flagId: flagIdSchema }))
    .min(1),
});
export type FormChoice = z.infer<typeof formChoiceSchema>;

export const uniqueEncounterSchema = z.strictObject({
  speciesId: speciesIdSchema,
  site: uniqueSlotSiteSchema,
  level: z.number().int().positive(),
  formChoice: formChoiceSchema.optional(),
  acquisition: z.enum(ACQUISITION_METHODS),
});
export type UniqueEncounter = z.infer<typeof uniqueEncounterSchema>;

const questBaseShape = {
  id: questIdSchema,
  title: z.string().min(1),
  journal: journalSchema,
  leads: z.array(leadSchema),
  beats: z.array(beatSchema),
  rewards: z.array(effectSchema).optional(),
  handlerId: handlerIdSchema.optional(),
};

export const mainQuestSchema = z.strictObject({
  ...questBaseShape,
  kind: z.literal('main'),
});
export type MainQuest = z.infer<typeof mainQuestSchema>;

export const sideQuestSchema = z.strictObject({
  ...questBaseShape,
  kind: z.literal('side'),
  shape: z.enum(SIDE_QUEST_SHAPES),
  zoneId: zoneIdSchema,
  miniBoss: miniBossSchema.optional(),
});
export type SideQuest = z.infer<typeof sideQuestSchema>;

export const legendaryMythicalQuestSchema = z.strictObject({
  ...questBaseShape,
  kind: z.literal('legendary-mythical'),
  speciesId: speciesIdSchema,
  uniqueEncounter: uniqueEncounterSchema,
});
export type LegendaryMythicalQuest = z.infer<typeof legendaryMythicalQuestSchema>;

export const questSchema = z.discriminatedUnion('kind', [
  mainQuestSchema,
  sideQuestSchema,
  legendaryMythicalQuestSchema,
]);
export type Quest = z.infer<typeof questSchema>;

export const mainQuestChapterFragmentSchema = z.strictObject({
  questId: questIdSchema,
  fragment: z.string().min(1),
  beat: beatSchema,
});
export type MainQuestChapterFragment = z.infer<typeof mainQuestChapterFragmentSchema>;

export const castEntrySchema = z.strictObject({
  id: castIdSchema,
  name: z.string().min(1),
  kind: z.enum(CAST_KINDS),
  supportingRole: z.enum(SUPPORTING_CAST_ROLES).optional(),
  scriptId: scriptIdSchema.optional(),
  rosterRef: rosterRefSchema.optional(),
  /**
   * Marks the one cast entry that opens the new-game handoff. The script and
   * map placement stay content references resolved from this entry, so the
   * composition root never names a slice cast id.
   */
  handoff: z.literal(true).optional(),
  /** Row in the T0 overworld NPC sheet; the player uses the separate sheet. */
  overworldSpriteRow: z.number().int().nonnegative().optional(),
});
export type CastEntry = z.infer<typeof castEntrySchema>;

export const flagDeclarationSchema = z.strictObject({
  id: flagIdSchema,
  owner: z.union([z.literal('world'), questIdSchema]),
  initial: z.boolean(),
  group: groupIdSchema.optional(),
  /**
   * True for rest-refreshed rematch facts (ordinary trainers and similar).
   * Resting at a healing point clears these world flags; every other flag is
   * monotonic. Trainers (#83) opt in here instead of hardcoding their ids.
   */
  refreshOnRest: z.boolean().optional(),
});
export type FlagDeclaration = z.infer<typeof flagDeclarationSchema>;

export const castFileSchema = z.strictObject({
  cast: z.array(castEntrySchema),
});
export type CastFile = z.infer<typeof castFileSchema>;

export const flagRegistryFileSchema = z.strictObject({
  flags: z.array(flagDeclarationSchema),
});
export type FlagRegistryFile = z.infer<typeof flagRegistryFileSchema>;

export const questsVersionFileSchema = z.strictObject({
  schemaVersion: z.literal(QUEST_SCHEMA_VERSION),
});
export type QuestsVersionFile = z.infer<typeof questsVersionFileSchema>;

export const lineStatementSchema = z.strictObject({
  kind: z.literal('line'),
  speakerId: castIdSchema.optional(),
  text: z.string().min(1),
});
export const stageActionSchema = z.union([
  z.strictObject({ enter: castIdSchema }),
  z.strictObject({ leave: castIdSchema }),
  z.strictObject({ move: z.strictObject({ actor: castIdSchema, to: z.string().min(1) }) }),
  z.strictObject({ cameraPan: z.string().min(1) }),
  z.strictObject({ wait: z.number().nonnegative() }),
  z.strictObject({ effect: z.string().min(1) }),
]);
export const stageStatementSchema = z.strictObject({
  kind: z.literal('stage'),
  actions: z.array(stageActionSchema).min(1),
});
export const promptOptionSchema = z.strictObject({
  label: z.string().min(1),
  effects: z.array(effectSchema),
});
export const promptStatementSchema = z.strictObject({
  kind: z.literal('prompt'),
  prompt: z.string().min(1),
  options: z.array(promptOptionSchema).min(1),
});
export const statementSchema = z.union([
  lineStatementSchema,
  stageStatementSchema,
  promptStatementSchema,
]);
export type Statement = z.infer<typeof statementSchema>;

export const budgetForSchema = z.strictObject({
  questId: questIdSchema,
  beatId: beatIdSchema.optional(),
});
export type BudgetFor = z.infer<typeof budgetForSchema>;

export const dialogueVariantSchema = z.strictObject({
  id: variantIdSchema.optional(),
  condition: conditionSchema.optional(),
  budgetFor: z.array(budgetForSchema).optional(),
  statements: z.array(statementSchema).min(1),
});
export type DialogueVariant = z.infer<typeof dialogueVariantSchema>;

export const dialogueScriptSchema = z.strictObject({
  id: scriptIdSchema,
  variants: z.array(dialogueVariantSchema).min(1),
});
export type DialogueScript = z.infer<typeof dialogueScriptSchema>;

export const journalDiscoverySchema = z.strictObject({
  id: discoveryIdSchema,
  title: z.string().min(1),
  prose: z.string().min(1),
  site: subAreaRefSchema.optional(),
});
export type JournalDiscovery = z.infer<typeof journalDiscoverySchema>;

export const interactionTargetSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('npc'), castId: castIdSchema }),
  z.strictObject({
    kind: z.literal('object'),
    objectId: objectIdSchema,
    site: subAreaRefSchema,
  }),
  z.strictObject({ kind: z.literal('site'), site: subAreaRefSchema }),
]);
export type InteractionTarget = z.infer<typeof interactionTargetSchema>;

export const interactionSchema = z.strictObject({
  id: interactionIdSchema,
  target: interactionTargetSchema,
  event: z.enum(['interact', 'enter']),
  condition: conditionSchema.optional(),
  scriptId: scriptIdSchema.optional(),
  handlerId: handlerIdSchema.optional(),
  effects: z.array(effectSchema).optional(),
});
export type Interaction = z.infer<typeof interactionSchema>;

export const questHandlerDeclarationSchema = z.strictObject({
  id: handlerIdSchema,
  scope: z.union([z.literal('world'), questIdSchema]),
  milestone: z.enum(['M1', 'M2', 'M3', 'M4']),
  allowedFlagWrites: z.array(flagIdSchema),
  allowedEffectKinds: z.array(effectKindSchema),
});
export type QuestHandlerDeclaration = z.infer<typeof questHandlerDeclarationSchema>;

export const questHandlerRegistrySchema = z.array(questHandlerDeclarationSchema);
export type QuestHandlerRegistry = z.infer<typeof questHandlerRegistrySchema>;

/**
 * Code-owned production handler registry.
 *
 * The world-scoped handlers below are the slice's field-service seams: their
 * ids are stable, their behaviour is generic, and content supplies every
 * concrete binding (which shop, which heal point, which field task). A handler
 * never writes a save section directly: it returns effects through the shared
 * effect path or opens a service screen. Quest-scoped handlers (Orris,
 * Diancie, Marlow) are added by their owning tickets.
 */
export const PRODUCTION_QUEST_HANDLER_REGISTRY: readonly QuestHandlerDeclaration[] = [
  {
    id: 'world.shop',
    scope: 'world',
    milestone: 'M1',
    allowedFlagWrites: [],
    allowedEffectKinds: [],
  },
  {
    id: 'world.heal',
    scope: 'world',
    milestone: 'M1',
    allowedFlagWrites: [],
    allowedEffectKinds: [],
  },
  {
    id: 'world.field-heal',
    scope: 'world',
    milestone: 'M1',
    allowedFlagWrites: [],
    allowedEffectKinds: [],
  },
  {
    id: 'world.field-task',
    scope: 'world',
    milestone: 'M1',
    allowedFlagWrites: [],
    allowedEffectKinds: ['setFlag', 'grantFieldAbility'],
  },
  {
    id: 'world.gym',
    scope: 'world',
    milestone: 'M1',
    allowedFlagWrites: [],
    allowedEffectKinds: [],
  },
  {
    id: 'world.rival',
    scope: 'world',
    milestone: 'M3',
    allowedFlagWrites: [],
    allowedEffectKinds: [],
  },
  {
    id: 'world.mini-boss',
    scope: 'world',
    milestone: 'M3',
    allowedFlagWrites: [],
    allowedEffectKinds: [],
  },
  {
    id: 'world.trainer',
    scope: 'world',
    milestone: 'M3',
    allowedFlagWrites: [],
    allowedEffectKinds: [],
  },
  {
    id: 'world.league',
    scope: 'world',
    milestone: 'M3',
    allowedFlagWrites: [],
    allowedEffectKinds: [],
  },
  {
    id: 'world.field-lead',
    scope: 'world',
    milestone: 'M3',
    allowedFlagWrites: [],
    allowedEffectKinds: [],
  },
  {
    id: 'mythical.diancie.carbink-dance',
    scope: 'mythical.diancie',
    milestone: 'M1',
    allowedFlagWrites: [
      'mythical.diancie.peg-bow-held',
      'mythical.diancie.peg-bow-unheld',
      'mythical.diancie.peg-brace-held',
      'mythical.diancie.peg-brace-unheld',
      'mythical.diancie.peg-bloom-held',
      'mythical.diancie.peg-bloom-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'mythical.diancie.diamond-storm',
    scope: 'mythical.diancie',
    milestone: 'M1',
    allowedFlagWrites: [
      'mythical.diancie.strut-bow-held',
      'mythical.diancie.strut-bow-unheld',
      'mythical.diancie.strut-brace-held',
      'mythical.diancie.strut-brace-unheld',
      'mythical.diancie.strut-bloom-held',
      'mythical.diancie.strut-bloom-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.articuno.whiteout-passage',
    scope: 'legendary.articuno',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.articuno.keystone-first-held',
      'legendary.articuno.keystone-first-unheld',
      'legendary.articuno.keystone-second-held',
      'legendary.articuno.keystone-second-unheld',
      'legendary.articuno.keystone-third-held',
      'legendary.articuno.keystone-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.zapdos.struck-spire',
    scope: 'legendary.zapdos',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.zapdos.coil-windward-held',
      'legendary.zapdos.coil-windward-unheld',
      'legendary.zapdos.coil-leeward-held',
      'legendary.zapdos.coil-leeward-unheld',
      'legendary.zapdos.coil-crown-held',
      'legendary.zapdos.coil-crown-unheld',
      'legendary.zapdos.vane-rung-held',
      'legendary.zapdos.vane-rung-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.moltres.borrowed-ember',
    scope: 'legendary.moltres',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.moltres.ember-taken-held',
      'legendary.moltres.ember-taken-unheld',
      'legendary.moltres.ember-sheltered-lower-held',
      'legendary.moltres.ember-sheltered-lower-unheld',
      'legendary.moltres.ember-sheltered-upper-held',
      'legendary.moltres.ember-sheltered-upper-unheld',
      'legendary.moltres.fire-bowl-lit-held',
      'legendary.moltres.fire-bowl-lit-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.mewtwo.creators-echo',
    scope: 'legendary.mewtwo',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.mewtwo.vat-1-held',
      'legendary.mewtwo.vat-1-unheld',
      'legendary.mewtwo.vat-2-held',
      'legendary.mewtwo.vat-2-unheld',
      'legendary.mewtwo.vat-3-held',
      'legendary.mewtwo.vat-3-unheld',
      'legendary.mewtwo.sample-sealed',
      'legendary.mewtwo.sample-unsealed',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.mewtwo.quiet-descent',
    scope: 'legendary.mewtwo',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.mewtwo.echo-west-held',
      'legendary.mewtwo.echo-west-unheld',
      'legendary.mewtwo.echo-east-held',
      'legendary.mewtwo.echo-east-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'mythical.mew.mirage-census',
    scope: 'mythical.mew',
    milestone: 'M3',
    allowedFlagWrites: [
      'mythical.mew.restoration-tide-charm',
      'mythical.mew.restoration-net',
      'mythical.mew.restoration-offering',
    ],
    allowedEffectKinds: ['setFlag'],
  },
  {
    id: 'legendary.landorus.tails-furrow',
    scope: 'legendary.landorus',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.landorus.boundary-barrow-held',
      'legendary.landorus.boundary-barrow-unheld',
      'legendary.landorus.boundary-orchard-held',
      'legendary.landorus.boundary-orchard-unheld',
      'legendary.landorus.boundary-terrace-held',
      'legendary.landorus.boundary-terrace-unheld',
      'legendary.landorus.furrow-bolt-held',
      'legendary.landorus.furrow-bolt-unheld',
      'legendary.landorus.furrow-seed-held',
      'legendary.landorus.furrow-seed-unheld',
      'legendary.landorus.furrow-wind-held',
      'legendary.landorus.furrow-wind-unheld',
      'legendary.landorus.seed-bowl-filled',
    ],
    allowedEffectKinds: ['setFlag', 'choose'],
  },
  {
    id: 'legendary.landorus.reveal-glass',
    scope: 'legendary.landorus',
    milestone: 'M3',
    allowedFlagWrites: [],
    allowedEffectKinds: ['grantItem'],
  },
  {
    id: 'legendary.kyurem.unfilled-seat',
    scope: 'legendary.kyurem',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.kyurem.scale-shed-scale-held',
      'legendary.kyurem.scale-shed-scale-unheld',
      'legendary.kyurem.scale-star-iron-held',
      'legendary.kyurem.scale-star-iron-unheld',
      'legendary.kyurem.scale-third-empty-held',
      'legendary.kyurem.scale-third-empty-unheld',
      'legendary.kyurem.testament-shed-scale-held',
      'legendary.kyurem.testament-shed-scale-unheld',
      'legendary.kyurem.testament-star-iron-held',
      'legendary.kyurem.testament-star-iron-unheld',
      'legendary.kyurem.watch-lamp-1-held',
      'legendary.kyurem.watch-lamp-1-unheld',
      'legendary.kyurem.watch-lamp-2-held',
      'legendary.kyurem.watch-lamp-2-unheld',
      'legendary.kyurem.watch-lamp-3-held',
      'legendary.kyurem.watch-lamp-3-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'mythical.keldeo.pledge-basin',
    scope: 'mythical.keldeo',
    milestone: 'M3',
    allowedFlagWrites: [
      'mythical.keldeo.cup-cobalion-held',
      'mythical.keldeo.cup-cobalion-unheld',
      'mythical.keldeo.cup-terrakion-held',
      'mythical.keldeo.cup-terrakion-unheld',
      'mythical.keldeo.cup-virizion-held',
      'mythical.keldeo.cup-virizion-unheld',
      'mythical.keldeo.fourth-lesson',
      'mythical.keldeo.pool-cobalion',
      'mythical.keldeo.pool-terrakion',
      'mythical.keldeo.pool-virizion',
    ],
    allowedEffectKinds: ['setFlag', 'choose'],
  },
  {
    id: 'mythical.victini.given-victory',
    scope: 'mythical.victini',
    milestone: 'M3',
    allowedFlagWrites: [
      'mythical.victini.return-first-held',
      'mythical.victini.return-first-unheld',
      'mythical.victini.return-second-held',
      'mythical.victini.return-second-unheld',
      'mythical.victini.return-third-held',
      'mythical.victini.return-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.cobalion.still-command',
    scope: 'legendary.cobalion',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.cobalion.command-stand-held',
      'legendary.cobalion.command-stand-unheld',
      'legendary.cobalion.command-shelter-held',
      'legendary.cobalion.command-shelter-unheld',
      'legendary.cobalion.command-follow-held',
      'legendary.cobalion.command-follow-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.cobalion.vigil-read',
    scope: 'legendary.cobalion',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.cobalion.rubbing-first-held',
      'legendary.cobalion.rubbing-first-unheld',
      'legendary.cobalion.rubbing-second-held',
      'legendary.cobalion.rubbing-second-unheld',
      'legendary.cobalion.rubbing-third-held',
      'legendary.cobalion.rubbing-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.terrakion.shielded-small',
    scope: 'legendary.terrakion',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.terrakion.shield-first-held',
      'legendary.terrakion.shield-first-unheld',
      'legendary.terrakion.shield-second-held',
      'legendary.terrakion.shield-second-unheld',
      'legendary.terrakion.shield-third-held',
      'legendary.terrakion.shield-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.terrakion.escape-gate',
    scope: 'legendary.terrakion',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.terrakion.gate-shield-held',
      'legendary.terrakion.gate-shield-unheld',
      'legendary.terrakion.gate-break-held',
      'legendary.terrakion.gate-break-unheld',
      'legendary.terrakion.gate-carry-held',
      'legendary.terrakion.gate-carry-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.virizion.quick-paths',
    scope: 'legendary.virizion',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.virizion.path-first-held',
      'legendary.virizion.path-first-unheld',
      'legendary.virizion.path-second-held',
      'legendary.virizion.path-second-unheld',
      'legendary.virizion.path-third-held',
      'legendary.virizion.path-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.virizion.gale-run',
    scope: 'legendary.virizion',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.virizion.vent-first-held',
      'legendary.virizion.vent-first-unheld',
      'legendary.virizion.vent-second-held',
      'legendary.virizion.vent-second-unheld',
      'legendary.virizion.vent-third-held',
      'legendary.virizion.vent-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.virizion.vigil-of-green',
    scope: 'legendary.virizion',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.virizion.gate-horn-held',
      'legendary.virizion.gate-horn-unheld',
      'legendary.virizion.gate-leaf-held',
      'legendary.virizion.gate-leaf-unheld',
      'legendary.virizion.gate-hoof-held',
      'legendary.virizion.gate-hoof-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.tornadus.turning-gale',
    scope: 'legendary.tornadus',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.tornadus.wheel-thaw-turned',
      'legendary.tornadus.wheel-sun-turned',
      'legendary.tornadus.wheel-frost-turned',
      'legendary.tornadus.gale-thaw-held',
      'legendary.tornadus.gale-thaw-unheld',
      'legendary.tornadus.gale-sun-held',
      'legendary.tornadus.gale-sun-unheld',
      'legendary.tornadus.gale-frost-held',
      'legendary.tornadus.gale-frost-unheld',
      'legendary.tornadus.lock-thaw-held',
      'legendary.tornadus.lock-thaw-unheld',
      'legendary.tornadus.lock-sun-held',
      'legendary.tornadus.lock-sun-unheld',
      'legendary.tornadus.lock-frost-held',
      'legendary.tornadus.lock-frost-unheld',
    ],
    allowedEffectKinds: ['setFlag', 'choose'],
  },
  {
    id: 'legendary.tornadus.reveal-glass',
    scope: 'legendary.tornadus',
    milestone: 'M3',
    allowedFlagWrites: [],
    allowedEffectKinds: ['grantItem'],
  },
  {
    id: 'legendary.thundurus.enriching-bolt',
    scope: 'legendary.thundurus',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.thundurus.dead-target-1',
      'legendary.thundurus.dead-target-2',
      'legendary.thundurus.dead-target-3',
      'legendary.thundurus.bolt-1-held',
      'legendary.thundurus.bolt-1-unheld',
      'legendary.thundurus.bolt-2-held',
      'legendary.thundurus.bolt-2-unheld',
      'legendary.thundurus.bolt-3-held',
      'legendary.thundurus.bolt-3-unheld',
      'legendary.thundurus.ash-bowl-filled',
    ],
    allowedEffectKinds: ['setFlag', 'choose'],
  },
  {
    id: 'legendary.thundurus.reveal-glass',
    scope: 'legendary.thundurus',
    milestone: 'M3',
    allowedFlagWrites: [],
    allowedEffectKinds: ['grantItem'],
  },
  {
    id: 'legendary.reshiram.three-testimonies',
    scope: 'legendary.reshiram',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.reshiram.testimony-1-held',
      'legendary.reshiram.testimony-1-unheld',
      'legendary.reshiram.testimony-2-held',
      'legendary.reshiram.testimony-2-unheld',
      'legendary.reshiram.testimony-3-held',
      'legendary.reshiram.testimony-3-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.reshiram.ringing-testimony',
    scope: 'legendary.reshiram',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.reshiram.ring-1-held',
      'legendary.reshiram.ring-1-unheld',
      'legendary.reshiram.ring-2-held',
      'legendary.reshiram.ring-2-unheld',
      'legendary.reshiram.ring-3-held',
      'legendary.reshiram.ring-3-unheld',
      'legendary.reshiram.niche-set',
      'legendary.reshiram.niche-reset',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.zekrom.three-substations',
    scope: 'legendary.zekrom',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.zekrom.substation-city-balanced',
      'legendary.zekrom.substation-city-unbalanced',
      'legendary.zekrom.substation-works-balanced',
      'legendary.zekrom.substation-works-unbalanced',
      'legendary.zekrom.substation-field-balanced',
      'legendary.zekrom.substation-field-unbalanced',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.zekrom.unlit-district',
    scope: 'legendary.zekrom',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.zekrom.route-1-held',
      'legendary.zekrom.route-1-unheld',
      'legendary.zekrom.route-2-held',
      'legendary.zekrom.route-2-unheld',
      'legendary.zekrom.route-3-held',
      'legendary.zekrom.route-3-unheld',
      'legendary.zekrom.niche-set',
    ],
    allowedEffectKinds: ['choose', 'setFlag'],
  },
  {
    id: 'legendary.raikou.earthing-circuit',
    scope: 'legendary.raikou',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.raikou.ring-spoil-held',
      'legendary.raikou.ring-spoil-unheld',
      'legendary.raikou.ring-dead-line-held',
      'legendary.raikou.ring-dead-line-unheld',
      'legendary.raikou.ring-steamheart-held',
      'legendary.raikou.ring-steamheart-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.raikou.crown-unmade',
    scope: 'legendary.raikou',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.raikou.bolt-one',
      'legendary.raikou.bolt-two',
      'legendary.raikou.bolt-three',
    ],
    allowedEffectKinds: ['setFlag'],
  },
  {
    id: 'legendary.entei.mountains-throat',
    scope: 'legendary.entei',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.entei.flue-ash-held',
      'legendary.entei.flue-ash-unheld',
      'legendary.entei.flue-tubes-held',
      'legendary.entei.flue-tubes-unheld',
      'legendary.entei.flue-crown-held',
      'legendary.entei.flue-crown-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.entei.summer-beacon',
    scope: 'legendary.entei',
    milestone: 'M3',
    allowedFlagWrites: ['legendary.entei.beacon-lit'],
    allowedEffectKinds: ['setFlag'],
  },
  {
    id: 'legendary.suicune.cleansed-walk',
    scope: 'legendary.suicune',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.suicune.stain-sluice-held',
      'legendary.suicune.stain-sluice-unheld',
      'legendary.suicune.stain-spring-held',
      'legendary.suicune.stain-spring-unheld',
      'legendary.suicune.stain-bell-held',
      'legendary.suicune.stain-bell-unheld',
      'legendary.suicune.ford-walked-held',
      'legendary.suicune.ford-walked-unheld',
      'legendary.suicune.bell-rung-held',
      'legendary.suicune.bell-rung-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'mythical.meloetta.three-verses',
    scope: 'mythical.meloetta',
    milestone: 'M3',
    allowedFlagWrites: [
      'mythical.meloetta.verse-one-held',
      'mythical.meloetta.verse-one-unheld',
      'mythical.meloetta.verse-two-held',
      'mythical.meloetta.verse-two-unheld',
      'mythical.meloetta.verse-three-held',
      'mythical.meloetta.verse-three-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'mythical.meloetta.three-part-round',
    scope: 'mythical.meloetta',
    milestone: 'M3',
    allowedFlagWrites: [
      'mythical.meloetta.round-one-held',
      'mythical.meloetta.round-one-unheld',
      'mythical.meloetta.round-two-held',
      'mythical.meloetta.round-two-unheld',
      'mythical.meloetta.round-three-held',
      'mythical.meloetta.round-three-unheld',
      'mythical.meloetta.niche-one-lit',
      'mythical.meloetta.niche-one-dark',
      'mythical.meloetta.niche-two-lit',
      'mythical.meloetta.niche-two-dark',
      'mythical.meloetta.niche-three-lit',
      'mythical.meloetta.niche-three-dark',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'mythical.genesect.survey-notes',
    scope: 'mythical.genesect',
    milestone: 'M3',
    allowedFlagWrites: [
      'mythical.genesect.note-one-held',
      'mythical.genesect.note-one-unheld',
      'mythical.genesect.note-two-held',
      'mythical.genesect.note-two-unheld',
      'mythical.genesect.note-three-held',
      'mythical.genesect.note-three-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'mythical.genesect.four-hunter-molts',
    scope: 'mythical.genesect',
    milestone: 'M3',
    allowedFlagWrites: [
      'mythical.genesect.molt-douse-held',
      'mythical.genesect.molt-douse-unheld',
      'mythical.genesect.molt-burn-held',
      'mythical.genesect.molt-burn-unheld',
      'mythical.genesect.molt-shock-held',
      'mythical.genesect.molt-shock-unheld',
      'mythical.genesect.molt-chill-held',
      'mythical.genesect.molt-chill-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.lugia.partners-bell',
    scope: 'legendary.lugia',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.lugia.front-island-1-held',
      'legendary.lugia.front-island-1-unheld',
      'legendary.lugia.front-island-2-held',
      'legendary.lugia.front-island-2-unheld',
      'legendary.lugia.front-storm-wreck-held',
      'legendary.lugia.front-storm-wreck-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.ho-oh.rite-of-seven-colors',
    scope: 'legendary.ho-oh',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.ho-oh.clear-chime-rung',
      'legendary.ho-oh.dais-red-held',
      'legendary.ho-oh.dais-red-unheld',
      'legendary.ho-oh.dais-orange-held',
      'legendary.ho-oh.dais-orange-unheld',
      'legendary.ho-oh.dais-yellow-held',
      'legendary.ho-oh.dais-yellow-unheld',
      'legendary.ho-oh.dais-green-held',
      'legendary.ho-oh.dais-green-unheld',
      'legendary.ho-oh.dais-blue-held',
      'legendary.ho-oh.dais-blue-unheld',
      'legendary.ho-oh.dais-indigo-held',
      'legendary.ho-oh.dais-indigo-unheld',
      'legendary.ho-oh.dais-violet-held',
      'legendary.ho-oh.dais-violet-unheld',
    ],
    allowedEffectKinds: ['setFlag', 'choose'],
  },
  {
    id: 'legendary.ho-oh.quill-returned',
    scope: 'legendary.ho-oh',
    milestone: 'M3',
    allowedFlagWrites: ['legendary.ho-oh.quill-returned'],
    allowedEffectKinds: ['setFlag'],
  },
  {
    id: 'mythical.celebi.threefold-grove',
    scope: 'mythical.celebi',
    milestone: 'M3',
    allowedFlagWrites: [
      'mythical.celebi.seed-planted',
      'mythical.celebi.seed-unplanted',
      'mythical.celebi.roots-cleared',
      'mythical.celebi.roots-uncleared',
      'mythical.celebi.seed-returned',
      'mythical.celebi.seed-unreturned',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.regirock.three-borrowed-stones',
    scope: 'legendary.regirock',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.regirock.stone-one',
      'legendary.regirock.stone-two',
      'legendary.regirock.stone-three',
    ],
    allowedEffectKinds: ['setFlag'],
  },
  {
    id: 'legendary.regirock.stonewrought-body',
    scope: 'legendary.regirock',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.regirock.base-held',
      'legendary.regirock.base-unheld',
      'legendary.regirock.torso-held',
      'legendary.regirock.torso-unheld',
      'legendary.regirock.crown-held',
      'legendary.regirock.crown-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.regirock.testament-read',
    scope: 'legendary.regirock',
    milestone: 'M3',
    allowedFlagWrites: ['legendary.regirock.testament-read'],
    allowedEffectKinds: ['setFlag'],
  },
  {
    id: 'legendary.regice.three-melt-veins',
    scope: 'legendary.regice',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.regice.vein-one',
      'legendary.regice.vein-two',
      'legendary.regice.vein-three',
    ],
    allowedEffectKinds: ['setFlag'],
  },
  {
    id: 'legendary.regice.everlasting-ice',
    scope: 'legendary.regice',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.regice.channel-one-held',
      'legendary.regice.channel-one-unheld',
      'legendary.regice.channel-two-held',
      'legendary.regice.channel-two-unheld',
      'legendary.regice.channel-three-held',
      'legendary.regice.channel-three-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.regice.cold-socket',
    scope: 'legendary.regice',
    milestone: 'M3',
    allowedFlagWrites: ['legendary.regice.heart-refrozen'],
    allowedEffectKinds: ['setFlag'],
  },
  {
    id: 'legendary.regice.testament-read',
    scope: 'legendary.regice',
    milestone: 'M3',
    allowedFlagWrites: ['legendary.regice.testament-read'],
    allowedEffectKinds: ['setFlag'],
  },
  {
    id: 'legendary.registeel.ringing-shaft',
    scope: 'legendary.registeel',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.registeel.timbers-braced',
      'legendary.registeel.rubble-cleared',
      'legendary.registeel.miners-freed',
    ],
    allowedEffectKinds: ['setFlag'],
  },
  {
    id: 'legendary.registeel.ringing-hammers',
    scope: 'legendary.registeel',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.registeel.plate-one-held',
      'legendary.registeel.plate-one-unheld',
      'legendary.registeel.plate-two-held',
      'legendary.registeel.plate-two-unheld',
      'legendary.registeel.plate-three-held',
      'legendary.registeel.plate-three-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.registeel.testament-read',
    scope: 'legendary.registeel',
    milestone: 'M3',
    allowedFlagWrites: ['legendary.registeel.testament-read'],
    allowedEffectKinds: ['setFlag'],
  },
  {
    id: 'legendary.latias.collectors-net',
    scope: 'legendary.latias',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.latias.weights-freed',
      'legendary.latias.pokemon-freed',
    ],
    allowedEffectKinds: ['setFlag'],
  },
  {
    id: 'legendary.latias.freely-given-down',
    scope: 'legendary.latias',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.latias.step-one-held',
      'legendary.latias.step-one-unheld',
      'legendary.latias.step-two-held',
      'legendary.latias.step-two-unheld',
      'legendary.latias.step-three-held',
      'legendary.latias.step-three-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.latios.search-below-the-falls',
    scope: 'legendary.latios',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.latios.search-line-one',
      'legendary.latios.search-line-two',
      'legendary.latios.search-line-three',
    ],
    allowedEffectKinds: ['setFlag'],
  },
  {
    id: 'legendary.latios.sight-sharing-rite',
    scope: 'legendary.latios',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.latios.sight-shared-held',
      'legendary.latios.sight-shared-unheld',
      'legendary.latios.child-rescued-held',
      'legendary.latios.child-rescued-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.kyogre.three-tide-valves',
    scope: 'legendary.kyogre',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.kyogre.valve-one-held',
      'legendary.kyogre.valve-one-unheld',
      'legendary.kyogre.valve-two-held',
      'legendary.kyogre.valve-two-unheld',
      'legendary.kyogre.valve-three-held',
      'legendary.kyogre.valve-three-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.kyogre.pressure-gate',
    scope: 'legendary.kyogre',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.kyogre.vent-one-held',
      'legendary.kyogre.vent-one-unheld',
      'legendary.kyogre.vent-two-held',
      'legendary.kyogre.vent-two-unheld',
      'legendary.kyogre.vent-three-held',
      'legendary.kyogre.vent-three-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.kyogre.tide-knot',
    scope: 'legendary.kyogre',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.kyogre.cord-one-held',
      'legendary.kyogre.cord-one-unheld',
      'legendary.kyogre.cord-two-held',
      'legendary.kyogre.cord-two-unheld',
      'legendary.kyogre.cord-three-held',
      'legendary.kyogre.cord-three-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.groudon.three-land-nails',
    scope: 'legendary.groudon',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.groudon.land-nail-one',
      'legendary.groudon.land-nail-two',
      'legendary.groudon.land-nail-three',
    ],
    allowedEffectKinds: ['setFlag'],
  },
  {
    id: 'legendary.groudon.fault-walk',
    scope: 'legendary.groudon',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.groudon.pulse-one-held',
      'legendary.groudon.pulse-one-unheld',
      'legendary.groudon.pulse-two-held',
      'legendary.groudon.pulse-two-unheld',
      'legendary.groudon.pulse-three-held',
      'legendary.groudon.pulse-three-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.groudon.ash-knot',
    scope: 'legendary.groudon',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.groudon.cord-one-held',
      'legendary.groudon.cord-one-unheld',
      'legendary.groudon.cord-two-held',
      'legendary.groudon.cord-two-unheld',
      'legendary.groudon.cord-three-held',
      'legendary.groudon.cord-three-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.rayquaza.three-wind-vanes',
    scope: 'legendary.rayquaza',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.rayquaza.vane-rain',
      'legendary.rayquaza.vane-sun',
      'legendary.rayquaza.vane-clean',
    ],
    allowedEffectKinds: ['setFlag'],
  },
  {
    id: 'legendary.rayquaza.sky-watch',
    scope: 'legendary.rayquaza',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.rayquaza.pattern-first-held',
      'legendary.rayquaza.pattern-first-unheld',
      'legendary.rayquaza.pattern-second-held',
      'legendary.rayquaza.pattern-second-unheld',
      'legendary.rayquaza.pattern-third-held',
      'legendary.rayquaza.pattern-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.rayquaza.sky-knot',
    scope: 'legendary.rayquaza',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.rayquaza.cord-one-held',
      'legendary.rayquaza.cord-one-unheld',
      'legendary.rayquaza.cord-two-held',
      'legendary.rayquaza.cord-two-unheld',
      'legendary.rayquaza.cord-three-held',
      'legendary.rayquaza.cord-three-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'mythical.jirachi.three-true-wishes',
    scope: 'mythical.jirachi',
    milestone: 'M3',
    allowedFlagWrites: [
      'mythical.jirachi.wish-watch',
      'mythical.jirachi.wish-lamps',
      'mythical.jirachi.wish-lab',
    ],
    allowedEffectKinds: ['setFlag'],
  },
  {
    id: 'mythical.jirachi.thousand-year-song',
    scope: 'mythical.jirachi',
    milestone: 'M3',
    allowedFlagWrites: [
      'mythical.jirachi.song-watch-held',
      'mythical.jirachi.song-watch-unheld',
      'mythical.jirachi.song-lamps-held',
      'mythical.jirachi.song-lamps-unheld',
      'mythical.jirachi.song-lab-held',
      'mythical.jirachi.song-lab-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'mythical.deoxys.aurora-gate',
    scope: 'mythical.deoxys',
    milestone: 'M3',
    allowedFlagWrites: ['mythical.deoxys.sliver-seated'],
    allowedEffectKinds: ['setFlag'],
  },
  {
    id: 'mythical.deoxys.four-faces',
    scope: 'mythical.deoxys',
    milestone: 'M3',
    allowedFlagWrites: [
      'mythical.deoxys.face-speed',
      'mythical.deoxys.face-attack',
      'mythical.deoxys.face-defense',
      'mythical.deoxys.face-wit',
      'mythical.deoxys.tower-speed',
      'mythical.deoxys.tower-attack',
      'mythical.deoxys.tower-defense',
      'mythical.deoxys.tower-wit',
    ],
    allowedEffectKinds: ['setFlag'],
  },
  {
    id: 'legendary.palkia.folded-districts',
    scope: 'legendary.palkia',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.palkia.hinge-street',
      'legendary.palkia.hinge-stair',
      'legendary.palkia.hinge-rail',
      'legendary.palkia.fold-street-held',
      'legendary.palkia.fold-street-unheld',
      'legendary.palkia.fold-stair-held',
      'legendary.palkia.fold-stair-unheld',
      'legendary.palkia.fold-rail-held',
      'legendary.palkia.fold-rail-unheld',
      'legendary.palkia.seam-1-held',
      'legendary.palkia.seam-1-unheld',
      'legendary.palkia.seam-2-held',
      'legendary.palkia.seam-2-unheld',
      'legendary.palkia.seam-3-held',
      'legendary.palkia.seam-3-unheld',
    ],
    allowedEffectKinds: ['setFlag', 'choose'],
  },
  {
    id: 'legendary.heatran.magma-tide',
    scope: 'legendary.heatran',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.heatran.sluice-1-held',
      'legendary.heatran.sluice-1-unheld',
      'legendary.heatran.sluice-2-held',
      'legendary.heatran.sluice-2-unheld',
      'legendary.heatran.sluice-3-held',
      'legendary.heatran.sluice-3-unheld',
      'legendary.heatran.stone-seated',
    ],
    allowedEffectKinds: ['setFlag', 'choose'],
  },
  {
    id: 'legendary.regigigas.seven-eyed-pattern',
    scope: 'legendary.regigigas',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.regigigas.token-stone',
      'legendary.regigigas.token-ice',
      'legendary.regigigas.token-iron',
      'legendary.regigigas.eye-lamp-1',
      'legendary.regigigas.eye-lamp-2',
      'legendary.regigigas.eye-lamp-3',
      'legendary.regigigas.eye-lamp-4',
      'legendary.regigigas.eye-lamp-5',
      'legendary.regigigas.eye-lamp-6',
      'legendary.regigigas.eye-lamp-7',
      'legendary.regigigas.pattern-1-held',
      'legendary.regigigas.pattern-1-unheld',
      'legendary.regigigas.pattern-2-held',
      'legendary.regigigas.pattern-2-unheld',
      'legendary.regigigas.pattern-3-held',
      'legendary.regigigas.pattern-3-unheld',
      'legendary.regigigas.pattern-4-held',
      'legendary.regigigas.pattern-4-unheld',
      'legendary.regigigas.pattern-5-held',
      'legendary.regigigas.pattern-5-unheld',
      'legendary.regigigas.pattern-6-held',
      'legendary.regigigas.pattern-6-unheld',
      'legendary.regigigas.pattern-7-held',
      'legendary.regigigas.pattern-7-unheld',
    ],
    allowedEffectKinds: ['setFlag', 'choose'],
  },
  {
    id: 'legendary.giratina.mirror-step',
    scope: 'legendary.giratina',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.giratina.inverse-entered',
      'legendary.giratina.crack-1-held',
      'legendary.giratina.crack-1-unheld',
      'legendary.giratina.crack-2-held',
      'legendary.giratina.crack-2-unheld',
      'legendary.giratina.crack-3-held',
      'legendary.giratina.crack-3-unheld',
      'legendary.giratina.anti-altar-set',
    ],
    allowedEffectKinds: ['setFlag', 'choose'],
  },
  {
    id: 'legendary.uxie.forbidden-index',
    scope: 'legendary.uxie',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.uxie.page-1',
      'legendary.uxie.page-2',
      'legendary.uxie.page-3',
      'legendary.uxie.memory-1-restored',
      'legendary.uxie.memory-2-restored',
      'legendary.uxie.memory-3-restored',
      'legendary.uxie.index-1-held',
      'legendary.uxie.index-1-unheld',
      'legendary.uxie.index-2-held',
      'legendary.uxie.index-2-unheld',
      'legendary.uxie.index-3-held',
      'legendary.uxie.index-3-unheld',
      'legendary.uxie.niche-1-held',
      'legendary.uxie.niche-1-unheld',
      'legendary.uxie.niche-2-held',
      'legendary.uxie.niche-2-unheld',
      'legendary.uxie.niche-3-held',
      'legendary.uxie.niche-3-unheld',
    ],
    allowedEffectKinds: ['setFlag', 'choose'],
  },
  {
    id: 'legendary.mesprit.roaming-heart',
    scope: 'legendary.mesprit',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.mesprit.joy-feeling',
      'legendary.mesprit.sorrow-feeling',
      'legendary.mesprit.pain-feeling',
      'legendary.mesprit.joy-bowl',
      'legendary.mesprit.sorrow-bowl',
      'legendary.mesprit.pain-bowl',
      'legendary.mesprit.path-1-held',
      'legendary.mesprit.path-1-unheld',
      'legendary.mesprit.path-2-held',
      'legendary.mesprit.path-2-unheld',
      'legendary.mesprit.path-3-held',
      'legendary.mesprit.path-3-unheld',
      'legendary.mesprit.lock-1-held',
      'legendary.mesprit.lock-1-unheld',
      'legendary.mesprit.lock-2-held',
      'legendary.mesprit.lock-2-unheld',
      'legendary.mesprit.lock-3-held',
      'legendary.mesprit.lock-3-unheld',
    ],
    allowedEffectKinds: ['setFlag', 'choose'],
  },
  {
    id: 'legendary.azelf.three-refusals',
    scope: 'legendary.azelf',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.azelf.crossing-1-held',
      'legendary.azelf.crossing-1-unheld',
      'legendary.azelf.crossing-2-held',
      'legendary.azelf.crossing-2-unheld',
      'legendary.azelf.crossing-3-held',
      'legendary.azelf.crossing-3-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.dialga.repeating-noon',
    scope: 'legendary.dialga',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.dialga.mark-water-held',
      'legendary.dialga.mark-water-unheld',
      'legendary.dialga.mark-bell-held',
      'legendary.dialga.mark-bell-unheld',
      'legendary.dialga.mark-shadow-held',
      'legendary.dialga.mark-shadow-unheld',
      'legendary.dialga.loop-water-held',
      'legendary.dialga.loop-water-unheld',
      'legendary.dialga.loop-bell-held',
      'legendary.dialga.loop-bell-unheld',
      'legendary.dialga.loop-shadow-held',
      'legendary.dialga.loop-shadow-unheld',
      'legendary.dialga.hand-shadow-held',
      'legendary.dialga.hand-shadow-unheld',
      'legendary.dialga.hand-bell-held',
      'legendary.dialga.hand-bell-unheld',
      'legendary.dialga.hand-water-held',
      'legendary.dialga.hand-water-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.glastrier.frozen-lake',
    scope: 'legendary.glastrier',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.glastrier.frost-gate-first-held',
      'legendary.glastrier.frost-gate-first-unheld',
      'legendary.glastrier.frost-gate-second-held',
      'legendary.glastrier.frost-gate-second-unheld',
      'legendary.glastrier.frost-gate-third-held',
      'legendary.glastrier.frost-gate-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.glastrier.ice-root-beds',
    scope: 'legendary.glastrier',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.glastrier.ice-root-bed-first-held',
      'legendary.glastrier.ice-root-bed-first-unheld',
      'legendary.glastrier.ice-root-bed-second-held',
      'legendary.glastrier.ice-root-bed-second-unheld',
      'legendary.glastrier.ice-root-bed-third-held',
      'legendary.glastrier.ice-root-bed-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.glastrier.iceroot-harvest',
    scope: 'legendary.glastrier',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.glastrier.harvest-held',
      'legendary.glastrier.harvest-unheld',
      'legendary.glastrier.plant-held',
      'legendary.glastrier.plant-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.spectrier.three-night-bells',
    scope: 'legendary.spectrier',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.spectrier.night-bell-first-held',
      'legendary.spectrier.night-bell-first-unheld',
      'legendary.spectrier.night-bell-second-held',
      'legendary.spectrier.night-bell-second-unheld',
      'legendary.spectrier.night-bell-third-held',
      'legendary.spectrier.night-bell-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.spectrier.shade-root-bed',
    scope: 'legendary.spectrier',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.spectrier.shade-bed-first-held',
      'legendary.spectrier.shade-bed-first-unheld',
      'legendary.spectrier.shade-bed-second-held',
      'legendary.spectrier.shade-bed-second-unheld',
      'legendary.spectrier.shade-bed-third-held',
      'legendary.spectrier.shade-bed-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.spectrier.midnight-ride',
    scope: 'legendary.spectrier',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.spectrier.road-stone-first-held',
      'legendary.spectrier.road-stone-first-unheld',
      'legendary.spectrier.road-stone-second-held',
      'legendary.spectrier.road-stone-second-unheld',
      'legendary.spectrier.road-stone-third-held',
      'legendary.spectrier.road-stone-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.calyrex.three-harvest-tokens',
    scope: 'legendary.calyrex',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.calyrex.token-crown-held',
      'legendary.calyrex.token-crown-unheld',
      'legendary.calyrex.token-seed-held',
      'legendary.calyrex.token-seed-unheld',
      'legendary.calyrex.token-season-held',
      'legendary.calyrex.token-season-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.calyrex.borrowed-vessel',
    scope: 'legendary.calyrex',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.calyrex.vessel-consent-held',
      'legendary.calyrex.vessel-consent-unheld',
      'legendary.calyrex.word-crown-held',
      'legendary.calyrex.word-crown-unheld',
      'legendary.calyrex.word-seed-held',
      'legendary.calyrex.word-seed-unheld',
      'legendary.calyrex.word-season-held',
      'legendary.calyrex.word-season-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.calyrex.steed-tellings',
    scope: 'legendary.calyrex',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.calyrex.winter-telling-read',
      'legendary.calyrex.night-telling-read',
    ],
    allowedEffectKinds: ['setFlag'],
  },
  {
    id: 'legendary.enamorus.three-thaws',
    scope: 'legendary.enamorus',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.enamorus.thaw-water-held',
      'legendary.enamorus.thaw-water-unheld',
      'legendary.enamorus.thaw-wind-held',
      'legendary.enamorus.thaw-wind-unheld',
      'legendary.enamorus.thaw-bloom-held',
      'legendary.enamorus.thaw-bloom-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.enamorus.fourth-offering',
    scope: 'legendary.enamorus',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.enamorus.offering-water-held',
      'legendary.enamorus.offering-water-unheld',
      'legendary.enamorus.offering-wind-held',
      'legendary.enamorus.offering-wind-unheld',
      'legendary.enamorus.offering-bloom-held',
      'legendary.enamorus.offering-bloom-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.enamorus.thaw-rite',
    scope: 'legendary.enamorus',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.enamorus.rite-pour-held',
      'legendary.enamorus.rite-pour-unheld',
      'legendary.enamorus.rite-bloom-held',
      'legendary.enamorus.rite-bloom-unheld',
      'legendary.enamorus.rite-hearth-held',
      'legendary.enamorus.rite-hearth-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.enamorus.reveal-glass',
    scope: 'legendary.enamorus',
    milestone: 'M3',
    allowedFlagWrites: [],
    allowedEffectKinds: ['grantItem'],
  },
  {
    id: 'mythical.darkrai.newmoon-vigil',
    scope: 'mythical.darkrai',
    milestone: 'M3',
    allowedFlagWrites: [
      'mythical.darkrai.watch-one-held',
      'mythical.darkrai.watch-one-unheld',
      'mythical.darkrai.watch-two-held',
      'mythical.darkrai.watch-two-unheld',
      'mythical.darkrai.watch-three-held',
      'mythical.darkrai.watch-three-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'mythical.darkrai.dreamers-fear',
    scope: 'mythical.darkrai',
    milestone: 'M3',
    allowedFlagWrites: [
      'mythical.darkrai.fear-faced',
      'mythical.darkrai.nightmare-lifted',
    ],
    allowedEffectKinds: ['setFlag'],
  },
  {
    id: 'mythical.shaymin.three-thanks',
    scope: 'mythical.shaymin',
    milestone: 'M3',
    allowedFlagWrites: [
      'mythical.shaymin.thanks-seed',
      'mythical.shaymin.thanks-fence',
      'mythical.shaymin.thanks-spring',
      'mythical.shaymin.petal-one',
      'mythical.shaymin.petal-two',
      'mythical.shaymin.petal-three',
    ],
    allowedEffectKinds: ['setFlag'],
  },
  {
    id: 'mythical.shaymin.gratitude-bloom',
    scope: 'mythical.shaymin',
    milestone: 'M3',
    allowedFlagWrites: ['mythical.shaymin.bloom'],
    allowedEffectKinds: ['setFlag'],
  },
  {
    id: 'mythical.arceus.six-stanzas',
    scope: 'mythical.arceus',
    milestone: 'M3',
    allowedFlagWrites: [
      'mythical.arceus.stanza-time',
      'mythical.arceus.stanza-space',
      'mythical.arceus.stanza-antimatter',
      'mythical.arceus.stanza-knowledge',
      'mythical.arceus.stanza-emotion',
      'mythical.arceus.stanza-will',
    ],
    allowedEffectKinds: ['setFlag'],
  },
  {
    id: 'mythical.arceus.unwritten-type',
    scope: 'mythical.arceus',
    milestone: 'M3',
    allowedFlagWrites: ['mythical.arceus.unwritten-type'],
    allowedEffectKinds: ['setFlag'],
  },
  {
    id: 'legendary.type-null.suppression-array',
    scope: 'legendary.type-null',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.type-null.signal-first-held',
      'legendary.type-null.signal-first-unheld',
      'legendary.type-null.signal-second-held',
      'legendary.type-null.signal-second-unheld',
      'legendary.type-null.signal-third-held',
      'legendary.type-null.signal-third-unheld',
      'legendary.type-null.key-first-held',
      'legendary.type-null.key-first-unheld',
      'legendary.type-null.key-second-held',
      'legendary.type-null.key-second-unheld',
      'legendary.type-null.key-third-held',
      'legendary.type-null.key-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.silvally.memory-cradle',
    scope: 'legendary.silvally',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.silvally.sign-first-held',
      'legendary.silvally.sign-first-unheld',
      'legendary.silvally.sign-second-held',
      'legendary.silvally.sign-second-unheld',
      'legendary.silvally.sign-third-held',
      'legendary.silvally.sign-third-unheld',
      'legendary.silvally.crest-first-held',
      'legendary.silvally.crest-first-unheld',
      'legendary.silvally.crest-second-held',
      'legendary.silvally.crest-second-unheld',
      'legendary.silvally.crest-third-held',
      'legendary.silvally.crest-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.tapu-koko.storm-duel',
    scope: 'legendary.tapu-koko',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.tapu-koko.tide-mark-first-held',
      'legendary.tapu-koko.tide-mark-first-unheld',
      'legendary.tapu-koko.tide-mark-second-held',
      'legendary.tapu-koko.tide-mark-second-unheld',
      'legendary.tapu-koko.tide-mark-third-held',
      'legendary.tapu-koko.tide-mark-third-unheld',
      'legendary.tapu-koko.rod-first-held',
      'legendary.tapu-koko.rod-first-unheld',
      'legendary.tapu-koko.rod-second-held',
      'legendary.tapu-koko.rod-second-unheld',
      'legendary.tapu-koko.rod-third-held',
      'legendary.tapu-koko.rod-third-unheld',
      'legendary.tapu-koko.parry-first-held',
      'legendary.tapu-koko.parry-first-unheld',
      'legendary.tapu-koko.parry-second-held',
      'legendary.tapu-koko.parry-second-unheld',
      'legendary.tapu-koko.parry-third-held',
      'legendary.tapu-koko.parry-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.tapu-lele.life-mending',
    scope: 'legendary.tapu-lele',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.tapu-lele.cutting-first-held',
      'legendary.tapu-lele.cutting-first-unheld',
      'legendary.tapu-lele.cutting-second-held',
      'legendary.tapu-lele.cutting-second-unheld',
      'legendary.tapu-lele.cutting-third-held',
      'legendary.tapu-lele.cutting-third-unheld',
      'legendary.tapu-lele.graft-first-held',
      'legendary.tapu-lele.graft-first-unheld',
      'legendary.tapu-lele.graft-second-held',
      'legendary.tapu-lele.graft-second-unheld',
      'legendary.tapu-lele.graft-third-held',
      'legendary.tapu-lele.graft-third-unheld',
      'legendary.tapu-lele.outlet-first-held',
      'legendary.tapu-lele.outlet-first-unheld',
      'legendary.tapu-lele.outlet-second-held',
      'legendary.tapu-lele.outlet-second-unheld',
      'legendary.tapu-lele.outlet-third-held',
      'legendary.tapu-lele.outlet-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.solgaleo.sun-reed-dawn',
    scope: 'legendary.solgaleo',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.solgaleo.segment-sunset-held',
      'legendary.solgaleo.segment-sunset-unheld',
      'legendary.solgaleo.segment-eclipse-held',
      'legendary.solgaleo.segment-eclipse-unheld',
      'legendary.solgaleo.segment-sunrise-held',
      'legendary.solgaleo.segment-sunrise-unheld',
      'legendary.solgaleo.stone-sunset-held',
      'legendary.solgaleo.stone-sunset-unheld',
      'legendary.solgaleo.stone-eclipse-held',
      'legendary.solgaleo.stone-eclipse-unheld',
      'legendary.solgaleo.stone-sunrise-held',
      'legendary.solgaleo.stone-sunrise-unheld',
      'legendary.solgaleo.sun-reed-restored',
    ],
    allowedEffectKinds: ['choose', 'setFlag'],
  },
  {
    id: 'legendary.lunala.moon-phase-vigil',
    scope: 'legendary.lunala',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.lunala.lens-new-held',
      'legendary.lunala.lens-new-unheld',
      'legendary.lunala.lens-half-held',
      'legendary.lunala.lens-half-unheld',
      'legendary.lunala.lens-full-held',
      'legendary.lunala.lens-full-unheld',
      'legendary.lunala.clock-new-held',
      'legendary.lunala.clock-new-unheld',
      'legendary.lunala.clock-half-held',
      'legendary.lunala.clock-half-unheld',
      'legendary.lunala.clock-full-held',
      'legendary.lunala.clock-full-unheld',
      'legendary.lunala.vigil-new-held',
      'legendary.lunala.vigil-new-unheld',
      'legendary.lunala.vigil-half-held',
      'legendary.lunala.vigil-half-unheld',
      'legendary.lunala.vigil-full-held',
      'legendary.lunala.vigil-full-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.necrozma.prism-wound',
    scope: 'legendary.necrozma',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.necrozma.shard-crystal-held',
      'legendary.necrozma.shard-crystal-unheld',
      'legendary.necrozma.shard-sun-held',
      'legendary.necrozma.shard-sun-unheld',
      'legendary.necrozma.shard-moon-held',
      'legendary.necrozma.shard-moon-unheld',
      'legendary.necrozma.gate-crystal-held',
      'legendary.necrozma.gate-crystal-unheld',
      'legendary.necrozma.gate-sun-held',
      'legendary.necrozma.gate-sun-unheld',
      'legendary.necrozma.gate-moon-held',
      'legendary.necrozma.gate-moon-unheld',
      'legendary.necrozma.wound-crystal-held',
      'legendary.necrozma.wound-crystal-unheld',
      'legendary.necrozma.wound-sun-held',
      'legendary.necrozma.wound-sun-unheld',
      'legendary.necrozma.wound-moon-held',
      'legendary.necrozma.wound-moon-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'mythical.magearna.soul-heart-winding',
    scope: 'mythical.magearna',
    milestone: 'M3',
    allowedFlagWrites: [
      'mythical.magearna.heart-gear-held',
      'mythical.magearna.heart-gear-unheld',
      'mythical.magearna.heart-spring-held',
      'mythical.magearna.heart-spring-unheld',
      'mythical.magearna.heart-core-held',
      'mythical.magearna.heart-core-unheld',
      'mythical.magearna.wind-gear-held',
      'mythical.magearna.wind-gear-unheld',
      'mythical.magearna.wind-spring-held',
      'mythical.magearna.wind-spring-unheld',
      'mythical.magearna.wind-core-held',
      'mythical.magearna.wind-core-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.tapu-bulu.festival-seeds',
    scope: 'legendary.tapu-bulu',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.tapu-bulu.seed-first-fruit-held',
      'legendary.tapu-bulu.seed-first-fruit-unheld',
      'legendary.tapu-bulu.seed-blossom-held',
      'legendary.tapu-bulu.seed-blossom-unheld',
      'legendary.tapu-bulu.seed-grain-held',
      'legendary.tapu-bulu.seed-grain-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.tapu-bulu.harvest-offerings',
    scope: 'legendary.tapu-bulu',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.tapu-bulu.offering-first-fruit-held',
      'legendary.tapu-bulu.offering-first-fruit-unheld',
      'legendary.tapu-bulu.offering-blossom-held',
      'legendary.tapu-bulu.offering-blossom-unheld',
      'legendary.tapu-bulu.offering-grain-held',
      'legendary.tapu-bulu.offering-grain-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.tapu-bulu.festival-kindling',
    scope: 'legendary.tapu-bulu',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.tapu-bulu.fire-first-fruit-held',
      'legendary.tapu-bulu.fire-first-fruit-unheld',
      'legendary.tapu-bulu.fire-blossom-held',
      'legendary.tapu-bulu.fire-blossom-unheld',
      'legendary.tapu-bulu.fire-grain-held',
      'legendary.tapu-bulu.fire-grain-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.tapu-fini.tide-marks',
    scope: 'legendary.tapu-fini',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.tapu-fini.tide-ebb',
      'legendary.tapu-fini.tide-slack',
      'legendary.tapu-fini.tide-flood',
    ],
    allowedEffectKinds: ['setFlag'],
  },
  {
    id: 'legendary.tapu-fini.soul-lantern',
    scope: 'legendary.tapu-fini',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.tapu-fini.veil-ebb-held',
      'legendary.tapu-fini.veil-ebb-unheld',
      'legendary.tapu-fini.veil-slack-held',
      'legendary.tapu-fini.veil-slack-unheld',
      'legendary.tapu-fini.veil-flood-held',
      'legendary.tapu-fini.veil-flood-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.tapu-fini.mist-passage',
    scope: 'legendary.tapu-fini',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.tapu-fini.tide-stone-ebb-held',
      'legendary.tapu-fini.tide-stone-ebb-unheld',
      'legendary.tapu-fini.tide-stone-slack-held',
      'legendary.tapu-fini.tide-stone-slack-unheld',
      'legendary.tapu-fini.tide-stone-flood-held',
      'legendary.tapu-fini.tide-stone-flood-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.cosmog.star-signs',
    scope: 'legendary.cosmog',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.cosmog.star-sign-light',
      'legendary.cosmog.star-sign-warmth',
      'legendary.cosmog.star-sign-stillness',
    ],
    allowedEffectKinds: ['setFlag'],
  },
  {
    id: 'legendary.cosmog.cradle-calm',
    scope: 'legendary.cosmog',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.cosmog.offering-light-held',
      'legendary.cosmog.offering-light-unheld',
      'legendary.cosmog.offering-warmth-held',
      'legendary.cosmog.offering-warmth-unheld',
      'legendary.cosmog.offering-stillness-held',
      'legendary.cosmog.offering-stillness-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.cosmog.oasis-lamps',
    scope: 'legendary.cosmog',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.cosmog.lamp-light-held',
      'legendary.cosmog.lamp-light-unheld',
      'legendary.cosmog.lamp-warmth-held',
      'legendary.cosmog.lamp-warmth-unheld',
      'legendary.cosmog.lamp-stillness-held',
      'legendary.cosmog.lamp-stillness-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.cosmoem.star-mirrors',
    scope: 'legendary.cosmoem',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.cosmoem.mirror-first-held',
      'legendary.cosmoem.mirror-first-unheld',
      'legendary.cosmoem.mirror-second-held',
      'legendary.cosmoem.mirror-second-unheld',
      'legendary.cosmoem.mirror-third-held',
      'legendary.cosmoem.mirror-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.cosmoem.starlight-tithe',
    scope: 'legendary.cosmoem',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.cosmoem.tithe-first-held',
      'legendary.cosmoem.tithe-first-unheld',
      'legendary.cosmoem.tithe-second-held',
      'legendary.cosmoem.tithe-second-unheld',
      'legendary.cosmoem.tithe-third-held',
      'legendary.cosmoem.tithe-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.cosmoem.meteor-wards',
    scope: 'legendary.cosmoem',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.cosmoem.ward-first-held',
      'legendary.cosmoem.ward-first-unheld',
      'legendary.cosmoem.ward-second-held',
      'legendary.cosmoem.ward-second-unheld',
      'legendary.cosmoem.ward-third-held',
      'legendary.cosmoem.ward-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'mythical.hoopa.three-ring-marks',
    scope: 'mythical.hoopa',
    milestone: 'M3',
    allowedFlagWrites: [
      'mythical.hoopa.anchor-sinkhole-held',
      'mythical.hoopa.anchor-sinkhole-unheld',
      'mythical.hoopa.anchor-tombs-held',
      'mythical.hoopa.anchor-tombs-unheld',
      'mythical.hoopa.anchor-deadline-held',
      'mythical.hoopa.anchor-deadline-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'mythical.hoopa.ringed-hoard',
    scope: 'mythical.hoopa',
    milestone: 'M3',
    allowedFlagWrites: [
      'mythical.hoopa.gate-oasis-held',
      'mythical.hoopa.gate-oasis-unheld',
      'mythical.hoopa.gate-works-held',
      'mythical.hoopa.gate-works-unheld',
      'mythical.hoopa.gate-port-held',
      'mythical.hoopa.gate-port-unheld',
      'mythical.hoopa.seal-piece-oasis',
      'mythical.hoopa.seal-piece-works',
      'mythical.hoopa.seal-piece-port',
    ],
    allowedEffectKinds: ['choose', 'setFlag'],
  },
  {
    id: 'mythical.hoopa.hoard-returned',
    scope: 'mythical.hoopa',
    milestone: 'M3',
    allowedFlagWrites: [
      'mythical.hoopa.treasure-oasis-held',
      'mythical.hoopa.treasure-oasis-unheld',
      'mythical.hoopa.treasure-works-held',
      'mythical.hoopa.treasure-works-unheld',
      'mythical.hoopa.treasure-port-held',
      'mythical.hoopa.treasure-port-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'mythical.volcanion.three-survey-marks',
    scope: 'mythical.volcanion',
    milestone: 'M3',
    allowedFlagWrites: [
      'mythical.volcanion.survey-south-foot-held',
      'mythical.volcanion.survey-south-foot-unheld',
      'mythical.volcanion.survey-high-marker-held',
      'mythical.volcanion.survey-high-marker-unheld',
      'mythical.volcanion.survey-cave-rim-held',
      'mythical.volcanion.survey-cave-rim-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'mythical.volcanion.level-ground-vent',
    scope: 'mythical.volcanion',
    milestone: 'M3',
    allowedFlagWrites: [
      'mythical.volcanion.vent-channel-south-foot-held',
      'mythical.volcanion.vent-channel-south-foot-unheld',
      'mythical.volcanion.vent-channel-high-marker-held',
      'mythical.volcanion.vent-channel-high-marker-unheld',
      'mythical.volcanion.vent-channel-cave-rim-held',
      'mythical.volcanion.vent-channel-cave-rim-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'mythical.volcanion.springs-return',
    scope: 'mythical.volcanion',
    milestone: 'M3',
    allowedFlagWrites: [
      'mythical.volcanion.spring-gate-south-foot-held',
      'mythical.volcanion.spring-gate-south-foot-unheld',
      'mythical.volcanion.spring-gate-high-marker-held',
      'mythical.volcanion.spring-gate-high-marker-unheld',
      'mythical.volcanion.spring-gate-cave-rim-held',
      'mythical.volcanion.spring-gate-cave-rim-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.cresselia.lunar-bower',
    scope: 'legendary.cresselia',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.cresselia.dream-toy',
      'legendary.cresselia.dream-notes',
      'legendary.cresselia.dream-net',
      'legendary.cresselia.bud-toy-open',
      'legendary.cresselia.bud-notes-open',
      'legendary.cresselia.bud-net-open',
      'legendary.cresselia.bloom-toy',
      'legendary.cresselia.bloom-notes',
      'legendary.cresselia.bloom-net',
    ],
    allowedEffectKinds: ['setFlag'],
  },
  {
    id: 'mythical.phione.seas-legend',
    scope: 'mythical.phione',
    milestone: 'M3',
    allowedFlagWrites: [
      'mythical.phione.tablet-return-held',
      'mythical.phione.tablet-return-unheld',
      'mythical.phione.tablet-warmth-held',
      'mythical.phione.tablet-warmth-unheld',
      'mythical.phione.tablet-salt-held',
      'mythical.phione.tablet-salt-unheld',
      'mythical.phione.offering-shell',
      'mythical.phione.offering-stone',
      'mythical.phione.offering-grass',
    ],
    allowedEffectKinds: ['choose', 'setFlag'],
  },
  {
    id: 'mythical.manaphy.sea-crown',
    scope: 'mythical.manaphy',
    milestone: 'M3',
    allowedFlagWrites: [
      'mythical.manaphy.reunion-1',
      'mythical.manaphy.reunion-2',
      'mythical.manaphy.reunion-3',
      'mythical.manaphy.petal-1-open',
      'mythical.manaphy.petal-2-open',
      'mythical.manaphy.petal-3-open',
      'mythical.manaphy.inner-crown-open',
      'mythical.manaphy.central-altar',
    ],
    allowedEffectKinds: ['setFlag'],
  },
  {
    id: 'mythical.manaphy.prince-of-the-sea',
    scope: 'mythical.manaphy',
    milestone: 'M3',
    allowedFlagWrites: ['mythical.manaphy.hatched'],
    allowedEffectKinds: ['acquireUnique', 'setFlag'],
  },
  {
    id: 'mythical.marshadow.shadow-trace',
    scope: 'mythical.marshadow',
    milestone: 'M3',
    allowedFlagWrites: [
      'mythical.marshadow.stance-1-held',
      'mythical.marshadow.stance-1-unheld',
      'mythical.marshadow.stance-2-held',
      'mythical.marshadow.stance-2-unheld',
      'mythical.marshadow.stance-3-held',
      'mythical.marshadow.stance-3-unheld',
      'mythical.marshadow.trace-1-held',
      'mythical.marshadow.trace-1-unheld',
      'mythical.marshadow.trace-2-held',
      'mythical.marshadow.trace-2-unheld',
      'mythical.marshadow.trace-3-held',
      'mythical.marshadow.trace-3-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'mythical.zeraora.lightning-redirection',
    scope: 'mythical.zeraora',
    milestone: 'M3',
    allowedFlagWrites: [
      'mythical.zeraora.rod-key-1-held',
      'mythical.zeraora.rod-key-1-unheld',
      'mythical.zeraora.rod-key-2-held',
      'mythical.zeraora.rod-key-2-unheld',
      'mythical.zeraora.rod-key-3-held',
      'mythical.zeraora.rod-key-3-unheld',
      'mythical.zeraora.redirection-1-held',
      'mythical.zeraora.redirection-1-unheld',
      'mythical.zeraora.redirection-2-held',
      'mythical.zeraora.redirection-2-unheld',
      'mythical.zeraora.redirection-3-held',
      'mythical.zeraora.redirection-3-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'mythical.meltan.sluice-box',
    scope: 'mythical.meltan',
    milestone: 'M3',
    allowedFlagWrites: [
      'mythical.meltan.tide-screw-1-held',
      'mythical.meltan.tide-screw-1-unheld',
      'mythical.meltan.tide-screw-2-held',
      'mythical.meltan.tide-screw-2-unheld',
      'mythical.meltan.tide-screw-3-held',
      'mythical.meltan.tide-screw-3-unheld',
      'mythical.meltan.seal-1-held',
      'mythical.meltan.seal-1-unheld',
      'mythical.meltan.seal-2-held',
      'mythical.meltan.seal-2-unheld',
      'mythical.meltan.seal-3-held',
      'mythical.meltan.seal-3-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'mythical.melmetal.living-forge',
    scope: 'mythical.melmetal',
    milestone: 'M3',
    allowedFlagWrites: [
      'mythical.melmetal.heart-1-held',
      'mythical.melmetal.heart-1-unheld',
      'mythical.melmetal.heart-2-held',
      'mythical.melmetal.heart-2-unheld',
      'mythical.melmetal.heart-3-held',
      'mythical.melmetal.heart-3-unheld',
      'mythical.melmetal.forge-1-held',
      'mythical.melmetal.forge-1-unheld',
      'mythical.melmetal.forge-2-held',
      'mythical.melmetal.forge-2-unheld',
      'mythical.melmetal.forge-3-held',
      'mythical.melmetal.forge-3-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.urshifu.armors-purpose',
    scope: 'legendary.urshifu',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.urshifu.watch-post-one-held',
      'legendary.urshifu.watch-post-one-unheld',
      'legendary.urshifu.watch-post-two-held',
      'legendary.urshifu.watch-post-two-unheld',
      'legendary.urshifu.watch-post-three-held',
      'legendary.urshifu.watch-post-three-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.urshifu.champion-form',
    scope: 'legendary.urshifu',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.urshifu.form-advance-held',
      'legendary.urshifu.form-advance-unheld',
      'legendary.urshifu.form-guard-held',
      'legendary.urshifu.form-guard-unheld',
      'legendary.urshifu.form-strike-held',
      'legendary.urshifu.form-strike-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.urshifu.cliff-race',
    scope: 'legendary.urshifu',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.urshifu.cliff-gate-one-held',
      'legendary.urshifu.cliff-gate-one-unheld',
      'legendary.urshifu.cliff-gate-two-held',
      'legendary.urshifu.cliff-gate-two-unheld',
      'legendary.urshifu.cliff-gate-three-held',
      'legendary.urshifu.cliff-gate-three-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'mythical.zarude.packs-trust',
    scope: 'mythical.zarude',
    milestone: 'M3',
    allowedFlagWrites: [
      'mythical.zarude.vine-station-one-held',
      'mythical.zarude.vine-station-one-unheld',
      'mythical.zarude.vine-station-two-held',
      'mythical.zarude.vine-station-two-unheld',
      'mythical.zarude.vine-station-three-held',
      'mythical.zarude.vine-station-three-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'mythical.zarude.green-pact',
    scope: 'mythical.zarude',
    milestone: 'M3',
    allowedFlagWrites: [
      'mythical.zarude.boundary-stone-one-held',
      'mythical.zarude.boundary-stone-one-unheld',
      'mythical.zarude.boundary-stone-two-held',
      'mythical.zarude.boundary-stone-two-unheld',
      'mythical.zarude.boundary-stone-three-held',
      'mythical.zarude.boundary-stone-three-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.regieleki.three-pylons',
    scope: 'legendary.regieleki',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.regieleki.pylon-one-held',
      'legendary.regieleki.pylon-one-unheld',
      'legendary.regieleki.pylon-two-held',
      'legendary.regieleki.pylon-two-unheld',
      'legendary.regieleki.pylon-three-held',
      'legendary.regieleki.pylon-three-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.regieleki.ringed-current',
    scope: 'legendary.regieleki',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.regieleki.ring-one-held',
      'legendary.regieleki.ring-one-unheld',
      'legendary.regieleki.ring-two-held',
      'legendary.regieleki.ring-two-unheld',
      'legendary.regieleki.ring-three-held',
      'legendary.regieleki.ring-three-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.regieleki.later-stanza',
    scope: 'legendary.regieleki',
    milestone: 'M3',
    allowedFlagWrites: ['legendary.regieleki.testament-read'],
    allowedEffectKinds: ['setFlag'],
  },
  {
    id: 'legendary.regidrago.three-crystal-seams',
    scope: 'legendary.regidrago',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.regidrago.seam-one-held',
      'legendary.regidrago.seam-one-unheld',
      'legendary.regidrago.seam-two-held',
      'legendary.regidrago.seam-two-unheld',
      'legendary.regidrago.seam-three-held',
      'legendary.regidrago.seam-three-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.regidrago.unfinished-head',
    scope: 'legendary.regidrago',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.regidrago.crystal-one-held',
      'legendary.regidrago.crystal-one-unheld',
      'legendary.regidrago.crystal-two-held',
      'legendary.regidrago.crystal-two-unheld',
      'legendary.regidrago.crystal-three-held',
      'legendary.regidrago.crystal-three-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.regidrago.later-stanza',
    scope: 'legendary.regidrago',
    milestone: 'M3',
    allowedFlagWrites: ['legendary.regidrago.testament-read'],
    allowedEffectKinds: ['setFlag'],
  },
  {
    id: 'legendary.zacian.three-illusion-marks',
    scope: 'legendary.zacian',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.zacian.illusion-mark-first-held',
      'legendary.zacian.illusion-mark-first-unheld',
      'legendary.zacian.illusion-mark-second-held',
      'legendary.zacian.illusion-mark-second-unheld',
      'legendary.zacian.illusion-mark-third-held',
      'legendary.zacian.illusion-mark-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.zacian.weald-of-illusions',
    scope: 'legendary.zacian',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.zacian.illusion-court-first-held',
      'legendary.zacian.illusion-court-first-unheld',
      'legendary.zacian.illusion-court-second-held',
      'legendary.zacian.illusion-court-second-unheld',
      'legendary.zacian.illusion-court-third-held',
      'legendary.zacian.illusion-court-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.zamazenta.three-gate-locks',
    scope: 'legendary.zamazenta',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.zamazenta.gate-lock-first-held',
      'legendary.zamazenta.gate-lock-first-unheld',
      'legendary.zamazenta.gate-lock-second-held',
      'legendary.zamazenta.gate-lock-second-unheld',
      'legendary.zamazenta.gate-lock-third-held',
      'legendary.zamazenta.gate-lock-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.zamazenta.held-gate',
    scope: 'legendary.zamazenta',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.zamazenta.wave-first-held',
      'legendary.zamazenta.wave-first-unheld',
      'legendary.zamazenta.wave-second-held',
      'legendary.zamazenta.wave-second-unheld',
      'legendary.zamazenta.wave-third-held',
      'legendary.zamazenta.wave-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.eternatus.three-star-wells',
    scope: 'legendary.eternatus',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.eternatus.ring-well-first-held',
      'legendary.eternatus.ring-well-first-unheld',
      'legendary.eternatus.ring-well-second-held',
      'legendary.eternatus.ring-well-second-unheld',
      'legendary.eternatus.ring-well-third-held',
      'legendary.eternatus.ring-well-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.eternatus.star-wardens-seal',
    scope: 'legendary.eternatus',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.eternatus.crater-stone-first-held',
      'legendary.eternatus.crater-stone-first-unheld',
      'legendary.eternatus.crater-stone-second-held',
      'legendary.eternatus.crater-stone-second-unheld',
      'legendary.eternatus.crater-stone-third-held',
      'legendary.eternatus.crater-stone-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.eternatus.star-rain-descent',
    scope: 'legendary.eternatus',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.eternatus.shaft-seal-first-held',
      'legendary.eternatus.shaft-seal-first-unheld',
      'legendary.eternatus.shaft-seal-second-held',
      'legendary.eternatus.shaft-seal-second-unheld',
      'legendary.eternatus.shaft-seal-third-held',
      'legendary.eternatus.shaft-seal-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.kubfu.three-breaths',
    scope: 'legendary.kubfu',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.kubfu.breath-earth-held',
      'legendary.kubfu.breath-earth-unheld',
      'legendary.kubfu.breath-water-held',
      'legendary.kubfu.breath-water-unheld',
      'legendary.kubfu.breath-air-held',
      'legendary.kubfu.breath-air-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.kubfu.cubs-trail',
    scope: 'legendary.kubfu',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.kubfu.trail-breath-held',
      'legendary.kubfu.trail-breath-unheld',
      'legendary.kubfu.trail-stance-held',
      'legendary.kubfu.trail-stance-unheld',
      'legendary.kubfu.trail-strike-held',
      'legendary.kubfu.trail-strike-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.kubfu.deliver-scroll',
    scope: 'legendary.kubfu',
    milestone: 'M3',
    allowedFlagWrites: [],
    allowedEffectKinds: ['grantItem'],
  },
  {
    id: 'legendary.xerneas.rootheart-planting',
    scope: 'legendary.xerneas',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.xerneas.plant-orchard-held',
      'legendary.xerneas.plant-orchard-unheld',
      'legendary.xerneas.plant-mist-held',
      'legendary.xerneas.plant-mist-unheld',
      'legendary.xerneas.plant-root-held',
      'legendary.xerneas.plant-root-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.xerneas.turning-read',
    scope: 'legendary.xerneas',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.xerneas.dial-life-held',
      'legendary.xerneas.dial-life-unheld',
      'legendary.xerneas.dial-loss-held',
      'legendary.xerneas.dial-loss-unheld',
      'legendary.xerneas.dial-order-held',
      'legendary.xerneas.dial-order-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.yveltal.three-borrowed-years',
    scope: 'legendary.yveltal',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.yveltal.year-reed-fisher',
      'legendary.yveltal.year-reed-scholar',
      'legendary.yveltal.year-reed-child',
    ],
    allowedEffectKinds: ['setFlag'],
  },
  {
    id: 'legendary.yveltal.last-lantern-wake',
    scope: 'legendary.yveltal',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.yveltal.wake-ebb-held',
      'legendary.yveltal.wake-ebb-unheld',
      'legendary.yveltal.wake-slack-held',
      'legendary.yveltal.wake-slack-unheld',
      'legendary.yveltal.wake-flood-held',
      'legendary.yveltal.wake-flood-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.yveltal.sea-wall-drains',
    scope: 'legendary.yveltal',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.yveltal.drain-ebb-held',
      'legendary.yveltal.drain-ebb-unheld',
      'legendary.yveltal.drain-slack-held',
      'legendary.yveltal.drain-slack-unheld',
      'legendary.yveltal.drain-flood-held',
      'legendary.yveltal.drain-flood-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.zygarde.three-cell-caches',
    scope: 'legendary.zygarde',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.zygarde.cell-underthroat',
      'legendary.zygarde.cell-crystal',
      'legendary.zygarde.cell-sealed-ruin',
    ],
    allowedEffectKinds: ['setFlag'],
  },
  {
    id: 'legendary.zygarde.ordering-count',
    scope: 'legendary.zygarde',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.zygarde.stone-life-held',
      'legendary.zygarde.stone-life-unheld',
      'legendary.zygarde.stone-loss-held',
      'legendary.zygarde.stone-loss-unheld',
      'legendary.zygarde.stone-order-held',
      'legendary.zygarde.stone-order-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.zygarde.flooded-verdict',
    scope: 'legendary.zygarde',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.zygarde.vent-life-held',
      'legendary.zygarde.vent-life-unheld',
      'legendary.zygarde.vent-loss-held',
      'legendary.zygarde.vent-loss-unheld',
      'legendary.zygarde.vent-order-held',
      'legendary.zygarde.vent-order-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.okidogi.small-dogs-paw',
    scope: 'legendary.okidogi',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.okidogi.vow-bone-held',
      'legendary.okidogi.vow-ribbon-held',
      'legendary.okidogi.vow-fire-held',
      'legendary.okidogi.vow-bone-unheld',
      'legendary.okidogi.vow-ribbon-unheld',
      'legendary.okidogi.vow-fire-unheld',
      'legendary.okidogi.trail-followed',
      'legendary.okidogi.dog-fed',
      'legendary.okidogi.dog-unfed',
      'legendary.okidogi.paw-held',
      'legendary.okidogi.paw-unheld',
    ],
    allowedEffectKinds: ['setFlag', 'choose'],
  },
  {
    id: 'legendary.munkidori.whispering-well',
    scope: 'legendary.munkidori',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.munkidori.forecast-success-held',
      'legendary.munkidori.forecast-safety-held',
      'legendary.munkidori.forecast-rival-held',
      'legendary.munkidori.mouth-1-held',
      'legendary.munkidori.mouth-2-held',
      'legendary.munkidori.mouth-3-held',
      'legendary.munkidori.answer-success-held',
      'legendary.munkidori.answer-safety-held',
      'legendary.munkidori.answer-rival-held',
      'legendary.munkidori.forecast-success-unheld',
      'legendary.munkidori.forecast-safety-unheld',
      'legendary.munkidori.forecast-rival-unheld',
      'legendary.munkidori.mouth-1-unheld',
      'legendary.munkidori.mouth-2-unheld',
      'legendary.munkidori.mouth-3-unheld',
      'legendary.munkidori.answer-success-unheld',
      'legendary.munkidori.answer-safety-unheld',
      'legendary.munkidori.answer-rival-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.fezandipiti.flattering-glass',
    scope: 'legendary.fezandipiti',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.fezandipiti.trinket-1-held',
      'legendary.fezandipiti.trinket-2-held',
      'legendary.fezandipiti.trinket-3-held',
      'legendary.fezandipiti.echo-1-held',
      'legendary.fezandipiti.echo-2-held',
      'legendary.fezandipiti.echo-3-held',
      'legendary.fezandipiti.mirror-1-held',
      'legendary.fezandipiti.mirror-2-held',
      'legendary.fezandipiti.mirror-3-held',
      'legendary.fezandipiti.trinket-1-unheld',
      'legendary.fezandipiti.trinket-2-unheld',
      'legendary.fezandipiti.trinket-3-unheld',
      'legendary.fezandipiti.echo-1-unheld',
      'legendary.fezandipiti.echo-2-unheld',
      'legendary.fezandipiti.echo-3-unheld',
      'legendary.fezandipiti.mirror-1-unheld',
      'legendary.fezandipiti.mirror-2-unheld',
      'legendary.fezandipiti.mirror-3-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.ogerpon.four-mask-ballad',
    scope: 'legendary.ogerpon',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.ogerpon.key-wellspring-held',
      'legendary.ogerpon.key-hearthflame-held',
      'legendary.ogerpon.key-cornerstone-held',
      'legendary.ogerpon.mask-wellspring-held',
      'legendary.ogerpon.mask-hearthflame-held',
      'legendary.ogerpon.mask-cornerstone-held',
      'legendary.ogerpon.stand-wellspring-held',
      'legendary.ogerpon.stand-hearthflame-held',
      'legendary.ogerpon.stand-cornerstone-held',
      'legendary.ogerpon.stand-teal-held',
      'legendary.ogerpon.key-wellspring-unheld',
      'legendary.ogerpon.key-hearthflame-unheld',
      'legendary.ogerpon.key-cornerstone-unheld',
      'legendary.ogerpon.mask-wellspring-unheld',
      'legendary.ogerpon.mask-hearthflame-unheld',
      'legendary.ogerpon.mask-cornerstone-unheld',
      'legendary.ogerpon.stand-wellspring-unheld',
      'legendary.ogerpon.stand-hearthflame-unheld',
      'legendary.ogerpon.stand-cornerstone-unheld',
      'legendary.ogerpon.stand-teal-unheld',
    ],
    allowedEffectKinds: ['choose', 'grantItem'],
  },
  {
    id: 'mythical.pecharunt.request-table',
    scope: 'mythical.pecharunt',
    milestone: 'M3',
    allowedFlagWrites: [
      'mythical.pecharunt.bowl-first-held',
      'mythical.pecharunt.bowl-first-unheld',
      'mythical.pecharunt.bowl-second-held',
      'mythical.pecharunt.bowl-second-unheld',
      'mythical.pecharunt.bowl-third-held',
      'mythical.pecharunt.bowl-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'mythical.pecharunt.mochi-trail',
    scope: 'mythical.pecharunt',
    milestone: 'M3',
    allowedFlagWrites: [
      'mythical.pecharunt.cairn-first-held',
      'mythical.pecharunt.cairn-first-unheld',
      'mythical.pecharunt.cairn-second-held',
      'mythical.pecharunt.cairn-second-unheld',
      'mythical.pecharunt.cairn-third-held',
      'mythical.pecharunt.cairn-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'mythical.pecharunt.rolling-peach',
    scope: 'mythical.pecharunt',
    milestone: 'M3',
    allowedFlagWrites: [
      'mythical.pecharunt.gate-first-held',
      'mythical.pecharunt.gate-first-unheld',
      'mythical.pecharunt.gate-second-held',
      'mythical.pecharunt.gate-second-unheld',
      'mythical.pecharunt.gate-third-held',
      'mythical.pecharunt.gate-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.koraidon.past-echo',
    scope: 'legendary.koraidon',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.koraidon.past-echo-first-held',
      'legendary.koraidon.past-echo-first-unheld',
      'legendary.koraidon.past-echo-second-held',
      'legendary.koraidon.past-echo-second-unheld',
      'legendary.koraidon.past-echo-third-held',
      'legendary.koraidon.past-echo-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.koraidon.two-kings-standoff',
    scope: 'legendary.koraidon',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.koraidon.era-stone-first-held',
      'legendary.koraidon.era-stone-first-unheld',
      'legendary.koraidon.era-stone-second-held',
      'legendary.koraidon.era-stone-second-unheld',
      'legendary.koraidon.era-stone-third-held',
      'legendary.koraidon.era-stone-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.miraidon.future-echo',
    scope: 'legendary.miraidon',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.miraidon.charge-stone-first-held',
      'legendary.miraidon.charge-stone-first-unheld',
      'legendary.miraidon.charge-stone-second-held',
      'legendary.miraidon.charge-stone-second-unheld',
      'legendary.miraidon.charge-stone-third-held',
      'legendary.miraidon.charge-stone-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.miraidon.currents-ground',
    scope: 'legendary.miraidon',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.miraidon.junction-first-held',
      'legendary.miraidon.junction-first-unheld',
      'legendary.miraidon.junction-second-held',
      'legendary.miraidon.junction-second-unheld',
      'legendary.miraidon.junction-third-held',
      'legendary.miraidon.junction-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.terapagos.crystal-steps',
    scope: 'legendary.terapagos',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.terapagos.shelf-first-held',
      'legendary.terapagos.shelf-first-unheld',
      'legendary.terapagos.shelf-second-held',
      'legendary.terapagos.shelf-second-unheld',
      'legendary.terapagos.shelf-third-held',
      'legendary.terapagos.shelf-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.terapagos.harness',
    scope: 'legendary.terapagos',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.terapagos.valve-first-held',
      'legendary.terapagos.valve-first-unheld',
      'legendary.terapagos.valve-second-held',
      'legendary.terapagos.valve-second-unheld',
      'legendary.terapagos.valve-third-held',
      'legendary.terapagos.valve-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.terapagos.long-sleeps-end',
    scope: 'legendary.terapagos',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.terapagos.age-ring-first-held',
      'legendary.terapagos.age-ring-first-unheld',
      'legendary.terapagos.age-ring-second-held',
      'legendary.terapagos.age-ring-second-unheld',
      'legendary.terapagos.age-ring-third-held',
      'legendary.terapagos.age-ring-third-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.wo-chien.scribes-last-line',
    scope: 'legendary.wo-chien',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.wo-chien.deed-greed-held',
      'legendary.wo-chien.deed-greed-unheld',
      'legendary.wo-chien.deed-warning-held',
      'legendary.wo-chien.deed-warning-unheld',
      'legendary.wo-chien.deed-fall-held',
      'legendary.wo-chien.deed-fall-unheld',
      'legendary.wo-chien.stake-one-held',
      'legendary.wo-chien.stake-one-unheld',
      'legendary.wo-chien.stake-two-held',
      'legendary.wo-chien.stake-two-unheld',
      'legendary.wo-chien.stake-three-held',
      'legendary.wo-chien.stake-three-unheld',
      'legendary.wo-chien.stake-four-held',
      'legendary.wo-chien.stake-four-unheld',
      'legendary.wo-chien.pen-greed-held',
      'legendary.wo-chien.pen-greed-unheld',
      'legendary.wo-chien.pen-warning-held',
      'legendary.wo-chien.pen-warning-unheld',
      'legendary.wo-chien.pen-fall-held',
      'legendary.wo-chien.pen-fall-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.chien-pao.hundred-ton-snow-play',
    scope: 'legendary.chien-pao',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.chien-pao.second-half-held',
      'legendary.chien-pao.second-half-unheld',
      'legendary.chien-pao.blade-memory-held',
      'legendary.chien-pao.blade-memory-unheld',
      'legendary.chien-pao.stake-one-held',
      'legendary.chien-pao.stake-one-unheld',
      'legendary.chien-pao.stake-two-held',
      'legendary.chien-pao.stake-two-unheld',
      'legendary.chien-pao.stake-three-held',
      'legendary.chien-pao.stake-three-unheld',
      'legendary.chien-pao.stake-four-held',
      'legendary.chien-pao.stake-four-unheld',
      'legendary.chien-pao.slide-path-one-held',
      'legendary.chien-pao.slide-path-one-unheld',
      'legendary.chien-pao.slide-path-two-held',
      'legendary.chien-pao.slide-path-two-unheld',
      'legendary.chien-pao.slide-path-three-held',
      'legendary.chien-pao.slide-path-three-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.ting-lu.fissure-walk',
    scope: 'legendary.ting-lu',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.ting-lu.vessel-note-held',
      'legendary.ting-lu.vessel-note-unheld',
      'legendary.ting-lu.stake-one-held',
      'legendary.ting-lu.stake-one-unheld',
      'legendary.ting-lu.stake-two-held',
      'legendary.ting-lu.stake-two-unheld',
      'legendary.ting-lu.stake-three-held',
      'legendary.ting-lu.stake-three-unheld',
      'legendary.ting-lu.stake-four-held',
      'legendary.ting-lu.stake-four-unheld',
      'legendary.ting-lu.fissure-bend-one-held',
      'legendary.ting-lu.fissure-bend-one-unheld',
      'legendary.ting-lu.fissure-bend-two-held',
      'legendary.ting-lu.fissure-bend-two-unheld',
      'legendary.ting-lu.fissure-bend-three-held',
      'legendary.ting-lu.fissure-bend-three-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
  {
    id: 'legendary.chi-yu.jade-swim',
    scope: 'legendary.chi-yu',
    milestone: 'M3',
    allowedFlagWrites: [
      'legendary.chi-yu.bidding-post-one-held',
      'legendary.chi-yu.bidding-post-one-unheld',
      'legendary.chi-yu.bidding-post-two-held',
      'legendary.chi-yu.bidding-post-two-unheld',
      'legendary.chi-yu.bidding-post-three-held',
      'legendary.chi-yu.bidding-post-three-unheld',
      'legendary.chi-yu.stake-one-held',
      'legendary.chi-yu.stake-one-unheld',
      'legendary.chi-yu.stake-two-held',
      'legendary.chi-yu.stake-two-unheld',
      'legendary.chi-yu.stake-three-held',
      'legendary.chi-yu.stake-three-unheld',
      'legendary.chi-yu.stake-four-held',
      'legendary.chi-yu.stake-four-unheld',
      'legendary.chi-yu.bridge-mark-one-held',
      'legendary.chi-yu.bridge-mark-one-unheld',
      'legendary.chi-yu.bridge-mark-two-held',
      'legendary.chi-yu.bridge-mark-two-unheld',
      'legendary.chi-yu.bridge-mark-three-held',
      'legendary.chi-yu.bridge-mark-three-unheld',
    ],
    allowedEffectKinds: ['choose'],
  },
];
