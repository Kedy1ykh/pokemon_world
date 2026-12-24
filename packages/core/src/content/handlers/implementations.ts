import { ABILITY_HANDLER_IMPLEMENTATIONS } from './ability-implementations';
import { ITEM_HANDLER_IMPLEMENTATIONS } from './item-implementations';
import { MOVE_HANDLER_IMPLEMENTATIONS } from './move-implementations';
import { HANDLER_KINDS, type HandlerKind } from './registry';

export { ABILITY_HANDLER_IMPLEMENTATIONS } from './ability-implementations';
export { ITEM_HANDLER_IMPLEMENTATIONS } from './item-implementations';
export { MOVE_HANDLER_IMPLEMENTATIONS } from './move-implementations';

/**
 * Code-owned handler implementation existence registry.
 *
 * The declaration maps in `abilities.ts`, `moves.ts`, and `items.ts` are the
 * single source of milestone truth. This registry only answers whether a
 * declared handler has a working implementation, so validation can report a
 * slice-reachable handler that is declared M1 but still unimplemented.
 *
 * M1-01 creates the seam with empty per-family lists. The slice handler tickets
 * register implemented handler ids in `move-implementations.ts`,
 * `ability-implementations.ts`, and `item-implementations.ts`; they do not add
 * fake entries to satisfy the gate.
 */
export interface HandlerImplementation {
  readonly kind: HandlerKind;
  readonly handlerId: string;
}

export interface HandlerImplementationRegistry {
  has(kind: HandlerKind, handlerId: string): boolean;
  list(kind: HandlerKind): readonly HandlerImplementation[];
}

export function createHandlerImplementationRegistry(
  implementations: readonly HandlerImplementation[],
): HandlerImplementationRegistry {
  const byKind = new Map<HandlerKind, Map<string, HandlerImplementation>>();
  for (const kind of HANDLER_KINDS) byKind.set(kind, new Map());
  for (const implementation of implementations) {
    const entries = byKind.get(implementation.kind);
    if (!entries) {
      throw new Error(`Unknown handler kind "${implementation.kind}".`);
    }
    if (entries.has(implementation.handlerId)) {
      throw new Error(
        `Duplicate handler implementation "${implementation.kind}:${implementation.handlerId}".`,
      );
    }
    entries.set(implementation.handlerId, implementation);
  }

  const entriesFor = (kind: HandlerKind): Map<string, HandlerImplementation> => {
    const entries = byKind.get(kind);
    if (!entries) {
      throw new Error(`Unknown handler kind "${kind}".`);
    }
    return entries;
  };

  return {
    has: (kind, handlerId) => entriesFor(kind).has(handlerId),
    list: (kind) =>
      [...entriesFor(kind).values()].sort((left, right) =>
        left.handlerId < right.handlerId
          ? -1
          : left.handlerId > right.handlerId
            ? 1
            : 0,
      ),
  };
}

export const HANDLER_IMPLEMENTATIONS: readonly HandlerImplementation[] = [
  ...MOVE_HANDLER_IMPLEMENTATIONS.map((handlerId) => ({
    kind: 'move' as const,
    handlerId,
  })),
  ...ABILITY_HANDLER_IMPLEMENTATIONS.map((handlerId) => ({
    kind: 'ability' as const,
    handlerId,
  })),
  ...ITEM_HANDLER_IMPLEMENTATIONS.map((handlerId) => ({
    kind: 'item' as const,
    handlerId,
  })),
];

export const HANDLER_IMPLEMENTATION_REGISTRY =
  createHandlerImplementationRegistry(HANDLER_IMPLEMENTATIONS);

export function hasHandlerImplementation(
  kind: HandlerKind,
  handlerId: string,
): boolean {
  return HANDLER_IMPLEMENTATION_REGISTRY.has(kind, handlerId);
}
