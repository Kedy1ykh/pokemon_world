/**
 * Handler declarations are code-owned and shared by moves, abilities, and
 * items. M0 records each handler's implementation milestone and validates
 * that every referenced handler is declared; it implements no behavior.
 */
export const HANDLER_KINDS = ['move', 'ability', 'item'] as const;
export type HandlerKind = (typeof HANDLER_KINDS)[number];

export const HANDLER_MILESTONES = ['M1', 'M2'] as const;
export type HandlerMilestone = (typeof HANDLER_MILESTONES)[number];

export interface HandlerDeclaration {
  readonly handlerId: string;
  readonly kind: HandlerKind;
  readonly milestone: HandlerMilestone;
}

/** Build typed declarations from a game-id -> implementation-milestone map. */
export function defineHandlers(
  kind: HandlerKind,
  milestones: Readonly<Record<string, HandlerMilestone>>,
): readonly HandlerDeclaration[] {
  return Object.keys(milestones)
    .sort()
    .map((handlerId) => ({
      handlerId,
      kind,
      milestone: milestones[handlerId]!,
    }));
}

export interface HandlerRegistry {
  has(kind: HandlerKind, handlerId: string): boolean;
  get(kind: HandlerKind, handlerId: string): HandlerDeclaration | undefined;
  list(kind: HandlerKind): readonly HandlerDeclaration[];
  handlerIds(kind: HandlerKind): readonly string[];
}

export function createHandlerRegistry(
  declarations: readonly HandlerDeclaration[],
): HandlerRegistry {
  const byKind = new Map<HandlerKind, Map<string, HandlerDeclaration>>();
  for (const kind of HANDLER_KINDS) byKind.set(kind, new Map());
  for (const declaration of declarations) {
    const entries = byKind.get(declaration.kind);
    if (!entries) {
      throw new Error(`Unknown handler kind "${declaration.kind}".`);
    }
    if (entries.has(declaration.handlerId)) {
      throw new Error(
        `Duplicate handler declaration "${declaration.kind}:${declaration.handlerId}".`,
      );
    }
    entries.set(declaration.handlerId, declaration);
  }

  const entriesFor = (kind: HandlerKind): Map<string, HandlerDeclaration> => {
    const entries = byKind.get(kind);
    if (!entries) {
      throw new Error(`Unknown handler kind "${kind}".`);
    }
    return entries;
  };

  const sorted = (kind: HandlerKind): readonly HandlerDeclaration[] =>
    [...entriesFor(kind).values()].sort((left, right) =>
      left.handlerId < right.handlerId ? -1 : left.handlerId > right.handlerId ? 1 : 0,
    );

  return {
    has: (kind, handlerId) => entriesFor(kind).has(handlerId),
    get: (kind, handlerId) => entriesFor(kind).get(handlerId),
    list: (kind) => sorted(kind),
    handlerIds: (kind) => sorted(kind).map((declaration) => declaration.handlerId),
  };
}
