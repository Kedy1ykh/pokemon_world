import { z } from 'zod';
import type { HandlerKind } from './handlers/registry';
import { itemIdSchema } from './records/items';
import { questIdSchema, zoneIdSchema } from './records/quests';

/**
 * Slice configuration and derived coverage.
 *
 * The slice is described by root ids only (the zone, gyms, quests, field
 * tasks, shops, starter kit and rewards it owns). The pipeline resolves those
 * ids against authored content and derives the reachable species, forms,
 * moves, abilities, items, evolutions, and handler set. Nothing here names a
 * species, move, ability, item, or handler: slice scope is data, never a
 * hand-maintained code list.
 */
export const SLICE_DESIGN_SCHEMA_VERSION = 1 as const;
export const SLICE_DESIGN_FAMILY = 'slice' as const;
export const SLICE_COVERAGE_SCHEMA_VERSION = 1 as const;

const sliceRootIdSchema = z
  .string()
  .regex(/^[a-z][a-z0-9-]*$/, 'expected a kebab-case root id');

export const sliceDesignSchema = z.strictObject({
  schemaVersion: z.literal(SLICE_DESIGN_SCHEMA_VERSION),
  family: z.literal(SLICE_DESIGN_FAMILY),
  zoneIds: z
    .array(zoneIdSchema)
    .refine((ids) => new Set(ids).size === ids.length, {
      message: 'Slice zone ids must be unique.',
    }),
  gymIds: z
    .array(sliceRootIdSchema)
    .refine((ids) => new Set(ids).size === ids.length, {
      message: 'Slice gym ids must be unique.',
    }),
  questIds: z
    .array(questIdSchema)
    .refine((ids) => new Set(ids).size === ids.length, {
      message: 'Slice quest ids must be unique.',
    }),
  fieldTaskIds: z
    .array(sliceRootIdSchema)
    .refine((ids) => new Set(ids).size === ids.length, {
      message: 'Slice field-task ids must be unique.',
    }),
  shopIds: z
    .array(sliceRootIdSchema)
    .refine((ids) => new Set(ids).size === ids.length, {
      message: 'Slice shop ids must be unique.',
    }),
  starterKitItemIds: z
    .array(itemIdSchema)
    .refine((ids) => new Set(ids).size === ids.length, {
      message: 'Slice starter-kit item ids must be unique.',
    }),
  rewardItemIds: z
    .array(itemIdSchema)
    .refine((ids) => new Set(ids).size === ids.length, {
      message: 'Slice reward item ids must be unique.',
    }),
});
export type SliceDesign = z.infer<typeof sliceDesignSchema>;

export const SLICE_ROOT_KINDS = [
  'zone',
  'gym',
  'quest',
  'field-task',
  'shop',
  'starter-kit',
  'reward',
] as const;
export type SliceRootKind = (typeof SLICE_ROOT_KINDS)[number];

/** A configured slice root whose content record has not been authored yet. */
export interface SlicePendingRoot {
  readonly kind: SliceRootKind;
  readonly id: string;
}

/** One slice-reachable entry that carries a code-owned handler. */
export interface SliceHandlerEntry {
  readonly entryId: string;
  readonly handlerId: string;
}

/**
 * Handler staging for one family. `entries` names the handler-bearing
 * slice-reachable content entries; the remaining lists are handler ids.
 */
export interface SliceHandlerCoverage {
  readonly kind: HandlerKind;
  readonly entries: readonly SliceHandlerEntry[];
  readonly declaredM1: readonly string[];
  readonly declaredM2: readonly string[];
  readonly undeclared: readonly string[];
  readonly implemented: readonly string[];
  readonly unimplemented: readonly string[];
  readonly nonSliceDeclaredM1: readonly string[];
}

export interface SliceCoverageCounts {
  readonly wildEntries: number;
  readonly starterSpecies: number;
  readonly species: number;
  readonly forms: number;
  readonly moves: number;
  readonly abilities: number;
  readonly items: number;
  readonly balls: number;
  readonly evolutionOutcomes: number;
  readonly moveHandlers: number;
  readonly abilityHandlers: number;
  readonly itemHandlers: number;
  readonly handlersDeclaredM1: number;
  readonly handlersDeclaredM2: number;
  readonly handlersUndeclared: number;
  readonly handlersImplemented: number;
  readonly handlersUnimplemented: number;
  readonly nonSliceDeclaredM1: number;
  readonly pendingRoots: number;
}

export interface SliceCoverage {
  readonly schemaVersion: typeof SLICE_COVERAGE_SCHEMA_VERSION;
  readonly zoneIds: readonly string[];
  readonly wildEntryIds: readonly string[];
  readonly starterSpeciesIds: readonly string[];
  readonly speciesIds: readonly string[];
  readonly formKeys: readonly string[];
  readonly moveIds: readonly string[];
  readonly abilityIds: readonly string[];
  readonly itemIds: readonly string[];
  readonly ballIds: readonly string[];
  readonly evolutionOutcomeIds: readonly string[];
  readonly pendingRoots: readonly SlicePendingRoot[];
  readonly handlers: Readonly<Record<HandlerKind, SliceHandlerCoverage>>;
  readonly counts: SliceCoverageCounts;
}
