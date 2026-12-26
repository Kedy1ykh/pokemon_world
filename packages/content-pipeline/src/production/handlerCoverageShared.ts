import type {
  HandlerImplementationRegistry,
  HandlerKind,
  HandlerMilestone,
  HandlerRegistry,
} from '@pokeworld/core';
import type { FamilyRecords } from './familyRecords';
import { compareRecordIds } from './json';

/**
 * Shared handler-coverage facts for the full-scope and slice reports.
 *
 * Both reports derive the same handler-bearing entries from authored content
 * and ask the same code-owned registries about declaration and implementation
 * membership. They differ only in their reported shape: the slice report
 * stages declarations between M1 and M2 and reports non-slice M1 handlers,
 * while the full-scope report keeps declared/undeclared and
 * implemented/unimplemented lists. The extraction and status helpers live here
 * so the two reports cannot drift apart.
 */

/** One content entry that carries a code-owned handler. */
export interface HandlerEntry {
  readonly entryId: string;
  readonly handlerId: string;
}

export type RawRecord = Record<string, unknown>;

export function sortedIds(values: Iterable<string>): string[] {
  return [...values].sort(compareRecordIds);
}

export function isRecord(value: unknown): value is RawRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function recordsOf(
  families: ReadonlyMap<string, FamilyRecords>,
  familyId: string,
): Record<string, RawRecord> {
  return families.get(familyId)?.records ?? {};
}

/**
 * Handler entries are unordered content facts. Deduplicating by
 * (entryId, handlerId) and sorting by those keys keeps every report stable and
 * timestamp-free.
 */
export function dedupeHandlerEntries<T extends HandlerEntry>(
  entries: readonly T[],
): T[] {
  const byKey = new Map<string, T>();
  for (const entry of entries) {
    byKey.set(`${entry.entryId}\u0000${entry.handlerId}`, entry);
  }
  return [...byKey.values()].sort(
    (left, right) =>
      compareRecordIds(left.entryId, right.entryId) ||
      compareRecordIds(left.handlerId, right.handlerId),
  );
}

export function moveHandlerEntry(
  moveId: string,
  record: RawRecord | undefined,
): HandlerEntry | null {
  const effect = record?.['effect'];
  if (!isRecord(effect) || effect['kind'] !== 'bespoke') return null;
  const handlerId = effect['handlerId'];
  return typeof handlerId === 'string' ? { entryId: moveId, handlerId } : null;
}

export function abilityHandlerEntry(
  abilityId: string,
  record: RawRecord | undefined,
): HandlerEntry | null {
  const handlerId = record?.['handlerId'];
  return typeof handlerId === 'string' ? { entryId: abilityId, handlerId } : null;
}

/**
 * Held-item behavior handlers. The full-scope report only counts holdable
 * items; the slice report passes `requireHoldable: false` because it already
 * filters to slice-reachable items and also collects ball and Battle Bag
 * entries from the same record.
 */
export function heldItemHandlerEntry(
  itemId: string,
  record: RawRecord | undefined,
  requireHoldable: boolean,
): HandlerEntry | null {
  if (record === undefined) return null;
  if (requireHoldable && record['holdable'] !== true) return null;
  const behavior = record['behavior'];
  if (!isRecord(behavior) || behavior['kind'] !== 'handler') return null;
  const handlerId = behavior['handlerId'];
  return typeof handlerId === 'string' ? { entryId: itemId, handlerId } : null;
}

export function ballHandlerEntry(
  itemId: string,
  record: RawRecord | undefined,
): HandlerEntry | null {
  const ball = record?.['ball'];
  if (!isRecord(ball)) return null;
  const handlerId = ball['handlerId'];
  return typeof handlerId === 'string' ? { entryId: itemId, handlerId } : null;
}

/** Battle Bag items resolve a runtime use-item handler keyed by the item id. */
export function battleUseHandlerEntry(itemId: string): HandlerEntry {
  return { entryId: itemId, handlerId: itemId };
}

function collectHandlerEntries(
  ids: Iterable<string>,
  build: (id: string) => HandlerEntry | null,
): HandlerEntry[] {
  const entries: HandlerEntry[] = [];
  for (const id of ids) {
    const entry = build(id);
    if (entry !== null) entries.push(entry);
  }
  return dedupeHandlerEntries(entries);
}

export function moveHandlerEntries(
  moveIds: Iterable<string>,
  moves: Record<string, RawRecord>,
): HandlerEntry[] {
  return collectHandlerEntries(moveIds, (moveId) =>
    moveHandlerEntry(moveId, moves[moveId]),
  );
}

export function abilityHandlerEntries(
  abilityIds: Iterable<string>,
  abilities: Record<string, RawRecord>,
): HandlerEntry[] {
  return collectHandlerEntries(abilityIds, (abilityId) =>
    abilityHandlerEntry(abilityId, abilities[abilityId]),
  );
}

export function heldItemHandlerEntries(
  itemIds: Iterable<string>,
  items: Record<string, RawRecord>,
  requireHoldable: boolean,
): HandlerEntry[] {
  return collectHandlerEntries(itemIds, (itemId) =>
    heldItemHandlerEntry(itemId, items[itemId], requireHoldable),
  );
}

export function ballHandlerEntries(
  itemIds: Iterable<string>,
  items: Record<string, RawRecord>,
): HandlerEntry[] {
  return collectHandlerEntries(itemIds, (itemId) =>
    ballHandlerEntry(itemId, items[itemId]),
  );
}

export function battleUseHandlerEntries(
  itemIds: Iterable<string>,
): HandlerEntry[] {
  return dedupeHandlerEntries(
    [...itemIds].map((itemId) => battleUseHandlerEntry(itemId)),
  );
}

/**
 * Slice item coverage resolves held-item behavior, ball catch handlers, and
 * Battle Bag use handlers from the same item records.
 */
export function itemHandlerEntries(
  itemIds: Iterable<string>,
  items: Record<string, RawRecord>,
  battleUseItemIds: ReadonlySet<string>,
): HandlerEntry[] {
  const entries: HandlerEntry[] = [];
  for (const itemId of itemIds) {
    const record = items[itemId];
    if (record === undefined) continue;
    const held = heldItemHandlerEntry(itemId, record, false);
    if (held !== null) entries.push(held);
    const ball = ballHandlerEntry(itemId, record);
    if (ball !== null) entries.push(ball);
    if (battleUseItemIds.has(itemId)) {
      entries.push(battleUseHandlerEntry(itemId));
    }
  }
  return dedupeHandlerEntries(entries);
}

export interface HandlerStatusSummary {
  readonly handlerIds: readonly string[];
  readonly declared: readonly string[];
  readonly undeclared: readonly string[];
  readonly implemented: readonly string[];
  readonly unimplemented: readonly string[];
  readonly declaredByMilestone: Readonly<
    Record<HandlerMilestone, readonly string[]>
  >;
}

/**
 * Classify the unique handler ids of one family against the code-owned
 * declaration and implementation registries, in sorted handler-id order.
 */
export function summarizeHandlerEntries(
  entries: readonly HandlerEntry[],
  kind: HandlerKind,
  handlerRegistry: HandlerRegistry,
  handlerImplementationRegistry: HandlerImplementationRegistry,
): HandlerStatusSummary {
  const handlerIds = sortedIds(new Set(entries.map((entry) => entry.handlerId)));
  const declared: string[] = [];
  const undeclared: string[] = [];
  const implemented: string[] = [];
  const unimplemented: string[] = [];
  const declaredByMilestone: Record<HandlerMilestone, string[]> = {
    M1: [],
    M2: [],
  };
  for (const handlerId of handlerIds) {
    const declaration = handlerRegistry.get(kind, handlerId);
    if (declaration === undefined) {
      undeclared.push(handlerId);
    } else {
      declared.push(handlerId);
      declaredByMilestone[declaration.milestone].push(handlerId);
    }
    if (handlerImplementationRegistry.has(kind, handlerId)) {
      implemented.push(handlerId);
    } else {
      unimplemented.push(handlerId);
    }
  }
  return {
    handlerIds,
    declared,
    undeclared,
    implemented,
    unimplemented,
    declaredByMilestone,
  };
}
