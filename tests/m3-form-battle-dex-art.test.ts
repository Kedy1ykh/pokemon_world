import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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
const FORMS_SLOTS = [
  'battle',
  'dex',
  'battle-animated',
  'battle-back',
  'battle-shiny',
  'battle-back-shiny',
] as const;
const PINNED_RAW =
  'https://raw.githubusercontent.com/PokeAPI/sprites/d7b009d97244ac1454f6ef44ed808ad5b9f8edab/';
const PINNED_LICENSE =
  'https://github.com/PokeAPI/sprites/blob/d7b009d97244ac1454f6ef44ed808ad5b9f8edab/LICENCE.txt';
const LICENSE = 'TPC-Copyright (images © The Pokémon Company; repository CC0-1.0)';
const COPYRIGHT =
  'All image contents © The Pokémon Company; repository distributed under CC0 1.0 Universal';

function formManifest(): any {
  return readJson(path.join(assetsDir, 'manifest/forms.json'));
}

function allEntries(): any[] {
  const dir = path.join(assetsDir, 'manifest');
  return readJson(path.join(dir, 'forms.json')).entries;
}

function byId(): Map<string, any> {
  return new Map(
    allEntries().map((entry: any) => [entry.id, entry] as const),
  );
}

const CROSSWALK = readJson(
  path.join(productionContentPath, 'crosswalk/forms.json'),
).records;
const FORMS = Object.keys(CROSSWALK).sort();

/**
 * The 86 forms M1 authored are the forms whose slice cry fallback still
 * carries the preserved #86 provenance. The full cry corpus now authors a
 * primary and fallback slot for every form, so the cry ids alone no longer
 * identify the M1 set.
 */
function m1Forms(_entries?: any[]): Set<string> {
  return new Set(
    readJson(path.join(assetsDir, 'manifest/cries.json')).entries
      .filter(
        (entry: any) =>
          entry.id.startsWith('cry-fallback:') &&
          entry.source === 'AI-generated synthesized cry fallback for #86',
      )
      .map((entry: any) => entry.id.slice('cry-fallback:'.length)),
  );
}

function expectedFallback(slot: string, form: string): string[] {
  if (slot === 'battle' || slot === 'dex') return ['placeholder:art'];
  if (slot === 'battle-back-shiny') {
    return [`battle-back:${form}`, `battle:${form}`, 'placeholder:art'];
  }
  return [`battle:${form}`, 'placeholder:art'];
}

describe('M3 form battle/dex sprite corpus (#161)', () => {
  it('covers all 1,143 forms across all six battle/dex/variant slots', () => {
    const entries = allEntries();
    expect(FORMS).toHaveLength(1143);
    expect(entries).toHaveLength(8001);
    const idMap = byId();
    for (const form of FORMS) {
      for (const slot of FORMS_SLOTS) {
        expect(idMap.has(`${slot}:${form}`), `${slot}:${form}`).toBe(true);
      }
    }
    for (const slot of FORMS_SLOTS) {
      const matching = entries.filter((entry) =>
        entry.id.startsWith(`${slot}:`),
      );
      expect(matching, slot).toHaveLength(1143);
      for (const entry of matching) {
        expect(entry, entry.id).toMatchObject({
          tier: 'T1',
          placeholder: false,
          authorship: 'human',
        });
      }
    }
    // #162 authors the overworld slot for every form as well.
    expect(entries.filter((entry) => entry.id.startsWith('overworld:'))).toHaveLength(1143);
  });

  it('shares the static file and provenance between battle and dex, and chains every fallback', () => {
    const idMap = byId();
    for (const form of FORMS) {
      const battle = idMap.get(`battle:${form}`);
      const dex = idMap.get(`dex:${form}`);
      expect(dex.file, form).toBe(battle.file);
      expect(dex.url, form).toBe(battle.url);
      expect(dex.source, form).toBe(
        'PokeAPI/sprites default front sprite (dex slot)',
      );
      expect(battle.source, form).toBe('PokeAPI/sprites default front sprite');
      for (const slot of FORMS_SLOTS) {
        const entry = idMap.get(`${slot}:${form}`);
        expect(entry.fallback, `${slot}:${form}`).toEqual(
          expectedFallback(slot, form),
        );
        expect(entry.license, entry.id).toBe(LICENSE);
        expect(entry.licenseUrl, entry.id).toBe(PINNED_LICENSE);
        expect(entry.copyright, entry.id).toBe(COPYRIGHT);
        expect(entry.url, entry.id).toContain(
          `${PINNED_RAW}sprites/pokemon/`,
        );
        expect(entry.author, entry.id).toContain('The Pokémon Company');
        expect(entry.author, entry.id).toContain('PokeAPI/sprites contributors');
        expect(entry.file, entry.id).not.toMatch(/^https?:/);
        expect(entry.file, entry.id).toMatch(
          /^art\/pokeapi\/(?:animated\/|back\/|shiny\/|back-shiny\/)?[0-9]+(?:-sunshine)?\.(?:png|gif)$/,
        );
      }
    }
  });

  it('authors Xerneas as a final static animated alias with the normal fallback chain', () => {
    const idMap = byId();
    const battle = idMap.get('battle:xerneas');
    const animated = idMap.get('battle-animated:xerneas');
    expect(animated).toMatchObject({
      tier: 'T1',
      placeholder: false,
      authorship: 'human',
      format: 'png',
      file: battle.file,
      url: battle.url,
      fallback: ['battle:xerneas', 'placeholder:art'],
    });
    expect(animated.modifications.join(' ')).toContain('static alias');
    expect(animated.source).toContain('static fallback');
    expect(animated.file).toMatch(/^art\/pokeapi\/[0-9]+\.png$/);
    const animatedEntries = allEntries().filter((entry) =>
      entry.id.startsWith('battle-animated:'),
    );
    expect(animatedEntries).toHaveLength(1143);
    expect(
      animatedEntries
        .filter((entry) => entry.format === 'png')
        .map((entry) => entry.id),
    ).toEqual(['battle-animated:xerneas']);
    expect(animatedEntries.filter((entry) => entry.placeholder)).toEqual([]);
  });

  it('keeps the vendored mapping in step with the manifest and the pinned PokeAPI stems', () => {
    const mapping = readJson(
      path.join(repoRoot, 'tools/art/m3-form-battle-dex-mapping.json'),
    );
    const manifest = formManifest();
    const entries: Map<string, any> = new Map(
      manifest.entries.map((entry: any) => [entry.id, entry] as const),
    );
    const authoredM1 = m1Forms(allEntries());
    expect(authoredM1.size).toBe(86);
    expect(mapping.forms).toHaveLength(1057);
    expect(mapping.source.revision).toBe(
      'd7b009d97244ac1454f6ef44ed808ad5b9f8edab',
    );
    const mappedForms = new Set<string>();
    for (const mapped of mapping.forms) {
      expect(mappedForms.has(mapped.form), mapped.form).toBe(false);
      mappedForms.add(mapped.form);
      expect(authoredM1.has(mapped.form), mapped.form).toBe(false);
      const record = CROSSWALK[mapped.form];
      if (record.pokeapi) {
        expect(mapped.sourceStem, mapped.form).toBe(String(record.pokeapi.id));
      } else {
        expect(mapped.form, mapped.form).toBe('cherrim-sunshine');
        expect(mapped.sourceStem, mapped.form).toBe('421-sunshine');
      }
      expect(mapped.files.map((file: any) => file.slot)).toEqual([
        ...FORMS_SLOTS,
      ]);
      for (const file of mapped.files) {
        const entry = entries.get(file.id);
        expect(entry, file.id).toBeDefined();
        expect(entry.file, file.id).toBe(file.file);
        expect(entry.format, file.id).toBe(file.format);
        expect(entry.modifications, file.id).toEqual(file.modifications);
        expect(file.sha256, file.id).toBe(
          createHash('sha256')
            .update(readFileSync(path.join(assetsDir, 'files', entry.file)))
            .digest('hex'),
        );
        expect(file.sourceSha256, file.id).toMatch(/^[0-9a-f]{64}$/);
      }
      expect(
        mapped.files.find((file: any) => file.slot === 'battle-animated').staticAlias,
        mapped.form,
      ).toBe(mapped.form === 'xerneas');
    }
    expect(mappedForms.has('alcremie')).toBe(false);
    expect(
      mapping.forms.filter((form: any) => form.pokeapiId !== null).length,
    ).toBe(1056);
    // 117 PokeAPI-mapped alternates (10001+), 939 defaults, and Cherrim Sunshine.
    expect(
      mapping.forms.filter((form: any) => form.pokeapiId >= 10000),
    ).toHaveLength(117);
    expect(
      mapping.forms.filter(
        (form: any) => form.pokeapiId !== null && form.pokeapiId <= 1025,
      ),
    ).toHaveLength(939);
    expect(
      mapping.forms.filter((form: any) => form.pokeapiId === null),
    ).toMatchObject([{ form: 'cherrim-sunshine', sourceStem: '421-sunshine' }]);
    expect(
      new Set(mapping.forms.map((form: any) => form.form)),
    ).toEqual(new Set(FORMS.filter((form) => !authoredM1.has(form))));
  });

  it('normalizes every animated GIF to 96x96 while preserving the Xerneas PNG alias', () => {
    const idMap = byId();
    const animated = FORMS.map((form) =>
      idMap.get(`battle-animated:${form}`),
    );
    for (const entry of animated) {
      const bytes = readFileSync(path.join(assetsDir, 'files', entry.file));
      if (entry.format === 'png') {
        expect(entry.id).toBe('battle-animated:xerneas');
        expect(bytes.subarray(1, 4).toString('ascii')).toBe('PNG');
        expect(bytes.readUInt32BE(16)).toBe(96);
        expect(bytes.readUInt32BE(20)).toBe(96);
      } else {
        expect(bytes.subarray(0, 6).toString('ascii')).toMatch(/^GIF8[79]a$/);
        expect(bytes.readUInt16LE(6), entry.id).toBe(96);
        expect(bytes.readUInt16LE(8), entry.id).toBe(96);
      }
    }
  });

  it('records the animated normalization and leaves native 96x96 files untouched', () => {
    const idMap = byId();
    let normalized = 0;
    let native = 0;
    for (const form of FORMS) {
      const entry = idMap.get(`battle-animated:${form}`);
      if (entry.format === 'png') continue;
      if (entry.modifications.length === 0) {
        native += 1;
      } else {
        normalized += 1;
        expect(entry.modifications).toEqual([
          'normalized to a 96x96 logical canvas; native scale preserved (downscaled only when larger), frame timing and loop preserved',
        ]);
      }
    }
    // M1 normalized 79 and kept 7 native; this ticket adds the remaining forms
    // and records the same modification only where a file needed a canvas fix.
    expect(normalized + native).toBe(1142);
    expect(native).toBeGreaterThan(0);
  });

  it('accounts for every battle/dex/variant slot as present in the coverage report', () => {
    const result = runCli('coverage-assets', [
      '--content-dir',
      productionContentPath,
    ]);
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report.ok).toBe(true);
    expect(report.counts).toMatchObject({
      artSlots: {
        total: 8822,
        m2Required: 3418,
        m3Pending: 5404,
        present: 8774,
        placeholder: 48,
        missing: 0,
      },
      entries: { total: 11136, final: 11085, placeholder: 51 },
      forms: { total: 1143, m2Required: 371, m3Pending: 772 },
      starters: { total: 312, m2Required: 312, m3Pending: 0 },
    });
    const authoredM1 = m1FormsForCoverage();
    for (const form of FORMS) {
      for (const slot of FORMS_SLOTS) {
        expect(report.artSlots[`${slot}:${form}`], `${slot}:${form}`).toEqual(
          [
            authoredM1.has(form) || STARTER_FORMS.has(form)
              ? 'm2-required'
              : 'm3-pending',
            'present',
          ],
        );
      }
    }
    expect(report.gaps.missingM2Required).toEqual([]);
    expect(report.gaps.fallbackProblems).toEqual([]);
    expect(report.gaps.placeholders).toHaveLength(51);
    expect(report.gaps.placeholders).toEqual(
      expect.arrayContaining([
        'overworld:trumbeak',
        'placeholder:art',
      ]),
    );
    expect(report.gaps.placeholders).not.toContain('battle:bulbasaur');
    expect(report.gaps.placeholders).not.toContain('overworld:bulbasaur');
    expect(report.gaps.missingM3Pending).toHaveLength(0);
    expect(
      report.gaps.missingM3Pending.filter((id: string) =>
        id.startsWith('overworld:'),
      ),
    ).toHaveLength(0);
    for (const id of Object.keys(report.artSlots)) {
      if (FORMS_SLOTS.some((slot) => id.startsWith(`${slot}:`))) {
        expect(report.artSlots[id][1], id).toBe('present');
      }
    }
  });

  it('keeps the M2 gate green while the M3 gate stays red for the remaining corpus', () => {
    const m2 = runCli('validate', [
      '--content-dir',
      productionContentPath,
      '--m2-gate',
    ]);
    expect(m2.status).toBe(0);

    const m3 = runCli('coverage-m3', [
      '--content-dir',
      productionContentPath,
    ]);
    expect(m3.status).toBe(1);
    const report = JSON.parse(m3.stdout);
    expect(report.categories).toMatchObject({
      'assets.artSlots': { expected: 8822, actual: 8822, ok: true },
      'assets.forms': { expected: 1143, actual: 1143, ok: true },
      'assets.starters': { expected: 312, actual: 312, ok: true },
      'assets.audioSlots': { expected: 2311, actual: 2311, ok: true },
    });
    // The art, form and cry slots are complete; the remaining gaps are the
    // other M3 content families and #163's music/SFX additions.
    expect(report.gaps).toHaveLength(31);
  });
});

/** Starter forms outside the M1 authored set are m2-required in the live report. */
const STARTER_FORMS = new Set(
  readJson(path.join(productionContentPath, 'design/starters.json')).records.map(
    (record: any) => record.id ?? record.formKey ?? record.speciesId,
  ),
);

function m1FormsForCoverage(): Set<string> {
  return m1Forms(allEntries());
}

describe('M3 form battle/dex credits (#161)', () => {
  let outDir = '';

  beforeAll(
    () => {
      outDir = makeTempDir('m3-form-credits');
      const built = runCli('build-content', [
        '--content-dir',
        productionContentPath,
        '--out',
        outDir,
      ]);
      if (built.status !== 0) {
        throw new Error(`build-content failed: ${built.stdout}\n${built.stderr}`);
      }
    },
    180_000,
  );

  afterAll(cleanupTempDirs);

  it('generates credits rows with provenance for every battle/dex/variant slot', () => {
    const credits = readFileSync(path.join(outDir, 'ASSETS.md'), 'utf8');
    expect(credits).toContain('- Total assets: 11136');
    expect(credits).toContain('- Final assets: 11085');
    expect(credits).toContain('- Placeholder assets: 51');
    const rowIds = new Set(
      credits
        .split('\n')
        .filter((line) => line.startsWith('| `'))
        .map((line) => line.slice(3, line.indexOf('`', 3))),
    );
    for (const form of FORMS) {
      for (const slot of FORMS_SLOTS) {
        expect(rowIds.has(`${slot}:${form}`), `${slot}:${form}`).toBe(true);
      }
    }
    const xerneasAnimated = credits
      .split('\n')
      .find((line) => line.startsWith('| `battle-animated:xerneas` |'));
    expect(xerneasAnimated).toContain('| final | human |');
    expect(xerneasAnimated).toContain('static alias');
    expect(xerneasAnimated).toContain('| png |');
    const cherrim = credits
      .split('\n')
      .find((line) => line.startsWith('| `battle:cherrim-sunshine` |'));
    expect(cherrim).toContain('art/pokeapi/421-sunshine.png');
    const venusaur = credits
      .split('\n')
      .find((line) => line.startsWith('| `battle:venusaur` |'));
    expect(venusaur).toContain('| final | human |');
    expect(venusaur).toContain('TPC-Copyright');
    expect(venusaur).toContain('battle:venusaur');
  });
});
