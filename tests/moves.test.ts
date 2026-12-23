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
import { MOVE_FAMILY_ID, type ContentManifest } from '@pokeworld/core';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cliPath = path.join(repoRoot, 'packages/content-pipeline/src/cli.ts');
const productionContent = path.join(repoRoot, 'content/pokemon');
const movesFixture = path.join(
  repoRoot,
  'packages/content-pipeline/fixtures/upstream-moves',
);
const abilitiesFixture = path.join(
  repoRoot,
  'packages/content-pipeline/fixtures/upstream-abilities',
);
const EXCLUDED_MOVES = [
  'aromatic-mist',
  'celebrate',
  'coaching',
  'dragon-cheer',
  'frustration',
  'hail',
  'happy-hour',
  'helping-hand',
  'hidden-power',
  'return',
  'tera-blast',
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
  const dir = mkdtempSync(path.join(parent, 'moves-'));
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
  cpSync(
    path.join(productionContent, 'design/types.json'),
    path.join(dir, 'design/types.json'),
  );
  cpSync(
    path.join(productionContent, 'design/moves.json'),
    path.join(dir, 'design/moves.json'),
  );
  cpSync(
    path.join(movesFixture, 'upstream.lock.json'),
    path.join(dir, 'upstream.lock.json'),
  );
  return dir;
}

/** Content dir for the combined base-table, moves, and abilities import. */
function importCombinedContentDir(): string {
  const dir = importContentDir();
  cpSync(
    path.join(productionContent, 'design/abilities.json'),
    path.join(dir, 'design/abilities.json'),
  );
  cpSync(
    path.join(abilitiesFixture, 'upstream.lock.json'),
    path.join(dir, 'upstream.lock.json'),
  );
  return dir;
}

function copyProductionContent(): string {
  const dir = makeTempDir();
  cpSync(productionContent, dir, { recursive: true });
  return dir;
}

describe('production moves import', () => {
  it('imports the 778 in-scope moves with declarative effects, handlers, and a nested crosswalk', () => {
    const contentDir = importContentDir();
    const result = runCli('import', [
      '--content-dir',
      contentDir,
      '--cache-dir',
      path.join(movesFixture, 'cache'),
    ]);
    expect(result.status).toBe(0);
    expect(result.stderr).not.toContain('Error');
    const report = JSON.parse(result.stdout);
    expect(report).toMatchObject({
      ok: true,
      scope: 'production',
      issues: [],
      counts: { types: 18, typeChartRows: 18, natures: 25, moves: 778 },
    });

    const canonical = readJson(path.join(contentDir, 'canonical/moves.json'));
    expect(canonical).toMatchObject({ schemaVersion: 1, family: 'moves' });
    expect(Object.keys(canonical.records)).toHaveLength(778);
    expect(canonical.records.tackle).toEqual({
      id: 'tackle',
      name: 'Tackle',
      type: 'normal',
      category: 'physical',
      target: 'normal',
      basePower: 40,
      accuracy: 100,
      pp: 35,
      priority: 0,
      critStage: 0,
      flags: ['contact', 'metronome', 'mirror', 'protect'],
      effect: { kind: 'damage' },
    });
    expect(canonical.records['karate-chop']).toMatchObject({
      critStage: 1,
      category: 'physical',
    });
    expect(canonical.records['swords-dance']).toMatchObject({
      category: 'status',
      basePower: null,
      accuracy: null,
      effect: { kind: 'stat-stage', boosts: { atk: 2 } },
    });
    expect(canonical.records['flamethrower'].effect).toEqual({
      kind: 'secondary',
      secondary: { chance: 10, status: 'brn' },
    });
    expect(canonical.records.absorb.effect).toEqual({
      kind: 'drain',
      fraction: [1, 2],
    });
    expect(canonical.records['double-edge'].effect).toEqual({
      kind: 'recoil',
      fraction: [33, 100],
    });
    expect(canonical.records['rock-blast'].effect).toEqual({
      kind: 'multi-hit',
      min: 2,
      max: 5,
    });
    expect(canonical.records['recover'].effect).toEqual({
      kind: 'heal',
      fraction: [1, 2],
    });
    expect(canonical.records['sunny-day'].effect).toEqual({
      kind: 'weather',
      weather: 'sun',
    });
    expect(canonical.records['rain-dance'].effect).toEqual({
      kind: 'weather',
      weather: 'rain',
    });
    expect(canonical.records['electric-terrain'].effect).toEqual({
      kind: 'terrain',
      terrain: 'electric',
    });
    expect(canonical.records['stealth-rock'].effect).toEqual({
      kind: 'hazard',
      hazard: 'stealth-rock',
    });
    expect(canonical.records['light-screen'].effect).toEqual({
      kind: 'screen',
      screen: 'light-screen',
    });
    expect(canonical.records['u-turn'].effect).toEqual({ kind: 'self-switch' });
    expect(canonical.records.whirlwind.effect).toEqual({
      kind: 'forced-switch',
      direction: 'target',
    });
    expect(canonical.records.protect.effect).toEqual({
      kind: 'bespoke',
      handlerId: 'protect',
    });
    expect(canonical.records['gyro-ball']).toMatchObject({
      basePower: null,
      effect: { kind: 'bespoke', handlerId: 'gyro-ball' },
    });
    expect(canonical.records['seismic-toss']).toMatchObject({ basePower: null });

    for (const id of EXCLUDED_MOVES) {
      expect(canonical.records[id]).toBeUndefined();
    }

    const rejectionReport = readJson(path.join(contentDir, 'rejection-report.json'));
    expect(rejectionReport.records).toContainEqual(
      expect.objectContaining({
        family: 'moves',
        source: 'pokeapi',
        id: 'hail',
        reason: 'MOVE-LEGACY-SYSTEM',
      }),
    );
    expect(rejectionReport.records).toContainEqual(
      expect.objectContaining({
        family: 'moves',
        source: 'pokeapi',
        id: 'helping-hand',
        reason: 'MOVE-DOUBLES-ONLY',
      }),
    );
    expect(rejectionReport.counts.byFamily.moves).toBeGreaterThan(0);

    const crosswalk = readJson(path.join(contentDir, 'crosswalk/moves.json'));
    expect(Object.keys(crosswalk.records)).toHaveLength(778);
    expect(crosswalk.records['vice-grip']).toEqual({
      pokeapi: { id: 11, identifier: 'vice-grip' },
      showdown: { key: 'visegrip', num: 11 },
    });
    expect(JSON.stringify(canonical.records['vice-grip'])).not.toMatch(
      /visegrip|pokeapi|showdown|"num"/,
    );
  });

  it('is byte-identical on repeat and reproduces the committed generated files', () => {
    const cacheDir = path.join(abilitiesFixture, 'cache');
    const firstContent = importCombinedContentDir();
    const secondContent = importCombinedContentDir();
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

    for (const relativePath of ['canonical/moves.json', 'crosswalk/moves.json']) {
      expect(readFileSync(path.join(firstContent, relativePath), 'utf8')).toBe(
        readFileSync(path.join(productionContent, relativePath), 'utf8'),
      );
    }
    const importedRejection = readJson(path.join(firstContent, 'rejection-report.json'));
    const committedRejection = readJson(
      path.join(productionContent, 'rejection-report.json'),
    );
    const movesFamilies = new Set(['types', 'moves']);
    expect(
      importedRejection.records.filter((record: any) =>
        movesFamilies.has(record.family),
      ),
    ).toEqual(
      committedRejection.records.filter((record: any) =>
        movesFamilies.has(record.family),
      ),
    );
  });
});

describe('production moves validation', () => {
  it('validates the committed 778 moves and resolves every move reference and handler', () => {
    const result = runCli('validate', ['--content-dir', productionContent]);
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report).toMatchObject({
      ok: true,
      scope: 'production',
      issues: [],
      counts: {
        types: 18,
        typeChartRows: 18,
        natures: 25,
        battleRules: 1,
        moves: 778,
      },
    });
    expect(report.contentVersion).toMatch(/^sha256-[0-9a-f]{64}$/);
  });

  it('fails when the move count is wrong', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/moves.json'), (value) => {
      delete value.records.pound;
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'CONTENT-COUNT-MOVES',
        location: 'canonical/moves.json.records',
        expected: 778,
        actual: 777,
      }),
    );
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'SCOPE-CANONICAL-MISSING',
        location: 'canonical/moves.json.records.pound',
      }),
    );
  });

  it('fails when a bespoke handler id is not registered', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/moves.json'), (value) => {
      value.records.protect.effect.handlerId = 'not-a-registered-handler';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'MOVE-HANDLER-UNREGISTERED',
        location: 'canonical/moves.json.records.protect.effect.handlerId',
      }),
    );
  });

  it('rejects an illegal field such as a leaked Showdown callback body', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/moves.json'), (value) => {
      value.records.pound.onHit = 'function (target, source) { return true; }';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'CONTENT-SCHEMA',
        location: 'canonical/moves.json.records.pound',
        message: expect.stringContaining('onHit'),
      }),
    );
  });

  it('fails when an excluded move is present in canonical data', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/moves.json'), (value) => {
      value.records['hidden-power'] = {
        ...value.records.tackle,
        id: 'hidden-power',
        name: 'Hidden Power',
      };
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'MOVE-EXCLUDED-PRESENT',
        location: 'canonical/moves.json.records.hidden-power',
      }),
    );
  });

  it('fails when a move type does not resolve against the canonical type table', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/types.json'), (value) => {
      delete value.records.normal;
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'MOVE-TYPE-UNKNOWN',
        location: 'canonical/moves.json.records.pound.type',
      }),
    );
  });
});

describe('production moves bundle and loader', () => {
  it('bundles only the admitted families and exposes typed move lookups', async () => {
    const outDir = makeTempDir();
    const built = runCli('build-content', [
      '--content-dir',
      productionContent,
      '--out',
      outDir,
    ]);
    expect(built.status).toBe(0);
    const report = JSON.parse(built.stdout);
    expect(report).toMatchObject({ ok: true, counts: { moves: 778 } });

    const manifest = readJson<ContentManifest>(path.join(outDir, 'manifest.json'));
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
    expect(session.listRecordIds(MOVE_FAMILY_ID)).toHaveLength(778);
    const moves = await session.listMoves();
    expect(moves).toHaveLength(778);
    expect(moves.map((move) => move.id)).toEqual(
      expect.arrayContaining(['absorb', 'pound', 'vice-grip']),
    );
    await expect(session.getMove('vice-grip')).resolves.toMatchObject({
      id: 'vice-grip',
      name: 'Vise Grip',
      type: 'normal',
      category: 'physical',
      target: 'normal',
    });
    await expect(session.getMove('protect')).resolves.toMatchObject({
      effect: { kind: 'bespoke', handlerId: 'protect' },
    });
    await expect(session.getMove('hail')).rejects.toMatchObject({
      code: 'CONTENT-UNKNOWN-RECORD',
    });
    await expect(session.getMove('missing')).rejects.toMatchObject({
      code: 'CONTENT-UNKNOWN-RECORD',
    });
    expect(session.listRecordIds('learnsets')).toContain('bulbasaur');
  });

  it('builds byte-identical move bundles with the same content version on repeat', () => {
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
