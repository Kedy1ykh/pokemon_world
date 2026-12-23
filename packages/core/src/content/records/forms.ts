import { z } from 'zod';
import { typeIdSchema } from './base-tables';
import { speciesIdSchema } from './species';

export const FORM_FAMILY_ID = 'forms' as const;

export const FORM_STAT_IDS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'] as const;
export type FormStatId = (typeof FORM_STAT_IDS)[number];

const formKeySchema = speciesIdSchema;
const abilityIdSchema = speciesIdSchema;

export const formBaseStatsSchema = z.strictObject({
  hp: z.number().int().positive(),
  atk: z.number().int().positive(),
  def: z.number().int().positive(),
  spa: z.number().int().positive(),
  spd: z.number().int().positive(),
  spe: z.number().int().positive(),
});
export type FormBaseStats = z.infer<typeof formBaseStatsSchema>;

export const formAbilitySlotSchema = z.strictObject({
  slot: z.number().int().positive(),
  abilityId: abilityIdSchema,
  hidden: z.boolean(),
});
export type FormAbilitySlot = z.infer<typeof formAbilitySlotSchema>;

const abilitySlotsSchema = z
  .array(formAbilitySlotSchema)
  .min(1)
  .refine(
    (slots) => new Set(slots.map((slot) => slot.slot)).size === slots.length,
    { message: 'Form ability slots must have unique slot numbers.' },
  );

const formAssetKeySchema = z.string().regex(/^(battle|dex|overworld):[a-z][a-z0-9-]*$/);

export const formAssetKeysSchema = z
  .strictObject({
    battle: formAssetKeySchema,
    dex: formAssetKeySchema,
    overworld: formAssetKeySchema,
  })
  .superRefine((keys, context) => {
    for (const kind of ['battle', 'dex', 'overworld'] as const) {
      if (!keys[kind].startsWith(`${kind}:`)) {
        context.addIssue({
          code: 'custom',
          path: [kind],
          message: `The ${kind} asset key must carry the ${kind}: prefix.`,
        });
      }
    }
  });
export type FormAssetKeys = z.infer<typeof formAssetKeysSchema>;

/**
 * A form carries only canonical form facts. Learnsets, alternate form
 * linkages, gender overrides, and design rulings are added by later tickets;
 * the strict object rejects them here so upstream fields cannot leak in.
 */
export const formRecordSchema = z.strictObject({
  key: formKeySchema,
  speciesId: speciesIdSchema,
  label: z.string().min(1),
  types: z
    .array(typeIdSchema)
    .min(1)
    .max(2)
    .refine((types) => new Set(types).size === types.length, {
      message: 'Form types must be unique.',
    }),
  baseStats: formBaseStatsSchema,
  abilitySlots: abilitySlotsSchema,
  weightKg: z.number().positive(),
  assetKeys: formAssetKeysSchema,
});
export type FormRecord = z.infer<typeof formRecordSchema>;
