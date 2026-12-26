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

export interface HandlerCoverageEntry {
  readonly entryId: string;
  readonly handlerId: string;
}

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

type RawRecord = Record<string, unknown>;

const SCOPE_KINDS: Readonly<Record<HandlerCoverageScope, HandlerKind>> = {
  move: 'move',
  ability: 'ability',
  'held-item': 'item',
  ball: 'item',
  'battle-use-item': 'item',
};

function compareIds(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function sortedIds(values: Iterable<string>): string[] {
  return [...values].sort(compareIds);
}

function isRecord(value: unknown): value is RawRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function recordsOf(
  families: ReadonlyMap<string, FamilyRecords>,
  familyId: string,
): Record<string, RawRecord> {
  return families.get(familyId)?.records ?? {};
}

function dedupeEntries(
  entries: readonly HandlerCoverageEntry[],
): HandlerCoverageEntry[] {
  const byKey = new Map<string, HandlerCoverageEntry>();
  for (const entry of entries) {
    byKey.set(`${entry.entryId}\u0000${entry.handlerId}`, entry);
  }
  return [...byKey.values()].sort(
    (left, right) =>
      compareIds(left.entryId, right.entryId) || compareIds(left.handlerId, right.handlerId),
  );
}

function moveEntries(moves: Record<string, RawRecord>): HandlerCoverageEntry[] {
  const entries: HandlerCoverageEntry[] = [];
  for (const moveId of sortedIds(Object.keys(moves))) {
    const effect = moves[moveId]?.['effect'];
    if (!isRecord(effect) || effect['kind'] !== 'bespoke') continue;
    const handlerId = effect['handlerId'];
    if (typeof handlerId === 'string') entries.push({ entryId: moveId, handlerId });
  }
  return dedupeEntries(entries);
}

function abilityEntries(
  abilities: Record<string, RawRecord>,
): HandlerCoverageEntry[] {
  const entries: HandlerCoverageEntry[] = [];
  for (const abilityId of sortedIds(Object.keys(abilities))) {
    const handlerId = abilities[abilityId]?.['handlerId'];
    if (typeof handlerId === 'string') entries.push({ entryId: abilityId, handlerId });
  }
  return dedupeEntries(entries);
}

function heldItemEntries(
  items: Record<string, RawRecord>,
): HandlerCoverageEntry[] {
  const entries: HandlerCoverageEntry[] = [];
  for (const itemId of sortedIds(Object.keys(items))) {
    const record = items[itemId];
    if (record?.['holdable'] !== true) continue;
    const behavior = record['behavior'];
    if (isRecord(behavior) && behavior['kind'] === 'handler') {
      const handlerId = behavior['handlerId'];
      if (typeof handlerId === 'string') entries.push({ entryId: itemId, handlerId });
    }
  }
  return dedupeEntries(entries);
}

function ballEntries(items: Record<string, RawRecord>): HandlerCoverageEntry[] {
  const entries: HandlerCoverageEntry[] = [];
  for (const itemId of sortedIds(Object.keys(items))) {
    const ball = items[itemId]?.['ball'];
    if (!isRecord(ball)) continue;
    const handlerId = ball['handlerId'];
    if (typeof handlerId === 'string') entries.push({ entryId: itemId, handlerId });
  }
  return dedupeEntries(entries);
}

function battleUseEntries(
  battleUseItemIds: ReadonlySet<string>,
): HandlerCoverageEntry[] {
  return dedupeEntries(
    sortedIds(battleUseItemIds).map((itemId) => ({
      entryId: itemId,
      handlerId: itemId,
    })),
  );
}

function summarizeScope(
  scope: HandlerCoverageScope,
  entries: readonly HandlerCoverageEntry[],
  handlerRegistry: HandlerRegistry,
  handlerImplementationRegistry: HandlerImplementationRegistry,
): HandlerScopeCoverage {
  const kind = SCOPE_KINDS[scope];
  const handlerIds = sortedIds(new Set(entries.map((entry) => entry.handlerId)));
  const declared: string[] = [];
  const implemented: string[] = [];
  const undeclared: string[] = [];
  const unimplemented: string[] = [];
  for (const handlerId of handlerIds) {
    if (handlerRegistry.has(kind, handlerId)) declared.push(handlerId);
    else undeclared.push(handlerId);
    if (handlerImplementationRegistry.has(kind, handlerId)) implemented.push(handlerId);
    else unimplemented.push(handlerId);
  }
  return {
    scope,
    kind,
    entries: [...entries],
    handlerIds,
    declared,
    implemented,
    undeclared,
    unimplemented,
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
    moveEntries(moves),
    handlerRegistry,
    handlerImplementationRegistry,
  );
  const abilityCoverage = summarizeScope(
    'ability',
    abilityEntries(abilities),
    handlerRegistry,
    handlerImplementationRegistry,
  );
  const heldItemCoverage = summarizeScope(
    'held-item',
    heldItemEntries(items),
    handlerRegistry,
    handlerImplementationRegistry,
  );
  const ballCoverage = summarizeScope(
    'ball',
    ballEntries(items),
    handlerRegistry,
    handlerImplementationRegistry,
  );
  const battleUseCoverage = summarizeScope(
    'battle-use-item',
    battleUseEntries(battleUseItemIds),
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
