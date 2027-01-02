import { gzipSync } from 'node:zlib';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  MAPS_FAMILY_ID,
  MAP_INDEX_FAMILY_ID,
  MAP_MAX_GZIP_BYTES,
  mapIndexRecordSchema,
  runtimeMapSchema,
  type ContentManifest,
  type MapIndexRecord,
  type RuntimeMapRecord,
} from '@pokeworld/core';
import { DirectoryChunkSource } from '@pokeworld/adapters';
import { openContent } from '@pokeworld/application';
import {
  cleanupTempDirs,
  chunkFile,
  copyProductionContent,
  editJson,
  expectIssue,
  makeTempDir,
  mapsDirForContent,
  readJson,
  runCli,
  snapshotTree,
} from './support/content-fixtures';

afterEach(cleanupTempDirs);

function buildContent(outDir: string): ContentManifest {
  const result = runCli('build-content', ['--out', outDir]);
  expect(result.status, result.stderr).toBe(0);
  return readJson<ContentManifest>(path.join(outDir, 'manifest.json'));
}

function validateCopy(contentDir: string) {
  const result = runCli('validate', ['--content-dir', contentDir]);
  return { result, report: JSON.parse(result.stdout) };
}

function editMap(
  contentDir: string,
  mapId: string,
  edit: (map: any) => void,
): void {
  editJson(path.join(mapsDirForContent(contentDir), `${mapId}.tmj`), edit);
}

function layer(map: any, name: string): any {
  const found = map.layers.find((entry: any) => entry.name === name);
  if (found === undefined) throw new Error(`Missing layer ${name}.`);
  return found;
}

function object(map: any, name: string): any {
  const found = layer(map, 'objects').objects.find(
    (entry: any) => entry.name === name,
  );
  if (found === undefined) throw new Error(`Missing object ${name}.`);
  return found;
}

describe('authored map sources compile to runtime scene data', () => {
  it('builds all authored maps, boots only the index, and emits one lazy chunk per map', async () => {
    const mapIds = [
      'academy-library',
      'academy-library-champion-barrow',
      'academy-library-cocoon',
      'academy-library-sealed-annex',
      'ash-shrine',
      'ash-shrine-boiling-heart',
      'aurora-spire',
      'aurora-spire-eye-of-the-gale',
      'aurora-spire-long-winter-nave',
      'bog-sinkhole',
      'bog-sinkhole-feeling-pool',
      'boiling-crown',
      'boiling-crown-lake-of-will',
      'boiling-crown-spring-caldera',
      'boiling-crown-sun-heart',
      'bone-quarry',
      'bone-quarry-deep-cradle',
      'bone-quarry-dragon-head-vault',
      'bone-quarry-red-vault',
      'bram-gym',
      'canopy-cave',
      'canopy-cave-rootheart',
      'ciel-gym',
      'cloudspire',
      'cloudspire-fists-aerie',
      'cloudspire-observatory',
      'cloudspire-observatory-healing',
      'cloudspire-observatory-shop',
      'cloudspire-thunderhead-roost',
      'crown',
      'crown-champion-room',
      'crown-healing',
      'crown-league-hall',
      'crown-shop',
      'crown-shrine-harvest-seat',
      'crystal-gallery',
      'crystal-gallery-clones-cradle',
      'crystal-gallery-sleeping-prism',
      'dead-line',
      'dead-line-suppression-lab',
      'dig-camp',
      'dig-camp-healing',
      'dig-camp-shop',
      'drowned-bell',
      'drowned-bell-clear-spring',
      'drowned-bell-life-spring',
      'entrance-post',
      'entrance-post-healing',
      'entrance-post-shop',
      'first-marker-trial-post',
      'fishing-hamlet',
      'fishing-hamlet-healing',
      'fishing-hamlet-shop',
      'glasshouse',
      'harborlight',
      'harborlight-reflecting-grotto',
      'haunted-grove',
      'haunted-grove-charred-heart',
      'haunted-grove-never-rotting-grove',
      'haunted-grove-shadow-ring',
      'hollowheart',
      'hollowheart-healing',
      'hollowheart-shop',
      'hot-springs-town',
      'hot-springs-town-healing',
      'hot-springs-town-shop',
      'ice-caves',
      'ice-caves-everlasting-heart',
      'ice-caves-frost-steeds-cave',
      'ice-caves-icerend-shrine',
      'ice-caves-remembering-pool',
      'ice-fishing-town',
      'ice-fishing-town-healing',
      'ice-fishing-town-shop',
      'industrial-town',
      'industrial-town-healing',
      'industrial-town-shop',
      'island-shrines',
      'island-shrines-hope-spring',
      'island-shrines-ninth-island',
      'island-shrines-sunken-choir',
      'island-shrines-warm-current-hollow',
      'kett-gym',
      'lava-tubes',
      'lava-tubes-cradle-vent',
      'lava-tubes-firescourge-shrine',
      'lunar-solar-observatory',
      'lunar-solar-observatory-fullmoon-bower',
      'lunar-solar-observatory-moon-stair',
      'lunar-solar-observatory-newmoon-room',
      'maren-gym',
      'market-port',
      'market-port-antique-shop',
      'market-port-healing',
      'market-port-shop',
      'marlow-gym',
      'meteor-field',
      'meteor-field-star-cocoon',
      'meteor-field-star-rain-well',
      'meteor-field-unfilled-seat',
      'millrace-run',
      'millrace-run-sluice-box',
      'moss-shrines',
      'moss-shrines-gratitude-garden',
      'niv-gym',
      'oasis-town',
      'oasis-town-healing',
      'oasis-town-shop',
      'old-barrow',
      'old-barrow-spring-court',
      'old-barrow-under-barrow',
      'overgrown-temple',
      'overgrown-temple-grasswither-shrine',
      'overgrown-temple-grove-remembers',
      'overgrown-temple-harvest-court',
      'overgrown-temple-standing-hall',
      'overgrown-temple-vine-court',
      'pass',
      'pass-caves-shield-gate',
      'pass-caves-vents-heart',
      'quarry-stair',
      'quarry-stair-heart-cut',
      'rhea-gym',
      'root-caves',
      'root-caves-dreaded-den',
      'root-caves-gale-gallery',
      'sea-caves-liberty-grotto',
      'sealed-ruin',
      'seam-inverse',
      'seam-inverse-hoards-heart',
      'seam-inverse-reverse-side',
      'seam-rift',
      'seam-rift-ancient-roost',
      'seam-rift-future-roost',
      'seam-rift-hourglass',
      'seam-rift-star-core',
      'seam-rift-torn-ribbon',
      'seam-warp',
      'seam-warp-prism-core',
      'sewers-works',
      'sewers-works-drowned-roost',
      'sewers-works-fortune-well',
      'sky-ruins',
      'sky-ruins-ozone-nave',
      'snowbound-ruins',
      'snowbound-ruins-kneeling-hall',
      'snowbound-ruins-night-steeds-ruin',
      'south-foot',
      'south-foot-lightning-post',
      'spoil-mines',
      'spoil-mines-escape-vault',
      'spoil-mines-groundblight-shrine',
      'spoil-mines-living-forge',
      'spoil-mines-unbroken-chamber',
      'starfall-sinkhole',
      'starfall-sinkhole-nebula-cradle',
      'starfall-sinkhole-sleeping-star',
      'starter-archive',
      'starter-town',
      'starter-town-healing',
      'starter-town-shop',
      'steamheart',
      'steamheart-dark-dynamo',
      'stilt-hamlet',
      'stilt-hamlet-healing',
      'stilt-hamlet-shop',
      'storm-wreck',
      'storm-wreck-conflict-post',
      'storm-wreck-seafloor-vault',
      'sun-tombs',
      'sun-tombs-stonewrought-chamber',
      'sunken-lock',
      'sunken-lock-lock-works',
      'tanglefall',
      'tanglefall-fourth-cut',
      'tanglefall-mist-bough',
      'tanglefall-slumbering-sword',
      'tansy-gym',
      'terraced-camp',
      'terraced-camp-healing',
      'terraced-camp-shop',
      'tideglass-deep',
      'tideglass-deep-drowned-bellows',
      'tideglass-deep-sea-crown',
      'tombs',
      'tombs-hall-of-true-testimony',
      'underground-lake',
      'underground-lake-ordering-deep',
      'underthroat',
      'underthroat-beast-killer-station',
      'upper-range',
      'upper-range-rainbow-nave',
      'works-tunnels-ringed-vault',
      'works-tunnels-storm-vault',
      'written-stair',
      'written-stair-hall-of-origin',
    ];
    const outDir = makeTempDir('map-build');
    const manifest = buildContent(outDir);
    expect(manifest.bootChunks).toContain('map-index-boot');
    expect(manifest.bootChunks).not.toContain('map-starter-town');
    expect(manifest.bootChunks).not.toContain('map-starter-archive');
    const mapsFamily = manifest.families.find((family) => family.id === MAPS_FAMILY_ID);
    expect(mapsFamily?.records).toEqual(
      Object.fromEntries(mapIds.map((id) => [id, `map-${id}`])),
    );
    const indexFamily = manifest.families.find(
      (family) => family.id === MAP_INDEX_FAMILY_ID,
    );
    expect(Object.keys(indexFamily?.records ?? {}).sort()).toEqual(mapIds);
    const mapChunks = manifest.chunks.filter((chunk) => chunk.id.startsWith('map-'));
    for (const chunk of mapChunks) {
      const text = readFileSync(chunkFile(outDir, chunk.contentHash), 'utf8');
      expect(gzipSync(Buffer.from(text, 'utf8'), { level: 9 }).length).toBeLessThanOrEqual(
        MAP_MAX_GZIP_BYTES,
      );
    }

    const base = new DirectoryChunkSource(path.join(outDir, 'chunks'));
    const loaded: string[] = [];
    const session = await openContent(manifest, {
      loadChunk: async (descriptor) => {
        loaded.push(descriptor.id);
        return base.loadChunk(descriptor);
      },
    });
    for (const id of mapIds) {
      expect(loaded).not.toContain(`map-${id}`);
    }
    expect([...session.listMapIds()].sort()).toEqual(mapIds);
    const town = await session.getRecord(
      MAPS_FAMILY_ID,
      'starter-town',
      runtimeMapSchema,
    );
    expect(loaded).toContain('map-starter-town');
    expect(loaded).not.toContain('map-starter-archive');
    expect(town).toMatchObject({
      id: 'starter-town',
      name: 'Starter Town',
      zoneId: 'hearthplain',
      subAreaId: 'starter-town',
      environment: 'town',
      width: 30,
      height: 20,
    });
    const siteKinds = new Set(
      town.objects.flatMap((entry) => (entry.kind === 'site' ? [entry.siteKind] : [])),
    );
    for (const required of [
      'hearthmark',
      'healing-service',
      'shop',
      'gym',
      'archive-lab',
      'waypoint',
      'poi',
      'field-healing-point',
    ]) {
      expect(siteKinds.has(required), required).toBe(true);
    }
    expect(town.objects.filter((entry) => entry.kind === 'light').length).toBeLessThanOrEqual(10);
    for (const anchor of [
      'starter-town-archive-door',
      'starter-town-start',
      'starter-town-from-millrace',
      'starter-town-from-quarry-stair',
      'starter-town-from-old-barrow',
      'starter-town-healing-door',
      'starter-town-shop-door',
      'starter-town-gym-door',
    ]) {
      expect(town.spawns.map((spawn) => spawn.anchorId)).toContain(anchor);
    }
    expect(town.spawns.filter((spawn) => spawn.role === 'wild')).toHaveLength(28);
    const quarry = await session.getMap('quarry-stair');
    const oldBarrow = await session.getMap('old-barrow');
    const millrace = await session.getMap('millrace-run');
    const hearthplainMaps = {
      'starter-town': town,
      'quarry-stair': quarry,
      'old-barrow': oldBarrow,
      'millrace-run': millrace,
    } as const;
    // Hearthplain's accepted intra-zone links: Starter Town connects
    // directly to Millrace Run, Quarry Stair, and Old Barrow in both
    // directions, and Millrace Run still links to Quarry Stair and Old
    // Barrow.
    const hearthplainLinks = [
      ['starter-town', 'starter-town-to-millrace', 'millrace-run', 'millrace-run-entry'],
      ['millrace-run', 'millrace-run-to-starter-town', 'starter-town', 'starter-town-from-millrace'],
      ['millrace-run', 'millrace-run-to-quarry-stair', 'quarry-stair', 'quarry-stair-entry'],
      ['quarry-stair', 'quarry-stair-to-millrace', 'millrace-run', 'millrace-run-from-quarry'],
      ['millrace-run', 'millrace-run-to-old-barrow', 'old-barrow', 'old-barrow-entry'],
      ['old-barrow', 'old-barrow-to-millrace', 'millrace-run', 'millrace-run-from-old-barrow'],
      ['starter-town', 'starter-town-to-quarry-stair', 'quarry-stair', 'quarry-stair-from-starter-town'],
      ['quarry-stair', 'quarry-stair-to-starter-town', 'starter-town', 'starter-town-from-quarry-stair'],
      ['starter-town', 'starter-town-to-old-barrow', 'old-barrow', 'old-barrow-from-starter-town'],
      ['old-barrow', 'old-barrow-to-starter-town', 'starter-town', 'starter-town-from-old-barrow'],
    ] as const;
    for (const [fromMap, transitionId, toSubArea, targetAnchor] of hearthplainLinks) {
      expect(
        hearthplainMaps[fromMap].objects.find(
          (entry) => entry.kind === 'transition' && entry.id === transitionId,
        ),
        `${fromMap}.${transitionId}`,
      ).toMatchObject({
        kind: 'transition',
        trigger: 'enter',
        target: {
          zoneId: 'hearthplain',
          subAreaId: toSubArea,
          anchorId: targetAnchor,
        },
      });
      expect(
        hearthplainMaps[toSubArea].spawns.map((spawn) => spawn.anchorId),
        `${toSubArea}.${targetAnchor}`,
      ).toContain(targetAnchor);
    }
    const door = town.objects.find(
      (entry) => entry.kind === 'transition' && entry.id === 'archive-door',
    );
    expect(door).toMatchObject({
      kind: 'transition',
      trigger: 'enter',
      target: {
        zoneId: 'hearthplain',
        subAreaId: 'starter-archive',
        anchorId: 'archives-entry',
      },
    });
    const index = await session.getRecord(
      MAP_INDEX_FAMILY_ID,
      'starter-town',
      mapIndexRecordSchema,
    );
    expect(index).toMatchObject({
      startMap: true,
      startAnchorId: 'starter-town-start',
      subAreaId: 'starter-town',
    });

    const archive: RuntimeMapRecord = await session.getRecord(
      MAPS_FAMILY_ID,
      'starter-archive',
      runtimeMapSchema,
    );
    expect(archive).toMatchObject({
      id: 'starter-archive',
      zoneId: 'hearthplain',
      subAreaId: 'starter-archive',
      environment: 'interior',
      width: 20,
      height: 14,
    });
    const archiveSites = new Set(
      archive.objects.flatMap((entry) =>
        entry.kind === 'site' ? [entry.siteKind] : [],
      ),
    );
    expect(archiveSites.has('archive-lab')).toBe(true);
    expect(archiveSites.has('starter-lab')).toBe(true);
    expect(
      archive.objects.some((entry) => entry.kind === 'npc' && entry.id === 'archivist'),
    ).toBe(true);
    const exit = archive.objects.find(
      (entry) => entry.kind === 'transition' && entry.id === 'archive-exit',
    );
    expect(exit).toMatchObject({
      target: {
        zoneId: 'hearthplain',
        subAreaId: 'starter-town',
        anchorId: 'starter-town-archive-door',
      },
    });
    const archiveIndex: MapIndexRecord = await session.getRecord(
      MAP_INDEX_FAMILY_ID,
      'starter-archive',
      mapIndexRecordSchema,
    );
    expect(archiveIndex.startMap).toBe(false);
    expect((await session.getMap('starter-town')).id).toBe('starter-town');
    expect((await session.getMapIndex('starter-town')).startMap).toBe(true);
    expect((await session.listMapIndexes()).map((entry) => entry.id).sort()).toEqual(
      mapIds,
    );
  }, 420000);

  it('is byte-for-byte deterministic across repeated builds', () => {
    const first = makeTempDir('map-determinism-a');
    const second = makeTempDir('map-determinism-b');
    buildContent(first);
    buildContent(second);
    expect(snapshotTree(first)).toEqual(snapshotTree(second));
  }, 600000);
});

describe('map compiler negative cases', () => {
  it('accepts uncompressed Base64 layers and rejects compression', () => {
    const baseline = validateCopy(copyProductionContent()).report;
    expect(baseline.ok).toBe(true);

    const contentDir = copyProductionContent();
    editMap(contentDir, 'starter-town', (map) => {
      const detail = layer(map, 'detail');
      const bytes = Buffer.alloc(detail.data.length * 4);
      detail.data.forEach((value: number, index: number) => {
        bytes.writeUInt32LE(value, index * 4);
      });
      detail.encoding = 'base64';
      detail.data = bytes.toString('base64');
    });
    const base64 = validateCopy(contentDir).report;
    expect(base64.ok).toBe(true);
    expect(base64.contentVersion).toBe(baseline.contentVersion);

    const compressedDir = copyProductionContent();
    editMap(compressedDir, 'starter-town', (map) => {
      layer(map, 'detail').compression = 'zlib';
    });
    const report = validateCopy(compressedDir).report;
    expectIssue(
      report,
      'MAP-LAYER-ENCODING',
      'maps.starter-town.layers.detail.compression',
    );
  }, 420000);

  it('rejects a missing layer, a wrong layer kind, and an out-of-bounds tile gid', () => {
    let contentDir = copyProductionContent();
    editMap(contentDir, 'starter-town', (map) => {
      const detail = layer(map, 'detail');
      detail.name = 'decor';
    });
    let report = validateCopy(contentDir).report;
    expectIssue(report, 'MAP-LAYER-MISSING', 'maps.starter-town.layers.detail');
    expectIssue(report, 'MAP-LAYER-KIND', 'maps.starter-town.layers.decor');

    contentDir = copyProductionContent();
    editMap(contentDir, 'starter-town', (map) => {
      map.layers.push({
        id: 99,
        name: 'lighting',
        type: 'tilelayer',
        width: map.width,
        height: map.height,
        data: new Array(map.width * map.height).fill(0),
        opacity: 1,
        visible: true,
        x: 0,
        y: 0,
      });
    });
    report = validateCopy(contentDir).report;
    expectIssue(report, 'MAP-LAYER-KIND', 'maps.starter-town.layers.lighting');

    contentDir = copyProductionContent();
    editMap(contentDir, 'starter-town', (map) => {
      layer(map, 'ground').data[0] = 999;
    });
    report = validateCopy(contentDir).report;
    expectIssue(report, 'MAP-TILE-BOUNDS', 'maps.starter-town.layers.ground.data[0]');
  }, 420000);

  it('rejects unknown object types and out-of-bounds object coordinates', () => {
    let contentDir = copyProductionContent();
    editMap(contentDir, 'starter-town', (map) => {
      object(map, 'orris').type = 'portal';
    });
    let report = validateCopy(contentDir).report;
    expectIssue(report, 'MAP-OBJECT-TYPE', 'maps.starter-town.objects.orris.type');

    contentDir = copyProductionContent();
    editMap(contentDir, 'starter-town', (map) => {
      object(map, 'orris').x = -16;
    });
    report = validateCopy(contentDir).report;
    expectIssue(report, 'MAP-OBJECT-BOUNDS', 'maps.starter-town.objects.orris.x');

    contentDir = copyProductionContent();
    editMap(contentDir, 'starter-town', (map) => {
      object(map, 'orris').name = 'gym-building';
    });
    report = validateCopy(contentDir).report;
    expectIssue(
      report,
      'MAP-OBJECT-ID',
      'maps.starter-town.objects.gym-building',
    );
  }, 420000);

  it('rejects a missing required site and a missing player start', () => {
    let contentDir = copyProductionContent();
    editMap(contentDir, 'starter-town', (map) => {
      const site = object(map, 'cracked-hearthmark');
      site.properties = site.properties.map((entry: any) =>
        entry.name === 'siteKind' ? { ...entry, value: 'poi' } : entry,
      );
    });
    let report = validateCopy(contentDir).report;
    expectIssue(report, 'MAP-SITE-REQUIRED', 'maps.starter-town.objects');

    contentDir = copyProductionContent();
    editMap(contentDir, 'starter-town', (map) => {
      const spawn = object(map, 'starter-town-start');
      spawn.properties = spawn.properties.map((entry: any) =>
        entry.name === 'role' ? { ...entry, value: 'entry' } : entry,
      );
    });
    report = validateCopy(contentDir).report;
    expectIssue(report, 'MAP-PLAYER-START', 'maps.starter-town.objects');
  }, 420000);

  it('rejects a transition whose target map or anchor does not exist', () => {
    let contentDir = copyProductionContent();
    editMap(contentDir, 'starter-town', (map) => {
      const transition = object(map, 'archive-door');
      transition.properties = transition.properties.map((entry: any) =>
        entry.name === 'targetSubArea' ? { ...entry, value: 'nowhere' } : entry,
      );
    });
    let report = validateCopy(contentDir).report;
    expectIssue(
      report,
      'MAP-TRANSITION-TARGET',
      'maps.starter-town.objects.archive-door',
    );

    contentDir = copyProductionContent();
    editMap(contentDir, 'starter-town', (map) => {
      const transition = object(map, 'archive-door');
      transition.properties = transition.properties.map((entry: any) =>
        entry.name === 'targetAnchor' ? { ...entry, value: 'missing-anchor' } : entry,
      );
    });
    report = validateCopy(contentDir).report;
    expectIssue(
      report,
      'MAP-TRANSITION-ANCHOR',
      'maps.starter-town.objects.archive-door',
    );
  }, 420000);

  it('rejects a map over the 128-tile limit', () => {
    const contentDir = copyProductionContent();
    editMap(contentDir, 'starter-town', (map) => {
      map.width = 129;
    });
    const report = validateCopy(contentDir).report;
    expect(report.ok).toBe(false);
    expect(
      report.issues.some((entry: any) => entry.code === 'MAP-SIZE' && entry.location === 'maps.starter-town'),
    ).toBe(true);
  }, 420000);

  it('derives collision from non-walkable tiles, blocking props, and NPCs', () => {
    const outDir = makeTempDir('map-collision');
    buildContent(outDir);
    const manifest = readJson<ContentManifest>(path.join(outDir, 'manifest.json'));
    return openContent(
      manifest,
      new DirectoryChunkSource(path.join(outDir, 'chunks')),
    ).then(async (session) => {
      const town = await session.getRecord(
        MAPS_FAMILY_ID,
        'starter-town',
        runtimeMapSchema,
      );
      // Water at (23, 2); archive building footprint at (4, 3); Orris at (9, 12).
      expect(town.collision[2 * town.width + 23]).toBe(true);
      expect(town.collision[3 * town.width + 4]).toBe(true);
      expect(town.collision[12 * town.width + 9]).toBe(true);
      // The player start at (14, 12) stays walkable.
      expect(town.collision[12 * town.width + 14]).toBe(false);
      expect(existsSync(chunkFile(outDir, manifest.chunks[0]!.contentHash))).toBe(true);
    });
  }, 420000);
});
