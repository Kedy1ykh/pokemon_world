import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ABILITY_FAMILY_ID,
  ITEM_FAMILY_ID,
  MOVE_FAMILY_ID,
  createHandlerImplementationRegistry,
  createHandlerRegistry,
  type HandlerDeclaration,
  type HandlerImplementation,
} from '@pokeworld/core';
import {
  deriveHandlerCoverage,
  type FamilyRecords,
} from '@pokeworld/content-pipeline';
import {
  cleanupTempDirs,
  copyProductionContent,
  editJson,
  expectIssue,
  productionContentPath,
  readJson,
  repoRoot,
  runCli,
} from './support/content-fixtures';

afterEach(cleanupTempDirs);

type Raw = Record<string, unknown>;

function family(records: Record<string, Raw>): FamilyRecords {
  return { schemaVersion: 1, records };
}

function buildFamilies(): Map<string, FamilyRecords> {
  const families = new Map<string, FamilyRecords>();
  families.set(
    MOVE_FAMILY_ID,
    family({
      'move-bespoke': {
        id: 'move-bespoke',
        effect: { kind: 'bespoke', handlerId: 'move-bespoke' },
      },
      'move-declared': { id: 'move-declared', effect: { kind: 'damage' } },
      'move-undeclared': {
        id: 'move-undeclared',
        effect: { kind: 'bespoke', handlerId: 'move-undeclared' },
      },
    }),
  );
  families.set(
    ABILITY_FAMILY_ID,
    family({
      'ability-handler': {
        id: 'ability-handler',
        handlerId: 'ability-handler',
      },
      'ability-inert': { id: 'ability-inert', inertInSingles: true },
      'ability-undeclared': {
        id: 'ability-undeclared',
        handlerId: 'ability-undeclared',
      },
    }),
  );
  families.set(
    ITEM_FAMILY_ID,
    family({
      'held-handler': {
        id: 'held-handler',
        holdable: true,
        behavior: { kind: 'handler', handlerId: 'held-handler' },
      },
      'held-inert': {
        id: 'held-inert',
        holdable: true,
        behavior: { kind: 'inert' },
      },
      'ball-handler': {
        id: 'ball-handler',
        holdable: false,
        behavior: { kind: 'inert' },
        ball: { handlerId: 'ball-handler' },
      },
      'battle-item': {
        id: 'battle-item',
        holdable: false,
        behavior: { kind: 'inert' },
      },
    }),
  );
  return families;
}

const DECLARATIONS: readonly HandlerDeclaration[] = [
  { kind: 'move', handlerId: 'move-bespoke', milestone: 'M2' },
  { kind: 'ability', handlerId: 'ability-handler', milestone: 'M1' },
  { kind: 'item', handlerId: 'held-handler', milestone: 'M1' },
  { kind: 'item', handlerId: 'ball-handler', milestone: 'M1' },
];

const IMPLEMENTATIONS: readonly HandlerImplementation[] = [
  { kind: 'move', handlerId: 'move-bespoke' },
  { kind: 'ability', handlerId: 'ability-handler' },
  { kind: 'item', handlerId: 'held-handler' },
  { kind: 'item', handlerId: 'ball-handler' },
];

function derive(options: {
  declarations?: readonly HandlerDeclaration[];
  implementations?: readonly HandlerImplementation[];
  battleUseItemIds?: readonly string[];
  gate?: boolean;
} = {}) {
  return deriveHandlerCoverage({
    families: buildFamilies(),
    battleUseItemIds: new Set(options.battleUseItemIds ?? ['battle-item']),
    handlerRegistry: createHandlerRegistry(
      options.declarations ?? DECLARATIONS,
    ),
    handlerImplementationRegistry: createHandlerImplementationRegistry(
      options.implementations ?? IMPLEMENTATIONS,
    ),
    gate: options.gate ?? false,
  });
}

describe('full in-scope handler coverage derivation', () => {
  it('derives every in-scope handler from content and reports declarations, implementations, and gaps', () => {
    const { coverage, issues } = derive();
    expect(issues).toEqual([]);

    expect(coverage.scopes.move.entries).toEqual([
      { entryId: 'move-bespoke', handlerId: 'move-bespoke' },
      { entryId: 'move-undeclared', handlerId: 'move-undeclared' },
    ]);
    expect(coverage.scopes.ability.entries).toEqual([
      { entryId: 'ability-handler', handlerId: 'ability-handler' },
      { entryId: 'ability-undeclared', handlerId: 'ability-undeclared' },
    ]);
    expect(coverage.scopes['held-item'].entries).toEqual([
      { entryId: 'held-handler', handlerId: 'held-handler' },
    ]);
    expect(coverage.scopes.ball.entries).toEqual([
      { entryId: 'ball-handler', handlerId: 'ball-handler' },
    ]);
    expect(coverage.scopes['battle-use-item'].entries).toEqual([
      { entryId: 'battle-item', handlerId: 'battle-item' },
    ]);

    expect(coverage.scopes.move.handlerIds).toEqual([
      'move-bespoke',
      'move-undeclared',
    ]);
    expect(coverage.scopes.move.declared).toEqual(['move-bespoke']);
    expect(coverage.scopes.move.implemented).toEqual(['move-bespoke']);
    expect(coverage.scopes.move.undeclared).toEqual(['move-undeclared']);
    expect(coverage.scopes.move.unimplemented).toEqual(['move-undeclared']);
    expect(coverage.scopes.ability.undeclared).toEqual([
      'ability-undeclared',
    ]);
    expect(coverage.scopes['battle-use-item']).toMatchObject({
      handlerIds: ['battle-item'],
      declared: [],
      implemented: [],
      undeclared: ['battle-item'],
      unimplemented: ['battle-item'],
    });

    expect(coverage.declarativeMoves).toEqual([
      { id: 'move-declared', effectKind: 'damage' },
    ]);
    expect(coverage.inertAbilities).toEqual(['ability-inert']);
    expect(coverage.counts).toEqual({
      moves: 3,
      moveHandlers: 2,
      declarativeMoves: 1,
      abilities: 3,
      abilityHandlers: 2,
      inertAbilities: 1,
      heldItems: 2,
      heldItemHandlers: 1,
      balls: 1,
      ballHandlers: 1,
      battleUseItems: 1,
      handlersInScope: 7,
      handlersDeclared: 4,
      handlersImplemented: 4,
      handlersUndeclared: 3,
      handlersUnimplemented: 3,
      declaredUnimplemented: 0,
    });
  });

  it('treats milestone labels as staging only and keeps an M2-declared handler implemented', () => {
    const { coverage, issues } = derive({ gate: true });
    expect(coverage.scopes.move.declared).toEqual(['move-bespoke']);
    expect(coverage.scopes.move.implemented).toEqual(['move-bespoke']);
    expect(issues.filter((issue) => issue.code === 'M2-HANDLER-MILESTONE')).toEqual(
      [],
    );
    expect(issues.filter((issue) => issue.code === 'M2-HANDLER-NONSLICE-M1')).toEqual(
      [],
    );
  });

  it('fails an undeclared handler deliberately and separately from an unimplemented one', () => {
    const { issues } = derive({ gate: true });
    expect(issues).toHaveLength(6);
    expect(
      issues
        .filter((issue) => issue.code === 'M2-HANDLER-UNDECLARED')
        .map((issue) => issue.location),
    ).toEqual([
      'm2.handler.move.move-undeclared',
      'm2.handler.ability.ability-undeclared',
      'm2.handler.item.battle-item',
    ]);
    expect(
      issues
        .filter((issue) => issue.code === 'M2-HANDLER-UNIMPLEMENTED')
        .map((issue) => issue.location),
    ).toEqual([
      'm2.handler.move.move-undeclared',
      'm2.handler.ability.ability-undeclared',
      'm2.handler.item.battle-item',
    ]);
  });

  it('reports a declared handler with no implementation but no undeclared gap', () => {
    const { coverage, issues } = derive({
      gate: true,
      declarations: [
        ...DECLARATIONS,
        { kind: 'move', handlerId: 'move-undeclared', milestone: 'M2' },
      ],
    });
    expect(coverage.counts).toMatchObject({
      handlersDeclared: 5,
      handlersImplemented: 4,
      handlersUndeclared: 2,
      handlersUnimplemented: 3,
      declaredUnimplemented: 1,
    });
    expect(coverage.scopes.move.undeclared).toEqual([]);
    expect(coverage.scopes.move.unimplemented).toEqual(['move-undeclared']);
    expect(issues).toHaveLength(5);
    expect(
      issues.find((issue) => issue.code === 'M2-HANDLER-UNDECLARED' && issue.location.endsWith('move-undeclared')),
    ).toBeUndefined();
    expect(issues).toContainEqual(
      expect.objectContaining({
        code: 'M2-HANDLER-UNIMPLEMENTED',
        location: 'm2.handler.move.move-undeclared',
      }),
    );
  });

  it('adds an in-scope handler gap when the registry declaration is removed', () => {
    const declarations = DECLARATIONS.filter(
      (declaration) =>
        !(declaration.kind === 'ability' && declaration.handlerId === 'ability-handler'),
    );
    const { coverage, issues } = derive({ gate: true, declarations });
    expect(coverage.scopes.ability.undeclared).toEqual([
      'ability-handler',
      'ability-undeclared',
    ]);
    expect(issues).toContainEqual(
      expect.objectContaining({
        code: 'M2-HANDLER-UNDECLARED',
        location: 'm2.handler.ability.ability-handler',
      }),
    );
  });

  it('clears every gate gap once every in-scope handler is declared and implemented', () => {
    const declarations: HandlerDeclaration[] = [
      ...DECLARATIONS,
      { kind: 'move', handlerId: 'move-undeclared', milestone: 'M2' },
      { kind: 'ability', handlerId: 'ability-undeclared', milestone: 'M2' },
      { kind: 'item', handlerId: 'battle-item', milestone: 'M2' },
    ];
    const implementations: HandlerImplementation[] = [
      ...IMPLEMENTATIONS,
      { kind: 'move', handlerId: 'move-undeclared' },
      { kind: 'ability', handlerId: 'ability-undeclared' },
      { kind: 'item', handlerId: 'battle-item' },
    ];
    const { coverage, issues } = derive({
      gate: true,
      declarations,
      implementations,
    });
    expect(issues).toEqual([]);
    expect(coverage.counts).toMatchObject({
      handlersInScope: 7,
      handlersDeclared: 7,
      handlersImplemented: 7,
      handlersUndeclared: 0,
      handlersUnimplemented: 0,
      declaredUnimplemented: 0,
    });
  });
});

function coverageReport(contentDir = productionContentPath) {
  const result = runCli('coverage-handlers', ['--content-dir', contentDir]);
  return { result, report: JSON.parse(result.stdout) };
}

const UNDECLARED_BATTLE_USE_ITEMS = [
  'elixir',
  'ether',
  'full-heal',
  'full-restore',
  'hyper-potion',
  'max-elixir',
  'max-ether',
  'max-potion',
  'max-revive',
  'revive',
];

describe('production full-roster handler coverage report', () => {
  it('reports the full in-scope handler set and exposes the 10 undeclared battle-use items', () => {
    const { result, report } = coverageReport();
    expect(result.status).toBe(0);
    expect(report).toMatchObject({
      ok: true,
      scope: 'handler-coverage',
      issues: [],
      coverage: {
        schemaVersion: 1,
        counts: {
          moves: 778,
          moveHandlers: 428,
          declarativeMoves: 350,
          abilities: 295,
          abilityHandlers: 281,
          inertAbilities: 14,
          heldItems: 204,
          heldItemHandlers: 204,
          balls: 23,
          ballHandlers: 23,
          battleUseItems: 25,
          handlersInScope: 961,
          handlersDeclared: 951,
          handlersImplemented: 231,
          handlersUndeclared: 10,
          handlersUnimplemented: 730,
          declaredUnimplemented: 720,
        },
      },
    });
    const coverage = report.coverage;
    expect(coverage.scopes['battle-use-item'].undeclared).toEqual(
      UNDECLARED_BATTLE_USE_ITEMS,
    );
    expect(coverage.scopes['battle-use-item'].declared).toHaveLength(15);
    expect(coverage.scopes['battle-use-item'].implemented).toHaveLength(15);
    expect(coverage.scopes['battle-use-item'].unimplemented).toEqual(
      UNDECLARED_BATTLE_USE_ITEMS,
    );
    expect(coverage.scopes.move).toMatchObject({
      undeclared: [],
      unimplemented: expect.any(Array),
      implemented: expect.any(Array),
      declared: expect.any(Array),
    });
    expect(coverage.scopes.move.declared).toHaveLength(428);
    expect(coverage.scopes.move.implemented).toHaveLength(122);
    expect(coverage.scopes.move.unimplemented).toHaveLength(306);
    expect(coverage.scopes.ability.declared).toHaveLength(281);
    expect(coverage.scopes.ability.implemented).toHaveLength(68);
    expect(coverage.scopes.ability.unimplemented).toHaveLength(213);
    expect(coverage.scopes['held-item'].declared).toHaveLength(204);
    expect(coverage.scopes['held-item'].implemented).toHaveLength(3);
    expect(coverage.scopes['held-item'].unimplemented).toHaveLength(201);
    expect(coverage.scopes.ball.implemented).toHaveLength(23);
    expect(coverage.scopes.ball.unimplemented).toEqual([]);
    expect(coverage.scopes.move.undeclared).toEqual([]);
    expect(coverage.scopes.ability.undeclared).toEqual([]);
    expect(coverage.scopes['held-item'].undeclared).toEqual([]);
    expect(coverage.scopes.ball.undeclared).toEqual([]);
  });

  it('derives the 350-move and 14-ability behavior table deterministically', () => {
    const first = coverageReport();
    const second = coverageReport();
    expect(second.result.stdout).toBe(first.result.stdout);

    const coverage = first.report.coverage;
    expect(coverage.declarativeMoves).toHaveLength(350);
    expect(coverage.declarativeMoves).toEqual(
      [...coverage.declarativeMoves].sort((left: any, right: any) =>
        left.id < right.id ? -1 : left.id > right.id ? 1 : 0,
      ),
    );
    expect(coverage.declarativeMoves).toEqual(
      expect.arrayContaining([
        { id: 'tackle', effectKind: 'damage' },
        { id: 'spore', effectKind: 'status' },
        { id: 'fire-lash', effectKind: 'secondary' },
        { id: 'rain-dance', effectKind: 'weather' },
        { id: 'stealth-rock', effectKind: 'hazard' },
        { id: 'roar', effectKind: 'forced-switch' },
        { id: 'u-turn', effectKind: 'self-switch' },
        { id: 'recover', effectKind: 'heal' },
        { id: 'giga-drain', effectKind: 'drain' },
        { id: 'double-edge', effectKind: 'recoil' },
        { id: 'rock-blast', effectKind: 'multi-hit' },
        { id: 'reflect', effectKind: 'screen' },
        { id: 'growl', effectKind: 'stat-stage' },
      ]),
    );
    expect(coverage.declarativeMoves).not.toContainEqual(
      expect.objectContaining({ id: 'protect' }),
    );
    expect(coverage.inertAbilities).toEqual([
      'battery',
      'commander',
      'costar',
      'curious-medicine',
      'friend-guard',
      'healer',
      'hospitality',
      'minus',
      'plus',
      'power-of-alchemy',
      'power-spot',
      'receiver',
      'symbiosis',
      'telepathy',
    ]);
  });

  it('derives handler gaps from the content rather than a hand-maintained list', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/moves.json'), (value) => {
      value.records.protect.effect.handlerId = 'future-handler';
    });
    const { result, report } = coverageReport(contentDir);
    expect(result.status).toBe(1);
    expectIssue(report, 'MOVE-HANDLER-UNREGISTERED');
    expect(report.coverage.scopes.move.undeclared).toContain('future-handler');
    expect(report.coverage.scopes.move.declared).not.toContain('future-handler');
    expect(report.coverage.scopes.move.unimplemented).toContain('future-handler');
    expect(report.coverage.counts).toMatchObject({
      moveHandlers: 428,
      handlersUndeclared: 11,
      handlersDeclared: 950,
      handlersUnimplemented: 730,
    });
  });
});

describe('cumulative M2 gate mode', () => {
  it('keeps the default package gate on the M1 contract', () => {
    const scripts = readJson(path.join(repoRoot, 'package.json')).scripts;
    expect(scripts.validate).toBe(
      'tsx packages/content-pipeline/src/cli.ts validate --m1-gate',
    );
    expect(scripts['validate:m1-gate']).toBe(
      'tsx packages/content-pipeline/src/cli.ts validate --m1-gate',
    );
    expect(scripts['validate:m2-gate']).toBe(
      'tsx packages/content-pipeline/src/cli.ts validate --m2-gate',
    );
    expect(scripts['coverage:handlers']).toBe(
      'tsx packages/content-pipeline/src/cli.ts coverage-handlers',
    );
  });

  it('reports only the handler gaps without stage-label checks', () => {
    const result = runCli('validate', [
      '--content-dir',
      productionContentPath,
      '--m2-gate',
    ]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.scope).toBe('production');
    expect(report.counts).toMatchObject({
      moves: 778,
      moveHandlers: 428,
      declarativeMoves: 350,
      abilityHandlers: 281,
      inertAbilities: 14,
      heldItemHandlers: 204,
      ballHandlers: 23,
      battleUseItems: 25,
      handlersInScope: 961,
      handlersDeclared: 951,
      handlersImplemented: 231,
      handlersUndeclared: 10,
      handlersUnimplemented: 730,
      declaredUnimplemented: 720,
    });
    expect(report.handlerCoverage).toMatchObject({
      schemaVersion: 1,
      counts: {
        handlersInScope: 961,
        handlersDeclared: 951,
        handlersImplemented: 231,
        handlersUndeclared: 10,
        handlersUnimplemented: 730,
      },
    });
    expect(report.handlerCoverage.scopes['battle-use-item'].undeclared).toEqual(
      UNDECLARED_BATTLE_USE_ITEMS,
    );
    expect(report.handlerCoverage.declarativeMoves).toHaveLength(350);
    expect(
      report.issues.filter((issue: any) => issue.code === 'M2-HANDLER-UNDECLARED'),
    ).toHaveLength(10);
    expect(
      report.issues
        .filter((issue: any) => issue.code === 'M2-HANDLER-UNDECLARED')
        .map((issue: any) => issue.location)
        .sort(),
    ).toEqual(
      UNDECLARED_BATTLE_USE_ITEMS.map((itemId) => `m2.handler.item.${itemId}`),
    );
    expect(
      report.issues.filter(
        (issue: any) => issue.code === 'M2-HANDLER-UNIMPLEMENTED',
      ),
    ).toHaveLength(730);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'M2-HANDLER-UNIMPLEMENTED',
        location: 'm2.handler.ability.aftermath',
      }),
    );
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'M2-HANDLER-UNIMPLEMENTED',
        location: 'm2.handler.move.fire-spin',
      }),
    );
    expect(report.issues).toHaveLength(740);
    expect(
      report.issues.every(
        (issue: any) =>
          issue.code === 'M2-HANDLER-UNIMPLEMENTED' ||
          issue.code === 'M2-HANDLER-UNDECLARED',
      ),
    ).toBe(true);
    expect(
      report.issues.some(
        (issue: any) => issue.code === 'M2-STARTER-SELECTION',
      ),
    ).toBe(false);
    expect(
      report.issues.some((issue: any) => issue.code === 'ASSET-MISSING'),
    ).toBe(false);
    expect(
      report.issues.some((issue: any) =>
        String(issue.code).startsWith('SLICE-HANDLER-'),
      ),
    ).toBe(false);
  });

  it('fails the all-selection assertion for a subset without changing the pinned M1 gate', () => {
    const contentDir = copyProductionContent();
    const pin = readJson(path.join(contentDir, 'design/m1-gate.json'));
    editJson(path.join(contentDir, 'design/starters.json'), (value) => {
      value.selection = {
        kind: 'subset',
        speciesIds: pin.starterSelection.speciesIds,
      };
    });
    const m2 = runCli('validate', [
      '--content-dir',
      contentDir,
      '--m2-gate',
    ]);
    expect(m2.status).toBe(1);
    const m2Report = JSON.parse(m2.stdout);
    expectIssue(
      m2Report,
      'M2-STARTER-SELECTION',
      'design/starters.json.selection',
    );
    expect(
      m2Report.issues.some((issue: any) => issue.code === 'ASSET-MISSING'),
    ).toBe(false);

    const m1 = runCli('validate', [
      '--content-dir',
      contentDir,
      '--m1-gate',
    ]);
    expect(m1.status).toBe(0);
    expect(JSON.parse(m1.stdout)).toMatchObject({
      ok: true,
      counts: { sliceStarterSpecies: 27 },
    });
  });

  it('fails a content-derived undeclared move handler with the M2 gate code', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/moves.json'), (value) => {
      value.records.protect.effect.handlerId = 'future-handler';
    });
    const result = runCli('validate', [
      '--content-dir',
      contentDir,
      '--m2-gate',
    ]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expectIssue(report, 'M2-HANDLER-UNDECLARED', 'm2.handler.move.future-handler');
    expectIssue(report, 'M2-HANDLER-UNIMPLEMENTED', 'm2.handler.move.future-handler');
  });

  it('rejects running both gate modes at once', () => {
    const result = runCli('validate', [
      '--content-dir',
      productionContentPath,
      '--m1-gate',
      '--m2-gate',
    ]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expectIssue(report, 'GATE-MODE-CONFLICT', 'cli.gate');
  });
});
