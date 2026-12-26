import {
  ABILITY_FAMILY_ID,
  ITEM_FAMILY_ID,
  MOVE_FAMILY_ID,
  validationIssue,
  type HandlerImplementationRegistry,
  type HandlerKind,
  type HandlerRegistry,
  type MoveEffect,
  type ValidationIssue,
} from '@pokeworld/core';
import type { FamilyRecords } from './familyRecords';
import {
  abilityHandlerEntries,
  ballHandlerEntries,
  battleUseHandlerEntries,
  heldItemHandlerEntries,
  isRecord,
  moveHandlerEntries,
  recordsOf,
  sortedIds,
  summarizeHandlerEntries,
  type HandlerEntry,
  type RawRecord,
} from './handlerCoverageShared';

/**
 * Full in-scope handler coverage.
 *
 * The M2 handler contract is derived entirely from content: every bespoke move
 * effect, handler-bearing ability, held-item behavior, ball catch handler, and
 * design-declared Battle Bag item. Declarative-effect moves and inert-in-singles
 * abilities are the explicit non-handler behaviors and are reported alongside
 * the handler set so M2 can prove the full 778-move / 295-ability roster.
 *
 * No id list lives here. Adding or moving a content entry changes the in-scope
 * set automatically, and declaration/implementation membership comes from the
 * code-owned handler registries.
 */
export const HANDLER_COVERAGE_SCHEMA_VERSION = 1 as const;

export const HANDLER_COVERAGE_SCOPES = [
  'move',
  'ability',
  'held-item',
  'ball',
  'battle-use-item',
] as const;
export type HandlerCoverageScope = (typeof HANDLER_COVERAGE_SCOPES)[number];

export type HandlerCoverageEntry = HandlerEntry;

/** One in-scope handler category with its declared/implemented gap lists. */
export interface HandlerScopeCoverage {
  readonly scope: HandlerCoverageScope;
  readonly kind: HandlerKind;
  readonly entries: readonly HandlerCoverageEntry[];
  readonly handlerIds: readonly string[];
  readonly declared: readonly string[];
  readonly implemented: readonly string[];
  readonly undeclared: readonly string[];
  readonly unimplemented: readonly string[];
}

export interface DeclarativeMoveBehavior {
  readonly id: string;
  readonly effectKind: Exclude<MoveEffect['kind'], 'bespoke'>;
}

export interface HandlerCoverageCounts {
  readonly moves: number;
  readonly moveHandlers: number;
  readonly declarativeMoves: number;
  readonly abilities: number;
  readonly abilityHandlers: number;
  readonly inertAbilities: number;
  readonly heldItems: number;
  readonly heldItemHandlers: number;
  readonly balls: number;
  readonly ballHandlers: number;
  readonly battleUseItems: number;
  readonly handlersInScope: number;
  readonly handlersDeclared: number;
  readonly handlersImplemented: number;
  readonly handlersUndeclared: number;
  readonly handlersUnimplemented: number;
  readonly declaredUnimplemented: number;
}

export interface HandlerCoverage {
  readonly schemaVersion: typeof HANDLER_COVERAGE_SCHEMA_VERSION;
  readonly scopes: Readonly<Record<HandlerCoverageScope, HandlerScopeCoverage>>;
  readonly declarativeMoves: readonly DeclarativeMoveBehavior[];
  readonly inertAbilities: readonly string[];
  readonly counts: HandlerCoverageCounts;
}

export interface HandlerCoverageInput {
  families: ReadonlyMap<string, FamilyRecords>;
  battleUseItemIds?: ReadonlySet<string>;
  handlerRegistry: HandlerRegistry;
  handlerImplementationRegistry: HandlerImplementationRegistry;
  gate?: boolean;
}

export interface HandlerCoverageResult {
  coverage: HandlerCoverage;
  issues: ValidationIssue[];
}

const SCOPE_KINDS: Readonly<Record<HandlerCoverageScope, HandlerKind>> = {
  move: 'move',
  ability: 'ability',
  'held-item': 'item',
  ball: 'item',
  'battle-use-item': 'item',
};

function summarizeScope(
  scope: HandlerCoverageScope,
  entries: readonly HandlerCoverageEntry[],
  handlerRegistry: HandlerRegistry,
  handlerImplementationRegistry: HandlerImplementationRegistry,
): HandlerScopeCoverage {
  const kind = SCOPE_KINDS[scope];
  const status = summarizeHandlerEntries(
    entries,
    kind,
    handlerRegistry,
    handlerImplementationRegistry,
  );
  return {
    scope,
    kind,
    entries: [...entries],
    handlerIds: status.handlerIds,
    declared: status.declared,
    implemented: status.implemented,
    undeclared: status.undeclared,
    unimplemented: status.unimplemented,
  };
}

function declarativeMovesOf(
  moves: Record<string, RawRecord>,
): DeclarativeMoveBehavior[] {
  const rows: DeclarativeMoveBehavior[] = [];
  for (const moveId of sortedIds(Object.keys(moves))) {
    const effect = moves[moveId]?.['effect'];
    if (!isRecord(effect)) continue;
    const kind = effect['kind'];
    if (typeof kind !== 'string' || kind === 'bespoke') continue;
    rows.push({
      id: moveId,
      effectKind: kind as DeclarativeMoveBehavior['effectKind'],
    });
  }
  return rows;
}

export function deriveHandlerCoverage(
  input: HandlerCoverageInput,
): HandlerCoverageResult {
  const {
    families,
    battleUseItemIds = new Set<string>(),
    handlerRegistry,
    handlerImplementationRegistry,
    gate = false,
  } = input;
  const moves = recordsOf(families, MOVE_FAMILY_ID);
  const abilities = recordsOf(families, ABILITY_FAMILY_ID);
  const items = recordsOf(families, ITEM_FAMILY_ID);

  const moveCoverage = summarizeScope(
    'move',
    moveHandlerEntries(sortedIds(Object.keys(moves)), moves),
    handlerRegistry,
    handlerImplementationRegistry,
  );
  const abilityCoverage = summarizeScope(
    'ability',
    abilityHandlerEntries(sortedIds(Object.keys(abilities)), abilities),
    handlerRegistry,
    handlerImplementationRegistry,
  );
  const heldItemCoverage = summarizeScope(
    'held-item',
    heldItemHandlerEntries(sortedIds(Object.keys(items)), items, true),
    handlerRegistry,
    handlerImplementationRegistry,
  );
  const ballCoverage = summarizeScope(
    'ball',
    ballHandlerEntries(sortedIds(Object.keys(items)), items),
    handlerRegistry,
    handlerImplementationRegistry,
  );
  const battleUseCoverage = summarizeScope(
    'battle-use-item',
    battleUseHandlerEntries(battleUseItemIds),
    handlerRegistry,
    handlerImplementationRegistry,
  );
  const scopes = {
    move: moveCoverage,
    ability: abilityCoverage,
    'held-item': heldItemCoverage,
    ball: ballCoverage,
    'battle-use-item': battleUseCoverage,
  } as const;

  const declarativeMoves = declarativeMovesOf(moves);
  const inertAbilities = sortedIds(
    Object.keys(abilities).filter(
      (abilityId) => abilities[abilityId]?.['inertInSingles'] === true,
    ),
  );

  const inScope = new Map<string, { kind: HandlerKind; handlerId: string }>();
  for (const scope of HANDLER_COVERAGE_SCOPES) {
    for (const handlerId of scopes[scope].handlerIds) {
      inScope.set(`${scopes[scope].kind}\u0000${handlerId}`, {
        kind: scopes[scope].kind,
        handlerId,
      });
    }
  }
  let handlersDeclared = 0;
  let handlersImplemented = 0;
  let handlersUndeclared = 0;
  let handlersUnimplemented = 0;
  let declaredUnimplemented = 0;
  for (const { kind, handlerId } of inScope.values()) {
    const declared = handlerRegistry.has(kind, handlerId);
    const implemented = handlerImplementationRegistry.has(kind, handlerId);
    if (declared) handlersDeclared += 1;
    else handlersUndeclared += 1;
    if (implemented) handlersImplemented += 1;
    else handlersUnimplemented += 1;
    if (declared && !implemented) declaredUnimplemented += 1;
  }

  const counts: HandlerCoverageCounts = {
    moves: Object.keys(moves).length,
    moveHandlers: moveCoverage.handlerIds.length,
    declarativeMoves: declarativeMoves.length,
    abilities: Object.keys(abilities).length,
    abilityHandlers: abilityCoverage.handlerIds.length,
    inertAbilities: inertAbilities.length,
    heldItems: Object.values(items).filter((record) => record['holdable'] === true)
      .length,
    heldItemHandlers: heldItemCoverage.handlerIds.length,
    balls: Object.values(items).filter((record) => isRecord(record['ball'])).length,
    ballHandlers: ballCoverage.handlerIds.length,
    battleUseItems: battleUseItemIds.size,
    handlersInScope: inScope.size,
    handlersDeclared,
    handlersImplemented,
    handlersUndeclared,
    handlersUnimplemented,
    declaredUnimplemented,
  };

  const coverage: HandlerCoverage = {
    schemaVersion: HANDLER_COVERAGE_SCHEMA_VERSION,
    scopes,
    declarativeMoves,
    inertAbilities,
    counts,
  };

  const issues: ValidationIssue[] = [];
  if (gate) {
    const reported = new Set<string>();
    for (const scope of HANDLER_COVERAGE_SCOPES) {
      const family = scopes[scope];
      for (const handlerId of family.undeclared) {
        const key = `${family.kind}\u0000${handlerId}\u0000undeclared`;
        if (reported.has(key)) continue;
        reported.add(key);
        issues.push(
          validationIssue(
            'M2-HANDLER-UNDECLARED',
            `m2.handler.${family.kind}.${handlerId}`,
            `In-scope ${family.kind} handler "${handlerId}" has no handler declaration.`,
            'a declared handler id',
            undefined,
          ),
        );
      }
      for (const handlerId of family.unimplemented) {
        const key = `${family.kind}\u0000${handlerId}\u0000unimplemented`;
        if (reported.has(key)) continue;
        reported.add(key);
        issues.push(
          validationIssue(
            'M2-HANDLER-UNIMPLEMENTED',
            `m2.handler.${family.kind}.${handlerId}`,
            `In-scope ${family.kind} handler "${handlerId}" has no implementation.`,
            'a registered handler implementation',
            undefined,
          ),
        );
      }
    }
  }

  return { coverage, issues };
}
