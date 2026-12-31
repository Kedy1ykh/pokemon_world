import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DirectoryChunkSource } from '@pokeworld/adapters';
import {
  loadWorldCatalog,
  openContent,
  type ContentSession,
} from '@pokeworld/application';
import {
  assetsDirForContent,
  cleanupTempDirs,
  csvRecords,
  makeTempDir,
  productionContentPath,
  readJson,
  repoRoot,
  runCli,
} from './support/content-fixtures';

const assetsDir = assetsDirForContent(productionContentPath);
const ORIGINAL_CORE_CAST = ['archivist', 'director', 'wren', 'concord-field-lead'] as const;
const CORE_TRAINER_CAST = ['wren', 'concord-field-lead'] as const;
const CORE_NAMES: Readonly<Record<(typeof ORIGINAL_CORE_CAST)[number], string>> = {
  archivist: 'The Archivist',
  director: 'The Concord Director',
  wren: 'Wren',
  'concord-field-lead': 'The Concord field lead',
};

/** The 13 named battle cast: gym leaders, Keepers, and Champion (#40). */
function battleCastRows(): Record<string, string>[] {
  return csvRecords('17-cast.csv').filter(
    (row) => row.side !== 'rival' && row.side !== 'field_lead',
  );
}

interface HumanSpriteExpectation {
  readonly id: string;
  readonly group: 'supporting' | 'battle-cast' | 'class' | 'core';
  readonly subjectId: string;
  readonly kind: 'overworld' | 'trainer';
  readonly name: string;
}

function expectations(): HumanSpriteExpectation[] {
  const support = csvRecords('18-supporting-cast.csv').map((row) => {
    const subjectId = row.cast_id ?? '';
    return {
      id: `sprite:human-supporting-${subjectId}`,
      group: 'supporting' as const,
      subjectId,
      kind: 'overworld' as const,
      name: row.name ?? '',
    };
  });
  const battleCast = battleCastRows().flatMap((row) => {
    const subjectId = row.cast_id ?? '';
    const name = row.name ?? '';
    return [
      {
        id: `sprite:human-battle-cast-${subjectId}`,
        group: 'battle-cast' as const,
        subjectId,
        kind: 'overworld' as const,
        name,
      },
      {
        id: `sprite:trainer-battle-cast-${subjectId}`,
        group: 'battle-cast' as const,
        subjectId,
        kind: 'trainer' as const,
        name,
      },
    ];
  });
  const classes = csvRecords('17-trainer-classes.csv').flatMap((row) => {
    const subjectId = row.class_id ?? '';
    const name = row.class_name ?? '';
    return [
      {
        id: `sprite:human-class-${subjectId}`,
        group: 'class' as const,
        subjectId,
        kind: 'overworld' as const,
        name,
      },
      {
        id: `sprite:trainer-class-${subjectId}`,
        group: 'class' as const,
        subjectId,
        kind: 'trainer' as const,
        name,
      },
    ];
  });
  const core = ORIGINAL_CORE_CAST.flatMap((castId) => {
    const overworld = {
      id: `sprite:human-core-${castId}`,
      group: 'core' as const,
      subjectId: castId,
      kind: 'overworld' as const,
      name: CORE_NAMES[castId],
    };
    if (!CORE_TRAINER_CAST.includes(castId as (typeof CORE_TRAINER_CAST)[number])) {
      return [overworld];
    }
    return [
      overworld,
      {
        id: `sprite:trainer-core-${castId}`,
        group: 'core' as const,
        subjectId: castId,
        kind: 'trainer' as const,
        name: CORE_NAMES[castId],
      },
    ];
  });
  return [...support, ...battleCast, ...classes, ...core];
}

const EXPECTED = expectations();
const EXPECTED_IDS = EXPECTED.map((entry) => entry.id).sort();

function artManifest(): any {
  return readJson(path.join(assetsDir, 'manifest/art.json'));
}

function pngSize(file: string): { width: number; height: number } {
  const bytes = readFileSync(file);
  expect(bytes.subarray(1, 4).toString('ascii'), file).toBe('PNG');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

function entryFor(id: string): any {
  const entry = artManifest().entries.find(
    (candidate: any) => candidate.id === id,
  );
  expect(entry, id).toBeDefined();
  return entry;
}

describe('M3 human sprite corpus (#160)', () => {
  it('covers the accepted 30 supporting, 13 battle, 12 class, and core human sprite scope', () => {
    expect(
      EXPECTED.filter((entry) => entry.group === 'supporting'),
    ).toHaveLength(
      csvRecords('18-supporting-cast.csv').length,
    );
    expect(
      new Set(
        EXPECTED.filter((entry) => entry.group === 'battle-cast').map(
          (entry) => entry.subjectId,
        ),
      ).size,
    ).toBe(13);
    expect(
      new Set(
        EXPECTED.filter((entry) => entry.group === 'class').map(
          (entry) => entry.subjectId,
        ),
      ).size,
    ).toBe(12);
    // 30 supporting + 13 × 2 battle-cast + 12 × 2 class + 4 core overworld
    // + the 2 core trainer sprites (Wren and the field lead).
    expect(EXPECTED).toHaveLength(86);

    const art = artManifest();
    const ids = art.entries.map((entry: any) => entry.id);
    for (const id of EXPECTED_IDS) {
      expect(ids, id).toContain(id);
      expect(art.requiredSlots, id).toContain(id);
    }
    // The accepted M1 player and shared generic/additional human sheet stay.
    expect(ids).toContain('sprite:player');
    expect(ids).toContain('sprite:npc-set');
    expect(art.requiredSlots).toContain('sprite:player');
    expect(art.requiredSlots).toContain('sprite:npc-set');
    for (const castId of ORIGINAL_CORE_CAST) {
      expect(ids, `core ${castId}`).toContain(`sprite:human-core-${castId}`);
    }
    for (const castId of CORE_TRAINER_CAST) {
      expect(ids, `core trainer ${castId}`).toContain(
        `sprite:trainer-core-${castId}`,
      );
    }
  });

  it('ships every human sprite as a final, AI-disclosed, local T0 asset with provenance and fallbacks', () => {
    const art = artManifest();
    expect(art.entries.filter((entry: any) => entry.tier === 'T3')).toHaveLength(0);
    for (const expected of EXPECTED) {
      const entry = entryFor(expected.id);
      expect(entry, expected.id).toMatchObject({
        tier: 'T0',
        placeholder: false,
        authorship: 'ai-generated',
        author: 'DeepSeek Harness (deepseek-flash)',
        license: 'CC0-1.0',
        format: 'png',
        fallback: ['sprite:npc-set', 'placeholder:art'],
        licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
      });
      expect(entry.url, expected.id).toBe(
        'https://github.com/Kedy1ykh/pokemon_world/issues/160',
      );
      expect(entry.source, expected.id).toContain('AI-generated original T0');
      expect(entry.source.toLowerCase(), expected.id).toContain(
        expected.name.toLowerCase(),
      );
      expect(entry.modifications.length, expected.id).toBeGreaterThan(0);
      expect(entry.file, expected.id).toMatch(/^art\/t0\/human\/.+\.png$/);
      expect(entry.file, expected.id).not.toMatch(/^https?:/);
      const size = pngSize(path.join(assetsDir, 'files', entry.file));
      if (expected.kind === 'overworld') {
        expect(size, expected.id).toEqual({ width: 128, height: 32 });
        expect(entry.spriteSheet, expected.id).toEqual({
          frameWidth: 32,
          frameHeight: 32,
          columns: 4,
          rows: 1,
        });
      } else {
        expect(size, expected.id).toEqual({ width: 96, height: 96 });
        expect(entry.spriteSheet, expected.id).toBeUndefined();
      }
    }
  });

  it('authors a distinct original sheet for every named human', () => {
    const hashes = EXPECTED_IDS.map((id) => {
      const entry = entryFor(id);
      return createHash('sha256')
        .update(readFileSync(path.join(assetsDir, 'files', entry.file)))
        .digest('hex');
    });
    expect(new Set(hashes).size, 'every human sprite is distinct').toBe(
      EXPECTED_IDS.length,
    );
  });

  it('keeps the authored human-sprite mapping in step with the manifest', () => {
    const mapping = readJson(
      path.join(repoRoot, 'tools/art/m3-human-sprite-mapping.json'),
    );
    expect(mapping.entries.map((entry: any) => entry.id).sort()).toEqual(
      EXPECTED_IDS,
    );
    for (const mapped of mapping.entries) {
      const entry = entryFor(mapped.id);
      expect(mapped, mapped.id).toMatchObject({
        file: entry.file,
        format: 'png',
        width: pngSize(path.join(assetsDir, 'files', entry.file)).width,
        height: pngSize(path.join(assetsDir, 'files', entry.file)).height,
      });
      if (entry.spriteSheet !== undefined) {
        expect(mapped.spriteSheet, mapped.id).toEqual(entry.spriteSheet);
      }
    }
  });

  it('accounts for every human sprite slot in the asset coverage report', () => {
    const result = runCli('coverage-assets', [
      '--content-dir',
      productionContentPath,
    ]);
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report.ok).toBe(true);
    for (const id of EXPECTED_IDS) {
      expect(report.artSlots[id], id).toEqual(['m2-required', 'present']);
    }
    expect(report.gaps.missingM2Required).toEqual([]);
    expect(report.gaps.fallbackProblems).toEqual([]);
    expect(
      report.gaps.placeholders.filter((id: string) =>
        EXPECTED_IDS.includes(id),
      ),
    ).toEqual([]);
  });
});

describe('M3 human sprite corpus runtime and credits (#160)', () => {
  let outDir = '';
  let session: ContentSession;

  beforeAll(async () => {
    outDir = makeTempDir('m3-human-sprites');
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

  it('exposes every human sprite through the world catalog and vendors the file locally', async () => {
    const catalog = await loadWorldCatalog(session, {
      resolveAssetUrl: (file) => file,
    });
    for (const id of EXPECTED_IDS) {
      const entry = entryFor(id);
      expect(catalog.art?.actorUrls[id], id).toBe(entry.file);
      expect(
        existsSync(path.join(outDir, 'assets', entry.file)),
        `${id} ${entry.file}`,
      ).toBe(true);
    }
    expect(catalog.art?.actorUrls['sprite:player']).toBe(
      'art/t0/sprite/player.png',
    );
    expect(catalog.art?.actorUrls['sprite:npc-set']).toBe(
      'art/t0/sprite/npc-set.png',
    );
  });

  it('generates credits rows for every human sprite', () => {
    const credits = readFileSync(path.join(outDir, 'ASSETS.md'), 'utf8');
    expect(credits).toContain('- Total assets: 11136');
    expect(credits).toContain('- Final assets: 11085');
    for (const id of EXPECTED_IDS) {
      const row = credits
        .split('\n')
        .find((line) => line.startsWith(`| \`${id}\` |`));
      expect(row, id).toBeDefined();
      expect(row, id).toContain('| final | ai-generated |');
      expect(row, id).toContain('| png |');
      expect(row, id).toContain('sprite:npc-set');
      expect(row, id).toContain('placeholder:art');
    }
  });
});
