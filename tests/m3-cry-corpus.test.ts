import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  assetsDirForContent,
  makeTempDir,
  productionContentPath,
  readJson,
  repoRoot,
  runCli,
} from './support/content-fixtures';

const assetsDir = assetsDirForContent(productionContentPath);
const PINNED_CRIES_COMMIT = 'b3a9044bb839b5e3152aaa536c7b463a0fcf0140';
const TPC_LICENSE =
  'TPC-Copyright (audio © The Pokémon Company; repository CC0-1.0)';
const TPC_LICENSE_URL = `https://github.com/PokeAPI/cries/blob/${PINNED_CRIES_COMMIT}/LICENSE`;
const TPC_COPYRIGHT =
  'All audio contents © The Pokémon Company; repository distributed under CC0 1.0 Universal';

/** All canonical form keys, read from the same gen-*.json corpus the pipeline loads. */
function canonicalFormKeys(): string[] {
  const formsDir = path.join(productionContentPath, 'canonical/forms');
  const keys: string[] = [];
  for (const file of readdirSync(formsDir)
    .filter((name) => /^gen-.*\.json$/.test(name))
    .sort()) {
    const records = readJson<Record<string, any>>(
      path.join(formsDir, file),
    ).records;
    keys.push(...Object.keys(records));
  }
  return keys.sort();
}

function crosswalkRecords(): Record<string, any> {
  return readJson<{ records: Record<string, any> }>(
    path.join(productionContentPath, 'crosswalk/forms.json'),
  ).records;
}

function manifest(): { entries: any[]; requiredSlots: string[] } {
  return readJson(path.join(assetsDir, 'manifest/cries.json'));
}

/**
 * The pinned PokeAPI/cries tree stores five payloads as MP3 under .ogg paths.
 * The vendor step transcodes them to true Ogg Vorbis primaries and records
 * that modification.
 */
const TRANSCODED_MP3_FORM_KEYS = [
  'melmetal',
  'meltan',
  'oricorio-pom-pom',
  'pikachu',
  'ursaluna-bloodmoon',
] as const;

function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

const FORM_KEYS = canonicalFormKeys();
const CROSSWALK = crosswalkRecords();

function isFinalAudio(entry: any): void {
  expect(entry.placeholder).toBe(false);
  expect(entry.format).toBe('ogg');
  expect(entry.audio.loop).toBe(false);
  expect(entry.audio.loopStartSeconds).toBe(0);
  expect(entry.audio.durationSeconds).toBeGreaterThan(0);
  expect(entry.audio.loopEndSeconds).toBe(entry.audio.durationSeconds);
}

describe('M3 full cry corpus (#164)', () => {
  it('has a final primary and fallback cry entry for every canonical form', () => {
    expect(FORM_KEYS).toHaveLength(1143);
    const value = manifest();
    const byId = new Map(value.entries.map((entry) => [entry.id, entry]));

    for (const formKey of FORM_KEYS) {
      const primary = byId.get(`cry:${formKey}`);
      const fallback = byId.get(`cry-fallback:${formKey}`);
      expect(primary, `cry:${formKey}`).toBeDefined();
      expect(fallback, `cry-fallback:${formKey}`).toBeDefined();
      expect(primary!.fallback, formKey).toEqual([
        `cry-fallback:${formKey}`,
        'placeholder:audio-one-shot',
      ]);
      expect(fallback!.fallback, formKey).toEqual([
        'placeholder:audio-one-shot',
      ]);
    }
    const primaries = value.entries.filter((entry) =>
      entry.id.startsWith('cry:'),
    );
    const fallbacks = value.entries.filter((entry) =>
      entry.id.startsWith('cry-fallback:'),
    );
    expect(primaries).toHaveLength(1143);
    expect(fallbacks).toHaveLength(1143);
    expect(value.requiredSlots).toEqual([]);
  });

  it('carries final TPC provenance and the shared species cry for cherrim-sunshine', () => {
    const value = manifest();
    const byId = new Map(value.entries.map((entry) => [entry.id, entry]));
    const mapping = readJson<any>(
      path.join(repoRoot, 'tools/audio/m3-tpc-cry-mapping.json'),
    );
    const mappedFormat = new Map<string, string>(
      mapping.entries.map((entry: any) => [entry.id, entry.format]),
    );

    for (const formKey of FORM_KEYS) {
      const entry = byId.get(`cry:${formKey}`);
      expect(entry, formKey).toMatchObject({
        tier: 'T1',
        placeholder: false,
        authorship: 'human',
        source: 'PokeAPI/cries latest',
        author: 'The Pokémon Company',
        license: TPC_LICENSE,
        licenseUrl: TPC_LICENSE_URL,
        copyright: TPC_COPYRIGHT,
        file: expect.stringMatching(/^audio\/cries\/\d+\.ogg$/),
        url: expect.stringMatching(
          new RegExp(
            `^https://raw\\.githubusercontent\\.com/PokeAPI/cries/${PINNED_CRIES_COMMIT}/cries/pokemon/latest/\\d+\\.ogg$`,
          ),
        ),
      });
      expect(entry!.format, formKey).toBe(mappedFormat.get(`cry:${formKey}`));
      isFinalAudio(entry);
      const pokeapi = CROSSWALK[formKey]?.pokeapi;
      if (formKey === 'cherrim-sunshine') {
        expect(entry!.format).toBe('ogg');
        expect(entry!.file).toBe('audio/cries/421.ogg');
        expect(entry!.url).toContain('/421.ogg');
        expect(entry!.modifications).toEqual([
          expect.stringContaining('421.ogg'),
        ]);
        expect(entry!.modifications[0]).toMatch(/cherrim/i);
      } else if (
        (TRANSCODED_MP3_FORM_KEYS as readonly string[]).includes(formKey)
      ) {
        expect(entry!.format).toBe('ogg');
        expect(entry!.file).toBe(`audio/cries/${pokeapi.id}.ogg`);
        expect(entry!.modifications).toHaveLength(1);
        expect(entry!.modifications[0]).toMatch(/MP3/);
        expect(entry!.modifications[0]).toMatch(/transcod/i);
      } else {
        expect(entry!.format).toBe('ogg');
        expect(pokeapi, formKey).toBeDefined();
        expect(entry!.file).toBe(`audio/cries/${pokeapi.id}.ogg`);
        expect(entry!.url).toContain(`/${pokeapi.id}.ogg`);
        expect(entry!.modifications).toEqual([]);
      }
    }
    // Only the two canon Cherrim forms share one primary TPC file.
    const primaryFiles = new Map<string, string[]>();
    for (const entry of value.entries.filter((candidate) =>
      candidate.id.startsWith('cry:'),
    )) {
      primaryFiles.set(entry.file, [
        ...(primaryFiles.get(entry.file) ?? []),
        entry.id,
      ]);
    }
    expect(primaryFiles.size).toBe(1142);
    expect(primaryFiles.get('audio/cries/421.ogg')?.sort()).toEqual([
      'cry:cherrim',
      'cry:cherrim-sunshine',
    ]);
    const formatCounts: Record<string, number> = {};
    for (const entry of value.entries.filter((candidate) =>
      candidate.id.startsWith('cry:'),
    )) {
      formatCounts[entry.format] = (formatCounts[entry.format] ?? 0) + 1;
    }
    expect(formatCounts).toEqual({ ogg: 1143 });
  });

  it('extends the fallback bank with AI-disclosed provenance and keeps the slice entries', () => {
    const value = manifest();
    const byId = new Map(value.entries.map((entry) => [entry.id, entry]));
    const sliceFormKeys = value.entries
      .filter(
        (entry) =>
          entry.id.startsWith('cry-fallback:') &&
          entry.source === 'AI-generated synthesized cry fallback for #86',
      )
      .map((entry) => entry.id.slice('cry-fallback:'.length))
      .sort();
    expect(sliceFormKeys).toHaveLength(86);

    for (const formKey of FORM_KEYS) {
      const entry = byId.get(`cry-fallback:${formKey}`);
      expect(entry, formKey).toMatchObject({
        tier: 'T0',
        placeholder: false,
        authorship: 'ai-generated',
        author: 'DeepSeek Harness (deepseek-flash)',
        license: 'CC0-1.0',
        licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
        format: 'ogg',
        file: `audio/cry-fallback/${formKey}.ogg`,
        modifications: ['AI-generated original synthesis; no third-party samples'],
      });
      isFinalAudio(entry);
      if (sliceFormKeys.includes(formKey)) {
        // Preserve the M1 slice fallback provenance exactly.
        expect(entry!.source).toBe(
          'AI-generated synthesized cry fallback for #86',
        );
        expect(entry!.url).toBe(
          'https://github.com/Kedy1ykh/pokemon_world/issues/86',
        );
      } else {
        expect(entry!.source).toBe(
          'AI-generated synthesized cry fallback for #164',
        );
        expect(entry!.url).toBe(
          'https://github.com/Kedy1ykh/pokemon_world/issues/164',
        );
      }
    }
  });

  it('vendors every primary and fallback file locally with its real format', () => {
    const value = manifest();
    const checkFile = (file: string, label: string) => {
      const absolute = path.join(assetsDir, 'files', file);
      expect(existsSync(absolute), label).toBe(true);
      const bytes = readFileSync(absolute);
      expect(bytes.length, label).toBeGreaterThan(0);
      return bytes;
    };
    const primary = value.entries.filter((entry) =>
      entry.id.startsWith('cry:'),
    );
    const fallback = value.entries.filter((entry) =>
      entry.id.startsWith('cry-fallback:'),
    );
    for (const entry of primary) {
      const bytes = checkFile(entry.file, entry.id);
      expect(entry.format, entry.id).toBe('ogg');
      expect(bytes.subarray(0, 4).toString('ascii'), entry.id).toBe('OggS');
    }
    for (const entry of fallback) {
      const bytes = checkFile(entry.file, entry.id);
      expect(bytes.subarray(0, 4).toString('ascii'), entry.id).toBe('OggS');
    }
    expect(new Set(primary.map((entry) => entry.file)).size).toBe(1142);
    expect(new Set(fallback.map((entry) => entry.file)).size).toBe(1143);
    // Every referenced file path is local to the vendored pack.
    for (const entry of [...primary, ...fallback]) {
      expect(entry.file, entry.id).not.toMatch(/^(https?:|local:|\/)/);
    }
  });

  it('keeps the reviewed generators and their deterministic mappings', () => {
    const mappingDir = path.join(repoRoot, 'tools/audio');
    expect(
      existsSync(path.join(mappingDir, 'generate_m3_cry_fallbacks.py')),
    ).toBe(true);
    expect(existsSync(path.join(mappingDir, 'vendor_tpc_cries.py'))).toBe(true);

    const fallbackMapping = readJson<any>(
      path.join(mappingDir, 'm3-cry-fallback-mapping.json'),
    );
    const tpcMapping = readJson<any>(
      path.join(mappingDir, 'm3-tpc-cry-mapping.json'),
    );
    const value = manifest();
    const byId = new Map(value.entries.map((entry) => [entry.id, entry]));
    expect(fallbackMapping.entries).toHaveLength(1143);
    expect(tpcMapping.entries).toHaveLength(1143);
    expect(tpcMapping.uniqueFiles).toBe(1142);
    expect(tpcMapping.commit).toBe(PINNED_CRIES_COMMIT);

    for (const entry of fallbackMapping.entries) {
      const manifestEntry = byId.get(entry.id);
      expect(manifestEntry, entry.id).toBeDefined();
      expect(entry.file, entry.id).toBe(manifestEntry!.file);
      expect(entry.format, entry.id).toBe(manifestEntry!.format);
      expect(entry.durationSeconds, entry.id).toBe(
        manifestEntry!.audio.durationSeconds,
      );
      const file = path.join(assetsDir, 'files', entry.file);
      expect(sha256(readFileSync(file)), entry.id).toBe(entry.sha256);
    }
    for (const entry of tpcMapping.entries) {
      if (
        (TRANSCODED_MP3_FORM_KEYS as readonly string[]).includes(
          entry.formKey,
        )
      ) {
        expect(entry.transcodedFrom, entry.id).toBe('mp3');
      } else {
        expect(entry.transcodedFrom, entry.id).toBeUndefined();
      }
      const manifestEntry = byId.get(entry.id);
      expect(manifestEntry, entry.id).toBeDefined();
      expect(entry.file, entry.id).toBe(manifestEntry!.file);
      expect(entry.format, entry.id).toBe(manifestEntry!.format);
      expect(entry.durationSeconds, entry.id).toBe(
        manifestEntry!.audio.durationSeconds,
      );
      const file = path.join(assetsDir, 'files', entry.file);
      expect(sha256(readFileSync(file)), entry.id).toBe(entry.sha256);
    }
  });

  it('accounts for every cry slot in coverage and generated credits', () => {
    const coverage = runCli('coverage-assets');
    expect(coverage.status, coverage.stderr).toBe(0);
    const report = JSON.parse(coverage.stdout);
    expect(report.ok).toBe(true);
    expect(report.counts.audioSlots).toEqual({
      total: 2355,
      m2Required: 811,
      // The 772 non-M2 forms keep their m3-pending classification; all
      // 1,544 of those slots are now present rather than missing.
      m3Pending: 1544,
      present: 2355,
      placeholder: 0,
      missing: 0,
    });
    expect(report.counts.entries).toEqual({
      total: 11180,
      final: 11129,
      placeholder: 51,
    });
    expect(report.gaps.missingM3Pending).toHaveLength(0);
    for (const formKey of FORM_KEYS) {
      expect(report.gaps.missingM3Pending).not.toContain(`cry:${formKey}`);
      expect(report.gaps.missingM3Pending).not.toContain(
        `cry-fallback:${formKey}`,
      );
      expect(report.audioSlots[`cry:${formKey}`][1]).toBe('present');
      expect(report.audioSlots[`cry-fallback:${formKey}`][1]).toBe('present');
    }

    const outDir = makeTempDir('cry-corpus');
    const built = runCli('build-content', [
      '--content-dir',
      productionContentPath,
      '--out',
      outDir,
    ]);
    expect(built.status, built.stderr).toBe(0);
    const credits = readFileSync(path.join(outDir, 'ASSETS.md'), 'utf8');
    expect(credits).toContain('- Total assets: 11180');
    expect(credits).toContain('- Final assets: 11129');
    expect(credits).toContain('- Placeholder assets: 51');
    expect(credits).toContain('- Audio assets: 2357');
    for (const formKey of FORM_KEYS) {
      expect(credits, `cry:${formKey}`).toContain(`| \`cry:${formKey}\` |`);
      expect(credits, `cry-fallback:${formKey}`).toContain(
        `| \`cry-fallback:${formKey}\` |`,
      );
    }
    expect(credits).toMatch(
      /\| `cry:cherrim-sunshine` \| T1 \| final \| human \| The Pokémon Company \|/,
    );
    expect(credits).toContain('`audio/cries/421.ogg`');
  });
});
