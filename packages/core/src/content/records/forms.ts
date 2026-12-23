import { z } from 'zod';
import { typeIdSchema } from './base-tables';
import { learnsetIdSchema } from './learnsets';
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

/**
 * Gender-keyed attribute differences are overrides on one form record, never
 * extra form records. Only changed facts need to be present; `learnsetId` is
 * the slot later tickets use when the opposite-gender form has its own
 * resolved learnset.
 */
export const formGenderOverrideSchema = z
  .strictObject({
    types: z
      .array(typeIdSchema)
      .min(1)
      .max(2)
      .refine((types) => new Set(types).size === types.length, {
        message: 'Gender override types must be unique.',
      })
      .optional(),
    baseStats: formBaseStatsSchema.optional(),
    abilitySlots: abilitySlotsSchema.optional(),
    learnsetId: learnsetIdSchema.optional(),
  })
  .refine(
    (override) =>
      override.types !== undefined ||
      override.baseStats !== undefined ||
      override.abilitySlots !== undefined ||
      override.learnsetId !== undefined,
    { message: 'A gender override must change at least one attribute.' },
  );
export type FormGenderOverride = z.infer<typeof formGenderOverrideSchema>;

export const formGenderOverridesSchema = z
  .strictObject({
    male: formGenderOverrideSchema.optional(),
    female: formGenderOverrideSchema.optional(),
  })
  .refine(
    (overrides) => overrides.male !== undefined || overrides.female !== undefined,
    { message: 'Gender overrides must name at least one gender.' },
  );
export type FormGenderOverrides = z.infer<typeof formGenderOverridesSchema>;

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
  genderOverrides: formGenderOverridesSchema.optional(),
  learnsetId: learnsetIdSchema.optional(),
  assetKeys: formAssetKeysSchema,
});
export type FormRecord = z.infer<typeof formRecordSchema>;

export const FORM_KINDS = ['default', 'regional', 'persistent', 'battle'] as const;
export type FormKind = (typeof FORM_KINDS)[number];
export const formKindSchema = z.enum(FORM_KINDS);

const uniqueIdListSchema = z
  .array(speciesIdSchema)
  .min(1)
  .refine((ids) => new Set(ids).size === ids.length, {
    message: 'Form ids must be unique.',
  });

export const formAcquisitionSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('wild') }),
  z.strictObject({ kind: z.literal('evolution') }),
  z.strictObject({ kind: z.literal('quest') }),
  z.strictObject({ kind: z.literal('form-change'), itemIds: uniqueIdListSchema }),
  z.strictObject({ kind: z.literal('derived') }),
]);
export type FormAcquisition = z.infer<typeof formAcquisitionSchema>;

export const formSwitchRuleSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('fixed') }),
  z.strictObject({ kind: z.literal('none') }),
  z.strictObject({ kind: z.literal('item'), itemIds: uniqueIdListSchema }),
]);
export type FormSwitchRule = z.infer<typeof formSwitchRuleSchema>;

export const formBattleTriggerSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('ability'), id: speciesIdSchema }),
  z.strictObject({ kind: z.literal('move'), id: speciesIdSchema }),
  z.strictObject({ kind: z.literal('item'), id: speciesIdSchema }),
]);
export type FormBattleTrigger = z.infer<typeof formBattleTriggerSchema>;

export const formBattleFormSchema = z.strictObject({
  baseFormKey: speciesIdSchema,
  trigger: formBattleTriggerSchema,
});
export type FormBattleForm = z.infer<typeof formBattleFormSchema>;

export const formPerSaveAlternativeSchema = z.strictObject({
  alternativeTo: speciesIdSchema,
});
export type FormPerSaveAlternative = z.infer<typeof formPerSaveAlternativeSchema>;

/**
 * The design-layer rule for one admitted form. One rule exists for every
 * form, including defaults. The rule is joined onto the runtime form view
 * as `design`; it is never stored in the canonical forms family.
 */
export const formDesignRuleSchema = z.strictObject({
  id: speciesIdSchema,
  speciesId: speciesIdSchema,
  kind: formKindSchema,
  variantFlag: z.boolean(),
  acquisition: formAcquisitionSchema,
  switchRule: formSwitchRuleSchema,
  battleForm: formBattleFormSchema.optional(),
  perSaveAlternative: formPerSaveAlternativeSchema.optional(),
});
export type FormDesignRule = z.infer<typeof formDesignRuleSchema>;

export const formRuntimeRecordSchema = formRecordSchema.extend({
  design: formDesignRuleSchema,
});
export type FormRuntimeRecord = z.infer<typeof formRuntimeRecordSchema>;
