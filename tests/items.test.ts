import { spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { DirectoryChunkSource } from '@pokeworld/adapters';
import { openContent } from '@pokeworld/application';
import type { ContentManifest } from '@pokeworld/core';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cliPath = path.join(repoRoot, 'packages/content-pipeline/src/cli.ts');
const productionContent = path.join(repoRoot, 'content/pokemon');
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
const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function makeTempDir(): string {
  const parent = path.join(repoRoot, '.generated', 'tests');
  mkdirSync(parent, { recursive: true });
  const dir = mkdtempSync(path.join(parent, 'items-'));
  tempDirs.push(dir);
  return dir;
}

function runCli(command: string, extra: string[] = []) {
  return spawnSync(process.execPath, ['--import', 'tsx', cliPath, command, ...extra], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
}

function readJson<T = any>(filePath: string): T {
  return JSON.parse(readFileSync(filePath, 'utf8')) as T;
}

function writeJson(filePath: string, value: unknown): void {
  mkdirSync(path.dirname(filePath), { recursive: true });
  writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function editJson(filePath: string, edit: (value: any) => void): void {
  const value = readJson(filePath);
  edit(value);
  writeJson(filePath, value);
}

function snapshotTree(root: string, relative = ''): Record<string, string> {
  const files: Record<string, string> = {};
  for (const name of readdirSync(path.join(root, relative)).sort()) {
    const childRelative = relative ? path.join(relative, name) : name;
    const absolute = path.join(root, childRelative);
    if (statSync(absolute).isDirectory()) {
      Object.assign(files, snapshotTree(root, childRelative));
    } else {
      files[childRelative] = readFileSync(absolute, 'utf8');
    }
  }
  return files;
}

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

function copyProductionContent(): string {
  const dir = makeTempDir();
  cpSync(productionContent, dir, { recursive: true });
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
      'battle-rules',
      'evolution-graph',
      'evolutions',
      'form-index',
      'forms',
      'glasshouse-exhibits',
      'habitats',
      'item-economy',
      'items',
      'learnsets',
      'limits',
      'moves',
      'natures',
      'species',
      'species-index',
      'starter-selection',
      'starters',
      'type-chart',
      'types',
      'unique-species',
      'variant-forms',
      'wild-entries',
      'zone-appearances',
      'zones',
    ]);
    expect(manifest.chunks.map((chunk) => chunk.id)).toEqual([
      'abilities-boot',
      'battle-rules-boot',
      'encounters-canopy',
      'encounters-cinder-caldera',
      'encounters-cinderworks',
      'encounters-deepreach',
      'encounters-frostveil',
      'encounters-glasshouse',
      'encounters-glimmerwood',
      'encounters-harborline',
      'encounters-hearthplain',
      'encounters-mirewood',
      'encounters-seam',
      'encounters-skyreach',
      'encounters-spireward',
      'encounters-sunscar',
      'encounters-tideglass',
      'encounters-wayfarer',
      'evolution-graph-boot',
      'evolutions-boot',
      'form-index-boot',
      'forms-belt',
      'forms-gen-01',
      'forms-gen-02',
      'forms-gen-03',
      'forms-gen-04',
      'forms-gen-05',
      'forms-gen-06',
      'forms-gen-07',
      'forms-gen-08',
      'forms-gen-09',
      'habitats-boot',
      'item-economy-boot',
      'items-boot',
      'learnsets-belt',
      'learnsets-gen-01',
      'learnsets-gen-02',
      'learnsets-gen-03',
      'learnsets-gen-04',
      'learnsets-gen-05',
      'learnsets-gen-06',
      'learnsets-gen-07',
      'learnsets-gen-08',
      'learnsets-gen-09',
      'limits-boot',
      'moves-boot',
      'natures-boot',
      'species-belt',
      'species-gen-01',
      'species-gen-02',
      'species-gen-03',
      'species-gen-04',
      'species-gen-05',
      'species-gen-06',
      'species-gen-07',
      'species-gen-08',
      'species-gen-09',
      'species-index-boot',
      'starter-selection-boot',
      'starters-boot',
      'type-chart-boot',
      'types-boot',
      'unique-species-boot',
      'variant-forms-boot',
      'wild-entries-boot',
      'zones-boot',
    ]);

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
  });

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
  });
});
