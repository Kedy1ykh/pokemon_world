import { cpSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DirectoryChunkSource } from '@pokeworld/adapters';
import { openContent } from '@pokeworld/application';
import {
  BATTLE_HANDLER_REGISTRY,
  ITEM_HANDLER_DECLARATIONS,
  ITEM_HANDLER_IMPLEMENTATIONS,
  fieldItemEffect,
  type ContentManifest,
} from '@pokeworld/core';
import {
  cleanupTempDirs,
  copyProductionContent,
  editJson,
  makeTempDir,
  productionContentPath as productionContent,
  readJson,
  repoRoot,
  runCli,
  snapshotTree,
} from './support/content-fixtures';

const itemsFixture = path.join(
  repoRoot,
  'packages/content-pipeline/fixtures/upstream-items',
);
const EXCLUDED_ITEMS = [
  'pomeg-berry',
  'chipped-pot',
  'exp-share',
  'safari-ball',
  'cherish-ball',
  'gengarite',
  'normalium-z--held',
  'dynamax-crystal-and458',
  'normal-tera-shard',
];
afterEach(cleanupTempDirs);

function importContentDir(): string {
  const dir = makeTempDir();
  for (const name of ['types', 'moves', 'items', 'item-economy']) {
    cpSync(
      path.join(productionContent, `design/${name}.json`),
      path.join(dir, `design/${name}.json`),
    );
  }
  cpSync(
    path.join(itemsFixture, 'upstream.lock.json'),
    path.join(dir, 'upstream.lock.json'),
  );
  return dir;
}

describe('production items import', () => {
  it('imports all 600 item rows with identity, TM and ball overlays, and an item crosswalk', () => {
    const contentDir = importContentDir();
    const result = runCli('import', [
      '--content-dir',
      contentDir,
      '--cache-dir',
      path.join(itemsFixture, 'cache'),
    ]);
    expect(result.status).toBe(0);
    expect(result.stderr).not.toContain('Error');
    const report = JSON.parse(result.stdout);
    expect(report).toMatchObject({
      ok: true,
      scope: 'production',
      issues: [],
      counts: { types: 18, typeChartRows: 18, natures: 25, moves: 778, items: 600 },
    });

    const canonical = readJson(path.join(contentDir, 'canonical/items.json'));
    expect(canonical).toMatchObject({ schemaVersion: 1, family: 'items' });
    expect(Object.keys(canonical.records)).toHaveLength(600);
    expect(canonical.records.leftovers).toEqual({
      id: 'leftovers',
      name: 'Leftovers',
      holdable: true,
      consumable: false,
      behavior: { kind: 'handler', handlerId: 'leftovers' },
    });
    expect(canonical.records['sitrus-berry']).toEqual({
      id: 'sitrus-berry',
      name: 'Sitrus Berry',
      holdable: true,
      consumable: true,
      behavior: { kind: 'handler', handlerId: 'sitrus-berry' },
    });
    expect(canonical.records['beast-ball']).toEqual({
      id: 'beast-ball',
      name: 'Beast Ball',
      holdable: false,
      consumable: true,
      behavior: { kind: 'inert' },
      ball: {
        baseMultiplier: { kind: 'fixed', value: 5 },
        condition: 'target is an Ultra Beast; 0.1× otherwise',
        ultraBeastModifier: { kind: 'none' },
        handlerId: 'beast-ball',
      },
    });
    expect(canonical.records['tm-acid-spray']).toEqual({
      id: 'tm-acid-spray',
      name: 'TM: Acid Spray',
      holdable: false,
      consumable: false,
      behavior: { kind: 'inert' },
      tm: { moveId: 'acid-spray' },
    });
    expect(canonical.records.potion.behavior).toEqual({ kind: 'inert' });
    expect(canonical.records['master-ball'].ball.baseMultiplier).toEqual({
      kind: 'guaranteed',
    });
    expect(canonical.records['nest-ball'].ball.baseMultiplier).toMatchObject({
      kind: 'formula',
    });
    expect(canonical.records['heavy-ball'].ball.baseMultiplier).toMatchObject({
      kind: 'formula',
    });

    // Item identity carries no price/shop fields and never leaks Showdown callbacks.
    for (const record of Object.values<any>(canonical.records)) {
      expect(record).not.toHaveProperty('buyPrice');
      expect(record).not.toHaveProperty('sellPrice');
      expect(record).not.toHaveProperty('price');
      expect(record).not.toHaveProperty('onUpdate');
      expect(record).not.toHaveProperty('onHit');
    }
    expect(JSON.stringify(canonical)).not.toMatch(/function\s*\(/);

    for (const id of EXCLUDED_ITEMS) {
      expect(canonical.records[id]).toBeUndefined();
    }
    const rejectionReport = readJson(path.join(contentDir, 'rejection-report.json'));
    expect(rejectionReport.records).toContainEqual(
      expect.objectContaining({
        family: 'items',
        source: 'pokeapi',
        id: 'pomeg-berry',
        reason: 'ITEM-EV-ONLY',
      }),
    );
    expect(rejectionReport.records).toContainEqual(
      expect.objectContaining({
        family: 'items',
        source: 'pokeapi',
        id: 'gengarite',
        reason: 'ITEM-GIMMICK',
      }),
    );
    expect(rejectionReport.records).toContainEqual(
      expect.objectContaining({
        family: 'items',
        source: 'showdown',
        id: 'gengarite',
        reason: 'ITEM-GIMMICK',
      }),
    );
    expect(rejectionReport.counts.byFamily.items).toBeGreaterThan(0);

    const crosswalk = readJson(path.join(contentDir, 'crosswalk/items.json'));
    expect(Object.keys(crosswalk.records)).toHaveLength(600);
    expect(crosswalk.records.leftovers).toEqual({
      pokeapi: { id: 211, identifier: 'leftovers' },
      showdown: { key: 'leftovers' },
    });
    expect(crosswalk.records['poke-ball']).toEqual({
      pokeapi: { id: 4, identifier: 'poke-ball' },
      showdown: { key: 'pokeball' },
    });
    expect(crosswalk.records['roseli-berry']).toEqual({
      pokeapi: { id: 2279, identifier: 'roseli-berry' },
      showdown: { key: 'roseliberry' },
    });
    expect(crosswalk.records.stick).toEqual({
      pokeapi: { id: 236, identifier: 'stick' },
      showdown: { key: 'leek' },
    });
    expect(crosswalk.records['old-stick']).toEqual({ showdown: { key: 'stick' } });
    expect(crosswalk.records['tm-acid-spray']).toEqual({});
    expect(crosswalk.records['oricorio-nectar']).toEqual({});
    const withPokeapi = Object.values<any>(crosswalk.records).filter(
      (entry) => entry.pokeapi !== undefined,
    );
    const withShowdown = Object.values<any>(crosswalk.records).filter(
      (entry) => entry.showdown !== undefined,
    );
    expect(withPokeapi).toHaveLength(321);
    expect(withShowdown).toHaveLength(261);
    for (const record of Object.values<any>(canonical.records)) {
      if (record.holdable || record.ball !== undefined) {
        expect(crosswalk.records[record.id].showdown).toBeDefined();
      }
    }
  });

  it('is byte-identical on repeat and reproduces the committed generated files', () => {
    const cacheDir = path.join(itemsFixture, 'cache');
    const firstContent = importContentDir();
    const secondContent = importContentDir();
    const first = runCli('import', [
      '--content-dir',
      firstContent,
      '--cache-dir',
      cacheDir,
    ]);
    expect(first.status).toBe(0);
    const second = runCli('import', [
      '--content-dir',
      secondContent,
      '--cache-dir',
      cacheDir,
    ]);
    expect(second.status).toBe(0);
    expect(snapshotTree(secondContent)).toEqual(snapshotTree(firstContent));

    for (const relativePath of [
      'canonical/items.json',
      'crosswalk/items.json',
    ]) {
      expect(readFileSync(path.join(firstContent, relativePath), 'utf8')).toBe(
        readFileSync(path.join(productionContent, relativePath), 'utf8'),
      );
    }
    const importedRejection = readJson(path.join(firstContent, 'rejection-report.json'));
    const committedRejection = readJson(
      path.join(productionContent, 'rejection-report.json'),
    );
    const importedFamilies = new Set(['types', 'moves', 'items']);
    expect(
      importedRejection.records.filter((record: any) =>
        importedFamilies.has(record.family),
      ),
    ).toEqual(
      committedRejection.records.filter((record: any) =>
        importedFamilies.has(record.family),
      ),
    );
  });
});

describe('production items validation', () => {
  it('validates the committed 600 items, economy rows, handlers, balls, and TM overlays', () => {
    const result = runCli('validate', ['--content-dir', productionContent]);
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report).toMatchObject({
      ok: true,
      scope: 'production',
      issues: [],
      counts: {
        items: 600,
        itemEconomyRows: 600,
        heldItems: 204,
        obtainableHeldItems: 198,
        balls: 23,
        tms: 277,
        evolutionItems: 46,
        formChangeItems: 13,
        mints: 21,
        moves: 778,
      },
    });
    expect(report.contentVersion).toMatch(/^sha256-[0-9a-f]{64}$/);
  });

  it('fails when the canonical item count is wrong', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/items.json'), (value) => {
      delete value.records.leftovers;
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'CONTENT-COUNT-ITEMS',
        location: 'canonical/items.json.records',
        expected: 600,
        actual: 599,
      }),
    );
  });

  it('fails when a held-item handler is not registered', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/items.json'), (value) => {
      value.records.leftovers.behavior = {
        kind: 'handler',
        handlerId: 'not-a-registered-handler',
      };
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'ITEM-HANDLER-UNREGISTERED',
        location: 'canonical/items.json.records.leftovers.behavior.handlerId',
      }),
    );
  });

  it('fails when a ball handler is not registered', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/items.json'), (value) => {
      value.records['beast-ball'].ball.handlerId = 'not-a-registered-handler';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'ITEM-HANDLER-UNREGISTERED',
        location: 'canonical/items.json.records.beast-ball.ball.handlerId',
      }),
    );
  });

  it('fails when a TM overlay points at an unknown move', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/items.json'), (value) => {
      value.records['tm-acid-spray'].tm.moveId = 'not-an-in-scope-move';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'ITEM-TM-MOVE-UNKNOWN',
        location: 'canonical/items.json.records.tm-acid-spray.tm.moveId',
      }),
    );
  });

  it('fails when an economy row references an unknown item', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/item-economy.json'), (value) => {
      value.records[0].itemId = 'not-an-item';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'ITEM-ECONOMY-UNKNOWN-ITEM',
        location: expect.stringContaining('design/item-economy.json.records'),
      }),
    );
  });

  it('fails when an excluded item is present in canonical data', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/items.json'), (value) => {
      value.records['pomeg-berry'] = {
        ...value.records.leftovers,
        id: 'pomeg-berry',
        name: 'Pomeg Berry',
      };
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'ITEM-EXCLUDED-PRESENT',
        location: 'canonical/items.json.records.pomeg-berry',
      }),
    );
  });

  it('fails when the item economy duplicates an identity name', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/item-economy.json'), (value) => {
      value.records[0].name = 'Ability Capsule';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'CONTENT-SCHEMA',
        location: expect.stringContaining('design/item-economy.json.records[0]'),
      }),
    );
  });

  it('fails when a ball modifier violates the accepted Gen IX rules', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/items.json'), (value) => {
      value.records['beast-ball'].ball.baseMultiplier = { kind: 'fixed', value: 2 };
      value.records['dive-ball'].ball.ultraBeastModifier = { kind: 'fixed', value: 1 };
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'ITEM-BALL-BEAST-MODIFIER',
        location: 'canonical/items.json.records.beast-ball.ball.baseMultiplier',
      }),
    );
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'ITEM-BALL-ULTRA-BEAST-MODIFIER',
        location: 'canonical/items.json.records.dive-ball.ball.ultraBeastModifier',
      }),
    );
  });

  it('fails when the Master Ball is sold or a ball economy price drifts', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/item-economy.json'), (value) => {
      const master = value.records.find(
        (record: any) => record.itemId === 'master-ball',
      );
      master.sold = true;
      master.buyPrice = 1000;
      master.sellPrice = 500;
      master.shopTier = 'T1';
      master.vendor = 'General shops';
      const beast = value.records.find((record: any) => record.itemId === 'beast-ball');
      beast.buyPrice = 6000;
      beast.sellPrice = 3000;
      const dream = value.records.find((record: any) => record.itemId === 'dream-ball');
      dream.buyPrice = 2500;
      dream.sellPrice = 1250;
      const fast = value.records.find((record: any) => record.itemId === 'fast-ball');
      fast.buyPrice = 900;
      fast.sellPrice = 450;
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({ code: 'ITEM-BALL-MASTER-NOT-SOLD' }),
    );
    expect(report.issues).toContainEqual(
      expect.objectContaining({ code: 'ITEM-BALL-PRICE', location: expect.stringContaining('beast-ball') }),
    );
    expect(report.issues).toContainEqual(
      expect.objectContaining({ code: 'ITEM-BALL-PRICE', location: expect.stringContaining('dream-ball') }),
    );
    expect(report.issues).toContainEqual(
      expect.objectContaining({ code: 'ITEM-BALL-PRICE', location: expect.stringContaining('fast-ball') }),
    );
  });
});

describe('production item behavior resolution', () => {
  interface CanonicalItem {
    readonly holdable: boolean;
    readonly behavior: {
      readonly kind: string;
      readonly handlerId?: string;
    };
    readonly ball?: { readonly handlerId: string };
    readonly tm?: { readonly moveId: string };
  }
  interface DesignItem {
    readonly id: string;
    readonly roles: readonly string[];
    readonly battleUse?: boolean;
  }
  interface FormDesign {
    readonly switchRule?: {
      readonly kind: string;
      readonly itemIds?: readonly string[];
    };
  }
  interface EvolutionDesign {
    readonly itemUse?: { readonly itemId: string };
  }

  it('assigns every one of the 600 item rows to a tested behavior family', () => {
    const canonical = readJson(
      path.join(productionContent, 'canonical/items.json'),
    ).records as Record<string, CanonicalItem>;
    const design = readJson(
      path.join(productionContent, 'design/items.json'),
    ).records as DesignItem[];
    const forms = readJson(
      path.join(productionContent, 'design/forms.json'),
    ).records as FormDesign[];
    const evolutions = readJson(
      path.join(productionContent, 'design/evolutions.json'),
    ).records as EvolutionDesign[];

    const formChangeItemIds = new Set(
      forms.flatMap((form) =>
        form.switchRule?.kind === 'item' ? (form.switchRule.itemIds ?? []) : [],
      ),
    );
    const evolutionUseItemIds = new Set(
      evolutions.flatMap((outcome) =>
        outcome.itemUse === undefined ? [] : [outcome.itemUse.itemId],
      ),
    );
    const designById = new Map(
      design.map((entry) => [entry.id, entry] as const),
    );
    const declared = new Set(
      ITEM_HANDLER_DECLARATIONS.map((declaration) => declaration.handlerId),
    );
    const implemented = new Set(ITEM_HANDLER_IMPLEMENTATIONS);

    const counts = {
      held: 0,
      ball: 0,
      tm: 0,
      battleUse: 0,
      formChange: 0,
      evolutionUse: 0,
      evolutionControl: 0,
      mint: 0,
      ability: 0,
      medicine: 0,
    };
    const unresolved: string[] = [];

    expect(Object.keys(canonical)).toHaveLength(600);
    for (const [id, item] of Object.entries(canonical)) {
      const entry = designById.get(id);
      expect(entry, id).toBeDefined();
      const roles = entry?.roles ?? [];
      let resolved = false;

      if (item.holdable) {
        counts.held += 1;
        resolved = true;
        expect(item.behavior, id).toEqual({ kind: 'handler', handlerId: id });
        expect(declared.has(id), `${id}: declared held handler`).toBe(true);
        expect(implemented.has(id), `${id}: implemented held handler`).toBe(true);
        expect(
          BATTLE_HANDLER_REGISTRY.has('item', id),
          `${id}: runtime held handler`,
        ).toBe(true);
      }
      if (item.ball !== undefined) {
        counts.ball += 1;
        resolved = true;
        expect(
          declared.has(item.ball.handlerId),
          `${id}: declared ball handler`,
        ).toBe(true);
        expect(
          implemented.has(item.ball.handlerId),
          `${id}: implemented ball handler`,
        ).toBe(true);
        expect(
          BATTLE_HANDLER_REGISTRY.get('item', item.ball.handlerId)?.ballModifier,
          `${id}: ball catch modifier`,
        ).toBeTypeOf('function');
      }
      if (item.tm !== undefined) {
        counts.tm += 1;
        resolved = true;
        expect(fieldItemEffect(id), id).toEqual({
          kind: 'teach-move',
          moveId: item.tm.moveId,
        });
      }
      if (entry?.battleUse === true) {
        counts.battleUse += 1;
        resolved = true;
        expect(declared.has(id), `${id}: declared Battle Bag handler`).toBe(true);
        expect(
          implemented.has(id),
          `${id}: implemented Battle Bag handler`,
        ).toBe(true);
        const runtime = BATTLE_HANDLER_REGISTRY.get('item', id);
        expect(
          runtime?.hooks['use-item'],
          `${id}: Battle Bag use hook`,
        ).toBeTypeOf('function');
        expect(
          runtime?.hooks['check-item-use'],
          `${id}: Battle Bag check hook`,
        ).toBeTypeOf('function');
      }
      if (formChangeItemIds.has(id)) {
        counts.formChange += 1;
        resolved = true;
        expect(roles, `${id}: form-change role`).toContain('form_change');
      }
      if (roles.includes('evolution')) {
        if (evolutionUseItemIds.has(id)) {
          counts.evolutionUse += 1;
          expect(fieldItemEffect(id), id).toEqual({ kind: 'evolution' });
        } else {
          // The accepted evolution-control row (Everstone) is held through
          // the evolution rule rather than used as a field item.
          counts.evolutionControl += 1;
          expect(
            fieldItemEffect(id),
            `${id}: evolution-control effect`,
          ).toBeNull();
        }
        resolved = true;
      }
      if (roles.includes('nature')) {
        counts.mint += 1;
        resolved = true;
        expect(fieldItemEffect(id), id).toMatchObject({ kind: 'change-nature' });
      }
      if (roles.includes('ability')) {
        counts.ability += 1;
        resolved = true;
        expect(['ability-capsule', 'ability-patch']).toContain(
          fieldItemEffect(id)?.kind,
        );
      }
      if (roles.includes('medicine')) {
        counts.medicine += 1;
        resolved = true;
        expect(fieldItemEffect(id), id).not.toBeNull();
      }
      if (!resolved) unresolved.push(id);
    }

    expect(unresolved).toEqual([]);
    expect(counts).toEqual({
      held: 204,
      ball: 23,
      tm: 277,
      battleUse: 25,
      formChange: 13,
      evolutionUse: 45,
      evolutionControl: 1,
      mint: 21,
      ability: 2,
      medicine: 18,
    });
  });
});

describe('production items bundle and loader', () => {
  it('bundles the items and item-economy families and exposes typed item lookups', async () => {
    const outDir = makeTempDir();
    const built = runCli('build-content', [
      '--content-dir',
      productionContent,
      '--out',
      outDir,
    ]);
    expect(built.status).toBe(0);
    const report = JSON.parse(built.stdout);
    expect(report).toMatchObject({
      ok: true,
      counts: { items: 600, itemEconomyRows: 600, moves: 778 },
    });

    const manifest = readJson<ContentManifest>(path.join(outDir, 'manifest.json'));
    expect(manifest.contentVersion).toBe(report.contentVersion);
    expect(manifest.families.map((family) => family.id)).toEqual([
      'abilities',
      'assets',
      'battle-rules',
      'cast',
      'dialogue',
      'discoveries',
      'evolution-graph',
      'evolutions',
      'field-tasks',
      'flags',
      'form-index',
      'forms',
      'glasshouse-exhibits',
      'gyms',
      'habitats',
      'interactions',
      'item-economy',
      'items',
      'league',
      'learnsets',
      'limits',
      'map-index',
      'maps',
      'moves',
      'natures',
      'quests',
      'rival-battles',
      'shops',
      'species',
      'species-index',
      'starter-selection',
      'starters',
      'trainer-classes',
      'trainer-placements',
      'trainer-rosters',
      'type-chart',
      'types',
      'unique-species',
      'variant-forms',
      'wild-entries',
      'world-index',
      'zone-appearances',
      'zones',
    ]);
    const bootChunks = new Set(manifest.bootChunks);
    const family = (familyId: string): Record<string, string> => {
      const found = manifest.families.find((candidate) => candidate.id === familyId);
      expect(found, familyId).toBeDefined();
      return found!.records;
    };
    const recordChunk = (familyId: string, recordId: string): string => {
      const chunkId = family(familyId)[recordId];
      expect(chunkId, `${familyId}.${recordId}`).toBeDefined();
      return chunkId!;
    };
    for (const [recordId, chunkId] of Object.entries(family('items'))) {
      expect(bootChunks.has(chunkId), recordId).toBe(true);
    }
    expect(bootChunks.has(recordChunk('species', 'caterpie'))).toBe(true);
    expect(bootChunks.has(recordChunk('species', 'mew'))).toBe(false);
    expect(Object.keys(family('discoveries'))).toEqual([
      'canopy-planters-promise',
      'cinder-caldera-bathhouse-token',
      'cinderworks-second-gauge',
      'cinderworks-split-dragon-ideals',
      'deepreach-lost-hour',
      'deoxys-star-script',
      'entei-vent-line',
      'first-egg-antimatter-stanza',
      'first-egg-emotion',
      'first-egg-knowledge',
      'first-egg-space-stanza',
      'first-egg-time',
      'first-egg-will',
      'frostveil-first-lantern',
      'groudon-ash-knot-mark',
      'harborline-low-water-table',
      'jirachi-wish-song',
      'kyogre-raised-tide-mark',
      'lamplighter-lantern',
      'latias-freely-given-down',
      'latios-mist-search',
      'mirewood-drowned-logbook',
      'old-barrow-press-hollow',
      'overgrown-temple-moorfire-vigil',
      'raikou-earthing-road',
      'rayquaza-third-sky',
      'regice-ice-stanza',
      'regidrago-later-stanza',
      'regieleki-later-stanza',
      'regigigas-maker-stanza',
      'regirock-stone-stanza',
      'registeel-iron-stanza',
      'renewed-bargain',
      'root-caves-moorfire-vigil',
      'skyreach-answering-shell',
      'spireward-warden-bell',
      'spoil-mines-moorfire-vigil',
      'suicune-ford-stones',
      'sunscar-star-socket',
      'tideglass-storm-watch-lantern',
      'wayfarer-guest-star',
      'wayfarer-split-dragon-truth',
]);
    expect(Object.keys(family('quests'))).toEqual([
      'legendary.articuno',
      'legendary.azelf',
      'legendary.calyrex',
      'legendary.chi-yu',
      'legendary.chien-pao',
      'legendary.cobalion',
      'legendary.cosmoem',
      'legendary.cosmog',
      'legendary.cresselia',
      'legendary.dialga',
      'legendary.enamorus',
      'legendary.entei',
      'legendary.eternatus',
      'legendary.fezandipiti',
      'legendary.giratina',
      'legendary.glastrier',
      'legendary.groudon',
      'legendary.heatran',
      'legendary.ho-oh',
      'legendary.koraidon',
      'legendary.kubfu',
      'legendary.kyogre',
      'legendary.kyurem',
      'legendary.landorus',
      'legendary.latias',
      'legendary.latios',
      'legendary.lugia',
      'legendary.lunala',
      'legendary.mesprit',
      'legendary.mewtwo',
      'legendary.miraidon',
      'legendary.moltres',
      'legendary.munkidori',
      'legendary.necrozma',
      'legendary.ogerpon',
      'legendary.okidogi',
      'legendary.palkia',
      'legendary.raikou',
      'legendary.rayquaza',
      'legendary.regice',
      'legendary.regidrago',
      'legendary.regieleki',
      'legendary.regigigas',
      'legendary.regirock',
      'legendary.registeel',
      'legendary.reshiram',
      'legendary.silvally',
      'legendary.solgaleo',
      'legendary.spectrier',
      'legendary.suicune',
      'legendary.tapu-bulu',
      'legendary.tapu-fini',
      'legendary.tapu-koko',
      'legendary.tapu-lele',
      'legendary.terapagos',
      'legendary.terrakion',
      'legendary.thundurus',
      'legendary.ting-lu',
      'legendary.tornadus',
      'legendary.type-null',
      'legendary.urshifu',
      'legendary.uxie',
      'legendary.virizion',
      'legendary.wo-chien',
      'legendary.xerneas',
      'legendary.yveltal',
      'legendary.zacian',
      'legendary.zamazenta',
      'legendary.zapdos',
      'legendary.zekrom',
      'legendary.zygarde',
      'main.unfinished-bargain',
      'mythical.arceus',
      'mythical.celebi',
      'mythical.darkrai',
      'mythical.deoxys',
      'mythical.diancie',
      'mythical.genesect',
      'mythical.hoopa',
      'mythical.jirachi',
      'mythical.keldeo',
      'mythical.magearna',
      'mythical.manaphy',
      'mythical.marshadow',
      'mythical.melmetal',
      'mythical.meloetta',
      'mythical.meltan',
      'mythical.mew',
      'mythical.pecharunt',
      'mythical.phione',
      'mythical.shaymin',
      'mythical.victini',
      'mythical.volcanion',
      'mythical.zarude',
      'mythical.zeraora',
      'side.bathhouse-spring',
      'side.cold-joint',
      'side.counting-posts',
      'side.ebb-tide-offerings',
      'side.harborline-low-water-ledger',
      'side.harborline-vow-post',
      'side.high-walk',
      'side.lantern-in-the-flower-glade',
      'side.lock-keepers-float',
      'side.lost-hour',
      'side.mist-trail',
      'side.moss-clock',
      'side.naming-the-winter',
      'side.net-house',
      'side.orchard-second-harvest',
      'side.pass-way-cairn',
      'side.planters-promise',
      'side.press-stones-hollow',
      'side.siding-signal',
      'side.star-roof-chart',
      'side.star-socket',
      'side.steamheart-second-gauge',
      'side.storm-watch-lantern',
      'side.the-answering-shell',
      'side.the-first-lantern',
      'side.the-standing-stars',
      'side.tremor-log',
      'side.unclaimed-token',
      'side.warden-bell',
      'side.wayfarer-crooked-star',
      'side.wayfarer-fair-copy',
    ]);
    for (const chunkId of Object.values(family('quests'))) {
      expect(bootChunks.has(chunkId), chunkId).toBe(false);
    }
    for (const familyId of ['cast', 'flags', 'dialogue', 'interactions']) {
      const records = family(familyId);
      expect(Object.keys(records).length, familyId).toBeGreaterThan(0);
      for (const [recordId, chunkId] of Object.entries(records)) {
        expect(bootChunks.has(chunkId), `${familyId}.${recordId}`).toBe(false);
      }
    }
    const referenced = new Set(manifest.bootChunks);
    for (const entry of manifest.families) {
      for (const chunkId of Object.values(entry.records)) referenced.add(chunkId);
    }
    for (const chunk of manifest.chunks) {
      expect(referenced.has(chunk.id), chunk.id).toBe(true);
    }

    const session = await openContent(
      manifest,
      new DirectoryChunkSource(path.join(outDir, 'chunks')),
    );
    expect(session.listRecordIds('items')).toHaveLength(600);
    expect(session.listRecordIds('item-economy')).toHaveLength(600);
    const items = await session.listItems();
    expect(items).toHaveLength(600);
    await expect(session.getItem('leftovers')).resolves.toEqual({
      id: 'leftovers',
      name: 'Leftovers',
      holdable: true,
      consumable: false,
      behavior: { kind: 'handler', handlerId: 'leftovers' },
    });
    await expect(session.getItem('beast-ball')).resolves.toMatchObject({
      id: 'beast-ball',
      ball: { baseMultiplier: { kind: 'fixed', value: 5 } },
    });
    await expect(session.getItem('tm-acid-spray')).resolves.toMatchObject({
      tm: { moveId: 'acid-spray' },
    });
    await expect(session.getItem('pomeg-berry')).rejects.toMatchObject({
      code: 'CONTENT-UNKNOWN-RECORD',
    });
    await expect(session.getItem('missing')).rejects.toMatchObject({
      code: 'CONTENT-UNKNOWN-RECORD',
    });

    const economy = await session.listItemEconomy();
    expect(economy).toHaveLength(600);
    await expect(session.getItemEconomyRow('leftovers')).resolves.toMatchObject({
      itemId: 'leftovers',
      buyPrice: 4000,
      sellPrice: 2000,
      shopTier: 'T2',
      sold: true,
      obtainable: true,
      reusable: false,
      perSaveLimit: null,
    });
    await expect(session.getItemEconomyRow('master-ball')).resolves.toMatchObject({
      sold: false,
      obtainable: true,
      perSaveLimit: 1,
    });
    await expect(session.getItemEconomyRow('missing')).rejects.toMatchObject({
      code: 'CONTENT-UNKNOWN-RECORD',
    });
  }, 420_000);

  it('builds byte-identical item bundles with the same content version on repeat', () => {
    const firstOut = makeTempDir();
    const secondOut = makeTempDir();
    const first = runCli('build-content', [
      '--content-dir',
      productionContent,
      '--out',
      firstOut,
    ]);
    const second = runCli('build-content', [
      '--content-dir',
      productionContent,
      '--out',
      secondOut,
    ]);
    expect(first.status).toBe(0);
    expect(second.status).toBe(0);
    const firstReport = JSON.parse(first.stdout);
    const secondReport = JSON.parse(second.stdout);
    expect(secondReport.contentVersion).toBe(firstReport.contentVersion);
    expect(snapshotTree(secondOut)).toEqual(snapshotTree(firstOut));
  }, 600_000);
});
