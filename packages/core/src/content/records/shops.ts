import { z } from 'zod';
import { itemIdSchema } from './quests';

export const SHOPS_FAMILY_ID = 'shops' as const;
export const SHOP_SCHEMA_VERSION = 1 as const;

const kebabId = z.string().regex(/^[a-z][a-z0-9-]*$/, 'expected a kebab-case id');

/** The four accepted shop tiers. The slice authors only T1. */
export const SHOP_TIERS = ['T1', 'T2', 'T3', 'T4'] as const;
export type ShopTier = (typeof SHOP_TIERS)[number];
export const shopTierSchema = z.enum(SHOP_TIERS);

/**
 * One authored stock line. Prices are authored content, validated against
 * the item economy: buy price equals the economy row, sell price is half the
 * buy price (#26 50% sell), and the stock's tier equals the economy shop tier.
 */
export const shopStockEntrySchema = z
  .strictObject({
    itemId: itemIdSchema,
    buyPrice: z.number().int().positive(),
    sellPrice: z.number().int().nonnegative(),
  })
  .superRefine((entry, context) => {
    if (entry.sellPrice !== Math.floor(entry.buyPrice / 2)) {
      context.addIssue({
        code: 'custom',
        path: ['sellPrice'],
        message: 'A shop sells items for half their buy price.',
      });
    }
  });
export type ShopStockEntry = z.infer<typeof shopStockEntrySchema>;

/** The in-world object (an NPC or site) that opens this shop. */
export const shopSiteBindingSchema = z.strictObject({
  zoneId: z.string().regex(/^[a-z][a-z0-9-]*$/),
  subAreaId: z.string().regex(/^[a-z][a-z0-9-]*$/),
  objectId: z.string().regex(/^[a-z][a-z0-9-]*$/),
});
export type ShopSiteBinding = z.infer<typeof shopSiteBindingSchema>;

export const shopRecordSchema = z
  .strictObject({
    id: kebabId,
    name: z.string().min(1),
    /** Restock is always unlimited in the slice's shop model (#26). */
    restock: z.literal('unlimited'),
    tier: shopTierSchema,
    site: shopSiteBindingSchema,
    stock: z.array(shopStockEntrySchema).min(1),
  })
  .superRefine((shop, context) => {
    const seen = new Set<string>();
    shop.stock.forEach((entry, index) => {
      if (seen.has(entry.itemId)) {
        context.addIssue({
          code: 'custom',
          path: ['stock', index, 'itemId'],
          message: `Shop "${shop.id}" lists item "${entry.itemId}" more than once.`,
        });
      }
      seen.add(entry.itemId);
    });
  });
export type ShopRecord = z.infer<typeof shopRecordSchema>;
