import { spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { DirectoryChunkSource } from '@pokeworld/adapters';
import { openContent } from '@pokeworld/application';
import type { ContentManifest } from '@pokeworld/core';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cliPath = path.join(repoRoot, 'packages/content-pipeline/src/cli.ts');
const productionContent = path.join(repoRoot, 'content/pokemon');
const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function makeTempDir(): string {
  const parent = path.join(repoRoot, '.generated', 'tests');
  mkdirSync(parent, { recursive: true });
  const dir = mkdtempSync(path.join(parent, 'encounters-'));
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

function writeJson(filePath: string, value: unknown): void {
  mkdirSync(path.dirname(filePath), { recursive: true });
  writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function editJson(filePath: string, edit: (value: any) => void): void {
  const value = readJson(filePath);
  edit(value);
  writeJson(filePath, value);
}

function snapshotTree(root: string, relative = ''): Record<string, string> {
  const files: Record<string, string> = {};
  for (const name of readdirSync(path.join(root, relative)).sort()) {
    const childRelative = relative ? path.join(relative, name) : name;
    const absolute = path.join(root, childRelative);
    if (statSync(absolute).isDirectory()) {
      Object.assign(files, snapshotTree(root, childRelative));
    } else {
      files[childRelative] = readFileSync(absolute, 'utf8');
    }
  }
  return files;
}

function copyProductionContent(): string {
  const dir = makeTempDir();
  cpSync(productionContent, dir, { recursive: true });
  return dir;
}

function validateContent(contentDir: string) {
  const result = runCli('validate', ['--content-dir', contentDir]);
  return { status: result.status, report: JSON.parse(result.stdout) };
}

function expectIssue(report: any, code: string, locationPrefix?: string): void {
  const match = report.issues.find(
    (issue: any) =>
      issue.code === code &&
      (locationPrefix === undefined || issue.location.startsWith(locationPrefix)),
  );
  expect(
    match,
    `expected issue ${code}${locationPrefix ? ` at ${locationPrefix}` : ''}; got ${JSON.stringify(report.issues)}`,
  ).toBeDefined();
}

function zoneFile(contentDir: string, zoneId: string): string {
  return path.join(contentDir, 'design/encounters', `${zoneId}.json`);
}

function speciesEntryIds(contentDir: string): Set<string> {
  const records = readJson(
    path.join(contentDir, 'design/encounters/wild-entries.json'),
  ).records as { id: string; kind: string }[];
  return new Set(
    records.filter((record) => record.kind === 'species').map((record) => record.id),
  );
}

function appearanceIndex(contentDir: string, zoneId: string, appearanceId: string): number {
  const data = readJson(zoneFile(contentDir, zoneId));
  const index = data.appearances.findIndex(
    (appearance: any) => appearance.id === appearanceId,
  );
  expect(index).toBeGreaterThanOrEqual(0);
  return index;
}

function editAppearance(
  contentDir: string,
  zoneId: string,
  appearanceId: string,
  edit: (appearance: any) => void,
): string {
  const index = appearanceIndex(contentDir, zoneId, appearanceId);
  editJson(zoneFile(contentDir, zoneId), (value) => {
    edit(value.appearances[index]);
  });
  return `design/encounters/${zoneId}.json.appearances[${index}]`;
}

function buildContent(contentDir: string, outDir: string): any {
  const built = runCli('build-content', ['--content-dir', contentDir, '--out', outDir]);
  expect(built.status, built.stderr).toBe(0);
  return JSON.parse(built.stdout);
}

describe('encounter and Glasshouse content', () => {
  it('validates the 15 zones, 487 wild entries, 833 appearances, and 8 Glasshouse exhibits', () => {
    const result = runCli('validate', ['--content-dir', productionContent]);
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report).toMatchObject({
      ok: true,
      scope: 'production',
      issues: [],
      counts: {
        habitats: 27,
        zones: 15,
        wildEntries: 487,
        zoneAppearances: 833,
        glasshouseExhibits: 8,
      },
    });
  });

  it('loads zones, habitats, wild entries, appearances, and exhibits by logical id', async () => {
    const outDir = makeTempDir();
    const report = buildContent(productionContent, outDir);
    const manifest = readJson<ContentManifest>(path.join(outDir, 'manifest.json'));
    expect(manifest.contentVersion).toBe(report.contentVersion);
    expect(manifest.families.map((family) => family.id)).toEqual(
      expect.arrayContaining([
        'zones',
        'habitats',
        'wild-entries',
        'zone-appearances',
        'glasshouse-exhibits',
      ]),
    );

    const session = await openContent(
      manifest,
      new DirectoryChunkSource(path.join(outDir, 'chunks')),
    );
    expect(await session.listZones()).toHaveLength(15);
    await expect(session.getZone('hearthplain')).resolves.toMatchObject({
      id: 'hearthplain',
      name: 'Hearthplain',
      levelBand: { min: 5, max: 10 },
      weatherCycle: { dawn: 'clear', day: 'clear', dusk: 'rain', night: 'mist' },
      firstHourBelt: true,
    });
    await expect(session.getZone('glimmerwood')).resolves.toMatchObject({
      firstHourBelt: true,
    });
    await expect(session.getZone('mirewood')).resolves.toMatchObject({
      name: 'Mirewood Basin',
      firstHourBelt: true,
    });
    await expect(session.getZone('seam')).resolves.toMatchObject({
      name: 'The Seam',
      levelBand: { min: 60, max: 70 },
      firstHourBelt: false,
    });
    await expect(session.getZone('harborline')).resolves.toMatchObject({
      firstHourBelt: false,
    });
    expect((await session.listZones()).filter((zone) => zone.firstHourBelt)).toHaveLength(3);

    const habitats = await session.listHabitats();
    expect(habitats).toHaveLength(27);
    expect(habitats.filter((habitat) => habitat.natural)).toHaveLength(25);
    await expect(session.getHabitat('forest')).resolves.toEqual({
      id: 'forest',
      natural: true,
    });
    for (const special of ['ultra_space_wormhole_alien_world', 'time_space_anomalies']) {
      await expect(session.getHabitat(special)).resolves.toMatchObject({
        natural: false,
      });
    }
    await expect(session.getZone('seam')).resolves.toMatchObject({
      habitats: expect.arrayContaining(['distortion_reverse_world']),
    });

    expect(await session.listWildEntries()).toHaveLength(487);
    await expect(session.getWildEntry('sp-0001')).resolves.toEqual({
      id: 'sp-0001',
      kind: 'species',
      speciesId: 'bulbasaur',
      formKey: 'bulbasaur',
    });
    await expect(session.getWildEntry('rf-0052-alolan')).resolves.toMatchObject({
      kind: 'regional-form',
      speciesId: 'meowth',
      formKey: 'meowth-alola',
    });
    await expect(
      session.getWildEntry('pf-0901-bloodmoon'),
    ).resolves.toMatchObject({
      kind: 'persistent-form',
      speciesId: 'ursaluna',
      formKey: 'ursaluna-bloodmoon',
    });

    expect(await session.listZoneAppearances()).toHaveLength(833);
    await expect(
      session.getZoneAppearance('sp-0001-canopy-reach-primary'),
    ).resolves.toEqual({
      id: 'sp-0001-canopy-reach-primary',
      entryId: 'sp-0001',
      zoneId: 'canopy',
      habitatId: 'jungle_rainforest_bamboo',
      rarity: 'uncommon',
      level: 26,
      tierWeight: 30,
      spawnWeight: 1.1538,
      activeSpawnRange: { min: 2, max: 4 },
      placement: 'primary',
      respawnRule: 'sub-area-leave-or-rest',
    });
    await expect(
      session.getZoneAppearance('sp-0744-spireward-range-primary'),
    ).resolves.toMatchObject({
      entryId: 'sp-0744',
      zoneId: 'spireward',
      habitatId: 'mountain_highlands_canyon_badlands',
      timeGate: 'dusk',
      abilityGuarantee: 'own-tempo',
      placement: 'primary',
    });
    await expect(
      session.getZoneAppearance('pf-0901-bloodmoon-mirewood-basin-primary'),
    ).resolves.toMatchObject({
      zoneId: 'mirewood',
      habitatId: 'marsh_swamp',
      level: 40,
      rarity: 'very_rare',
      timeGate: 'night',
    });

    expect(await session.listGlasshouseExhibits()).toHaveLength(8);
    await expect(session.getGlasshouseExhibit('rhyhorn')).resolves.toEqual({
      id: 'rhyhorn',
      speciesId: 'rhyhorn',
      biome: 'savanna',
      level: 22,
    });
    await expect(session.getGlasshouseExhibit('dondozo')).resolves.toMatchObject({
      biome: 'coastal',
      level: 16,
    });
    await expect(session.getGlasshouseExhibit('aerodactyl')).resolves.toMatchObject({
      biome: 'canyon',
      level: 53,
    });
    await expect(session.getGlasshouseExhibit('cryogonal')).resolves.toMatchObject({
      biome: 'polar',
      level: 32,
    });

    await expect(session.getZone('missing-zone')).rejects.toMatchObject({
      code: 'CONTENT-UNKNOWN-RECORD',
    });
    await expect(session.getZoneAppearance('missing-appearance')).rejects.toMatchObject({
      code: 'CONTENT-UNKNOWN-RECORD',
    });
    await expect(session.getGlasshouseExhibit('missing-exhibit')).rejects.toMatchObject({
      code: 'CONTENT-UNKNOWN-RECORD',
    });
  });

  it('builds byte-identical encounter content on repeat', () => {
    const firstOut = makeTempDir();
    const secondOut = makeTempDir();
    const first = buildContent(productionContent, firstOut);
    const second = buildContent(productionContent, secondOut);
    expect(second.contentVersion).toBe(first.contentVersion);
    expect(snapshotTree(secondOut)).toEqual(snapshotTree(firstOut));
  });
});

describe('encounter validation negatives', () => {
  it('rejects a zone quota failure', () => {
    const contentDir = copyProductionContent();
    const seamPath = zoneFile(contentDir, 'seam');
    editJson(seamPath, (value) => {
      const index = value.appearances.findIndex(
        (appearance: any) =>
          appearance.placement === 'primary' && appearance.entryId.startsWith('sp-'),
      );
      expect(index).toBeGreaterThanOrEqual(0);
      value.appearances.splice(index, 1);
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'ENCOUNTER-QUOTA', 'design/encounters/seam.json.records[0]');
  });

  it('rejects a habitat that its zone does not use', () => {
    const contentDir = copyProductionContent();
    const base = editAppearance(
      contentDir,
      'hearthplain',
      'sp-0016-hearthplain-primary',
      (appearance) => {
        appearance.habitatId = 'ocean_open_sea';
      },
    );
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'ENCOUNTER-HABITAT', `${base}.habitatId`);
  });

  it('rejects a natural habitat that no primary wild appearance uses', () => {
    const contentDir = copyProductionContent();
    const speciesIds = speciesEntryIds(contentDir);
    for (const name of readdirSync(path.join(contentDir, 'design/encounters')).sort()) {
      if (!name.endsWith('.json')) continue;
      if (
        ['glasshouse.json', 'habitats.json', 'wild-entries.json'].includes(
          name,
        )
      ) {
        continue;
      }
      const filePath = path.join(contentDir, 'design/encounters', name);
      const data = readJson(filePath);
      let changed = false;
      for (const appearance of data.appearances) {
        if (
          appearance.placement === 'primary' &&
          appearance.habitatId === 'dream_psychic_otherworld'
        ) {
          const zoneHabitats: string[] = data.records[0].habitats;
          appearance.habitatId =
            zoneHabitats.find((habitat) => habitat !== 'dream_psychic_otherworld') ??
            'ruins_ancient_sites';
          changed = true;
        }
      }
      if (changed) writeJson(filePath, data);
    }
    expect(speciesIds.size).toBe(453);
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'ENCOUNTER-HABITAT-UNUSED', 'design/encounters/habitats.json.records');
  });

  it('rejects a habitat table with the wrong natural flag', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/encounters/habitats.json'), (value) => {
      const forest = value.records.find((record: any) => record.id === 'forest');
      expect(forest).toBeDefined();
      forest.natural = false;
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'ENCOUNTER-HABITAT-KIND', 'design/encounters/habitats.json.records');
  });

  it('rejects a zone that loses a rarity tier', () => {
    const contentDir = copyProductionContent();
    const speciesIds = speciesEntryIds(contentDir);
    const filePath = zoneFile(contentDir, 'frostveil');
    editJson(filePath, (value) => {
      const index = value.appearances.findIndex(
        (appearance: any) =>
          appearance.placement === 'primary' &&
          speciesIds.has(appearance.entryId) &&
          appearance.rarity === 'very_rare',
      );
      expect(index).toBeGreaterThanOrEqual(0);
      value.appearances[index].rarity = 'common';
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'ENCOUNTER-RARITY', 'design/encounters/frostveil.json.records[0]');
  });

  it('rejects a level outside the zone band', () => {
    const contentDir = copyProductionContent();
    const base = editAppearance(
      contentDir,
      'hearthplain',
      'sp-0016-hearthplain-primary',
      (appearance) => {
        appearance.level = 99;
      },
    );
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'ENCOUNTER-LEVEL', `${base}.level`);
  });

  it('rejects a time gate in a fixed-condition zone', () => {
    const contentDir = copyProductionContent();
    const filePath = zoneFile(contentDir, 'deepreach');
    const data = readJson(filePath);
    const index = data.appearances.findIndex(
      (appearance: any) => appearance.placement === 'primary',
    );
    expect(index).toBeGreaterThanOrEqual(0);
    editJson(filePath, (value) => {
      value.appearances[index].timeGate = 'day';
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(
      report,
      'ENCOUNTER-CONDITION',
      `design/encounters/deepreach.json.appearances[${index}].timeGate`,
    );
  });

  it('rejects a spawn weight that breaks the tier share', () => {
    const contentDir = copyProductionContent();
    const base = editAppearance(
      contentDir,
      'hearthplain',
      'sp-0016-hearthplain-primary',
      (appearance) => {
        appearance.spawnWeight = 99;
      },
    );
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'ENCOUNTER-WEIGHT', `${base}.spawnWeight`);
  });

  it('rejects a secondary appearance that changes its primary habitat', () => {
    const contentDir = copyProductionContent();
    const base = editAppearance(
      contentDir,
      'frostveil',
      'sp-0007-frostveil-highlands-secondary',
      (appearance) => {
        appearance.habitatId = 'forest';
      },
    );
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'ENCOUNTER-PLACEMENT', `${base}.habitatId`);
  });

  it('rejects a secondary appearance in a lower level band', () => {
    const contentDir = copyProductionContent();
    const base = editAppearance(
      contentDir,
      'glimmerwood',
      'sp-0270-glimmerwood-secondary',
      (appearance) => {
        appearance.zoneId = 'hearthplain';
      },
    );
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'ENCOUNTER-PLACEMENT', `${base}.zoneId`);
  });

  it('rejects a Glasshouse exhibit with the wrong fixed level', () => {
    const contentDir = copyProductionContent();
    const filePath = path.join(contentDir, 'design/encounters/glasshouse.json');
    const index = readJson(filePath).records.findIndex(
      (record: any) => record.id === 'rhyhorn',
    );
    expect(index).toBeGreaterThanOrEqual(0);
    editJson(filePath, (value) => {
      value.records[index].level = 99;
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(
      report,
      'ENCOUNTER-EXHIBIT',
      `design/encounters/glasshouse.json.records[${index}].level`,
    );
  });

  it('rejects the Glasshouse as a wild zone', () => {
    const contentDir = copyProductionContent();
    const zone = {
      id: 'glasshouse',
      name: 'Glasshouse',
      levelBand: { min: 1, max: 100 },
      weatherCycle: { dawn: 'clear', day: 'clear', dusk: 'clear', night: 'clear' },
      habitats: ['forest'],
      signatureHabitats: [],
      firstHourBelt: false,
    };
    writeJson(path.join(contentDir, 'design/encounters/glasshouse-zone.json'), {
      schemaVersion: 1,
      family: 'zones',
      records: [zone],
      appearances: [],
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'ENCOUNTER-EXHIBIT', 'design/encounters');
  });

  it('rejects a unique Legendary as a wild entry', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(contentDir, 'design/encounters/wild-entries.json'),
      (value) => {
        const entry = value.records.find((record: any) => record.id === 'sp-0001');
        expect(entry).toBeDefined();
        entry.speciesId = 'mewtwo';
        entry.formKey = 'mewtwo';
      },
    );
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'ENCOUNTER-WILD-ENTRY-UNIQUE', 'design/encounters/wild-entries.json');
  });

  it('rejects a missing research appearance crosswalk row', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(contentDir, 'crosswalk/zone-appearances.json'),
      (value) => {
        const index = value.records.findIndex(
          (record: any) => record.appearanceId === 'sp-0001-canopy-reach-primary',
        );
        expect(index).toBeGreaterThanOrEqual(0);
        value.records.splice(index, 1);
      },
    );
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(
      report,
      'ENCOUNTER-COUNT-APPEARANCE-CROSSWALK',
      'crosswalk/zone-appearances.json.records',
    );
    expectIssue(
      report,
      'ENCOUNTER-APPEARANCE-CROSSWALK',
      'crosswalk/zone-appearances.json.records',
    );
  });

  it('rejects a changed first-hour belt marker', () => {
    const contentDir = copyProductionContent();
    editJson(zoneFile(contentDir, 'hearthplain'), (value) => {
      value.records[0].firstHourBelt = false;
    });
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(
      report,
      'ENCOUNTER-ZONE-FIRST-HOUR-BELT',
      'design/encounters/hearthplain.json.records[0].firstHourBelt',
    );
  });

  it('rejects a Bloodmoon appearance without its fixed apex level', () => {
    const contentDir = copyProductionContent();
    const base = editAppearance(
      contentDir,
      'mirewood',
      'pf-0901-bloodmoon-mirewood-basin-primary',
      (appearance) => {
        appearance.level = 41;
      },
    );
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'ENCOUNTER-LEVEL', `${base}.level`);
  });

  it('rejects a Rockruff appearance without the Own Tempo ability guarantee', () => {
    const contentDir = copyProductionContent();
    const base = editAppearance(
      contentDir,
      'spireward',
      'sp-0744-spireward-range-primary',
      (appearance) => {
        delete appearance.abilityGuarantee;
      },
    );
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(report, 'ENCOUNTER-ABILITY-GUARANTEE', `${base}.abilityGuarantee`);
  });

  it('rejects a missing Glasshouse exhibit', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(contentDir, 'design/encounters/glasshouse.json'),
      (value) => {
        value.records = value.records.filter(
          (record: any) => record.id !== 'rhyhorn',
        );
      },
    );
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(
      report,
      'ENCOUNTER-COUNT-GLASSHOUSE',
      'design/encounters/glasshouse.json.records',
    );
    expectIssue(report, 'ENCOUNTER-EXHIBIT', 'design/encounters/glasshouse.json.records');
  });

  it('rejects a missing wild entry record', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(contentDir, 'design/encounters/wild-entries.json'),
      (value) => {
        value.records = value.records.filter(
          (record: any) => record.id !== 'sp-0001',
        );
      },
    );
    const { status, report } = validateContent(contentDir);
    expect(status).toBe(1);
    expectIssue(
      report,
      'ENCOUNTER-COUNT-WILD-ENTRIES',
      'design/encounters/wild-entries.json.records',
    );
  });
});
