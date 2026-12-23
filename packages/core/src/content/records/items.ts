import { z } from 'zod';

export const ITEM_FAMILY_ID = 'items' as const;
export const ITEM_ECONOMY_FAMILY_ID = 'item-economy' as const;

export const ITEM_ECONOMY_SHOP_TIERS = ['T1', 'T2', 'T3', 'T4', 'T2+'] as const;
export type ItemEconomyShopTier = (typeof ITEM_ECONOMY_SHOP_TIERS)[number];
export const itemEconomyShopTierSchema = z.enum(ITEM_ECONOMY_SHOP_TIERS);

/** Game-owned item id: a kebab-case slug aligned with PokeAPI identifiers. */
export const itemIdSchema = z.string().regex(/^[a-z][a-z0-9-]*$/);

/**
 * A held item's battle behavior is either a code-owned handler id or an
 * explicit inert marker. Non-held items are inert here; TMs and balls carry
 * their own overlays below.
 */
export const itemBehaviorSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('handler'), handlerId: itemIdSchema }),
  z.strictObject({ kind: z.literal('inert') }),
]);
export type ItemBehavior = z.infer<typeof itemBehaviorSchema>;

export const itemBallBaseMultiplierSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('fixed'), value: z.number().positive() }),
  z.strictObject({ kind: z.literal('guaranteed') }),
  z.strictObject({ kind: z.literal('formula'), rule: z.string().min(1) }),
]);
export type ItemBallBaseMultiplier = z.infer<typeof itemBallBaseMultiplierSchema>;

export const itemBallUltraBeastModifierSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('fixed'), value: z.number().positive() }),
  z.strictObject({ kind: z.literal('guaranteed') }),
  z.strictObject({ kind: z.literal('none') }),
]);
export type ItemBallUltraBeastModifier = z.infer<
  typeof itemBallUltraBeastModifierSchema
>;

export const itemBallModifiersSchema = z.strictObject({
  baseMultiplier: itemBallBaseMultiplierSchema,
  condition: z.string().min(1).nullable(),
  ultraBeastModifier: itemBallUltraBeastModifierSchema,
});
export type ItemBallModifiers = z.infer<typeof itemBallModifiersSchema>;

export const itemBallSchema = itemBallModifiersSchema.extend({
  handlerId: itemIdSchema,
});
export type ItemBall = z.infer<typeof itemBallSchema>;

export const itemTmOverlaySchema = z.strictObject({
  moveId: itemIdSchema,
});
export type ItemTmOverlay = z.infer<typeof itemTmOverlaySchema>;

/**
 * Canonical item identity and battle behavior only. Names, prices, shop
 * details and other economy facts live in the separate item-economy family.
 */
export const itemRecordSchema = z.strictObject({
  id: itemIdSchema,
  name: z.string().min(1),
  holdable: z.boolean(),
  consumable: z.boolean(),
  behavior: itemBehaviorSchema,
  tm: itemTmOverlaySchema.optional(),
  ball: itemBallSchema.optional(),
});
export type ItemRecord = z.infer<typeof itemRecordSchema>;

/**
 * One item-economy row per item id. It references the item by game id and
 * deliberately stores no name, description, or identity behavior.
 */
export const itemEconomyRecordSchema = z.strictObject({
  itemId: itemIdSchema,
  buyPrice: z.number().int().positive().nullable(),
  sellPrice: z.number().int().positive().nullable(),
  shopTier: itemEconomyShopTierSchema.nullable(),
  vendor: z.string().min(1).nullable(),
  source: z.string().min(1),
  sold: z.boolean(),
  obtainable: z.boolean(),
  reusable: z.boolean(),
  perSaveLimit: z.number().int().positive().nullable(),
});
export type ItemEconomyRecord = z.infer<typeof itemEconomyRecordSchema>;
