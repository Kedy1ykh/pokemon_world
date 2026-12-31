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
  makeTempDir,
  productionContentPath,
  readJson,
  repoRoot,
  runCli,
} from './support/content-fixtures';

const assetsDir = assetsDirForContent(productionContentPath);
const followerMapping = readJson(
  path.join(repoRoot, 'tools/art/m3-follower-corpus-mapping.json'),
);
const formsManifest = readJson(path.join(assetsDir, 'manifest/forms.json'));
const formsDesign = readJson(
  path.join(productionContentPath, 'design/forms.json'),
);
const formIds: string[] = formsDesign.records.map((form: any) => form.id);
const overworldEntries: any[] = formsManifest.entries.filter((entry: any) =>
  entry.id.startsWith('overworld:'),
);
const overworldById = new Map(
  overworldEntries.map((entry: any) => [entry.id, entry] as const),
);
const mappedEntries: any[] = followerMapping.entries;
const preservedEntries: any[] = followerMapping.preserved;

function sha256(file: string): string {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

function expectedFallbackIds(): string[] {
  const placeholders = mappedEntries
    .filter((entry: any) => entry.kind === 'placeholder')
    .map((entry: any) => entry.id);
  return [...placeholders, 'overworld:trumbeak'].sort();
}

describe('M3 follower overworld corpus (#162)', () => {
  it('fills every authoring slot and preserves the baseline 86 overworld entries', () => {
    expect(formIds).toHaveLength(1143);
    expect(mappedEntries).toHaveLength(1057);
    expect(preservedEntries).toHaveLength(86);
    expect(
      preservedEntries.filter((entry: any) => !entry.placeholder),
    ).toHaveLength(85);
    expect(
      preservedEntries.find((entry: any) => entry.id === 'overworld:trumbeak')
        ?.placeholder,
    ).toBe(true);

    const mappedIds = mappedEntries.map((entry: any) => entry.id);
    expect(new Set(mappedIds).size).toBe(1057);
    expect(
      [...mappedIds, ...preservedEntries.map((entry: any) => entry.id)].sort(),
    ).toEqual(formIds.map((id) => `overworld:${id}`).sort());
    expect(overworldEntries).toHaveLength(1143);
    expect(overworldEntries.filter((entry: any) => !entry.placeholder)).toHaveLength(
      1095,
    );
    expect(overworldEntries.filter((entry: any) => entry.placeholder)).toHaveLength(
      48,
    );

    const kinds = {
      sheet: mappedEntries.filter((entry: any) => entry.kind === 'sheet').length,
      alias: mappedEntries.filter((entry: any) => entry.kind === 'alias').length,
      placeholder: mappedEntries.filter((entry: any) => entry.kind === 'placeholder')
        .length,
    };
    expect(kinds).toEqual({ sheet: 893, alias: 117, placeholder: 47 });
  });

  it('keeps the 85 real baseline PMD sheets and the Trumbeak placeholder untouched', () => {
    for (const preserved of preservedEntries) {
      const entry = overworldById.get(preserved.id);
      expect(entry, preserved.id).toBeDefined();
      expect(entry.file, preserved.id).toBe(preserved.file);
      expect(Boolean(entry.placeholder), preserved.id).toBe(preserved.placeholder);
      expect(
        sha256(path.join(assetsDir, 'files', preserved.file)),
        preserved.id,
      ).toBe(preserved.sha256);
    }
    expect(overworldById.get('overworld:pidgey')).toMatchObject({
      author: 'CHUNSOFT',
      file: 'art/pmd/0016/idle-anim.png',
      spriteSheet: { frameWidth: 24, frameHeight: 40, columns: 5, rows: 8 },
    });
    expect(overworldById.get('overworld:audino')).toMatchObject({
      author: 'JFain; baronessfaron',
      file: 'art/pmd/0531/idle-anim.png',
      spriteSheet: { frameWidth: 32, frameHeight: 48, columns: 4, rows: 8 },
    });
  });

  it('ships every final follower as a local T2 PMD sheet with per-species metadata, credits, and provenance', () => {
    const finals = mappedEntries.filter(
      (entry: any) => entry.kind !== 'placeholder',
    );
    expect(finals).toHaveLength(1010);
    for (const mapped of finals) {
      const entry = overworldById.get(mapped.id);
      expect(entry, mapped.id).toBeDefined();
      expect(entry, mapped.id).toMatchObject({
        tier: 'T2',
        placeholder: false,
        authorship: 'human',
        license:
          'CC-BY-NC-4.0 (community contributions; Pokémon characters © The Pokémon Company)',
        licenseUrl: 'https://creativecommons.org/licenses/by-nc/4.0/',
        format: 'png',
      });
      expect(entry.author, mapped.id).toBe(mapped.author);
      expect(entry.author.trim().length, mapped.id).toBeGreaterThan(0);
      expect(entry.spriteSheet, mapped.id).toEqual(mapped.spriteSheet);
      expect(entry.url, mapped.id).toBe(mapped.url);
      expect(entry.file, mapped.id).toBe(mapped.file);
      expect(entry.file, mapped.id).toMatch(/^art\/pmd\/\d{4}\/idle-anim\.png$/);
      const file = path.join(assetsDir, 'files', entry.file);
      expect(existsSync(file), mapped.id).toBe(true);
      expect(sha256(file), mapped.id).toBe(mapped.sha256);
      const bytes = readFileSync(file);
      expect(bytes.subarray(1, 4).toString('ascii'), mapped.id).toBe('PNG');
      expect(bytes.readUInt32BE(16), mapped.id).toBe(
        entry.spriteSheet.frameWidth * entry.spriteSheet.columns,
      );
      expect(bytes.readUInt32BE(20), mapped.id).toBe(
        entry.spriteSheet.frameHeight * entry.spriteSheet.rows,
      );
      if (mapped.kind === 'sheet') {
        expect(entry.source, mapped.id).toBe('PMD SpriteCollab Idle animation');
        expect(entry.modifications, mapped.id).toEqual([
          'renamed Idle-Anim.png to idle-anim.png; image bytes unchanged',
        ]);
        expect(entry.fallback, mapped.id).toEqual(['placeholder:art']);
        expect(entry.url, mapped.id).toContain(
          `/sprite/${String(mapped.pokedexId).padStart(4, '0')}/Idle-Anim.png`,
        );
      } else {
        const base = overworldById.get(`overworld:${mapped.baseSpeciesId}`);
        expect(base, mapped.id).toBeDefined();
        expect(entry.source, mapped.id).toContain(
          'admitted alternate form uses the base-species sheet',
        );
        expect(entry.modifications, mapped.id).toEqual([
          'admitted alternate form uses the base-species PMD Idle sheet (no form-specific art); renamed Idle-Anim.png to idle-anim.png; image bytes unchanged',
        ]);
        expect(entry.fallback, mapped.id).toEqual([
          `overworld:${mapped.baseSpeciesId}`,
          'placeholder:art',
        ]);
        expect(entry.file, mapped.id).toBe(base.file);
        expect(entry.url, mapped.id).toBe(base.url);
        expect(entry.author, mapped.id).toBe(base.author);
        expect(entry.spriteSheet, mapped.id).toEqual(base.spriteSheet);
      }
    }
    // Per-species credits are the mapped Discord-name credits, not raw mentions.
    expect(finals.filter((entry: any) => entry.author.includes('<@'))).toEqual(
      [],
    );
    expect(new Set(finals.map((entry: any) => entry.author)).size).toBeGreaterThan(
      50,
    );
    expect(overworldById.get('overworld:bulbasaur')).toMatchObject({
      author: 'CHUNSOFT',
      file: 'art/pmd/0001/idle-anim.png',
    });
    expect(overworldById.get('overworld:venusaur')).toMatchObject({
      author: 'CHUNSOFT',
      file: 'art/pmd/0003/idle-anim.png',
    });
  });

  it('documents exactly the 47 PMD species gaps plus gimmighoul-roaming without duplicates', () => {
    const expected = expectedFallbackIds();
    expect(expected).toHaveLength(48);
    expect(new Set(expected).size).toBe(48);
    expect(expected).toContain('overworld:trumbeak');
    expect(expected).toContain('overworld:gimmighoul-roaming');
    expect(
      expected.filter((id) => id !== 'overworld:gimmighoul-roaming'),
    ).toHaveLength(47);

    const gate = readJson(
      path.join(productionContentPath, 'design/m3-gate.json'),
    );
    expect(gate.assets.documentedFallbackIds).toEqual(expected);
    expect(
      overworldEntries
        .filter((entry: any) => entry.placeholder)
        .map((entry: any) => entry.id)
        .sort(),
    ).toEqual(expected);

    for (const id of expected) {
      expect(overworldById.get(id), id).toMatchObject({
        tier: 'T0',
        placeholder: true,
        authorship: 'placeholder',
        source: 'placeholder',
        author: 'pokemon_world project',
        license: 'CC0-1.0',
        format: 'svg',
        file: 'placeholders/placeholder-art.svg',
        fallback: ['placeholder:art'],
      });
    }
  });

  it('accounts for every follower overworld slot in the asset coverage report', () => {
    const result = runCli('coverage-assets', [
      '--content-dir',
      productionContentPath,
    ]);
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report.ok).toBe(true);
    expect(report.gaps.missingM2Required).toEqual([]);
    expect(report.gaps.fallbackProblems).toEqual([]);
    for (const id of formIds) {
      const slot = report.artSlots[`overworld:${id}`];
      expect(slot, `overworld:${id}`).toBeDefined();
      expect(['present', 'placeholder'], `overworld:${id}`).toContain(slot[1]);
    }
    for (const mapped of mappedEntries) {
      const formKey = mapped.id.slice('overworld:'.length);
      expect(report.artSlots[mapped.id], mapped.id).toEqual([
        report.forms[formKey].classification,
        mapped.kind === 'placeholder' ? 'placeholder' : 'present',
      ]);
    }
    expect(report.artSlots['overworld:trumbeak']).toEqual([
      'm2-required',
      'placeholder',
    ]);
    expect(report.artSlots['overworld:pidgey']).toEqual([
      'm2-required',
      'present',
    ]);
  });
});

describe('M3 follower corpus runtime and credits (#162)', () => {
  let outDir = '';
  let session: ContentSession;

  beforeAll(async () => {
    outDir = makeTempDir('m3-follower-corpus');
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

  it('resolves every final follower form sheet and vendors the file locally', async () => {
    const catalog = await loadWorldCatalog(session, {
      resolveAssetUrl: (file) => file,
    });
    const sprites = catalog.art?.overworldSprites ?? {};
    expect(Object.keys(sprites)).toHaveLength(1095);
    for (const mapped of mappedEntries) {
      const formKey = mapped.id.slice('overworld:'.length);
      if (mapped.kind === 'placeholder') {
        expect(sprites[formKey], mapped.id).toBeUndefined();
        continue;
      }
      const entry = overworldById.get(mapped.id);
      expect(sprites[formKey], mapped.id).toEqual({
        url: entry.file,
        ...entry.spriteSheet,
      });
      expect(
        existsSync(path.join(outDir, 'assets', entry.file)),
        mapped.id,
      ).toBe(true);
    }
    expect(sprites.pidgey).toMatchObject({
      url: 'art/pmd/0016/idle-anim.png',
      frameWidth: 24,
      frameHeight: 40,
      columns: 5,
      rows: 8,
    });
  });

  it('generates credits rows for every follower and documented fallback', () => {
    const credits = readFileSync(path.join(outDir, 'ASSETS.md'), 'utf8');
    expect(credits).toContain('- Total assets: 11180');
    expect(credits).toContain('- Final assets: 11129');
    const rows = new Map(
      credits
        .split('\n')
        .filter((line) => line.startsWith('| `'))
        .map((line) => [line.slice(3, line.indexOf('`', 3)), line] as const),
    );
    for (const mapped of mappedEntries) {
      const row = rows.get(mapped.id);
      expect(row, mapped.id).toBeDefined();
      if (mapped.kind === 'placeholder') {
        expect(row, mapped.id).toContain('| placeholder | placeholder |');
        continue;
      }
      expect(row, mapped.id).toContain('| final | human |');
      expect(row, mapped.id).toContain(`| ${entryAuthor(mapped.id)} |`);
      expect(row, mapped.id).toContain('placeholder:art');
      expect(row, mapped.id).toContain('| png |');
    }
    const trumbeak = rows.get('overworld:trumbeak');
    expect(trumbeak).toContain('| placeholder | placeholder |');
  });
});

function entryAuthor(id: string): string {
  return overworldById.get(id).author;
}
