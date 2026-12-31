import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DirectoryChunkSource } from '@pokeworld/adapters';
import { openContent, type ContentSession } from '@pokeworld/application';
import {
  assetsDirForContent,
  cleanupTempDirs,
  makeTempDir,
  productionContentPath,
  readJson,
  repoRoot,
  runCli,
} from './support/content-fixtures';

const assetsDir = assetsDirForContent(productionContentPath);

/** The 13 zone field loops that complete the 14-zone first-hour/world score (M3-08). */
const FIELD_LOOP_IDS = [
  'music:field-canopy',
  'music:field-cinder-caldera',
  'music:field-cinderworks',
  'music:field-deepreach',
  'music:field-frostveil',
  'music:field-glimmerwood',
  'music:field-harborline',
  'music:field-mirewood',
  'music:field-skyreach',
  'music:field-spireward',
  'music:field-sunscar',
  'music:field-tideglass',
  'music:field-wayfarer',
] as const;

/** The 3 remaining battle/encounter cues: League, Legendary/Mythical, and the Seam. */
const BATTLE_LOOP_IDS = [
  'music:battle-league',
  'music:battle-legendary',
  'music:battle-seam',
] as const;

/** Settlement (Harborline city/port) and shared facility cues. */
const SETTLEMENT_LOOP_IDS = ['music:harborline', 'music:facility'] as const;
const CREDITS_LOOP_ID = 'music:credits';
const LOOP_IDS = [
  ...FIELD_LOOP_IDS,
  ...BATTLE_LOOP_IDS,
  ...SETTLEMENT_LOOP_IDS,
  CREDITS_LOOP_ID,
] as const;

const COMPLETION_STINGER_ID = 'stinger:completion';

/** The pinned 24-cue SFX set: exact ids, exactly 24 new one-shots (40 total). */
const NEW_SFX_IDS = [
  'sfx:menu-open',
  'sfx:menu-close',
  'sfx:bag-open',
  'sfx:party-open',
  'sfx:pc-open',
  'sfx:tab-move',
  'sfx:screen-transition',
  'sfx:door',
  'sfx:stairs',
  'sfx:pickup',
  'sfx:field-heal',
  'sfx:waypoint',
  'sfx:bike-dash',
  'sfx:run-away',
  'sfx:stat-up',
  'sfx:stat-down',
  'sfx:status-tick',
  'sfx:low-hp',
  'sfx:move-miss',
  'sfx:super-effective',
  'sfx:not-very-effective',
  'sfx:badge-get',
  'sfx:quest-update',
  'sfx:tm-learn',
] as const;

const NEW_IDS = [...LOOP_IDS, COMPLETION_STINGER_ID, ...NEW_SFX_IDS] as const;

/** SHA-256 of the delivered M1 stingers; they must not be re-authored here. */
const DELIVERED_STINGER_HASHES: Readonly<Record<string, string>> = {
  'stinger:victory': '92e9b580e3a159d77a01b581bc49832405457fa0777f4eb2d4692cad11c2c866',
  'stinger:acquisition': '796898dd9051da3ae0240355d42bad46a14f90cf8fd74776c56df2deabc4f080',
};

interface AudioEntry {
  id: string;
  tier: string;
  placeholder: boolean;
  authorship: string;
  source: string;
  author: string;
  license: string;
  url: string;
  modifications: string[];
  format: string;
  file: string;
  fallback: string[];
  audio: {
    durationSeconds: number;
    loop: boolean;
    loopStartSeconds: number;
    loopEndSeconds: number;
  };
}

function audioManifest(): { entries: AudioEntry[]; requiredSlots: string[] } {
  return readJson(path.join(assetsDir, 'manifest', 'audio.json'));
}

function entriesById(): Map<string, AudioEntry> {
  return new Map(audioManifest().entries.map((entry) => [entry.id, entry]));
}

function sha256(file: string): string {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

describe('M3 audio catalogue (#163)', () => {
  it('delivers the 19 remaining loops, one completion fanfare, and exactly 24 new SFX', () => {
    const manifest = audioManifest();
    const entries = manifest.entries;
    const byId = entriesById();

    expect(NEW_IDS).toHaveLength(44);
    expect(entries.filter((entry) => entry.id.startsWith('music:'))).toHaveLength(24);
    expect(entries.filter((entry) => entry.id.startsWith('stinger:'))).toHaveLength(3);
    expect(entries.filter((entry) => entry.id.startsWith('sfx:'))).toHaveLength(40);
    expect(
      entries.filter((entry) => /^(music|stinger|sfx):/.test(entry.id)),
    ).toHaveLength(67);
    expect(manifest.requiredSlots).toHaveLength(69);

    for (const id of NEW_IDS) {
      expect(byId.has(id), id).toBe(true);
      expect(manifest.requiredSlots, id).toContain(id);
    }
    for (const id of LOOP_IDS) {
      expect(byId.get(id)?.id, id).toBe(id);
      expect(byId.get(id)?.audio.loop, id).toBe(true);
      expect(byId.get(id)?.file, id).toMatch(/^audio\/music\/.+\.ogg$/);
    }

    // Only the completion fanfare is added: the delivered victory and
    // acquisition stingers keep their delivered files, bytes, and metadata.
    const stingers = entries.filter((entry) =>
      entry.id.startsWith('stinger:'),
    );
    expect(stingers.map((entry) => entry.id).sort()).toEqual([
      'stinger:acquisition',
      'stinger:completion',
      'stinger:victory',
    ]);
    for (const [id, expectedHash] of Object.entries(DELIVERED_STINGER_HASHES)) {
      const entry = byId.get(id);
      expect(entry, id).toBeDefined();
      expect(entry!.url, id).toBe(
        'https://github.com/Kedy1ykh/pokemon_world/issues/86',
      );
      expect(entry!.file, id).toBe(`audio/stingers/${id.split(':')[1]}.ogg`);
      expect(sha256(path.join(assetsDir, 'files', entry!.file)), id).toBe(
        expectedHash,
      );
    }
    expect(byId.get('stinger:victory')?.audio.durationSeconds).toBe(3.2);
    expect(byId.get('stinger:acquisition')?.audio.durationSeconds).toBe(4.8);
    expect(byId.get(COMPLETION_STINGER_ID)).toMatchObject({
      file: 'audio/stingers/completion.ogg',
      fallback: ['placeholder:audio-one-shot'],
      audio: { loop: false },
    });
    expect(byId.get(COMPLETION_STINGER_ID)!.audio.durationSeconds).toBeGreaterThanOrEqual(2);
    expect(byId.get(COMPLETION_STINGER_ID)!.audio.durationSeconds).toBeLessThanOrEqual(5);

    // The pinned set is closed: every SFX entry is required and no extra SFX
    // id was invented beyond the delivered 16 plus the accepted 24.
    expect(
      entries
        .filter((entry) => entry.id.startsWith('sfx:'))
        .filter((entry) => !manifest.requiredSlots.includes(entry.id)),
    ).toEqual([]);
    for (const id of NEW_SFX_IDS) {
      expect(byId.get(id)?.file, id).toBe(`audio/sfx/${id.slice(4)}.ogg`);
    }
  });

  it('ships every new cue as a final, AI-disclosed, local OGG with provenance, fallbacks, and metadata', () => {
    const manifest = audioManifest();
    const byId = entriesById();
    expect(manifest.entries.filter((entry) => entry.tier === 'T3')).toHaveLength(0);

    const loopDuration = (id: string): [number, number] => {
      if (id.startsWith('music:field-') || id === 'music:credits') return [90, 120];
      if (id.startsWith('music:battle-')) return [60, 90];
      return [60, 90];
    };

    for (const id of NEW_IDS) {
      const entry = byId.get(id)!;
      expect(entry, id).toMatchObject({
        tier: 'T0',
        placeholder: false,
        authorship: 'ai-generated',
        author: 'DeepSeek Harness (deepseek-flash)',
        license: 'CC0-1.0',
        licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
        format: 'ogg',
        url: 'https://github.com/Kedy1ykh/pokemon_world/issues/163',
      });
      expect(entry.source, id).toContain('AI-generated original T0');
      expect(entry.source, id).toContain('M3 #163');
      expect(entry.modifications.length, id).toBeGreaterThan(0);
      expect(entry.file, id).not.toMatch(/^https?:/);
      const file = path.join(assetsDir, 'files', entry.file);
      expect(existsSync(file), `${id} ${entry.file}`).toBe(true);
      expect(readFileSync(file).subarray(0, 4).toString('latin1'), id).toBe('OggS');

      if ((LOOP_IDS as readonly string[]).includes(id)) {
        const [min, max] = loopDuration(id);
        expect(entry.fallback, id).toEqual(['placeholder:audio-loop']);
        expect(entry.audio.loop, id).toBe(true);
        expect(entry.audio.loopStartSeconds, id).toBe(0);
        expect(entry.audio.loopEndSeconds, id).toBe(entry.audio.durationSeconds);
        expect(entry.audio.durationSeconds, id).toBeGreaterThanOrEqual(min);
        expect(entry.audio.durationSeconds, id).toBeLessThanOrEqual(max);
      } else {
        expect(entry.fallback, id).toEqual(['placeholder:audio-one-shot']);
        expect(entry.audio.loop, id).toBe(false);
        expect(entry.audio.loopStartSeconds, id).toBe(0);
        expect(entry.audio.loopEndSeconds, id).toBe(entry.audio.durationSeconds);
        if (id === COMPLETION_STINGER_ID) {
          expect(entry.audio.durationSeconds, id).toBeGreaterThanOrEqual(2);
          expect(entry.audio.durationSeconds, id).toBeLessThanOrEqual(5);
        } else {
          expect(entry.audio.durationSeconds, id).toBeGreaterThanOrEqual(0.05);
          expect(entry.audio.durationSeconds, id).toBeLessThanOrEqual(1.5);
        }
      }
    }
  });

  it('keeps the tracked generation mapping in step with the manifest', () => {
    const mapping = readJson(
      path.join(repoRoot, 'tools/audio/m3-audio-mapping.json'),
    );
    const byId = entriesById();
    expect(mapping.entries.map((entry: any) => entry.id).sort()).toEqual(
      [...NEW_IDS].sort(),
    );
    for (const mapped of mapping.entries) {
      const entry = byId.get(mapped.id)!;
      expect(mapped, mapped.id).toMatchObject({
        file: entry.file,
        format: 'ogg',
        durationSeconds: entry.audio.durationSeconds,
        loop: entry.audio.loop,
        loopStartSeconds: entry.audio.loopStartSeconds,
        loopEndSeconds: entry.audio.loopEndSeconds,
        authorship: 'ai-generated',
        source: entry.source,
      });
      expect(mapped.channels, mapped.id).toBeGreaterThan(0);
      expect(mapped.sampleRate, mapped.id).toBeGreaterThan(0);
    }
    // The first-build measurement pin covers the frozen M1/M2 package only.
    const firstBuild = readJson(
      path.join(repoRoot, 'tools/audio/first-build-audio-ids.json'),
    );
    expect(firstBuild.requiredSlotIds).toHaveLength(25);
    expect(firstBuild.sliceCryFormKeys).toHaveLength(86);
    for (const id of NEW_IDS) {
      expect(firstBuild.requiredSlotIds, id).not.toContain(id);
    }
  });

  it('accounts for every new loop, stinger, and SFX slot in the asset coverage report', () => {
    const result = runCli('coverage-assets', [
      '--content-dir',
      productionContentPath,
    ]);
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report.ok).toBe(true);
    for (const id of NEW_IDS) {
      expect(report.audioSlots[id], id).toEqual(['m2-required', 'present']);
    }
    expect(report.gaps.fallbackProblems).toEqual([]);
    expect(
      report.gaps.placeholders.filter((id: string) => (NEW_IDS as readonly string[]).includes(id)),
    ).toEqual([]);
    expect(report.counts.audioSlots.present).toBeGreaterThanOrEqual(NEW_IDS.length);
  });
});

describe('M3 audio catalogue runtime and credits (#163)', () => {
  let outDir = '';
  let session: ContentSession;

  beforeAll(async () => {
    outDir = makeTempDir('m3-audio');
    const built = runCli('build-content', [
      '--content-dir',
      productionContentPath,
      '--out',
      outDir,
    ]);
    if (built.status !== 0) {
      throw new Error(`build-content failed: ${built.stdout}\n${built.stderr}`);
    }
    session = await openContent(
      readJson(path.join(outDir, 'manifest.json')),
      new DirectoryChunkSource(path.join(outDir, 'chunks')),
    );
  });

  afterAll(cleanupTempDirs);

  it('vendors every new cue locally and exposes it through the content session', async () => {
    const byId = entriesById();
    for (const id of NEW_IDS) {
      const entry = byId.get(id)!;
      const asset = await session.getAsset(id);
      expect(asset?.file, id).toBe(entry.file);
      expect(asset?.placeholder, id).toBe(false);
      expect(existsSync(path.join(outDir, 'assets', entry.file)), `${id}`).toBe(
        true,
      );
    }
    const loop = await session.getAsset('music:field-glimmerwood');
    expect(loop?.audio).toMatchObject({ loop: true });
    expect(loop?.audio?.loopEndSeconds).toBe(loop?.audio?.durationSeconds);
  });

  it('generates credits rows for the M3 audio catalogue', () => {
    const credits = readFileSync(path.join(outDir, 'ASSETS.md'), 'utf8');
    const byId = entriesById();
    for (const id of NEW_IDS) {
      const entry = byId.get(id)!;
      const row = credits
        .split('\n')
        .find((line) => line.startsWith(`| \`${id}\` |`));
      expect(row, id).toBeDefined();
      expect(row, id).toContain('| final | ai-generated |');
      expect(row, id).toContain('| ogg |');
      expect(row, id).toContain(entry.fallback[0]!);
    }
  });
});
