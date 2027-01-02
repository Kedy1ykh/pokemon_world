import { cpSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DirectoryChunkSource } from '@pokeworld/adapters';
import { openContent } from '@pokeworld/application';
import { MOVE_FAMILY_ID, type ContentManifest } from '@pokeworld/core';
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
afterEach(cleanupTempDirs);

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
    for (const [recordId, chunkId] of Object.entries(family('moves'))) {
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
  }, 420_000);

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
  }, 420_000);
});
