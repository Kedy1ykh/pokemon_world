import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DirectoryChunkSource } from '@pokeworld/adapters';
import { openContent } from '@pokeworld/application';
import {
  ContentLoader,
  type ChunkSource,
  type ContentChunkDescriptor,
  type ContentManifest,
} from '@pokeworld/core';
import { BOOT_BUDGET_GZIP_BYTES, runSizeCheck } from '../tools/size-check';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cliPath = path.join(repoRoot, 'packages/content-pipeline/src/cli.ts');
const productionContent = path.join(repoRoot, 'content/pokemon');
const questCorpus = path.join(
  repoRoot,
  'packages/content-pipeline/fixtures/quests/corpus',
);
const beltZones = ['hearthplain', 'glimmerwood', 'mirewood'];
const tempDirs: string[] = [];

afterAll(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function makeTempDir(): string {
  const parent = path.join(repoRoot, '.generated', 'tests');
  mkdirSync(parent, { recursive: true });
  const dir = mkdtempSync(path.join(parent, 'partition-'));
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

function chunkFile(outDir: string, contentHash: string): string {
  return path.join(outDir, 'chunks', `${contentHash.slice('sha256-'.length)}.json`);
}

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

function generationId(prefix: string, generation: number): string {
  return `${prefix}-gen-${String(generation).padStart(2, '0')}`;
}

let outDir = '';
let manifest: ContentManifest;
let report: { contentVersion: string };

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
});

describe('accepted boot and lazy partition', () => {
  it('boots only boot chunks and exposes the accepted boot families', async () => {
    const source = new RecordingSource(
      new DirectoryChunkSource(path.join(outDir, 'chunks')),
    );
    const session = await openContent(manifest, source);

    expect(session.contentVersion).toBe(report.contentVersion);
    expect(source.loadedIds().sort()).toEqual([...manifest.bootChunks].sort());

    const boot = new Set(manifest.bootChunks);
    for (const chunkId of [
      'abilities-boot',
      'battle-rules-boot',
      'encounters-glimmerwood',
      'encounters-hearthplain',
      'encounters-mirewood',
      'evolutions-boot',
      'form-index-boot',
      'forms-belt',
      'habitats-boot',
      'item-economy-boot',
      'items-boot',
      'learnsets-belt',
      'limits-boot',
      'moves-boot',
      'natures-boot',
      'species-belt',
      'species-index-boot',
      'starter-selection-boot',
      'starters-boot',
      'type-chart-boot',
      'unique-species-boot',
      'variant-forms-boot',
      'wild-entries-boot',
      'zones-boot',
    ]) {
      expect(boot.has(chunkId), chunkId).toBe(true);
    }
    for (const chunkId of [
      'encounters-glasshouse',
      'encounters-seam',
      'species-index-boot-lazy',
      'quests-lazy',
    ]) {
      expect(boot.has(chunkId), chunkId).toBe(false);
    }
    for (let generation = 1; generation <= 9; generation += 1) {
      expect(boot.has(generationId('species', generation))).toBe(false);
      expect(boot.has(generationId('forms', generation))).toBe(false);
      expect(boot.has(generationId('learnsets', generation))).toBe(false);
    }

    const zoneIds = [...session.listRecordIds('zones')].sort();
    expect(zoneIds).toHaveLength(15);
    const beltZoneIds = new Set(beltZones);
    const chunkIds = manifest.chunks.map((chunk) => chunk.id);
    for (const zoneId of zoneIds) {
      const chunkId = `encounters-${zoneId}`;
      expect(chunkIds, chunkId).toContain(chunkId);
      expect(boot.has(chunkId), chunkId).toBe(beltZoneIds.has(zoneId));
    }
    expect(chunkIds).toContain('encounters-glasshouse');
    expect(chunkIds.filter((chunkId) => chunkId.startsWith('encounters-')).sort()).toEqual(
      [...zoneIds.map((zoneId) => `encounters-${zoneId}`), 'encounters-glasshouse'].sort(),
    );

    const families = new Map(
      manifest.families.map((family) => [family.id, family] as const),
    );
    expect([...families.keys()].sort()).toEqual(
      expect.arrayContaining(['form-index', 'species-index']),
    );
    const speciesFamily = families.get('species')!;
    const formsFamily = families.get('forms')!;
    const learnsetsFamily = families.get('learnsets')!;
    expect(Object.keys(speciesFamily.records)).toHaveLength(1025);
    expect(Object.keys(formsFamily.records)).toHaveLength(1143);
    expect(Object.keys(learnsetsFamily.records)).toHaveLength(1105);
    expect(speciesFamily.records.caterpie).toBe('species-belt');
    expect(speciesFamily.records.mew).toBe(generationId('species', 1));
    expect(formsFamily.records['ponyta-galar']).toBe('forms-belt');
    expect(formsFamily.records['rotom-heat']).toBe(generationId('forms', 4));
    expect(learnsetsFamily.records['ponyta-galar']).toBe('learnsets-belt');
    expect(learnsetsFamily.records['rotom-heat']).toBe(generationId('learnsets', 4));
    expect(
      Object.values(speciesFamily.records).filter((chunkId) => chunkId === 'species-belt'),
    ).toHaveLength(101);
    expect(
      Object.values(formsFamily.records).filter((chunkId) => chunkId === 'forms-belt'),
    ).toHaveLength(109);
    expect(
      Object.values(learnsetsFamily.records).filter(
        (chunkId) => chunkId === 'learnsets-belt',
      ),
    ).toHaveLength(108);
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
    expect(source.loadedIds()).toEqual([generationId('species', 1)]);
    source.reset();

    await expect(session.getLearnset('mew')).resolves.toMatchObject({ id: 'mew' });
    expect(source.loadedIds()).toEqual([generationId('learnsets', 1)]);
    source.reset();

    await expect(session.getFormLearnset('rotom-heat')).resolves.toMatchObject({
      id: 'rotom-heat',
    });
    expect(source.loadedIds()).toEqual([generationId('learnsets', 4)]);
    source.reset();

    await expect(session.getFormLearnset('meowstic', 'female')).resolves.toMatchObject({
      id: 'meowstic-female',
    });
    expect(source.loadedIds()).toEqual([generationId('learnsets', 6)]);
    source.reset();

    await expect(session.getForm('rotom-heat')).resolves.toMatchObject({
      key: 'rotom-heat',
    });
    expect(source.loadedIds()).toEqual([generationId('forms', 4)]);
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
    expect(source.loadedIds()).toEqual(['encounters-canopy']);
    source.reset();

    await expect(
      session.getZoneAppearance('sp-0016-hearthplain-primary'),
    ).resolves.toMatchObject({ zoneId: 'hearthplain' });
    expect(source.loadedIds()).toEqual([]);
    source.reset();

    await expect(session.getGlasshouseExhibit('aerodactyl')).resolves.toMatchObject({
      id: 'aerodactyl',
    });
    expect(source.loadedIds()).toEqual(['encounters-glasshouse']);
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
    expect(checked.checks.map((check) => check.id).sort()).toEqual([
      'app-shell',
      'boot-content',
    ]);
  });

  it('indexes quest content lazily with no quest text in any boot chunk', () => {
    const questOutDir = makeTempDir();
    const built = runCli('build-content', [
      '--content-dir',
      productionContent,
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
      const chunkId = `${familyId}-lazy`;
      expect(chunkIds.has(chunkId)).toBe(true);
      expect(boot.has(chunkId)).toBe(false);
      for (const [recordId, recordChunkId] of Object.entries(family.records)) {
        expect(recordChunkId, recordId).toBe(chunkId);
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
  });
});
