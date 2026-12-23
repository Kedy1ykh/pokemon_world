import { z } from 'zod';
import { statIdSchema, typeIdSchema } from './base-tables';
import { timePhaseSchema, weatherStateIdSchema, zoneIdSchema } from './encounters';
import { itemIdSchema } from './items';
import { speciesIdSchema } from './species';

export const EVOLUTION_FAMILY_ID = 'evolutions' as const;
export const EVOLUTION_GRAPH_FAMILY_ID = 'evolution-graph' as const;

const referenceIdSchema = z.string().regex(/^[a-z][a-z0-9-]*$/);

export const EVOLUTION_METHODS = [
  'level-up',
  'use-item',
  'friendship',
  'level-up-move',
  'special',
  'choice',
] as const;
export type EvolutionMethod = (typeof EVOLUTION_METHODS)[number];
export const evolutionMethodSchema = z.enum(EVOLUTION_METHODS);

export const EVOLUTION_RELATIONS = ['greater', 'less', 'equal'] as const;
export type EvolutionRelation = (typeof EVOLUTION_RELATIONS)[number];

export const EVOLUTION_GENDERS = ['male', 'female'] as const;
export type EvolutionGender = (typeof EVOLUTION_GENDERS)[number];

/**
 * Party content that an evolution condition may require. Each variant is a
 * fact about the player's current party; nothing here reaches for another
 * game, save, or clock.
 */
export const evolutionPartyRequirementSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('species'), speciesId: speciesIdSchema }),
  z.strictObject({ kind: z.literal('type'), typeId: typeIdSchema }),
  z.strictObject({ kind: z.literal('leader'), speciesId: speciesIdSchema }),
  z.strictObject({ kind: z.literal('free-slot') }),
]);
export type EvolutionPartyRequirement = z.infer<
  typeof evolutionPartyRequirementSchema
>;

/**
 * The closed offline condition union. Every kind is a fact that the shipped
 * game can supply from an owned instance, party, zone, or zone cycle. Trade,
 * connectivity, a second game, and real-world clocks are deliberately absent.
 * `designText` on an outcome is the research prose retained for audit.
 */
export const evolutionConditionSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('level'),
    level: z.number().int().min(1).max(100),
  }),
  z.strictObject({
    kind: z.literal('friendship'),
    minimum: z.number().int().min(0).max(255),
  }),
  z.strictObject({
    kind: z.literal('known-move'),
    moveId: referenceIdSchema,
  }),
  z.strictObject({
    kind: z.literal('known-move-type'),
    typeId: typeIdSchema,
  }),
  z.strictObject({
    kind: z.literal('time'),
    phases: z
      .array(timePhaseSchema)
      .min(1)
      .refine((phases) => new Set(phases).size === phases.length, {
        message: 'Time phases must be unique.',
      }),
  }),
  z.strictObject({
    kind: z.literal('zone'),
    zoneId: zoneIdSchema,
  }),
  z.strictObject({
    kind: z.literal('weather'),
    states: z
      .array(weatherStateIdSchema)
      .min(1)
      .refine((states) => new Set(states).size === states.length, {
        message: 'Weather states must be unique.',
      }),
  }),
  z.strictObject({
    kind: z.literal('gender'),
    gender: z.enum(EVOLUTION_GENDERS),
  }),
  z.strictObject({
    kind: z.literal('stat-compare'),
    left: statIdSchema,
    right: statIdSchema,
    relation: z.enum(EVOLUTION_RELATIONS),
  }),
  z.strictObject({
    kind: z.literal('party'),
    requirement: evolutionPartyRequirementSchema,
  }),
  z.strictObject({
    kind: z.literal('nature'),
    natures: z
      .array(referenceIdSchema)
      .min(1)
      .refine((natures) => new Set(natures).size === natures.length, {
        message: 'Nature ids must be unique.',
      }),
  }),
  z.strictObject({
    kind: z.literal('recoil-damage'),
    minimum: z.number().int().positive(),
  }),
  z.strictObject({
    kind: z.literal('coins'),
    itemId: itemIdSchema,
    minimum: z.number().int().positive(),
  }),
  z.strictObject({
    kind: z.literal('steps'),
    minimum: z.number().int().positive(),
    inParty: z.literal(true),
  }),
  z.strictObject({
    kind: z.literal('damage-taken'),
    minimum: z.number().int().positive(),
    zoneId: zoneIdSchema,
    site: referenceIdSchema,
  }),
  z.strictObject({
    kind: z.literal('critical-hits'),
    count: z.number().int().positive(),
    inOneBattle: z.literal(true),
  }),
  z.strictObject({
    kind: z.literal('defeated-species'),
    speciesId: speciesIdSchema,
    count: z.number().int().positive(),
  }),
  z.strictObject({
    kind: z.literal('ability'),
    abilityId: referenceIdSchema,
    present: z.boolean(),
  }),
]);
export type EvolutionCondition = z.infer<typeof evolutionConditionSchema>;

export const evolutionItemUseSchema = z.strictObject({
  itemId: itemIdSchema,
  consumed: z.literal(true),
});
export type EvolutionItemUse = z.infer<typeof evolutionItemUseSchema>;

export const evolutionChoiceGroupSchema = z.strictObject({
  id: referenceIdSchema,
  options: z
    .array(speciesIdSchema)
    .min(2)
    .refine((options) => new Set(options).size === options.length, {
      message: 'Choice group options must be unique.',
    }),
});
export type EvolutionChoiceGroup = z.infer<typeof evolutionChoiceGroupSchema>;

export const UNIQUE_SLOT_FILL_RULES = ['fills-if-free'] as const;
export type UniqueSlotFillRule = (typeof UNIQUE_SLOT_FILL_RULES)[number];

const evolutionOutcomeBaseSchema = z.strictObject({
  id: referenceIdSchema,
  sourceFormKey: speciesIdSchema,
  targetFormKey: speciesIdSchema,
  method: evolutionMethodSchema,
  conditions: z.array(evolutionConditionSchema),
  itemUse: evolutionItemUseSchema.optional(),
  cancellable: z.literal(true),
  choiceGroup: evolutionChoiceGroupSchema.optional(),
  uniqueSlotRule: z.literal('fills-if-free').optional(),
  designText: z.string().min(1),
});

/**
 * One Troth-owned offline evolution outcome. A pure item evolution may have an
 * empty condition list because `itemUse` is itself the typed condition; every
 * outcome must carry at least one of the two.
 */
export const evolutionOutcomeSchema = evolutionOutcomeBaseSchema.refine(
  (outcome) => outcome.conditions.length > 0 || outcome.itemUse !== undefined,
  {
    message: 'An evolution outcome needs at least one typed condition or an item use.',
  },
);
export type EvolutionOutcome = z.infer<typeof evolutionOutcomeSchema>;

/**
 * The canonical evolution graph retained from PokeAPI for provenance and
 * cross-checking. Records are game-keyed and one per admitted evolution target.
 * The design outcome table, not this graph, drives runtime evolution.
 */
export const canonicalEvolutionGraphRecordSchema = z.strictObject({
  id: speciesIdSchema,
  sourceFormKey: speciesIdSchema,
  targetFormKey: speciesIdSchema,
  canonicalTriggers: z
    .array(referenceIdSchema)
    .min(1)
    .refine((triggers) => new Set(triggers).size === triggers.length, {
      message: 'Canonical trigger ids must be unique.',
    }),
});
export type CanonicalEvolutionGraphRecord = z.infer<
  typeof canonicalEvolutionGraphRecordSchema
>;

/**
 * Pure invariant for the six Legendary/Mythical evolution routes: an
 * evolution may fill a unique slot only while that slot is free. This is a
 * data invariant helper, not evolution or save runtime logic.
 */
export interface UniqueSlotAvailability {
  state: 'unacquired' | 'acquired';
}

export const EVOLUTION_UNIQUE_SLOT_FILLED = 'EVOLUTION-UNIQUE-SLOT-FILLED' as const;

export function canEvolutionFillUniqueSlot(slot: UniqueSlotAvailability): boolean {
  return slot.state === 'unacquired';
}
