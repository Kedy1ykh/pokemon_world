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
  cleanupTempDirs,
  makeTempDir,
  productionContentPath,
  readJson,
  repoRoot,
  runCli,
} from './support/content-fixtures';

const assetsDir = path.join(productionContentPath, '..', 'assets');

/** The 13 M3 zone environment sets (every zone except Hearthplain and Seam). */
const ZONES = [
  'canopy',
  'cinder-caldera',
  'cinderworks',
  'deepreach',
  'frostveil',
  'glimmerwood',
  'harborline',
  'mirewood',
  'skyreach',
  'spireward',
  'sunscar',
  'tideglass',
  'wayfarer',
] as const;

const ZONE_NAMES: Readonly<Record<(typeof ZONES)[number], string>> = {
  canopy: 'Canopy Reach',
  'cinder-caldera': 'Cinder Caldera',
  cinderworks: 'Cinderworks',
  deepreach: 'Deepreach',
  frostveil: 'Frostveil Highlands',
  glimmerwood: 'Glimmerwood',
  harborline: 'Harborline',
  mirewood: 'Mirewood Basin',
  skyreach: 'Skyreach Spires',
  spireward: 'Spireward Range',
  sunscar: 'Sunscar Badlands',
  tideglass: 'Tideglass Archipelago',
  wayfarer: 'Wayfarer Ruins',
};

interface SheetSpec {
  readonly kind: 'tileset' | 'props' | 'buildings';
  readonly width: number;
  readonly height: number;
  readonly frameWidth: number;
  readonly frameHeight: number;
  readonly columns: number;
  readonly rows: number;
}

const SHEETS: readonly SheetSpec[] = [
  {
    kind: 'tileset',
    width: 256,
    height: 256,
    frameWidth: 32,
    frameHeight: 32,
    columns: 8,
    rows: 8,
  },
  {
    kind: 'props',
    width: 256,
    height: 128,
    frameWidth: 32,
    frameHeight: 32,
    columns: 8,
    rows: 4,
  },
  {
    kind: 'buildings',
    width: 512,
    height: 256,
    frameWidth: 256,
    frameHeight: 128,
    columns: 2,
    rows: 2,
  },
];

const ZONE_ASSET_IDS = ZONES.flatMap((zone) =>
  SHEETS.map((sheet) => `env:${zone}-${sheet.kind}`),
).sort();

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

function envManifest(): any {
  return readJson(path.join(assetsDir, 'manifest/env.json'));
}

function zoneEntries(): any[] {
  const env = envManifest();
  return env.entries
    .filter((entry: any) =>
      ZONES.some((zone) => entry.id.startsWith(`env:${zone}-`)),
    )
    .sort((left: any, right: any) => left.id.localeCompare(right.id));
}

describe('M3 zone environment art (#159)', () => {
  it('ships all 13 zone sets as final T0 AI-disclosed local sheets with provenance and fallbacks', () => {
    const env = envManifest();
    const entries = zoneEntries();
    expect(entries.map((entry) => entry.id)).toEqual(ZONE_ASSET_IDS);
    expect(env.requiredSlots).toEqual(expect.arrayContaining(ZONE_ASSET_IDS));
    expect(
      env.entries.filter((entry: any) => entry.tier === 'T3'),
    ).toHaveLength(0);

    const fallbackBase: Readonly<Record<SheetSpec['kind'], string>> = {
      tileset: 'env:hearthplain-tileset',
      props: 'env:hearthplain-props',
      buildings: 'env:hearthplain-buildings',
    };
    for (const zone of ZONES) {
      for (const sheet of SHEETS) {
        const id = `env:${zone}-${sheet.kind}`;
        const entry = entries.find((candidate) => candidate.id === id);
        expect(entry, id).toBeDefined();
        expect(entry, id).toMatchObject({
          tier: 'T0',
          placeholder: false,
          authorship: 'ai-generated',
          author: 'DeepSeek Harness (deepseek-flash)',
          license: 'CC0-1.0',
          format: 'png',
          licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
          file: `art/t0/env/${zone}-${sheet.kind}.png`,
          fallback: [fallbackBase[sheet.kind], 'placeholder:art'],
          spriteSheet: {
            frameWidth: sheet.frameWidth,
            frameHeight: sheet.frameHeight,
            columns: sheet.columns,
            rows: sheet.rows,
          },
        });
        expect(entry.url, id).toBe(
          'https://github.com/Kedy1ykh/pokemon_world/issues/159',
        );
        expect(entry.source, id).toContain('AI-generated original T0');
        expect(entry.source, id).toContain(ZONE_NAMES[zone]);
        expect(entry.modifications.length, id).toBeGreaterThan(0);
        expect(entry.fallbackColor, id).toMatch(/^#[0-9a-f]{6}$/);
        expect(entry.file, id).not.toMatch(/^https?:/);
        const size = pngSize(path.join(assetsDir, 'files', entry.file));
        expect(size, id).toEqual({
          png: true,
          width: sheet.width,
          height: sheet.height,
        });
      }
    }
    const hashes = entries.map((entry) =>
      createHash('sha256')
        .update(readFileSync(path.join(assetsDir, 'files', entry.file)))
        .digest('hex'),
    );
    expect(new Set(hashes).size, 'every zone sheet is distinct').toBe(
      ZONE_ASSET_IDS.length,
    );
  });

  it('accounts for every zone environment slot as present in the asset coverage report', () => {
    const result = runCli('coverage-assets', [
      '--content-dir',
      productionContentPath,
    ]);
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report.ok).toBe(true);
    for (const id of ZONE_ASSET_IDS) {
      expect(report.artSlots[id], id).toEqual(['m2-required', 'present']);
    }
    expect(report.gaps.missingM2Required).toEqual([]);
    expect(report.gaps.fallbackProblems).toEqual([]);
    expect(
      report.gaps.placeholders.filter((id: string) =>
        ZONE_ASSET_IDS.includes(id),
      ),
    ).toEqual([]);
  });

  it('covers every accepted zone, sub-area, and service site from the continent layout', () => {
    const layout = readJson(
      path.join(repoRoot, 'research/10-continent-layout.json'),
    );
    const entries = new Set(
      envManifest().entries.map((entry: any) => entry.id),
    );
    expect(layout.zones.map((zone: any) => zone.id).sort()).toEqual(
      [...ZONES, 'hearthplain'].sort(),
    );
    let subAreas = 0;
    for (const zone of layout.zones) {
      for (const sheet of SHEETS) {
        expect(
          entries.has(`env:${zone.id}-${sheet.kind}`),
          `${zone.id} ${sheet.kind}`,
        ).toBe(true);
      }
      subAreas += zone.sub_areas.length;
    }
    expect(subAreas).toBe(57);
    const serviceSites = [
      ...layout.settlements,
      ...layout.labs,
      ...layout.instanced_interiors,
    ];
    expect(serviceSites.length).toBeGreaterThan(0);
    for (const site of serviceSites) {
      expect(
        entries.has(`env:${site.zone}-tileset`),
        `${site.name ?? site.zone} tileset`,
      ).toBe(true);
      expect(
        entries.has(`env:${site.zone}-buildings`),
        `${site.name ?? site.zone} buildings`,
      ).toBe(true);
    }
  });
});

describe('M3 zone environment art runtime wiring (#159)', () => {
  let outDir = '';
  let session: ContentSession;

  beforeAll(async () => {
    outDir = makeTempDir('m3-zone-env');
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

  it('wires every zone set through the world catalog and copies the files locally', async () => {
    const zones = await session.listZones();
    expect(
      zones
        .map((zone) => zone.id)
        .filter((zoneId) => zoneId !== 'hearthplain' && zoneId !== 'seam')
        .sort(),
    ).toEqual([...ZONES].sort());

    const catalog = await loadWorldCatalog(session, {
      resolveAssetUrl: (file) => file,
    });
    const byId = new Map(
      envManifest().entries.map((entry: any) => [entry.id, entry] as const),
    );
    for (const id of ZONE_ASSET_IDS) {
      const entry = byId.get(id) as any;
      expect(catalog.art?.environmentUrls[id], id).toBe(entry.file);
      expect(catalog.art?.environmentSheets[id], id).toEqual(entry.spriteSheet);
      expect(
        existsSync(path.join(outDir, 'assets', entry.file)),
        `${id} ${entry.file}`,
      ).toBe(true);
    }
  });

  it('generates credits rows for every zone sheet and resolves the generated credits', async () => {
    const credits = readFileSync(path.join(outDir, 'ASSETS.md'), 'utf8');
    expect(credits).toContain('- Total assets: 11180');
    expect(credits).toContain('- Final assets: 11129');
    expect(credits).toContain('`env:glimmerwood-tileset`');
    for (const id of ZONE_ASSET_IDS) {
      const row = credits
        .split('\n')
        .find((line) => line.startsWith(`| \`${id}\` |`));
      expect(row, id).toBeDefined();
      expect(row, id).toContain('| final | ai-generated |');
      expect(row, id).toContain('| png |');
    }
    // The generated files are local: no runtime asset entry points at a URL.
    for (const id of ZONE_ASSET_IDS) {
      const entry = (envManifest().entries as any[]).find(
        (candidate) => candidate.id === id,
      );
      expect(entry.file, id).not.toMatch(/^https?:/);
      expect(entry.url, id).toMatch(/^https:\/\//);
    }
  });
});
