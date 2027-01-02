import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DirectoryChunkSource } from '@pokeworld/adapters';
import { openContent } from '@pokeworld/application';
import {
  ContentLoader,
  type ChunkSource,
  type ContentChunkDescriptor,
  type ContentManifest,
} from '@pokeworld/core';
import {
  AUDIO_BUDGET_BYTES,
  BOOT_BUDGET_GZIP_BYTES,
  runSizeCheck,
} from '../tools/size-check';
import {
  chunkFile,
  cleanupTempDirs,
  copyProductionContentWithoutServices,
  makeTempDir,
  productionContentPath as productionContent,
  readJson,
  repoRoot,
  runCli,
} from './support/content-fixtures';

const questCorpus = path.join(
  repoRoot,
  'packages/content-pipeline/fixtures/quests/corpus',
);
const beltZones = ['hearthplain', 'glimmerwood', 'mirewood'];
afterAll(cleanupTempDirs);

class RecordingSource implements ChunkSource {
  readonly loaded: ContentChunkDescriptor[] = [];

  constructor(private readonly inner: ChunkSource) {}

  async loadChunk(chunk: ContentChunkDescriptor): Promise<string> {
    this.loaded.push(chunk);
    return this.inner.loadChunk(chunk);
  }

  loadedIds(): string[] {
    return this.loaded.map((chunk) => chunk.id);
  }

  reset(): void {
    this.loaded.length = 0;
  }
}

let outDir = '';
let manifest: ContentManifest;
let report: { contentVersion: string };

function recordChunk(familyId: string, recordId: string): string {
  const family = manifest.families.find((candidate) => candidate.id === familyId);
  if (family === undefined) throw new Error(`Missing family ${familyId}`);
  const chunkId = family.records[recordId];
  if (chunkId === undefined) {
    throw new Error(`Missing record ${familyId}.${recordId}`);
  }
  return chunkId;
}

beforeAll(() => {
  outDir = makeTempDir();
  const built = runCli('build-content', [
    '--content-dir',
    productionContent,
    '--out',
    outDir,
  ]);
  if (built.status !== 0) {
    throw new Error(`build-content failed: ${built.stdout}\n${built.stderr}`);
  }
  report = JSON.parse(built.stdout);
  manifest = readJson<ContentManifest>(path.join(outDir, 'manifest.json'));
}, 420_000);

describe('accepted boot and lazy partition', () => {
  it('boots only boot chunks and exposes the accepted boot families', async () => {
    const source = new RecordingSource(
      new DirectoryChunkSource(path.join(outDir, 'chunks')),
    );
    const session = await openContent(manifest, source);

    expect(session.contentVersion).toBe(report.contentVersion);
    expect(source.loadedIds().sort()).toEqual([...manifest.bootChunks].sort());

    const boot = new Set(manifest.bootChunks);
    const chunkIds = new Set(manifest.chunks.map((chunk) => chunk.id));
    for (const chunkId of manifest.bootChunks) {
      expect(chunkIds.has(chunkId), chunkId).toBe(true);
    }
    const familyRecords = (familyId: string): Record<string, string> => {
      const family = manifest.families.find(
        (candidate) => candidate.id === familyId,
      );
      expect(family, familyId).toBeDefined();
      return family!.records;
    };
    const recordChunk = (familyId: string, recordId: string): string => {
      const chunkId = familyRecords(familyId)[recordId];
      expect(chunkId, `${familyId}.${recordId}`).toBeDefined();
      return chunkId!;
    };
    const expectBoot = (
      familyId: string,
      recordId: string,
      expected: boolean,
    ): void => {
      expect(
        boot.has(recordChunk(familyId, recordId)),
        `${familyId}.${recordId}`,
      ).toBe(expected);
    };
    const expectFamilyBooted = (familyId: string): void => {
      const records = familyRecords(familyId);
      expect(Object.keys(records).length, familyId).toBeGreaterThan(0);
      for (const [recordId, chunkId] of Object.entries(records)) {
        expect(boot.has(chunkId), `${familyId}.${recordId}`).toBe(true);
      }
    };

    for (const familyId of [
      'types',
      'type-chart',
      'natures',
      'battle-rules',
      'moves',
      'abilities',
      'items',
      'item-economy',
      'evolutions',
      'evolution-graph',
      'starters',
      'starter-selection',
      'limits',
      'unique-species',
      'variant-forms',
      'species-index',
      'form-index',
    ]) {
      expectFamilyBooted(familyId);
    }
    expect(Object.keys(familyRecords('discoveries'))).toEqual([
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
    expect(Object.keys(familyRecords('quests'))).toEqual([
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
    for (const chunkId of Object.values(familyRecords('quests'))) {
      expect(boot.has(chunkId), chunkId).toBe(false);
    }
    for (const familyId of ['cast', 'flags', 'dialogue', 'interactions']) {
      const records = familyRecords(familyId);
      expect(Object.keys(records).length, familyId).toBeGreaterThan(0);
      for (const [recordId, chunkId] of Object.entries(records)) {
        expect(boot.has(chunkId), `${familyId}.${recordId}`).toBe(false);
      }
    }

    const speciesFamily = familyRecords('species');
    const formsFamily = familyRecords('forms');
    const learnsetsFamily = familyRecords('learnsets');
    expect(Object.keys(speciesFamily)).toHaveLength(1025);
    expect(Object.keys(formsFamily)).toHaveLength(1143);
    expect(Object.keys(learnsetsFamily)).toHaveLength(1105);
    expectBoot('species', 'caterpie', true);
    expectBoot('species', 'mew', false);
    expectBoot('forms', 'ponyta-galar', true);
    expectBoot('forms', 'rotom-heat', false);
    expectBoot('learnsets', 'ponyta-galar', true);
    expectBoot('learnsets', 'rotom-heat', false);
    expect(
      Object.values(speciesFamily).filter((chunkId) => boot.has(chunkId)),
    ).toHaveLength(101);
    expect(
      Object.values(formsFamily).filter((chunkId) => boot.has(chunkId)),
    ).toHaveLength(109);
    expect(
      Object.values(learnsetsFamily).filter((chunkId) => boot.has(chunkId)),
    ).toHaveLength(108);

    const zones = await session.listZones();
    expect(zones).toHaveLength(15);
    for (const zone of zones) {
      expect(boot.has(recordChunk('zones', zone.id)), zone.id).toBe(
        zone.firstHourBelt,
      );
    }
    const appearances = await session.listZoneAppearances();
    const beltZoneIds = new Set(beltZones);
    const beltAppearances = appearances.filter((appearance) =>
      beltZoneIds.has(appearance.zoneId),
    );
    for (const appearance of appearances) {
      expect(
        boot.has(recordChunk('zone-appearances', appearance.id)),
        appearance.id,
      ).toBe(beltZoneIds.has(appearance.zoneId));
    }
    const beltEntryIds = new Set(
      beltAppearances.map((appearance) => appearance.entryId),
    );
    for (const entry of await session.listWildEntries()) {
      expect(
        boot.has(recordChunk('wild-entries', entry.id)),
        entry.id,
      ).toBe(beltEntryIds.has(entry.id));
    }
    const beltHabitatIds = new Set<string>();
    for (const zone of zones) {
      if (!zone.firstHourBelt) continue;
      for (const habitatId of [...zone.habitats, ...zone.signatureHabitats]) {
        beltHabitatIds.add(habitatId);
      }
    }
    for (const appearance of beltAppearances) {
      beltHabitatIds.add(appearance.habitatId);
    }
    for (const habitat of await session.listHabitats()) {
      expect(
        boot.has(recordChunk('habitats', habitat.id)),
        habitat.id,
      ).toBe(beltHabitatIds.has(habitat.id));
    }
    expectBoot('glasshouse-exhibits', 'rhyhorn', false);

    const referenced = new Set(manifest.bootChunks);
    for (const family of manifest.families) {
      for (const chunkId of Object.values(family.records)) {
        referenced.add(chunkId);
      }
    }
    for (const chunk of manifest.chunks) {
      expect(referenced.has(chunk.id), chunk.id).toBe(true);
    }
  });

  it('keeps the generated indexes lightweight and loads detail and learnsets lazily by chunk', async () => {
    const source = new RecordingSource(
      new DirectoryChunkSource(path.join(outDir, 'chunks')),
    );
    const session = await openContent(manifest, source);
    source.reset();

    await expect(session.getSpeciesIndex('mew')).resolves.toEqual({
      id: 'mew',
      dexNumber: 151,
      name: 'Mew',
      generation: 1,
      defaultFormKey: 'mew',
      formKeys: ['mew'],
    });
    await expect(session.getSpeciesIndexByDexNumber(151)).resolves.toMatchObject({
      id: 'mew',
      dexNumber: 151,
    });
    expect(await session.listSpeciesIndex()).toHaveLength(1025);
    await expect(session.getFormIndex('rotom-heat')).resolves.toMatchObject({
      key: 'rotom-heat',
      speciesId: 'rotom',
      label: 'Heat Rotom',
      learnsetId: 'rotom-heat',
    });
    expect(await session.listFormIndex()).toHaveLength(1143);
    const speciesIndex = await session.getSpeciesIndex('mew');
    const formIndex = await session.getFormIndex('rotom-heat');
    expect(speciesIndex).not.toHaveProperty('baseStats');
    expect(speciesIndex).not.toHaveProperty('types');
    expect(formIndex).not.toHaveProperty('baseStats');
    expect(formIndex).not.toHaveProperty('types');
    expect(source.loadedIds()).toEqual([]);

    await expect(session.getSpecies('caterpie')).resolves.toMatchObject({
      id: 'caterpie',
    });
    await expect(session.getForm('caterpie')).resolves.toMatchObject({
      key: 'caterpie',
    });
    await expect(session.getFormLearnset('caterpie')).resolves.toMatchObject({
      id: 'caterpie',
    });
    expect(source.loadedIds()).toEqual([]);

    await expect(session.getSpecies('mew')).resolves.toMatchObject({ id: 'mew' });
    expect(source.loadedIds()).toEqual([recordChunk('species', 'mew')]);
    source.reset();

    await expect(session.getLearnset('mew')).resolves.toMatchObject({ id: 'mew' });
    expect(source.loadedIds()).toEqual([recordChunk('learnsets', 'mew')]);
    source.reset();

    await expect(session.getFormLearnset('rotom-heat')).resolves.toMatchObject({
      id: 'rotom-heat',
    });
    expect(source.loadedIds()).toEqual([recordChunk('learnsets', 'rotom-heat')]);
    source.reset();

    await expect(session.getFormLearnset('meowstic', 'female')).resolves.toMatchObject({
      id: 'meowstic-female',
    });
    expect(source.loadedIds()).toEqual([recordChunk('learnsets', 'meowstic-female')]);
    source.reset();

    await expect(session.getForm('rotom-heat')).resolves.toMatchObject({
      key: 'rotom-heat',
    });
    expect(source.loadedIds()).toEqual([recordChunk('forms', 'rotom-heat')]);
  });

  it('fails unknown index, detail, form, learnset, and appearance ids without scanning', async () => {
    const source = new RecordingSource(
      new DirectoryChunkSource(path.join(outDir, 'chunks')),
    );
    const session = await openContent(manifest, source);
    source.reset();

    await expect(session.getSpeciesIndex('missing')).rejects.toMatchObject({
      code: 'CONTENT-UNKNOWN-RECORD',
    });
    await expect(session.getSpeciesIndexByDexNumber(0)).rejects.toMatchObject({
      code: 'CONTENT-UNKNOWN-RECORD',
    });
    await expect(session.getFormIndex('missing')).rejects.toMatchObject({
      code: 'CONTENT-UNKNOWN-RECORD',
    });
    await expect(session.getSpecies('missing')).rejects.toMatchObject({
      code: 'CONTENT-UNKNOWN-RECORD',
    });
    await expect(session.getForm('missing')).rejects.toMatchObject({
      code: 'CONTENT-UNKNOWN-RECORD',
    });
    await expect(session.getFormLearnset('missing')).rejects.toMatchObject({
      code: 'CONTENT-UNKNOWN-RECORD',
    });
    await expect(session.getLearnset('missing')).rejects.toMatchObject({
      code: 'CONTENT-UNKNOWN-RECORD',
    });
    await expect(session.getZoneAppearance('missing-appearance')).rejects.toMatchObject({
      code: 'CONTENT-UNKNOWN-RECORD',
    });
    await expect(session.getGlasshouseExhibit('missing')).rejects.toMatchObject({
      code: 'CONTENT-UNKNOWN-RECORD',
    });
    let thrown: unknown;
    try {
      session.listRecordIds('missing-family');
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toMatchObject({ code: 'CONTENT-UNKNOWN-FAMILY' });
    expect(source.loadedIds()).toEqual([]);
  });

  it('loads one zone encounter chunk on demand and keeps belt encounters in boot', async () => {
    const source = new RecordingSource(
      new DirectoryChunkSource(path.join(outDir, 'chunks')),
    );
    const session = await openContent(manifest, source);
    source.reset();

    await expect(
      session.getZoneAppearance('rf-0100-hisuian-canopy-reach-primary'),
    ).resolves.toMatchObject({ zoneId: 'canopy' });
    expect(source.loadedIds()).toEqual([recordChunk('zone-appearances', 'rf-0100-hisuian-canopy-reach-primary')]);
    source.reset();

    await expect(
      session.getZoneAppearance('sp-0016-hearthplain-primary'),
    ).resolves.toMatchObject({ zoneId: 'hearthplain' });
    expect(source.loadedIds()).toEqual([]);
    source.reset();

    await expect(session.getGlasshouseExhibit('aerodactyl')).resolves.toMatchObject({
      id: 'aerodactyl',
    });
    expect(source.loadedIds()).toEqual([recordChunk('glasshouse-exhibits', 'aerodactyl')]);
  });

  it('loads non-belt zones, habitats, and wild entries lazily while belt records stay in boot', async () => {
    const source = new RecordingSource(
      new DirectoryChunkSource(path.join(outDir, 'chunks')),
    );
    const session = await openContent(manifest, source);
    source.reset();

    await expect(session.getZone('canopy')).resolves.toMatchObject({ id: 'canopy' });
    expect(source.loadedIds()).toEqual([recordChunk('zones', 'canopy')]);
    source.reset();

    await expect(session.getWildEntry('sp-0001')).resolves.toMatchObject({
      id: 'sp-0001',
    });
    expect(source.loadedIds()).toEqual([recordChunk('wild-entries', 'sp-0001')]);
    source.reset();

    await expect(
      session.getHabitat('ultra_space_wormhole_alien_world'),
    ).resolves.toMatchObject({ id: 'ultra_space_wormhole_alien_world' });
    expect(source.loadedIds()).toEqual([
      recordChunk('habitats', 'ultra_space_wormhole_alien_world'),
    ]);
    source.reset();

    await expect(session.getZone('hearthplain')).resolves.toMatchObject({
      id: 'hearthplain',
    });
    await expect(session.getWildEntry('sp-0016')).resolves.toMatchObject({
      id: 'sp-0016',
    });
    await expect(session.getHabitat('forest')).resolves.toMatchObject({
      id: 'forest',
    });
    expect(source.loadedIds()).toEqual([]);
  });

  it('declares valid minimal chunk dependencies that never pull lazy chunks into boot', () => {
    const chunkIds = new Set(manifest.chunks.map((chunk) => chunk.id));
    for (const chunk of manifest.chunks) {
      expect(chunk.dependencies).toEqual([]);
      for (const dependency of chunk.dependencies) {
        expect(chunkIds.has(dependency)).toBe(true);
      }
    }
    const boot = new Set(manifest.bootChunks);
    for (const chunk of manifest.chunks) {
      if (boot.has(chunk.id)) continue;
      expect(boot.has(chunk.id)).toBe(false);
    }
    const loader = ContentLoader.create(manifest, new DirectoryChunkSource(
      path.join(outDir, 'chunks'),
    ));
    expect(loader.contentVersion).toBe(manifest.contentVersion);
  });

  it('fits the boot content within the boot budget while keeping the shell check', () => {
    const distDir = makeTempDir();
    mkdirSync(path.join(distDir, 'assets'), { recursive: true });
    writeFileSync(path.join(distDir, 'index.html'), '<!doctype html>', 'utf8');
    writeFileSync(path.join(distDir, 'assets', 'main.js'), 'console.log("shell");', 'utf8');
    const checked = runSizeCheck({ distDir, contentDir: outDir });
    expect(checked.ok).toBe(true);
    const boot = checked.checks.find((check) => check.id === 'boot-content');
    expect(boot).toBeDefined();
    expect(boot!.budgetGzipBytes).toBe(BOOT_BUDGET_GZIP_BYTES);
    expect(boot!.actualGzipBytes).toBeLessThanOrEqual(BOOT_BUDGET_GZIP_BYTES);
    expect(boot!.files).toBe(manifest.bootChunks.length);
    const audio = checked.checks.find(
      (check) => check.id === 'first-build-audio',
    );
    expect(audio).toBeDefined();
    expect(audio!.budgetBytes).toBe(AUDIO_BUDGET_BYTES);
    expect(audio!.actualBytes).toBeLessThanOrEqual(AUDIO_BUDGET_BYTES);
    const fullAudio = checked.checks.find(
      (check) => check.id === 'full-audio',
    );
    expect(fullAudio).toBeDefined();
    expect(fullAudio!.budgetBytes).toBeUndefined();
    expect(fullAudio!.actualBytes).toBeGreaterThanOrEqual(audio!.actualBytes!);
    const mapsFamily = manifest.families.find((family) => family.id === 'maps');
    const mapChunkIds = [
      ...new Set(Object.values(mapsFamily?.records ?? {})),
    ].map((chunkId) => `runtime-map:${chunkId}`);
    expect(mapChunkIds.length).toBeGreaterThan(0);
    expect(checked.checks.map((check) => check.id).sort()).toEqual([
      'app-shell',
      'boot-content',
      'first-build-audio',
      'full-audio',
      ...mapChunkIds,
    ].sort());
  });

  it('indexes quest content lazily with no quest text in any boot chunk', () => {
    const questOutDir = makeTempDir();
    const built = runCli('build-content', [
      '--content-dir',
      copyProductionContentWithoutServices(),
      '--quests-dir',
      questCorpus,
      '--out',
      questOutDir,
    ]);
    expect(built.status).toBe(0);
    const questManifest = readJson<ContentManifest>(
      path.join(questOutDir, 'manifest.json'),
    );
    const boot = new Set(questManifest.bootChunks);
    const chunkIds = new Set(questManifest.chunks.map((chunk) => chunk.id));
    const questFamilies = ['cast', 'dialogue', 'discoveries', 'flags', 'interactions', 'quests'];
    for (const familyId of questFamilies) {
      const family = questManifest.families.find((candidate) => candidate.id === familyId)!;
      expect(Object.keys(family.records).length, familyId).toBeGreaterThan(0);
      for (const [recordId, recordChunkId] of Object.entries(family.records)) {
        expect(chunkIds.has(recordChunkId), recordId).toBe(true);
        expect(boot.has(recordChunkId), recordId).toBe(false);
      }
    }

    const bootText = questManifest.bootChunks
      .map((chunkId) => {
        const chunk = questManifest.chunks.find((candidate) => candidate.id === chunkId)!;
        return readFileSync(chunkFile(questOutDir, chunk.contentHash), 'utf8');
      })
      .join('\n');
    expect(bootText).not.toContain('Fixture Lost Lamp');
    expect(bootText).not.toContain('Read the fixture note.');
    expect(bootText).not.toContain('Fixture journal lead for the lost lamp.');
    expect(bootText).not.toContain('side.fixture-lost-lamp');
  }, 360_000);
});
