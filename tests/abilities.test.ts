import { cpSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DirectoryChunkSource } from '@pokeworld/adapters';
import { openContent } from '@pokeworld/application';
import {
  ABILITY_FAMILY_ID,
  HANDLER_REGISTRY,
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

const abilitiesFixture = path.join(
  repoRoot,
  'packages/content-pipeline/fixtures/upstream-abilities',
);

/** Ally-only abilities the ruleset declares inert in a single battle. */
const INERT_IN_SINGLES = [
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
];

const EXCLUDED_ABILITIES = [
  'aerilate',
  'as-one-glastrier',
  'battle-bond',
  'mountaineer',
  'noability',
  'piercing-drill',
  'rebound',
  'tera-shell',
];

afterEach(cleanupTempDirs);

/** Content dir for combined base-table, moves, and abilities import tests. */
function importContentDir(): string {
  const dir = makeTempDir();
  for (const family of ['types', 'moves', 'abilities']) {
    cpSync(
      path.join(productionContent, `design/${family}.json`),
      path.join(dir, `design/${family}.json`),
    );
  }
  cpSync(
    path.join(abilitiesFixture, 'upstream.lock.json'),
    path.join(dir, 'upstream.lock.json'),
  );
  return dir;
}

describe('production abilities import', () => {
  it('imports 295 abilities with identity, declarations, crosswalk, and combined rejection reasons', () => {
    const contentDir = importContentDir();
    const result = runCli('import', [
      '--content-dir',
      contentDir,
      '--cache-dir',
      path.join(abilitiesFixture, 'cache'),
    ]);
    expect(result.status).toBe(0);
    expect(result.stderr).not.toContain('Error');
    const report = JSON.parse(result.stdout);
    expect(report).toMatchObject({
      ok: true,
      scope: 'production',
      issues: [],
      counts: { abilities: 295 },
    });

    const canonical = readJson(path.join(contentDir, 'canonical/abilities.json'));
    expect(canonical).toMatchObject({ schemaVersion: 1, family: 'abilities' });
    expect(Object.keys(canonical.records)).toHaveLength(295);
    expect(canonical.records.levitate).toEqual({
      id: 'levitate',
      name: 'Levitate',
      handlerId: 'levitate',
    });
    expect(canonical.records.battery).toEqual({
      id: 'battery',
      name: 'Battery',
      inertInSingles: true,
    });
    expect(canonical.records['dragons-maw']).toEqual({
      id: 'dragons-maw',
      name: 'Dragon’s Maw',
      handlerId: 'dragons-maw',
    });
    expect(canonical.records['minds-eye']).toEqual({
      id: 'minds-eye',
      name: 'Mind’s Eye',
      handlerId: 'minds-eye',
    });

    let handled = 0;
    for (const [id, record] of Object.entries<any>(canonical.records)) {
      expect(record.id).toBe(id);
      expect(typeof record.name).toBe('string');
      expect(record.name.length).toBeGreaterThan(0);
      const hasHandler = typeof record.handlerId === 'string';
      const inert = record.inertInSingles === true;
      expect(hasHandler !== inert).toBe(true);
      expect(Object.keys(record).sort()).toEqual(
        hasHandler ? ['handlerId', 'id', 'name'] : ['id', 'inertInSingles', 'name'],
      );
      if (hasHandler) handled += 1;
    }
    expect(handled).toBe(295 - INERT_IN_SINGLES.length);
    for (const id of INERT_IN_SINGLES) {
      expect(canonical.records[id]).toMatchObject({ inertInSingles: true });
      expect(canonical.records[id].handlerId).toBeUndefined();
    }
    for (const id of EXCLUDED_ABILITIES) {
      expect(canonical.records[id]).toBeUndefined();
    }
    const canonicalText = JSON.stringify(canonical);
    expect(canonicalText).not.toMatch(/onStart|onAlly|isNonstandard/);
    expect(canonicalText).not.toMatch(/pokeapi|showdown|"num"/);

    const crosswalk = readJson(path.join(contentDir, 'crosswalk/abilities.json'));
    expect(crosswalk).toMatchObject({ schemaVersion: 1, family: 'abilities' });
    expect(Object.keys(crosswalk.records)).toHaveLength(295);
    expect(crosswalk.records['dragons-maw']).toEqual({
      pokeapi: { id: 263, identifier: 'dragons-maw' },
      showdown: { key: 'dragonsmaw', num: 263 },
    });
    expect(crosswalk.records['minds-eye']).toEqual({
      pokeapi: { id: 299, identifier: 'minds-eye' },
      showdown: { key: 'mindseye', num: 300 },
    });

    const rejectionReport = readJson(path.join(contentDir, 'rejection-report.json'));
    expect(rejectionReport.counts).toMatchObject({
      total: 447,
      byFamily: { abilities: 107, moves: 336, types: 4 },
      bySource: { pokeapi: 243, showdown: 204 },
    });
    expect(rejectionReport.records).toContainEqual(
      expect.objectContaining({
        family: 'abilities',
        source: 'pokeapi',
        id: 'aerilate',
        reason: 'ABILITY-MEGA-PRIMAL-ONLY',
      }),
    );
    expect(rejectionReport.records).toContainEqual(
      expect.objectContaining({
        family: 'abilities',
        source: 'pokeapi',
        id: 'battle-bond',
        reason: 'ABILITY-GIMMICK-FORM',
      }),
    );
    expect(rejectionReport.records).toContainEqual(
      expect.objectContaining({
        family: 'abilities',
        source: 'pokeapi',
        id: 'piercing-drill',
        reason: 'ABILITY-FUTURE',
      }),
    );
    expect(rejectionReport.records).toContainEqual(
      expect.objectContaining({
        family: 'abilities',
        source: 'showdown',
        id: 'auraguard',
        reason: 'ABILITY-FUTURE',
      }),
    );
    expect(rejectionReport.records).toContainEqual(
      expect.objectContaining({
        family: 'abilities',
        source: 'showdown',
        id: 'mountaineer',
        reason: 'ABILITY-CAP',
      }),
    );
    expect(rejectionReport.records).toContainEqual(
      expect.objectContaining({
        family: 'abilities',
        source: 'showdown',
        id: 'noability',
        reason: 'ABILITY-NO-ABILITY',
      }),
    );
    expect(rejectionReport.records).toContainEqual(
      expect.objectContaining({
        family: 'abilities',
        source: 'showdown',
        id: 'embodyaspectteal',
        reason: 'ABILITY-GIMMICK-FORM',
      }),
    );
    for (const record of rejectionReport.records) {
      expect(typeof record.detail).toBe('string');
      expect(record.detail.length).toBeGreaterThan(0);
    }
  });

  it('is byte-identical on repeat and reproduces the committed ability files', () => {
    const cacheDir = path.join(abilitiesFixture, 'cache');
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
      'canonical/abilities.json',
      'crosswalk/abilities.json',
    ]) {
      expect(readFileSync(path.join(firstContent, relativePath), 'utf8')).toBe(
        readFileSync(path.join(productionContent, relativePath), 'utf8'),
      );
    }
    const importedRejection = readJson(path.join(firstContent, 'rejection-report.json'));
    const committedRejection = readJson(
      path.join(productionContent, 'rejection-report.json'),
    );
    const importedFamilies = new Set(['types', 'moves', 'abilities']);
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

describe('production abilities validation', () => {
  it('validates the committed 295 abilities and resolves every declaration', () => {
    const result = runCli('validate', ['--content-dir', productionContent]);
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report).toMatchObject({
      ok: true,
      scope: 'production',
      issues: [],
      counts: { abilities: 295, rejections: 3163 },
    });
    expect(report.contentVersion).toMatch(/^sha256-[0-9a-f]{64}$/);

    const canonical = readJson(path.join(productionContent, 'canonical/abilities.json'));
    const handlers = HANDLER_REGISTRY.list('ability');
    expect(handlers).toHaveLength(295 - INERT_IN_SINGLES.length);
    for (const [id, record] of Object.entries<any>(canonical.records)) {
      if (record.inertInSingles === true) {
        expect(record.handlerId).toBeUndefined();
        expect(HANDLER_REGISTRY.has('ability', id)).toBe(false);
      } else {
        expect(typeof record.handlerId).toBe('string');
        expect(HANDLER_REGISTRY.has('ability', record.handlerId)).toBe(true);
      }
    }
  });

  it('fails when the ability count is wrong', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/abilities.json'), (value) => {
      delete value.records.levitate;
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'CONTENT-COUNT-ABILITIES',
        location: 'canonical/abilities.json.records',
        expected: 295,
        actual: 294,
      }),
    );
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'SCOPE-CANONICAL-MISSING',
        location: 'canonical/abilities.json.records.levitate',
      }),
    );
  });

  it('fails when an ability handler id is not registered', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/abilities.json'), (value) => {
      value.records.levitate.handlerId = 'not-a-registered-handler';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'ABILITY-HANDLER-UNREGISTERED',
        location: 'canonical/abilities.json.records.levitate.handlerId',
      }),
    );
  });

  it('rejects an invalid inert-in-singles marker value', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/abilities.json'), (value) => {
      value.records.battery.inertInSingles = false;
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'CONTENT-SCHEMA',
        location: 'canonical/abilities.json.records.battery.inertInSingles',
      }),
    );
  });

  it('requires exactly one of a handler id or an inert marker', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/abilities.json'), (value) => {
      value.records.levitate.inertInSingles = true;
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'CONTENT-SCHEMA',
        location: 'canonical/abilities.json.records.levitate.inertInSingles',
        message: expect.stringContaining('exactly one'),
      }),
    );
  });

  it('rejects a canonical inert ruling that contradicts the design allowlist', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/abilities.json'), (value) => {
      value.records.battery = {
        id: 'battery',
        name: 'Battery',
        handlerId: 'damp',
      };
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'ABILITY-INERT-MISMATCH',
        location: 'canonical/abilities.json.records.battery',
      }),
    );
  });

  it('fails when an excluded ability is present in canonical data', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'canonical/abilities.json'), (value) => {
      value.records.aerilate = {
        id: 'aerilate',
        name: 'Aerilate',
        handlerId: 'aerilate',
      };
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'ABILITY-EXCLUDED-PRESENT',
        location: 'canonical/abilities.json.records.aerilate',
      }),
    );
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'CONTENT-COUNT-ABILITIES',
        expected: 295,
        actual: 296,
      }),
    );
  });
});

describe('production abilities bundle and loader', () => {
  it('bundles the ability family with typed lookups and no other new families', async () => {
    const outDir = makeTempDir();
    const built = runCli('build-content', [
      '--content-dir',
      productionContent,
      '--out',
      outDir,
    ]);
    expect(built.status).toBe(0);
    const report = JSON.parse(built.stdout);
    expect(report).toMatchObject({ ok: true, counts: { abilities: 295 } });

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
    for (const [recordId, chunkId] of Object.entries(family('abilities'))) {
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
    expect(session.listRecordIds(ABILITY_FAMILY_ID)).toHaveLength(295);
    const abilities = await session.listAbilities();
    expect(abilities).toHaveLength(295);
    expect(abilities.map((ability) => ability.id)).toEqual(
      expect.arrayContaining(['battery', 'dragons-maw', 'levitate', 'minds-eye']),
    );
    await expect(session.getAbility('levitate')).resolves.toEqual({
      id: 'levitate',
      name: 'Levitate',
      handlerId: 'levitate',
    });
    await expect(session.getAbility('battery')).resolves.toEqual({
      id: 'battery',
      name: 'Battery',
      inertInSingles: true,
    });
    await expect(session.getAbility('aerilate')).rejects.toMatchObject({
      code: 'CONTENT-UNKNOWN-RECORD',
    });
    await expect(session.getAbility('missing')).rejects.toMatchObject({
      code: 'CONTENT-UNKNOWN-RECORD',
    });
    expect(session.listRecordIds('learnsets')).toContain('bulbasaur');
  }, 420_000);

  it('builds byte-identical ability bundles with the same content version on repeat', () => {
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
    // Asset provenance URLs are required to name their upstream source. The
    // guard is about generated gameplay/import data, not the assets family's
    // source metadata.
    const manifest = readJson<ContentManifest>(
      path.join(firstOut, 'manifest.json'),
    );
    const assetsChunk = manifest.chunks.find(
      (chunk) => chunk.id === 'assets-boot',
    );
    const assetMetadataFiles = new Set([
      'ASSETS.md',
      'OFL-NOTICES.md',
      ...(assetsChunk === undefined
        ? []
        : [
            `chunks/${assetsChunk.contentHash.slice('sha256-'.length)}.json`,
          ]),
    ]);
    const gameplayText = Object.entries(snapshotTree(firstOut))
      .filter(([file]) => !assetMetadataFiles.has(file))
      .map(([, text]) => text)
      .join('\n');
    expect(gameplayText).not.toMatch(/pokeapi|showdown|"num"/);
  }, 600_000);
});
