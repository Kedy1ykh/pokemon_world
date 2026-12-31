import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DirectoryChunkSource } from '@pokeworld/adapters';
import {
  loadMenuCatalog,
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
const iconMapping = readJson(
  path.join(repoRoot, 'tools/art/m3-item-icon-mapping.json'),
);
const uiManifest = readJson(path.join(assetsDir, 'manifest/ui.json'));
const itemsDesign = readJson(
  path.join(productionContentPath, 'design/items.json'),
);
const itemsCrosswalk = readJson(
  path.join(productionContentPath, 'crosswalk/items.json'),
);
const itemIds: string[] = itemsDesign.records.map((item: any) => item.id);
const mappings: any[] = iconMapping.entries;
const iconEntries: any[] = uiManifest.entries.filter((entry: any) =>
  entry.id.startsWith('ui:item-icon-'),
);
const iconById = new Map(
  iconEntries.map((entry: any) => [entry.id, entry] as const),
);

function sha256(file: string): string {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

function pngSize(file: string): { width: number; height: number } {
  const bytes = readFileSync(file);
  expect(bytes.subarray(1, 4).toString('ascii'), file).toBe('PNG');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

describe('M3 item icon corpus (#162)', () => {
  it('authors 600 per-item icons alongside the retained M2 sheet', () => {
    expect(itemIds).toHaveLength(600);
    expect(mappings).toHaveLength(600);
    expect(iconEntries).toHaveLength(600);
    expect(new Set(iconEntries.map((entry: any) => entry.id)).size).toBe(600);
    expect(iconEntries.map((entry: any) => entry.id).sort()).toEqual(
      itemIds.map((id) => `ui:item-icon-${id}`).sort(),
    );
    expect(mappings.map((entry: any) => entry.id).sort()).toEqual(
      itemIds.map((id) => `ui:item-icon-${id}`).sort(),
    );
    for (const id of itemIds) {
      expect(uiManifest.requiredSlots, id).toContain(`ui:item-icon-${id}`);
    }
    // The checked-in M2 pin requires the legacy sheet; it stays final.
    expect(uiManifest.requiredSlots).toContain('ui:item-icons');
    const sheet = uiManifest.entries.find(
      (entry: any) => entry.id === 'ui:item-icons',
    );
    expect(sheet).toMatchObject({
      tier: 'T0',
      placeholder: false,
      authorship: 'ai-generated',
      file: 'art/t0/ui/item-icons.png',
    });
    expect(existsSync(path.join(assetsDir, 'files', 'art/t0/ui/item-icons.png'))).toBe(
      true,
    );
  });

  it('uses 298 PokeAPI T1 sprites, 23 reused T0 balls, and 279 original AI-generated T0 icons', () => {
    const kinds = {
      pokeapi: mappings.filter((entry: any) => entry.kind === 'pokeapi').length,
      ball: mappings.filter((entry: any) => entry.kind === 'ball').length,
      'ai-generated': mappings.filter(
        (entry: any) => entry.kind === 'ai-generated',
      ).length,
    };
    expect(kinds).toEqual({ pokeapi: 298, ball: 23, 'ai-generated': 279 });
    expect(
      iconEntries.filter((entry: any) => entry.authorship === 'ai-generated'),
    ).toHaveLength(302);
    expect(
      uiManifest.entries.filter((entry: any) => entry.tier === 'T3'),
    ).toHaveLength(0);

    for (const mapped of mappings) {
      const itemId = mapped.itemId;
      const entry = iconById.get(mapped.id);
      expect(entry, mapped.id).toBeDefined();
      expect(entry, mapped.id).toMatchObject({
        placeholder: false,
        format: 'png',
        fallback: ['ui:item-icons', 'placeholder:art'],
        file: mapped.file,
      });
      expect(entry.file, mapped.id).toMatch(/^art\//);
      expect(entry.file, mapped.id).not.toMatch(/^https?:/);
      const file = path.join(assetsDir, 'files', entry.file);
      expect(existsSync(file), mapped.id).toBe(true);
      expect(sha256(file), mapped.id).toBe(mapped.sha256);
      if (mapped.kind === 'pokeapi') {
        const identifier = itemsCrosswalk.records[itemId].pokeapi.identifier;
        expect(entry, mapped.id).toMatchObject({
          tier: 'T1',
          authorship: 'human',
          source: 'PokeAPI/sprites item sprite',
          license:
            'TPC-Copyright (images © The Pokémon Company; repository CC0-1.0)',
          file: `art/pokeapi/items/${identifier}.png`,
        });
        expect(entry.url, mapped.id).toBe(
          `https://raw.githubusercontent.com/PokeAPI/sprites/d7b009d97244ac1454f6ef44ed808ad5b9f8edab/sprites/items/${identifier}.png`,
        );
        expect(entry.modifications, mapped.id).toEqual([]);
      } else if (mapped.kind === 'ball') {
        expect(entry, mapped.id).toMatchObject({
          tier: 'T0',
          authorship: 'ai-generated',
          author: 'DeepSeek Harness (deepseek-flash)',
          license: 'CC0-1.0',
          source: 'AI-generated original T0 art for M1 Hearthplain (#85)',
          file: `art/t0/ui/ball-${itemId}.png`,
        });
        const ball = uiManifest.entries.find(
          (candidate: any) => candidate.id === `ui:ball-${itemId}`,
        );
        expect(ball, itemId).toBeDefined();
        expect(entry.file, mapped.id).toBe(ball.file);
        expect(pngSize(file), mapped.id).toEqual({ width: 32, height: 32 });
      } else {
        expect(entry, mapped.id).toMatchObject({
          tier: 'T0',
          authorship: 'ai-generated',
          author: 'DeepSeek Harness (deepseek-flash)',
          license: 'CC0-1.0',
          licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
          source: 'AI-generated original T0 art for M3-07 item icon corpus (#162)',
          url: 'https://github.com/Kedy1ykh/pokemon_world/issues/162',
          file: `art/t0/ui/item-icon-${itemId}.png`,
        });
        expect(entry.modifications, mapped.id).toEqual([
          'AI-generated original; no third-party art',
        ]);
        expect(pngSize(file), mapped.id).toEqual({ width: 64, height: 64 });
      }
    }

    const generated = mappings.filter(
      (entry: any) => entry.kind === 'ai-generated',
    );
    expect(new Set(generated.map((entry: any) => entry.sha256)).size).toBe(279);
  });

  it('accounts for all 600 icon slots in the asset coverage report', () => {
    const result = runCli('coverage-assets', [
      '--content-dir',
      productionContentPath,
    ]);
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report.ok).toBe(true);
    for (const id of itemIds) {
      expect(report.artSlots[`ui:item-icon-${id}`], id).toEqual([
        'm2-required',
        'present',
      ]);
    }
    expect(report.artSlots['ui:item-icons']).toEqual([
      'm2-required',
      'present',
    ]);
    expect(report.gaps.missingM2Required).toEqual([]);
    expect(report.gaps.fallbackProblems).toEqual([]);
  });
});

describe('M3 item icon runtime and credits (#162)', () => {
  let outDir = '';
  let session: ContentSession;

  beforeAll(async () => {
    outDir = makeTempDir('m3-item-icons');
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

  it('resolves per-item icon URLs through the menu catalog and vendors each file', async () => {
    const menu = await loadMenuCatalog(session, {
      resolveAssetUrl: (file) => file,
    });
    expect(Object.keys(menu.itemIconUrls)).toHaveLength(600);
    for (const mapped of mappings) {
      const entry = iconById.get(mapped.id);
      expect(menu.itemIconUrls[mapped.itemId], mapped.id).toBe(entry.file);
      expect(
        existsSync(path.join(outDir, 'assets', entry.file)),
        mapped.id,
      ).toBe(true);
    }
    // The legacy sheet and cells remain as the compatibility fallback.
    expect(menu.itemIconUrl).toBe('art/t0/ui/item-icons.png');
    expect(menu.itemIconCells.potion).toBe(0);
    expect(menu.items['potion']).toMatchObject({ id: 'potion' });
  });

  it('generates credits rows that disclose the AI-generated icons', () => {
    const credits = readFileSync(path.join(outDir, 'ASSETS.md'), 'utf8');
    expect(credits).toContain('- Total assets: 11136');
    expect(credits).toContain('- Final assets: 11085');
    const rows = new Map(
      credits
        .split('\n')
        .filter((line) => line.startsWith('| `'))
        .map((line) => [line.slice(3, line.indexOf('`', 3)), line] as const),
    );
    for (const mapped of mappings) {
      const row = rows.get(mapped.id);
      expect(row, mapped.id).toBeDefined();
      expect(row, mapped.id).toContain('| final |');
      expect(row, mapped.id).toContain('| png |');
      expect(row, mapped.id).toContain('ui:item-icons');
      if (mapped.kind === 'ai-generated' || mapped.kind === 'ball') {
        expect(row, mapped.id).toContain('| ai-generated |');
      } else {
        expect(row, mapped.id).toContain('| human |');
      }
    }
  });
});
