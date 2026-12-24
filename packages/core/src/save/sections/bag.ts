import { z } from 'zod';
import { itemIdSchema } from '../../content/records/items';

export const itemStackSchema = z.strictObject({
  itemId: itemIdSchema,
  quantity: z.number().int().positive(),
});
export type ItemStack = z.infer<typeof itemStackSchema>;

function uniqueStacks(
  stacks: readonly { readonly itemId: string }[],
): boolean {
  return new Set(stacks.map((stack) => stack.itemId)).size === stacks.length;
}

const stacksSchema = z
  .array(itemStackSchema)
  .refine(uniqueStacks, { message: 'Each bag pocket holds one stack per item.' });

/**
 * The Bag. Held items carried by a Pokémon live on its instance, not here;
 * the `items` pocket covers medicine, balls, held items and battle items.
 */
export const bagStateSchema = z.strictObject({
  items: stacksSchema,
  keyItems: stacksSchema,
  tms: stacksSchema,
});
export type BagState = z.infer<typeof bagStateSchema>;

export const EMPTY_BAG: BagState = Object.freeze({
  items: [],
  keyItems: [],
  tms: [],
});
