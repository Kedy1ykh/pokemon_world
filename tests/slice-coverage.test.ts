import { rmSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ABILITY_FAMILY_ID,
  EVOLUTION_FAMILY_ID,
  FORM_FAMILY_ID,
  ITEM_FAMILY_ID,
  LEARNSET_FAMILY_ID,
  MOVE_FAMILY_ID,
  SPECIES_FAMILY_ID,
  STARTERS_FAMILY_ID,
  WILD_ENTRY_FAMILY_ID,
  ZONE_APPEARANCE_FAMILY_ID,
  ZONE_FAMILY_ID,
  createHandlerImplementationRegistry,
  createHandlerRegistry,
  type HandlerDeclaration,
  type HandlerImplementation,
  type SliceDesign,
  type StarterSelectionConfig,
} from '@pokeworld/core';
import {
  deriveSliceCoverage,
  type FamilyRecords,
} from '@pokeworld/content-pipeline';
import {
  cleanupTempDirs,
  copyProductionContent,
  editJson,
  expectIssue,
  productionContentPath,
  readJson,
  runCli,
} from './support/content-fixtures';

afterEach(cleanupTempDirs);

type Raw = Record<string, unknown>;

function family(records: Record<string, Raw>): FamilyRecords {
  return { schemaVersion: 1, records };
}

/**
 * Small synthetic content model used to exercise the derivation and staging
 * rules without depending on how far production slice authoring has advanced.
 */
function buildFamilies(): Map<string, FamilyRecords> {
  const families = new Map<string, FamilyRecords>();
  families.set(
    SPECIES_FAMILY_ID,
    family({
      alpha: { id: 'alpha', defaultFormKey: 'alpha' },
      beta: { id: 'beta', defaultFormKey: 'beta' },
      delta: { id: 'delta', defaultFormKey: 'delta' },
      dude: { id: 'dude', defaultFormKey: 'dude' },
    }),
  );
  families.set(
    FORM_FAMILY_ID,
    family({
      alpha: {
        key: 'alpha',
        speciesId: 'alpha',
        learnsetId: 'alpha',
        abilitySlots: [
          { abilityId: 'alpha-ability' },
          { abilityId: 'inert-ability' },
        ],
      },
      beta: {
        key: 'beta',
        speciesId: 'beta',
        learnsetId: 'beta',
        abilitySlots: [{ abilityId: 'beta-ability' }],
      },
      delta: {
        key: 'delta',
        speciesId: 'delta',
        learnsetId: 'delta',
        abilitySlots: [{ abilityId: 'delta-ability' }],
      },
      dude: {
        key: 'dude',
        speciesId: 'dude',
        learnsetId: 'dude',
        abilitySlots: [{ abilityId: 'dude-ability' }],
      },
    }),
  );
  families.set(
    LEARNSET_FAMILY_ID,
    family({
      alpha: {
        id: 'alpha',
        entries: [
          { moveId: 'move-handler', methods: { 'level-up': 1 } },
          { moveId: 'plain-move', methods: { 'level-up': 4 } },
        ],
      },
      beta: {
        id: 'beta',
        entries: [{ moveId: 'beta-move', methods: { 'level-up': 1 } }],
      },
      delta: {
        id: 'delta',
        entries: [{ moveId: 'delta-move', methods: { 'level-up': 1 } }],
      },
      dude: {
        id: 'dude',
        entries: [{ moveId: 'dude-move', methods: { 'level-up': 1 } }],
      },
    }),
  );
  families.set(
    MOVE_FAMILY_ID,
    family({
      'move-handler': {
        id: 'move-handler',
        effect: { kind: 'bespoke', handlerId: 'move-handler' },
      },
      'plain-move': { id: 'plain-move', effect: { kind: 'damage' } },
      'beta-move': { id: 'beta-move', effect: { kind: 'damage' } },
      'delta-move': {
        id: 'delta-move',
        effect: { kind: 'bespoke', handlerId: 'delta-move' },
      },
      'dude-move': { id: 'dude-move', effect: { kind: 'damage' } },
      'unused-move': {
        id: 'unused-move',
        effect: { kind: 'bespoke', handlerId: 'unused-move' },
      },
    }),
  );
  families.set(
    ABILITY_FAMILY_ID,
    family({
      'alpha-ability': {
        id: 'alpha-ability',
        handlerId: 'alpha-ability',
      },
      'inert-ability': { id: 'inert-ability', inertInSingles: true },
      'beta-ability': { id: 'beta-ability', inertInSingles: true },
      'delta-ability': { id: 'delta-ability', handlerId: 'delta-ability' },
      'dude-ability': { id: 'dude-ability', handlerId: 'dude-ability' },
      'gym-ability': { id: 'gym-ability', handlerId: 'gym-ability' },
    }),
  );
  families.set(
    ITEM_FAMILY_ID,
    family({
      'poke-ball': {
        id: 'poke-ball',
        behavior: { kind: 'inert' },
        ball: { handlerId: 'poke-ball' },
      },
      potion: { id: 'potion', behavior: { kind: 'inert' } },
      stone: { id: 'stone', behavior: { kind: 'inert' } },
      'reward-seed': {
        id: 'reward-seed',
        behavior: { kind: 'handler', handlerId: 'reward-seed' },
      },
      'gym-item': {
        id: 'gym-item',
        behavior: { kind: 'handler', handlerId: 'gym-item' },
      },
    }),
  );
  families.set(
    EVOLUTION_FAMILY_ID,
    family({
      'evo-alpha-beta': {
        id: 'evo-alpha-beta',
        sourceFormKey: 'alpha',
        targetFormKey: 'beta',
        method: 'level-up',
        conditions: [{ kind: 'level', level: 10 }],
      },
      'evo-alpha-delta': {
        id: 'evo-alpha-delta',
        sourceFormKey: 'alpha',
        targetFormKey: 'delta',
        method: 'use-item',
        conditions: [],
        itemUse: { itemId: 'stone', consumed: true },
      },
    }),
  );
  families.set(
    ZONE_FAMILY_ID,
    family({
      'test-zone': {
        id: 'test-zone',
        weatherCycle: {
          dawn: 'clear',
          day: 'clear',
          dusk: 'rain',
          night: 'mist',
        },
      },
    }),
  );
  families.set(
    ZONE_APPEARANCE_FAMILY_ID,
    family({
      'primary-appearance': {
        id: 'primary-appearance',
        zoneId: 'test-zone',
        entryId: 'entry-1',
        placement: 'primary',
      },
      'secondary-appearance': {
        id: 'secondary-appearance',
        zoneId: 'test-zone',
        entryId: 'entry-secondary',
        placement: 'secondary',
      },
    }),
  );
  families.set(
    WILD_ENTRY_FAMILY_ID,
    family({
      'entry-1': { id: 'entry-1', speciesId: 'alpha', formKey: 'alpha' },
      'entry-secondary': {
        id: 'entry-secondary',
        speciesId: 'delta',
        formKey: 'delta',
      },
    }),
  );
  families.set(
    STARTERS_FAMILY_ID,
    family({
      alpha: { id: 'alpha' },
      beta: { id: 'beta' },
    }),
  );
  families.set(
    'quests',
    family({
      'mythical.dude': {
        id: 'mythical.dude',
        kind: 'legendary-mythical',
        speciesId: 'dude',
        uniqueEncounter: {
          speciesId: 'dude',
          level: 10,
          acquisition: 'capture',
        },
        rewards: [{ grantItem: { itemId: 'reward-seed', count: 1 } }],
      },
    }),
  );
  families.set(
    'gyms',
    family({
      'gym-test': {
        id: 'gym-test',
        roster: [
          {
            speciesId: 'beta',
            formKey: 'beta',
            abilityId: 'gym-ability',
            moves: ['plain-move'],
            heldItemId: 'gym-item',
          },
        ],
      },
    }),
  );
  families.set(
    'shops',
    family({
      'shop-test': {
        id: 'shop-test',
        stock: [{ itemId: 'potion' }],
      },
    }),
  );
  families.set(
    'interactions',
    family({
      'bike-dash': {
        id: 'bike-dash',
        effects: [{ grantFieldAbility: 'bike-dash' }],
      },
    }),
  );
  return families;
}

function sliceDesign(overrides: Partial<SliceDesign> = {}): SliceDesign {
  return {
    schemaVersion: 1,
    family: 'slice',
    zoneIds: ['test-zone'],
    gymIds: ['gym-test'],
    questIds: ['mythical.dude'],
    fieldTaskIds: ['bike-dash'],
    shopIds: ['shop-test'],
    starterKitItemIds: ['potion'],
    rewardItemIds: ['reward-seed'],
    ...overrides,
  };
}

const BASE_DECLARATIONS: readonly HandlerDeclaration[] = [
  { kind: 'move', handlerId: 'move-handler', milestone: 'M1' },
  { kind: 'ability', handlerId: 'alpha-ability', milestone: 'M1' },
  { kind: 'ability', handlerId: 'dude-ability', milestone: 'M1' },
  { kind: 'ability', handlerId: 'gym-ability', milestone: 'M1' },
  { kind: 'item', handlerId: 'poke-ball', milestone: 'M1' },
  { kind: 'item', handlerId: 'reward-seed', milestone: 'M1' },
  { kind: 'item', handlerId: 'gym-item', milestone: 'M1' },
];

const BASE_IMPLEMENTATIONS: readonly HandlerImplementation[] = [
  { kind: 'move', handlerId: 'move-handler' },
  { kind: 'ability', handlerId: 'alpha-ability' },
  { kind: 'ability', handlerId: 'dude-ability' },
  { kind: 'ability', handlerId: 'gym-ability' },
  { kind: 'item', handlerId: 'poke-ball' },
  { kind: 'item', handlerId: 'reward-seed' },
  { kind: 'item', handlerId: 'gym-item' },
];

function derive(options: {
  declarations?: readonly HandlerDeclaration[];
  implementations?: readonly HandlerImplementation[];
  slice?: SliceDesign;
  selection?: StarterSelectionConfig | null;
  battleUseItemIds?: readonly string[];
  gate?: boolean;
} = {}) {
  return deriveSliceCoverage({
    families: buildFamilies(),
    sliceDesign: options.slice ?? sliceDesign(),
    starterSelection:
      options.selection === undefined
        ? { kind: 'subset', speciesIds: ['alpha'] }
        : options.selection,
    formDesignRules: null,
    handlerRegistry: createHandlerRegistry(
      options.declarations ?? BASE_DECLARATIONS,
    ),
    handlerImplementationRegistry: createHandlerImplementationRegistry(
      options.implementations ?? [],
    ),
    ...(options.battleUseItemIds === undefined
      ? {}
      : { battleUseItemIds: new Set(options.battleUseItemIds) }),
    gate: options.gate ?? false,
  });
}

describe('slice coverage derivation', () => {
  it('derives roots, evolutions, handlers, and items from authored content', () => {
    const { coverage, issues } = derive();
    expect(issues).toEqual([]);
    expect(coverage.zoneIds).toEqual(['test-zone']);
    expect(coverage.wildEntryIds).toEqual(['entry-1']);
    expect(coverage.starterSpeciesIds).toEqual(['alpha']);
    expect(coverage.speciesIds).toEqual(['alpha', 'beta', 'dude']);
    expect(coverage.formKeys).toEqual(['alpha', 'beta', 'dude']);
    expect(coverage.moveIds).toEqual([
      'beta-move',
      'dude-move',
      'move-handler',
      'plain-move',
    ]);
    expect(coverage.abilityIds).toEqual([
      'alpha-ability',
      'beta-ability',
      'dude-ability',
      'gym-ability',
      'inert-ability',
    ]);
    expect(coverage.itemIds).toEqual([
      'gym-item',
      'poke-ball',
      'potion',
      'reward-seed',
    ]);
    expect(coverage.ballIds).toEqual(['poke-ball']);
    expect(coverage.evolutionOutcomeIds).toEqual(['evo-alpha-beta']);
    expect(coverage.pendingRoots).toEqual([]);
    expect(coverage.handlers.move.entries).toEqual([
      { entryId: 'move-handler', handlerId: 'move-handler' },
    ]);
    expect(coverage.handlers.ability.entries).toEqual([
      { entryId: 'alpha-ability', handlerId: 'alpha-ability' },
      { entryId: 'dude-ability', handlerId: 'dude-ability' },
      { entryId: 'gym-ability', handlerId: 'gym-ability' },
    ]);
    expect(coverage.handlers.item.entries).toEqual([
      { entryId: 'gym-item', handlerId: 'gym-item' },
      { entryId: 'poke-ball', handlerId: 'poke-ball' },
      { entryId: 'reward-seed', handlerId: 'reward-seed' },
    ]);
    expect(coverage.handlers.move.declaredM1).toEqual(['move-handler']);
    expect(coverage.handlers.move.declaredM2).toEqual([]);
    expect(coverage.handlers.move.unimplemented).toEqual(['move-handler']);
    expect(coverage.handlers.ability.unimplemented).toEqual([
      'alpha-ability',
      'dude-ability',
      'gym-ability',
    ]);
    expect(coverage.handlers.item.unimplemented).toEqual([
      'gym-item',
      'poke-ball',
      'reward-seed',
    ]);
    expect(coverage.counts).toEqual({
      wildEntries: 1,
      starterSpecies: 1,
      species: 3,
      forms: 3,
      moves: 4,
      abilities: 5,
      items: 4,
      balls: 1,
      evolutionOutcomes: 1,
      moveHandlers: 1,
      abilityHandlers: 3,
      itemHandlers: 3,
      handlersDeclaredM1: 7,
      handlersDeclaredM2: 0,
      handlersUndeclared: 0,
      handlersImplemented: 0,
      handlersUnimplemented: 7,
      nonSliceDeclaredM1: 0,
      pendingRoots: 0,
    });
  });

  it('only reaches an item evolution when the item is a slice root', () => {
    const withoutStone = derive();
    expect(withoutStone.coverage.formKeys).not.toContain('delta');
    expect(withoutStone.coverage.evolutionOutcomeIds).not.toContain(
      'evo-alpha-delta',
    );
    expect(withoutStone.coverage.abilityIds).not.toContain('delta-ability');
    expect(withoutStone.coverage.moveIds).not.toContain('delta-move');

    const withStone = derive({
      slice: sliceDesign({ rewardItemIds: ['reward-seed', 'stone'] }),
    });
    expect(withStone.coverage.itemIds).toContain('stone');
    expect(withStone.coverage.formKeys).toContain('delta');
    expect(withStone.coverage.evolutionOutcomeIds).toContain('evo-alpha-delta');
    expect(withStone.coverage.abilityIds).toContain('delta-ability');
    expect(withStone.coverage.moveIds).toContain('delta-move');
  });

  it('rejects a starter selection that is not the slice wild starter set', () => {
    const wrong = derive({
      selection: { kind: 'subset', speciesIds: ['beta'] },
    });
    expect(wrong.issues).toContainEqual(
      expect.objectContaining({
        code: 'SLICE-STARTER-SELECTION',
        severity: 'error',
        location: 'design/starters.json.selection',
        expected: ['alpha'],
      }),
    );

    const all = derive({ selection: { kind: 'all' } });
    expect(all.issues).toContainEqual(
      expect.objectContaining({
        code: 'SLICE-STARTER-SELECTION',
        location: 'design/starters.json.selection',
      }),
    );
  });

  it('reports missing implementations only in gate mode', () => {
    const reported = derive();
    expect(reported.coverage.handlers.move.unimplemented).toEqual([
      'move-handler',
    ]);

    const gate = derive({ gate: true });
    expect(gate.issues).toHaveLength(7);
    expect(
      gate.issues.every((issue) => issue.code === 'SLICE-HANDLER-UNIMPLEMENTED'),
    ).toBe(true);
    expect(gate.issues).toContainEqual(
      expect.objectContaining({
        code: 'SLICE-HANDLER-UNIMPLEMENTED',
        location: 'slice.handler.move.move-handler',
        expected: 'a registered handler implementation',
      }),
    );

    const implemented = derive({
      gate: true,
      implementations: BASE_IMPLEMENTATIONS,
    });
    expect(implemented.issues).toEqual([]);
    expect(implemented.coverage.handlers.move.implemented).toEqual([
      'move-handler',
    ]);
    expect(implemented.coverage.handlers.move.unimplemented).toEqual([]);
    expect(implemented.coverage.counts.handlersImplemented).toBe(7);
  });

  it('reports reachable handlers still declared M2', () => {
    const declarations = BASE_DECLARATIONS.map((declaration) =>
      declaration.kind === 'ability' && declaration.handlerId === 'alpha-ability'
        ? { ...declaration, milestone: 'M2' as const }
        : declaration,
    );
    const result = derive({ gate: true, declarations });
    expect(result.coverage.handlers.ability.declaredM2).toEqual([
      'alpha-ability',
    ]);
    expect(result.issues).toContainEqual(
      expect.objectContaining({
        code: 'SLICE-HANDLER-MILESTONE',
        severity: 'error',
        location: 'slice.handler.ability.alpha-ability',
        expected: 'M1',
        actual: 'M2',
      }),
    );
  });

  it('includes authored battle-use items in item handler coverage and the gate', () => {
    const reported = derive({ battleUseItemIds: ['potion'] });
    expect(reported.coverage.handlers.item.entries).toEqual([
      { entryId: 'gym-item', handlerId: 'gym-item' },
      { entryId: 'poke-ball', handlerId: 'poke-ball' },
      { entryId: 'potion', handlerId: 'potion' },
      { entryId: 'reward-seed', handlerId: 'reward-seed' },
    ]);
    expect(reported.coverage.handlers.item.undeclared).toEqual(['potion']);
    expect(reported.coverage.handlers.item.unimplemented).toContain('potion');

    const gate = derive({ battleUseItemIds: ['potion'], gate: true });
    expect(gate.issues).toContainEqual(
      expect.objectContaining({
        code: 'SLICE-HANDLER-UNDECLARED',
        location: 'slice.handler.item.potion',
      }),
    );
    expect(gate.issues).toContainEqual(
      expect.objectContaining({
        code: 'SLICE-HANDLER-UNIMPLEMENTED',
        location: 'slice.handler.item.potion',
      }),
    );

    const staged = derive({
      battleUseItemIds: ['potion'],
      gate: true,
      declarations: [
        ...BASE_DECLARATIONS,
        { kind: 'item', handlerId: 'potion', milestone: 'M1' },
      ],
      implementations: [
        ...BASE_IMPLEMENTATIONS,
        { kind: 'item', handlerId: 'potion' },
      ],
    });
    expect(staged.issues).toEqual([]);
    expect(staged.coverage.handlers.item.implemented).toContain('potion');
  });

  it('reports a reachable handler with no declaration', () => {
    const declarations = BASE_DECLARATIONS.filter(
      (declaration) =>
        !(declaration.kind === 'item' && declaration.handlerId === 'gym-item'),
    );
    const result = derive({ gate: true, declarations });
    expect(result.coverage.handlers.item.undeclared).toEqual(['gym-item']);
    expect(result.issues).toContainEqual(
      expect.objectContaining({
        code: 'SLICE-HANDLER-UNDECLARED',
        location: 'slice.handler.item.gym-item',
      }),
    );
  });

  it('reports non-slice handlers declared M1', () => {
    const result = derive({
      gate: true,
      declarations: [
        ...BASE_DECLARATIONS,
        { kind: 'move', handlerId: 'unused-move', milestone: 'M1' },
      ],
    });
    expect(result.coverage.handlers.move.nonSliceDeclaredM1).toEqual([
      'unused-move',
    ]);
    expect(result.issues).toContainEqual(
      expect.objectContaining({
        code: 'SLICE-HANDLER-NONSLICE-M1',
        location: 'slice.handler.move.unused-move',
        expected: 'M2 for a non-slice handler',
        actual: 'M1',
      }),
    );
  });

  it('reports configured roots whose records are not authored yet', () => {
    const slice = sliceDesign({ gymIds: ['gym-test', 'missing-gym'] });
    const reported = derive({ slice });
    expect(reported.issues).toEqual([]);
    expect(reported.coverage.pendingRoots).toEqual([
      { kind: 'gym', id: 'missing-gym' },
    ]);

    const gate = derive({ slice, gate: true });
    expect(gate.issues).toContainEqual(
      expect.objectContaining({
        code: 'SLICE-ROOT-PENDING',
        location: 'slice.root.gym.missing-gym',
      }),
    );
  });
});

function runCoverage(extra: string[] = []) {
  const result = runCli('coverage-slice', [
    '--content-dir',
    productionContentPath,
    ...extra,
  ]);
  return { result, report: JSON.parse(result.stdout) };
}

describe('production slice configuration and coverage', () => {
  it('authors the slice roots, the live all-selection, and the M1 pin as content configuration', () => {
    const slice = readJson(path.join(productionContentPath, 'design/slice.json'));
    expect(slice).toEqual({
      schemaVersion: 1,
      family: 'slice',
      zoneIds: ['hearthplain'],
      gymIds: ['gym-hearthplain'],
      questIds: ['mythical.diancie', 'side.orchard-second-harvest'],
      fieldTaskIds: ['bike-dash'],
      shopIds: ['shop-starter-town'],
      starterKitItemIds: ['poke-ball', 'potion'],
      rewardItemIds: ['miracle-seed'],
    });

    const starters = readJson(
      path.join(productionContentPath, 'design/starters.json'),
    );
    const wildEntries = readJson(
      path.join(productionContentPath, 'design/encounters/wild-entries.json'),
    );
    const hearthplain = readJson(
      path.join(productionContentPath, 'design/encounters/hearthplain.json'),
    );
    const byEntry = new Map<string, any>(
      wildEntries.records.map((record: any) => [record.id, record] as const),
    );
    const pool = new Set(
      starters.records.map((record: any) => record.id as string),
    );
    const expected = hearthplain.appearances
      .filter((appearance: any) => appearance.placement === 'primary')
      .map((appearance: any) => byEntry.get(appearance.entryId)?.speciesId)
      .filter(
        (speciesId: unknown): speciesId is string =>
          typeof speciesId === 'string' && pool.has(speciesId),
      );
    expect(starters.selection).toEqual({ kind: 'all' });
    const pin = readJson(path.join(productionContentPath, 'design/m1-gate.json'));
    expect(pin.starterSelection).toEqual({
      kind: 'subset',
      speciesIds: expected,
    });
    expect(expected).toHaveLength(27);
    expect(starters.records).toHaveLength(312);
  });

  it('reports the derived slice coverage deterministically', () => {
    const first = runCoverage();
    const second = runCoverage();
    expect(first.result.status).toBe(0);
    expect(second.result.status).toBe(0);
    expect(second.result.stdout).toBe(first.result.stdout);

    const report = first.report;
    expect(report).toMatchObject({
      ok: true,
      scope: 'slice-coverage',
      issues: [],
      coverage: {
        counts: {
          wildEntries: 35,
          starterSpecies: 27,
          balls: 23,
        },
      },
    });
    const coverage = report.coverage;
    expect(coverage.wildEntryIds).toHaveLength(35);
    expect(coverage.ballIds).toHaveLength(23);
    expect(coverage.formKeys).toEqual(
      expect.arrayContaining(['pidgeot', 'ampharos', 'sylveon']),
    );
    expect(coverage.formKeys).not.toContain('delcatty');
    expect(coverage.formKeys).not.toContain('flareon');
    expect(coverage.evolutionOutcomeIds).toContain('evo-pidgeotto');
    expect(coverage.evolutionOutcomeIds).not.toContain('evo-delcatty');
    expect(coverage.handlers.move.entries).toEqual(
      expect.arrayContaining([
        { entryId: 'rest', handlerId: 'rest' },
        { entryId: 'baton-pass', handlerId: 'baton-pass' },
      ]),
    );
    expect(coverage.handlers.ability.entries).toEqual(
      expect.arrayContaining([
        { entryId: 'intimidate', handlerId: 'intimidate' },
      ]),
    );
    expect(coverage.handlers.item.entries).toEqual(
      expect.arrayContaining([
        { entryId: 'poke-ball', handlerId: 'poke-ball' },
        { entryId: 'miracle-seed', handlerId: 'miracle-seed' },
        { entryId: 'potion', handlerId: 'potion' },
        { entryId: 'super-potion', handlerId: 'super-potion' },
        { entryId: 'antidote', handlerId: 'antidote' },
        { entryId: 'awakening', handlerId: 'awakening' },
        { entryId: 'burn-heal', handlerId: 'burn-heal' },
        { entryId: 'ice-heal', handlerId: 'ice-heal' },
        { entryId: 'paralyze-heal', handlerId: 'paralyze-heal' },
        { entryId: 'dire-hit', handlerId: 'dire-hit' },
        { entryId: 'guard-spec', handlerId: 'guard-spec' },
        { entryId: 'x-accuracy', handlerId: 'x-accuracy' },
        { entryId: 'x-attack', handlerId: 'x-attack' },
        { entryId: 'x-defense', handlerId: 'x-defense' },
        { entryId: 'x-sp-atk', handlerId: 'x-sp-atk' },
        { entryId: 'x-sp-def', handlerId: 'x-sp-def' },
        { entryId: 'x-speed', handlerId: 'x-speed' },
      ]),
    );
    expect(coverage.counts.itemHandlers).toBe(41);
    expect(coverage.handlers.item.unimplemented).toEqual([]);

    const sliceConfig = readJson(
      path.join(productionContentPath, 'design/slice.json'),
    );
    const configuredRootIds = new Set<string>([
      ...sliceConfig.zoneIds,
      ...sliceConfig.gymIds,
      ...sliceConfig.questIds,
      ...sliceConfig.fieldTaskIds,
      ...sliceConfig.shopIds,
      ...sliceConfig.starterKitItemIds,
      ...sliceConfig.rewardItemIds,
    ]);
    for (const root of coverage.pendingRoots) {
      expect(configuredRootIds.has(root.id), `${root.kind}:${root.id}`).toBe(true);
    }
  });

  it('stages every currently slice-reachable handler as M1', () => {
    const { report } = runCoverage();
    for (const kind of ['move', 'ability', 'item'] as const) {
      const handlers = report.coverage.handlers[kind];
      expect(handlers.declaredM2, kind).toEqual([]);
      expect(handlers.undeclared, kind).toEqual([]);
      const reachableHandlerIds = new Set(
        handlers.entries.map((entry: any) => entry.handlerId),
      );
      expect(new Set(handlers.declaredM1), kind).toEqual(reachableHandlerIds);
      expect(
        handlers.implemented.filter((handlerId: string) =>
          handlers.unimplemented.includes(handlerId),
        ),
        kind,
      ).toEqual([]);
      expect(
        new Set([...handlers.implemented, ...handlers.unimplemented]),
        kind,
      ).toEqual(reachableHandlerIds);
    }
  });

  it('validates production content green with the slice counts', () => {
    const result = runCli('validate', ['--content-dir', productionContentPath]);
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report).toMatchObject({
      ok: true,
      scope: 'production',
      issues: [],
      counts: {
        starterPool: 312,
        sliceWildEntries: 35,
        sliceStarterSpecies: 27,
        sliceBalls: 23,
        sliceHandlersDeclaredM2: 0,
        sliceHandlersUndeclared: 0,
      },
    });
  });

  it('rejects a pinned starter selection that drifts from the slice wild entries', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/m1-gate.json'), (value) => {
      value.starterSelection.speciesIds = value.starterSelection.speciesIds.filter(
        (speciesId: string) => speciesId !== 'pidgey',
      );
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expectIssue(
      report,
      'SLICE-STARTER-SELECTION',
      'design/m1-gate.json.starterSelection',
    );
  });

  it('fails when the slice configuration is missing', () => {
    const contentDir = copyProductionContent();
    rmSync(path.join(contentDir, 'design/slice.json'));
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expectIssue(report, 'SLICE-DESIGN-MISSING', 'design/slice.json');
  });

  it('resolves all authored slice roots from real content', () => {
    const { result, report } = runCoverage();
    expect(result.status).toBe(0);
    expect(report.coverage.pendingRoots).toEqual([]);
  });

  it('reports pending slice roots and blocks them only in gate mode', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/slice.json'), (value) => {
      value.gymIds.push('missing-gym');
    });

    const validate = runCli('validate', ['--content-dir', contentDir]);
    expect(validate.status).toBe(0);
    expect(JSON.parse(validate.stdout).issues).toEqual([]);

    const coverageResult = runCli('coverage-slice', [
      '--content-dir',
      contentDir,
    ]);
    expect(coverageResult.status).toBe(0);
    const coverage = JSON.parse(coverageResult.stdout);
    expect(coverage.coverage.pendingRoots).toContainEqual({
      kind: 'gym',
      id: 'missing-gym',
    });

    const gate = runCli('validate', [
      '--content-dir',
      contentDir,
      '--m1-gate',
    ]);
    expect(gate.status).toBe(1);
    expectIssue(
      JSON.parse(gate.stdout),
      'SLICE-ROOT-PENDING',
      'slice.root.gym.missing-gym',
    );
  });

  it('blocks a slice-reachable handler declared M2', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/slice.json'), (value) => {
      value.rewardItemIds.push('fire-stone');
    });

    const coverageResult = runCli('coverage-slice', [
      '--content-dir',
      contentDir,
    ]);
    expect(coverageResult.status).toBe(0);
    const coverage = JSON.parse(coverageResult.stdout);
    expect(coverage.coverage.handlers.move.declaredM2).toContain('fire-spin');

    const validate = runCli('validate', ['--content-dir', contentDir]);
    expect(validate.status).toBe(0);

    const gate = runCli('validate', [
      '--content-dir',
      contentDir,
      '--m1-gate',
    ]);
    expect(gate.status).toBe(1);
    expectIssue(
      JSON.parse(gate.stdout),
      'SLICE-HANDLER-MILESTONE',
      'slice.handler.move.fire-spin',
    );
  });

  it('blocks a slice-reachable battle-use item declared M2 despite its implementation', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/slice.json'), (value) => {
      value.starterKitItemIds.push('hyper-potion');
    });

    const coverageResult = runCli('coverage-slice', [
      '--content-dir',
      contentDir,
    ]);
    expect(coverageResult.status).toBe(0);
    const coverage = JSON.parse(coverageResult.stdout);
    expect(coverage.coverage.itemIds).toContain('hyper-potion');
    expect(coverage.coverage.handlers.item.entries).toContainEqual({
      entryId: 'hyper-potion',
      handlerId: 'hyper-potion',
    });
    expect(coverage.coverage.handlers.item.undeclared).not.toContain(
      'hyper-potion',
    );
    expect(coverage.coverage.handlers.item.unimplemented).not.toContain(
      'hyper-potion',
    );
    expect(coverage.coverage.handlers.item.declaredM2).toContain(
      'hyper-potion',
    );
    expect(coverage.coverage.handlers.item.implemented).toContain(
      'hyper-potion',
    );

    const validate = runCli('validate', ['--content-dir', contentDir]);
    expect(validate.status).toBe(0);

    const gate = runCli('validate', [
      '--content-dir',
      contentDir,
      '--m1-gate',
    ]);
    expect(gate.status).toBe(1);
    const gateReport = JSON.parse(gate.stdout);
    expectIssue(
      gateReport,
      'SLICE-HANDLER-MILESTONE',
      'slice.handler.item.hyper-potion',
    );
    expect(
      gateReport.issues
        .filter(
          (issue: any) =>
            issue.location === 'slice.handler.item.hyper-potion',
        )
        .map((issue: any) => issue.code),
    ).toEqual(['SLICE-HANDLER-MILESTONE']);
  });
});
