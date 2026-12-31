import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DirectoryChunkSource } from '@pokeworld/adapters';
import {
  BATTLE_BACKDROP_ASSET_IDS,
  UI_SCREEN_ART_KEYS,
  backdropArchetypeForHabitat,
  backdropArchetypeForZone,
  loadBattleCatalog,
  loadMenuCatalog,
  openContent,
  type ContentSession,
} from '@pokeworld/application';
import {
  BATTLE_BACKDROP_ARCHETYPES,
  type BattleBackdropArchetype,
} from '@pokeworld/core';
import {
  cleanupTempDirs,
  makeTempDir,
  productionContentPath,
  readJson,
  runCli,
} from './support/content-fixtures';

const assetsDir = path.join(productionContentPath, '..', 'assets');
const BACKDROP_IDS = Object.values(BATTLE_BACKDROP_ASSET_IDS).sort();
const SCREEN_IDS = UI_SCREEN_ART_KEYS.map((key) => `ui:screen-${key}`).sort();

function pngSize(file: string): { width: number; height: number; png: boolean } {
  const bytes = readFileSync(file);
  return {
    png:
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47,
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
  };
}

describe('M2 art pack manifest (#125)', () => {
  it('ships all eight #29 backdrops as final T0 AI-disclosed local assets', () => {
    const env = readJson(path.join(assetsDir, 'manifest/env.json'));
    const backdrops = env.entries.filter((entry: any) =>
      entry.id.startsWith('env:backdrop-'),
    );
    expect(backdrops).toHaveLength(8);
    expect(backdrops.map((entry: any) => entry.id).sort()).toEqual(BACKDROP_IDS);
    expect(env.requiredSlots).toEqual(
      expect.arrayContaining(BACKDROP_IDS),
    );
    for (const entry of backdrops) {
      expect(entry, entry.id).toMatchObject({
        tier: 'T0',
        placeholder: false,
        authorship: 'ai-generated',
        author: 'DeepSeek Harness (deepseek-flash)',
        license: 'CC0-1.0',
        format: 'png',
        licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
      });
      expect(entry.url, entry.id).toMatch(
        /^https:\/\/github\.com\/Kedy1ykh\/pokemon_world\/issues\/(85|125)$/,
      );
      expect(entry.source, entry.id).toMatch(/AI-generated original T0/);
      expect(entry.modifications.length, entry.id).toBeGreaterThan(0);
      expect(entry.file, entry.id).toMatch(/^art\/t0\/env\/backdrop-[a-z]+\.png$/);
      expect(entry.fallback, entry.id).toContain('placeholder:art');
      expect(entry.fallbackColor, entry.id).toMatch(/^#[0-9a-f]{6}$/);
      if (entry.id !== 'env:backdrop-battle') {
        expect(entry.fallback[0], entry.id).toBe('env:backdrop-battle');
      }
      const size = pngSize(path.join(assetsDir, 'files', entry.file));
      expect(size, entry.id).toEqual({ png: true, width: 960, height: 540 });
    }
  });

  it('ships all 27 screen-art entries as final T0 AI-disclosed local assets', () => {
    const ui = readJson(path.join(assetsDir, 'manifest/ui.json'));
    const screens = ui.entries.filter((entry: any) =>
      entry.id.startsWith('ui:screen-'),
    );
    expect(screens).toHaveLength(27);
    expect(screens.map((entry: any) => entry.id).sort()).toEqual(SCREEN_IDS);
    expect(ui.requiredSlots).toEqual(expect.arrayContaining(SCREEN_IDS));
    for (const entry of screens) {
      expect(entry, entry.id).toMatchObject({
        tier: 'T0',
        placeholder: false,
        authorship: 'ai-generated',
        author: 'DeepSeek Harness (deepseek-flash)',
        license: 'CC0-1.0',
        format: 'png',
      });
      expect(entry.url, entry.id).toBe(
        'https://github.com/Kedy1ykh/pokemon_world/issues/125',
      );
      expect(entry.source, entry.id).toMatch(/AI-generated original T0 screen art/);
      expect(entry.file, entry.id).toMatch(
        /^art\/t0\/ui\/screen-[a-z-]+\.png$/,
      );
      expect(entry.fallback, entry.id).toEqual(['ui:panel', 'placeholder:art']);
      const size = pngSize(path.join(assetsDir, 'files', entry.file));
      expect(size, entry.id).toEqual({ png: true, width: 640, height: 360 });
    }
    const hashes = screens.map((entry: any) =>
      createHash('sha256')
        .update(readFileSync(path.join(assetsDir, 'files', entry.file)))
        .digest('hex'),
    );
    expect(new Set(hashes).size, 'every screen art file is distinct').toBe(27);
  });
});

describe('M2 art pack runtime wiring (#125)', () => {
  let outDir = '';
  let session: ContentSession;

  beforeAll(async () => {
    outDir = makeTempDir('m2-art');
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

  it('resolves all eight backdrop URLs and every authored habitat and zone stage', async () => {
    const catalog = await loadBattleCatalog(session, {
      resolveAssetUrl: (file) => file,
    });
    expect(catalog.backdrops).toBeDefined();
    const backdrops = catalog.backdrops as Readonly<
      Record<BattleBackdropArchetype, string | null>
    >;
    expect(Object.keys(backdrops).sort()).toEqual(
      [...BATTLE_BACKDROP_ARCHETYPES].sort(),
    );
    for (const archetype of BATTLE_BACKDROP_ARCHETYPES) {
      expect(backdrops[archetype], archetype).toMatch(
        /^art\/t0\/env\/backdrop-[a-z]+\.png$/,
      );
    }
    expect(new Set(Object.values(backdrops)).size).toBe(8);
    expect(catalog.backdropUrl).toBe(backdrops.grassland);

    const habitats = await session.listHabitats();
    for (const habitat of habitats) {
      expect(habitat.battleBackdrop, habitat.id).toBeDefined();
      expect(backdropArchetypeForHabitat(habitat)).toBe(habitat.battleBackdrop);
    }
    expect(new Set(habitats.map((habitat) => habitat.battleBackdrop))).toEqual(
      new Set(BATTLE_BACKDROP_ARCHETYPES),
    );
    const zones = await session.listZones();
    for (const zone of zones) {
      expect(zone.battleBackdrop, zone.id).toBeDefined();
      expect(backdropArchetypeForZone(zone)).toBe(zone.battleBackdrop);
    }
    expect(new Set(zones.map((zone) => zone.battleBackdrop))).toEqual(
      new Set(BATTLE_BACKDROP_ARCHETYPES),
    );
    await expect(session.getZone('hearthplain')).resolves.toMatchObject({
      battleBackdrop: 'grassland',
    });
    await expect(session.getHabitat('forest')).resolves.toMatchObject({
      battleBackdrop: 'forest',
    });
  });

  it('resolves all 27 screen-art URLs and vendors the generated files and credits', async () => {
    const menu = await loadMenuCatalog(session, {
      resolveAssetUrl: (file) => file,
    });
    expect(menu.screenArt).toBeDefined();
    expect(Object.keys(menu.screenArt!).sort()).toEqual(
      [...UI_SCREEN_ART_KEYS].sort(),
    );
    for (const key of UI_SCREEN_ART_KEYS) {
      expect(menu.screenArt![key], key).toMatch(
        /^art\/t0\/ui\/screen-[a-z-]+\.png$/,
      );
    }
    expect(
      existsSync(path.join(outDir, 'assets/art/t0/env/backdrop-forest.png')),
    ).toBe(true);
    expect(
      existsSync(path.join(outDir, 'assets/art/t0/ui/screen-party.png')),
    ).toBe(true);

    const credits = readFileSync(path.join(outDir, 'ASSETS.md'), 'utf8');
    expect(credits).toContain('- Total assets: 11136');
    expect(credits).toContain('`env:backdrop-forest`');
    expect(credits).toContain('`ui:screen-party`');
    for (const id of [...BACKDROP_IDS, ...SCREEN_IDS]) {
      expect(credits, id).toContain(`\`${id}\``);
    }
    const row = credits
      .split('\n')
      .find((line) => line.startsWith('| `ui:screen-party` |'));
    expect(row).toContain('| final | ai-generated |');
  });
});
