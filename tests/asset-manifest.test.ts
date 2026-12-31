import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DirectoryChunkSource } from '@pokeworld/adapters';
import { openContent } from '@pokeworld/application';
import {
  BATTLE_VARIANT_ASSET_PARTITIONS,
  type AssetEntryRecord,
  type ContentManifest,
} from '@pokeworld/core';
import {
  assetsDirForContent,
  cleanupTempDirs,
  copyProductionContent,
  editJson,
  expectIssue,
  expectIssuePrefix,
  expectStructuredIssues,
  makeTempDir,
  productionContentPath,
  readJson,
  runCli,
  snapshotTree,
} from './support/content-fixtures';

afterEach(cleanupTempDirs);

function validate(contentDir: string, extra: string[] = []) {
  const result = runCli('validate', ['--content-dir', contentDir, ...extra]);
  return { result, report: JSON.parse(result.stdout) };
}

function readSource(assetsDir: string, name: string): any {
  return readJson(path.join(assetsDir, 'manifest', name));
}

function editSource(
  assetsDir: string,
  name: string,
  edit: (value: any) => void,
): void {
  editJson(path.join(assetsDir, 'manifest', name), edit);
}

function sourceEntries(assetsDir: string): AssetEntryRecord[] {
  const entries: AssetEntryRecord[] = [];
  const manifestDir = path.join(assetsDir, 'manifest');
  for (const name of readdirSync(manifestDir)
    .filter((file) => file.endsWith('.json') && file !== 'scope.json')
    .sort()) {
    entries.push(...readSource(assetsDir, name).entries);
  }
  return entries;
}

function placeholderEntry(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    tier: 'T0',
    placeholder: true,
    authorship: 'placeholder',
    source: 'placeholder',
    author: 'pokemon_world project',
    license: 'CC0-1.0',
    url: 'local:content/assets/files/placeholders/placeholder-art.svg',
    modifications: ['generated placeholder'],
    format: 'svg',
    file: 'placeholders/placeholder-art.svg',
    fallback: ['placeholder:art'],
    ...overrides,
  };
}

describe('slice asset manifest', () => {
  it('validates the authored manifest and counts authored plus derived entries', () => {
    const { result, report } = validate(productionContentPath);
    expect(result.status).toBe(0);
    expect(report).toMatchObject({ ok: true, issues: [], scope: 'production' });
    const authored = new Set(
      sourceEntries(assetsDirForContent(productionContentPath)).map(
        (entry) => entry.id,
      ),
    );
    // The authored pack is 9,066: M1 864 + M2 34 art entries + M3 39 zone
    // environment entries + M3 86 human sprites + M3-07 1,057 follower
    // overworld entries + M3-07 600 per-item icon entries + M3-06 6,342
    // battle/dex/variant entries + M3-08 44 audio cues. The remaining 570
    // starter placeholders (285 starter forms x 2 cry slots) are derived at
    // load time from the fixed starter pool and are part of the runtime
    // content.
    expect(authored.size).toBe(9066);
    expect(report.counts.assets).toBe(9636);
  });

  it('emits the runtime assets family in boot, vendors files and serves entries through the session', async () => {
    const outDir = makeTempDir();
    const built = runCli('build-content', [
      '--content-dir',
      productionContentPath,
      '--out',
      outDir,
    ]);
    expect(built.status).toBe(0);
    const manifest = readJson<ContentManifest>(path.join(outDir, 'manifest.json'));
    const assetsFamily = manifest.families.find((family) => family.id === 'assets');
    expect(assetsFamily).toBeDefined();
    expect(manifest.bootChunks).toContain('assets-boot');
    expect(existsSync(path.join(outDir, 'ASSETS.md'))).toBe(true);
    expect(existsSync(path.join(outDir, 'OFL-NOTICES.md'))).toBe(true);
    const placeholderFile = path.join(
      outDir,
      'assets/placeholders/placeholder-art.svg',
    );
    expect(existsSync(placeholderFile)).toBe(true);
    expect(readFileSync(placeholderFile, 'utf8')).toBe(
      readFileSync(
        path.join(
          assetsDirForContent(productionContentPath),
          'files/placeholders/placeholder-art.svg',
        ),
        'utf8',
      ),
    );

    const session = await openContent(
      manifest,
      new DirectoryChunkSource(path.join(outDir, 'chunks')),
    );
    const title = await session.getAsset('music:title');
    expect(title).toMatchObject({
      id: 'music:title',
      tier: 'T0',
      placeholder: false,
      authorship: 'ai-generated',
      format: 'ogg',
    });
    expect(title.fallback).toEqual(['placeholder:audio-loop']);
    expect(title.audio).toMatchObject({ loop: true });
    expect(title.audio?.durationSeconds).toBeGreaterThanOrEqual(60);
    expect(title.audio?.durationSeconds).toBeLessThanOrEqual(90);
    const placeholderLoop = await session.getAsset('placeholder:audio-loop');
    expect(placeholderLoop).toMatchObject({
      id: 'placeholder:audio-loop',
      placeholder: true,
      authorship: 'placeholder',
      format: 'wav',
    });
    await expect(
      session.getAsset('env:hearthplain-props'),
    ).resolves.toMatchObject({ fallbackColor: '#6b8f4b' });
    const form = await session.getForm('pidgey');
    await expect(session.getAsset(form.assetKeys.battle)).resolves.toMatchObject({
      id: 'battle:pidgey',
    });
    await expect(session.getAsset('cry:pidgey')).resolves.toMatchObject({
      id: 'cry:pidgey',
    });
    const assetIds = (await session.listAssets()).map((entry) => entry.id);
    expect(assetIds).toContain('ui:type-badge-fire');
    expect(assetIds).toContain('ui:status-badge-brn');
    expect(assetIds).toContain('ui:ball-poke-ball');
  });

  it('derives labeled starter placeholders for the full pool in runtime content and credits', async () => {
    const outDir = makeTempDir();
    const built = runCli('build-content', [
      '--content-dir',
      productionContentPath,
      '--out',
      outDir,
    ]);
    expect(built.status).toBe(0);
    const manifest = readJson<ContentManifest>(path.join(outDir, 'manifest.json'));
    const session = await openContent(
      manifest,
      new DirectoryChunkSource(path.join(outDir, 'chunks')),
    );
    const assets = await session.listAssets();
    expect(assets).toHaveLength(9636);
    expect(assets.filter((entry) => entry.placeholder)).toHaveLength(621);
    const byId = new Map(assets.map((entry) => [entry.id, entry] as const));

    const bulbasaurFinalArt = [
      'battle:bulbasaur',
      'dex:bulbasaur',
      'battle-animated:bulbasaur',
      'battle-back:bulbasaur',
      'battle-shiny:bulbasaur',
      'battle-back-shiny:bulbasaur',
    ];
    for (const id of bulbasaurFinalArt) {
      expect(byId.get(id), id).toMatchObject({
        tier: 'T1',
        placeholder: false,
        authorship: 'human',
        source: expect.stringContaining('PokeAPI/sprites'),
        license: 'TPC-Copyright (images © The Pokémon Company; repository CC0-1.0)',
      });
    }
    for (const id of ['cry:bulbasaur', 'cry-fallback:bulbasaur']) {
      expect(byId.get(id), id).toMatchObject({
        tier: 'T0',
        placeholder: true,
        authorship: 'placeholder',
        source: 'placeholder',
        author: 'pokemon_world project',
        license: 'CC0-1.0',
        url: expect.stringMatching(/^local:/),
      });
    }
    expect(byId.get('battle:bulbasaur')?.fallback).toEqual(['placeholder:art']);
    expect(byId.get('overworld:bulbasaur')).toMatchObject({
      tier: 'T2',
      placeholder: false,
      authorship: 'human',
      source: 'PMD SpriteCollab Idle animation',
      file: 'art/pmd/0001/idle-anim.png',
      fallback: ['placeholder:art'],
    });
    expect(byId.get('battle-animated:bulbasaur')?.fallback).toEqual([
      'battle:bulbasaur',
      'placeholder:art',
    ]);
    expect(byId.get('cry:bulbasaur')?.fallback).toEqual([
      'cry-fallback:bulbasaur',
      'placeholder:audio-one-shot',
    ]);
    expect(byId.get('cry-fallback:bulbasaur')?.fallback).toEqual([
      'placeholder:audio-one-shot',
    ]);
    expect(byId.get('battle:bulbasaur')?.audio).toBeUndefined();
    expect(byId.get('cry:bulbasaur')?.audio).toEqual({
      durationSeconds: 0.25,
      loop: false,
      loopStartSeconds: 0,
      loopEndSeconds: 0.25,
    });

    // Every fallback target resolves; the derived entries never mask finals.
    for (const entry of assets) {
      for (const fallbackId of entry.fallback) {
        expect(byId.has(fallbackId), `${entry.id} -> ${fallbackId}`).toBe(true);
      }
    }
    expect(byId.get('battle:pidgey')?.placeholder).toBe(false);
    expect(byId.get('cry:pidgey')?.placeholder).toBe(false);

    const credits = readFileSync(path.join(outDir, 'ASSETS.md'), 'utf8');
    expect(credits).toContain('`battle:bulbasaur`');
    expect(credits).toContain('`cry-fallback:bulbasaur`');
    expect(credits).toContain('- Total assets: 9636');
    expect(credits).toContain('- Placeholder assets: 621');
  });

  it('gives every slice asset a fallback and never ships a T3 asset', async () => {
    const outDir = makeTempDir();
    const built = runCli('build-content', [
      '--content-dir',
      productionContentPath,
      '--out',
      outDir,
    ]);
    expect(built.status).toBe(0);
    const manifest = readJson<ContentManifest>(path.join(outDir, 'manifest.json'));
    const session = await openContent(
      manifest,
      new DirectoryChunkSource(path.join(outDir, 'chunks')),
    );
    const assets = await session.listAssets();
    for (const entry of assets) {
      expect(['T0', 'T1', 'T2']).toContain(entry.tier);
      if (!entry.id.startsWith('placeholder:')) {
        expect(entry.fallback.length, entry.id).toBeGreaterThan(0);
      }
    }
  });

  it('ships and requires the clean runtime T0 chrome components', () => {
    const assetsDir = assetsDirForContent(productionContentPath);
    const ui = readSource(assetsDir, 'ui.json');
    const byId = new Map(
      ui.entries.map((entry: any) => [entry.id, entry] as const),
    );
    const expected = [
      ['ui:panel', 'art/t0/ui/panel.png', 144, 112],
      ['ui:battle-panel', 'art/t0/ui/battle-panel.png', 220, 100],
      ['ui:button', 'art/t0/ui/button.png', 96, 40],
      ['ui:button-primary', 'art/t0/ui/button-primary.png', 96, 40],
      ['ui:button-danger', 'art/t0/ui/button-danger.png', 96, 40],
    ] as const;
    expect(ui.requiredSlots).toEqual(
      expect.arrayContaining(expected.map(([id]) => id)),
    );
    for (const [id, file, width, height] of expected) {
      const entry = byId.get(id);
      expect(entry, id).toMatchObject({
        tier: 'T0',
        placeholder: false,
        authorship: 'ai-generated',
        format: 'png',
        file,
      });
      const png = readFileSync(path.join(assetsDir, 'files', file));
      expect(png.subarray(1, 4).toString('ascii'), id).toBe('PNG');
      expect(png.readUInt32BE(16), id).toBe(width);
      expect(png.readUInt32BE(20), id).toBe(height);
    }
  });

  it('normalizes every animated T1 battle sprite to a 96x96 canvas', () => {
    const assetsDir = assetsDirForContent(productionContentPath);
    const forms = readSource(assetsDir, 'forms.json').entries;
    const animated = forms.filter((entry: any) =>
      entry.id.startsWith('battle-animated:'),
    );
    expect(animated).toHaveLength(1143);
    for (const entry of animated) {
      const bytes = readFileSync(
        path.join(assetsDir, 'files', entry.file),
      );
      if (entry.id === 'battle-animated:xerneas') {
        expect(entry.format, entry.id).toBe('png');
        expect(bytes.subarray(1, 4).toString('ascii'), entry.id).toBe('PNG');
        expect(bytes.readUInt32BE(16), entry.id).toBe(96);
        expect(bytes.readUInt32BE(20), entry.id).toBe(96);
      } else {
        const header = bytes.subarray(0, 10);
        expect(header.subarray(0, 6).toString('ascii'), entry.id).toMatch(
          /^GIF8[79]a$/,
        );
        expect(header.readUInt16LE(6), entry.id).toBe(96);
        expect(header.readUInt16LE(8), entry.id).toBe(96);
      }
    }
  });

  it('repeats byte-identically and generates deterministic timestamp-free credits', () => {
    const firstOut = makeTempDir();
    const secondOut = makeTempDir();
    const first = runCli('build-content', [
      '--content-dir',
      productionContentPath,
      '--out',
      firstOut,
    ]);
    const second = runCli('build-content', [
      '--content-dir',
      productionContentPath,
      '--out',
      secondOut,
    ]);
    expect(first.status).toBe(0);
    expect(second.status).toBe(0);
    expect(snapshotTree(secondOut)).toEqual(snapshotTree(firstOut));
    const generated = Object.values(snapshotTree(firstOut)).join('\n');
    expect(generated).not.toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:/);

    const credits = readFileSync(path.join(firstOut, 'ASSETS.md'), 'utf8');
    expect(credits).toContain('# Asset credits');
    expect(credits).toContain('Entries marked `placeholder`');
    expect(credits).toContain('`music:title`');
    expect(credits).toContain('`battle:pidgey`');
    expect(credits).toContain('`placeholder:audio-loop`');
    expect(credits).toContain('| Logical ID | Tier | Status |');
    expect(credits.endsWith('\n')).toBe(true);
    const notices = readFileSync(path.join(firstOut, 'OFL-NOTICES.md'), 'utf8');
    expect(notices).toContain('# OFL notices');
  });

  it('generates OFL notices from a manifest font entry', () => {
    const contentDir = copyProductionContent();
    const assetsDir = assetsDirForContent(contentDir);
    editSource(assetsDir, 'font.json', (value) => {
      value.entries.push(
        placeholderEntry('font:test-ofl', {
          license: 'OFL-1.1',
          licenseUrl: 'https://openfontlicense.org/open-font-license-official-text/',
          copyright: 'Copyright 2026 Example Author',
          author: 'Example Author',
        }),
      );
    });
    expect(validate(contentDir).result.status).toBe(0);
    const outDir = makeTempDir();
    const built = runCli('build-content', ['--content-dir', contentDir, '--out', outDir]);
    expect(built.status).toBe(0);
    const notices = readFileSync(path.join(outDir, 'OFL-NOTICES.md'), 'utf8');
    expect(notices).toContain('## font:test-ofl');
    expect(notices).toContain('Copyright 2026 Example Author');
    expect(notices).toContain('OFL-1.1');
    expect(notices).toContain('https://openfontlicense.org/open-font-license-official-text/');
    expect(notices).not.toContain('No OFL-licensed font');
  });

  it('rejects a missing required slot', () => {
    const contentDir = copyProductionContent();
    editSource(assetsDirForContent(contentDir), 'audio.json', (value) => {
      const index = value.entries.findIndex((entry: any) => entry.id === 'music:title');
      expect(index).toBeGreaterThanOrEqual(0);
      value.entries.splice(index, 1);
    });
    const { result, report } = validate(contentDir);
    expect(result.status).toBe(1);
    expectIssue(report, 'ASSET-MISSING', 'assets.music:title');
    expectStructuredIssues(report);
  });

  it('rejects duplicate logical ids across source files', () => {
    const contentDir = copyProductionContent();
    editSource(assetsDirForContent(contentDir), 'audio.json', (value) => {
      const entry = value.entries.find((candidate: any) => candidate.id === 'sfx:confirm');
      value.entries.push({ ...entry });
    });
    const { result, report } = validate(contentDir);
    expect(result.status).toBe(1);
    expectIssue(report, 'ASSET-DUPLICATE', 'assets.sfx:confirm');
    expectStructuredIssues(report);
  });

  it('rejects a dangling fallback reference', () => {
    const contentDir = copyProductionContent();
    editSource(assetsDirForContent(contentDir), 'audio.json', (value) => {
      const entry = value.entries.find((candidate: any) => candidate.id === 'music:title');
      entry.fallback = ['placeholder:missing'];
    });
    const { result, report } = validate(contentDir);
    expect(result.status).toBe(1);
    expectIssue(report, 'ASSET-DANGLING', 'assets.music:title.fallback[0]');
    expectStructuredIssues(report);
  });

  it('rejects an asset key from the wrong partition', () => {
    const contentDir = copyProductionContent();
    editSource(assetsDirForContent(contentDir), 'art.json', (value) => {
      const entry = value.entries.find((candidate: any) => candidate.id === 'sprite:player');
      value.entries.push({ ...entry, id: 'music:player' });
    });
    const { result, report } = validate(contentDir);
    expect(result.status).toBe(1);
    expectIssue(report, 'ASSET-PARTITION', 'assets.music:player');
    expectStructuredIssues(report);
  });

  it('rejects a non-placeholder asset without a fallback', () => {
    const contentDir = copyProductionContent();
    editSource(assetsDirForContent(contentDir), 'audio.json', (value) => {
      const entry = value.entries.find((candidate: any) => candidate.id === 'music:title');
      entry.fallback = [];
    });
    const { result, report } = validate(contentDir);
    expect(result.status).toBe(1);
    expectIssue(report, 'ASSET-FALLBACK-MISSING', 'assets.music:title.fallback');
    expectStructuredIssues(report);
  });

  it('rejects a fallback cycle', () => {
    const contentDir = copyProductionContent();
    editSource(assetsDirForContent(contentDir), 'audio.json', (value) => {
      const title = value.entries.find((candidate: any) => candidate.id === 'music:title');
      const loop = value.entries.find((candidate: any) => candidate.id === 'placeholder:audio-loop');
      title.fallback = ['placeholder:audio-loop'];
      loop.fallback = ['music:title'];
    });
    const { result, report } = validate(contentDir);
    expect(result.status).toBe(1);
    expect(report.issues.some((issue: any) => issue.code === 'ASSET-FALLBACK-CYCLE')).toBe(true);
    expectStructuredIssues(report);
  });

  it('rejects a T3 asset', () => {
    const contentDir = copyProductionContent();
    editSource(assetsDirForContent(contentDir), 'audio.json', (value) => {
      const entry = value.entries.find((candidate: any) => candidate.id === 'music:title');
      entry.tier = 'T3';
    });
    const { result, report } = validate(contentDir);
    expect(result.status).toBe(1);
    expectIssuePrefix(report, 'ASSET-TIER-T3', 'assets/manifest/audio.json.entries[');
    expectStructuredIssues(report);
  });

  it('accepts an AI-generated final asset and discloses it in credits', () => {
    const contentDir = copyProductionContent();
    editSource(assetsDirForContent(contentDir), 'audio.json', (value) => {
      const entry = value.entries.find(
        (candidate: any) => candidate.id === 'ambience:field-outdoor',
      );
      entry.authorship = 'ai-generated';
      entry.author = 'Test synthesizer';
      entry.modifications = [...entry.modifications, 'AI-generated test asset'];
    });
    const { result, report } = validate(contentDir);
    expect(result.status).toBe(0);
    expect(report).toMatchObject({ ok: true, issues: [] });

    const outDir = makeTempDir();
    const built = runCli('build-content', [
      '--content-dir',
      contentDir,
      '--out',
      outDir,
    ]);
    expect(built.status).toBe(0);
    const credits = readFileSync(path.join(outDir, 'ASSETS.md'), 'utf8');
    const row = credits
      .split('\n')
      .find((line) => line.startsWith('| `ambience:field-outdoor` |'));
    expect(row).toContain('| ai-generated |');
  });

  it('keeps AI-generated authorship off placeholder entries', () => {
    const contentDir = copyProductionContent();
    editSource(assetsDirForContent(contentDir), 'audio.json', (value) => {
      const entry = value.entries.find(
        (candidate: any) => candidate.id === 'placeholder:audio-loop',
      );
      entry.authorship = 'ai-generated';
    });
    const { result, report } = validate(contentDir);
    expect(result.status).toBe(1);
    expectIssuePrefix(
      report,
      'ASSET-PLACEHOLDER',
      'assets.placeholder:audio-loop.authorship',
    );
    expectStructuredIssues(report);
  });

  it('ships the complete AI-generated T0 art and first-build audio packs', () => {
    const assetsDir = assetsDirForContent(productionContentPath);
    const forms = readSource(assetsDir, 'forms.json').entries;
    const cries = readSource(assetsDir, 'cries.json').entries;
    const audio = readSource(assetsDir, 'audio.json').entries;
    const all = sourceEntries(assetsDir);
    const byId = new Map(all.map((entry) => [entry.id, entry]));

    const ui = readSource(assetsDir, 'ui.json').entries;
    const env = readSource(assetsDir, 'env.json').entries;
    const sprites = readSource(assetsDir, 'art.json').entries.filter(
      (entry: any) => entry.id.startsWith('sprite:'),
    );
    const uiChrome = ui.filter(
      (entry: any) => !entry.id.startsWith('ui:item-icon-'),
    );
    // The 600 per-item icons carry their own mixed PokeAPI/T0 provenance and
    // are covered by tests/m3-item-icon-corpus.test.ts.
    expect(uiChrome).toHaveLength(82);
    expect(ui).toHaveLength(682);
    expect(env).toHaveLength(50);
    expect(sprites).toHaveLength(88);
    for (const entry of [...uiChrome, ...env, ...sprites]) {
      expect(entry.placeholder, entry.id).toBe(false);
      expect(entry.authorship, entry.id).toBe('ai-generated');
    }

    const firstBuildCues = audio.filter((entry: any) =>
      /^(music|stinger|sfx):/.test(entry.id),
    );
    expect(firstBuildCues).toHaveLength(67);
    for (const entry of firstBuildCues) {
      expect(entry.placeholder, entry.id).toBe(false);
      expect(entry.authorship, entry.id).toBe('ai-generated');
    }
    expect(
      audio.filter((entry: any) => entry.id.startsWith('ambience:')),
    ).toHaveLength(2);

    const battleForms = forms.filter((entry: any) => entry.id.startsWith('battle:'));
    expect(battleForms).toHaveLength(1143);
    const variantPrefixes = BATTLE_VARIANT_ASSET_PARTITIONS.map(
      (partition) => `${partition}:`,
    );
    for (const prefix of variantPrefixes) {
      expect(forms.filter((entry: any) => entry.id.startsWith(prefix))).toHaveLength(1143);
      for (const entry of forms.filter((candidate: any) =>
        candidate.id.startsWith(prefix),
      )) {
        expect(entry.placeholder, entry.id).toBe(false);
        expect(entry.authorship, entry.id).toBe('human');
      }
    }

    const fallbackCries = cries.filter((entry: any) =>
      entry.id.startsWith('cry-fallback:'),
    );
    expect(fallbackCries).toHaveLength(86);
    for (const fallbackCry of fallbackCries) {
      const formKey = fallbackCry.id.slice('cry-fallback:'.length);
      const primary = byId.get(`cry:${formKey}`);
      expect(primary, formKey).toBeDefined();
      expect(primary!.fallback, formKey).toContain(`cry-fallback:${formKey}`);
      const fallback = byId.get(`cry-fallback:${formKey}`);
      expect(fallback, formKey).toBeDefined();
      expect(fallback!.placeholder, formKey).toBe(false);
      expect(fallback!.authorship, formKey).toBe('ai-generated');
      expect(fallback!.fallback, formKey).toContain('placeholder:audio-one-shot');
    }

    const remaining = all.filter(
      (entry) => entry.placeholder && !entry.id.startsWith('placeholder:'),
    );
    // Authored source placeholders are exactly the documented overworld
    // fallbacks; the 570 starter placeholders are derived at load time and
    // never hand-authored here.
    expect(remaining.map((entry) => entry.id).sort()).toEqual(
      readJson(
        path.join(productionContentPath, 'design/m3-gate.json'),
      ).assets.documentedFallbackIds,
    );
    expect(
      all
        .filter((entry) => entry.id.startsWith('placeholder:'))
        .map((entry) => entry.id)
        .sort(),
    ).toEqual([
      'placeholder:art',
      'placeholder:audio-loop',
      'placeholder:audio-one-shot',
    ]);
    expect(all).toHaveLength(9066);
    expect(all.filter((entry) => entry.placeholder)).toHaveLength(51);
    expect(all.filter((entry) => !entry.placeholder)).toHaveLength(9015);
  });

  it('rejects audio loop semantics that disagree with the partition', () => {
    const contentDir = copyProductionContent();
    editSource(assetsDirForContent(contentDir), 'audio.json', (value) => {
      const entry = value.entries.find((candidate: any) => candidate.id === 'music:title');
      entry.audio.loop = false;
    });
    const { result, report } = validate(contentDir);
    expect(result.status).toBe(1);
    expectIssue(report, 'ASSET-AUDIO-LOOP', 'assets.music:title.audio.loop');
    expectStructuredIssues(report);
  });

  it('requires content-authored fallback colors on environment assets', () => {
    const contentDir = copyProductionContent();
    const assetsDir = assetsDirForContent(contentDir);
    editSource(assetsDir, 'env.json', (value) => {
      const entry = value.entries.find(
        (candidate: any) => candidate.id === 'env:hearthplain-props',
      );
      delete entry.fallbackColor;
    });
    let outcome = validate(contentDir);
    expect(outcome.result.status).toBe(1);
    expectIssue(
      outcome.report,
      'ASSET-ENV-COLOR',
      'assets.env:hearthplain-props.fallbackColor',
    );
    expectStructuredIssues(outcome.report);

    const audioDir = copyProductionContent();
    editSource(assetsDirForContent(audioDir), 'audio.json', (value) => {
      const entry = value.entries.find(
        (candidate: any) => candidate.id === 'music:title',
      );
      entry.fallbackColor = '#ffffff';
    });
    outcome = validate(audioDir);
    expect(outcome.result.status).toBe(1);
    expectIssue(outcome.report, 'ASSET-ENV-COLOR', 'assets.music:title.fallbackColor');
  });

  it('rejects a missing vendored file and a non-local file path', () => {
    const contentDir = copyProductionContent();
    const assetsDir = assetsDirForContent(contentDir);
    editSource(assetsDir, 'audio.json', (value) => {
      const entry = value.entries.find((candidate: any) => candidate.id === 'sfx:confirm');
      entry.file = 'placeholders/missing.wav';
    });
    let outcome = validate(contentDir);
    expect(outcome.result.status).toBe(1);
    expectIssue(outcome.report, 'ASSET-FILE-MISSING', 'assets.sfx:confirm.file');

    editSource(assetsDir, 'audio.json', (value) => {
      const entry = value.entries.find((candidate: any) => candidate.id === 'sfx:confirm');
      entry.file = 'https://example.com/confirm.wav';
    });
    outcome = validate(contentDir);
    expect(outcome.result.status).toBe(1);
    expectIssuePrefix(outcome.report, 'ASSET-SCHEMA', 'assets/manifest/audio.json.entries[');
    expectStructuredIssues(outcome.report);
  });

  it('rejects dangling form and cry slots', () => {
    const contentDir = copyProductionContent();
    const assetsDir = assetsDirForContent(contentDir);
    editSource(assetsDir, 'forms.json', (value) => {
      const entry = value.entries.find((candidate: any) => candidate.id === 'battle:pidgey');
      value.entries.push({ ...entry, id: 'battle:missingno' });
    });
    editSource(assetsDir, 'cries.json', (value) => {
      const entry = value.entries.find((candidate: any) => candidate.id === 'cry:pidgey');
      value.entries.push({ ...entry, id: 'cry:missingno' });
    });
    const { result, report } = validate(contentDir);
    expect(result.status).toBe(1);
    expectIssue(report, 'ASSET-DANGLING', 'assets.battle:missingno');
    expectIssue(report, 'ASSET-DANGLING', 'assets.cry:missingno');
    expectStructuredIssues(report);
  });

  it('rejects battle-variant and cry-fallback slots for unknown forms', () => {
    const contentDir = copyProductionContent();
    const assetsDir = assetsDirForContent(contentDir);
    editSource(assetsDir, 'forms.json', (value) => {
      const entry = value.entries.find(
        (candidate: any) => candidate.id === 'battle:pidgey',
      );
      value.entries.push({ ...entry, id: 'battle-back:missingno' });
    });
    editSource(assetsDir, 'cries.json', (value) => {
      const entry = value.entries.find(
        (candidate: any) => candidate.id === 'cry:pidgey',
      );
      value.entries.push({ ...entry, id: 'cry-fallback:missingno' });
    });
    const { result, report } = validate(contentDir);
    expect(result.status).toBe(1);
    expectIssue(report, 'ASSET-DANGLING', 'assets.battle-back:missingno');
    expectIssue(report, 'ASSET-DANGLING', 'assets.cry-fallback:missingno');
    expectStructuredIssues(report);
  });

  it('requires the T1 animated, back, shiny, and shiny-back battle slots for each slice form', () => {
    for (const variant of BATTLE_VARIANT_ASSET_PARTITIONS) {
      const contentDir = copyProductionContent();
      editSource(assetsDirForContent(contentDir), 'forms.json', (value) => {
        const entryId = `${variant}:pidgey`;
        const index = value.entries.findIndex((entry: any) => entry.id === entryId);
        expect(index, entryId).toBeGreaterThanOrEqual(0);
        value.entries.splice(index, 1);
      });
      const { result, report } = validate(contentDir);
      expect(result.status).toBe(1);
      expectIssue(report, 'ASSET-MISSING', `assets.${variant}:pidgey`);
      expectStructuredIssues(report);
    }
  });

  it('falls T1 battle variants back to the static battle sprite', () => {
    const forms = readSource(assetsDirForContent(productionContentPath), 'forms.json').entries;
    const byId = new Map<string, any>(forms.map((entry: any) => [entry.id, entry]));
    expect(byId.get('battle-animated:pidgey')?.fallback).toEqual([
      'battle:pidgey',
      'placeholder:art',
    ]);
    expect(byId.get('battle-back:pidgey')?.fallback).toEqual([
      'battle:pidgey',
      'placeholder:art',
    ]);
    expect(byId.get('battle-shiny:pidgey')?.fallback).toEqual([
      'battle:pidgey',
      'placeholder:art',
    ]);
    expect(byId.get('battle-back-shiny:pidgey')?.fallback).toEqual([
      'battle-back:pidgey',
      'battle:pidgey',
      'placeholder:art',
    ]);
    for (const entry of forms.filter((candidate: any) =>
      candidate.id.startsWith('battle-animated:'),
    )) {
      if (entry.id === 'battle-animated:xerneas') {
        expect(entry.format, entry.id).toBe('png');
        expect(entry.file, entry.id).toBe(
          byId.get('battle:xerneas')?.file,
        );
        expect(entry.fallback, entry.id).toEqual([
          'battle:xerneas',
          'placeholder:art',
        ]);
      } else {
        expect(entry.format, entry.id).toBe('gif');
      }
    }
  });

  it('requires a synthesized cry fallback for each slice form', () => {
    const contentDir = copyProductionContent();
    editSource(assetsDirForContent(contentDir), 'cries.json', (value) => {
      const entryId = 'cry-fallback:pidgey';
      const index = value.entries.findIndex((entry: any) => entry.id === entryId);
      expect(index, entryId).toBeGreaterThanOrEqual(0);
      value.entries.splice(index, 1);
    });
    const { result, report } = validate(contentDir);
    expect(result.status).toBe(1);
    expectIssue(report, 'ASSET-MISSING', 'assets.cry-fallback:pidgey');
    expectStructuredIssues(report);
  });

  it('rejects an unknown scope zone and a missing scope file', () => {
    const contentDir = copyProductionContent();
    const assetsDir = assetsDirForContent(contentDir);
    editSource(assetsDir, 'scope.json', (value) => {
      value.coverage.zoneIds = ['missing-zone'];
    });
    let outcome = validate(contentDir);
    expect(outcome.result.status).toBe(1);
    expectIssue(
      outcome.report,
      'ASSET-DANGLING',
      'assets/manifest/scope.json.coverage.zoneIds[0]',
    );

    rmSync(path.join(assetsDir, 'manifest/scope.json'));
    outcome = validate(contentDir);
    expect(outcome.result.status).toBe(1);
    expectIssue(outcome.report, 'ASSET-SCOPE-MISSING', 'assets/manifest/scope.json');
    expectStructuredIssues(outcome.report);
  });

  it('rejects a missing asset directory and a final font without an OFL license', () => {
    const missing = path.join(makeTempDir('missing-assets'), 'does-not-exist');
    let outcome = validate(productionContentPath, ['--assets-dir', missing]);
    expect(outcome.result.status).toBe(1);
    expectIssue(outcome.report, 'ASSET-DIR-MISSING', 'assets');

    const contentDir = copyProductionContent();
    editSource(assetsDirForContent(contentDir), 'font.json', (value) => {
      const entry = value.entries.find((candidate: any) => candidate.id === 'font:body');
      entry.placeholder = false;
      entry.authorship = 'human';
      entry.source = 'Example foundry';
      entry.author = 'Example Author';
      entry.license = 'CC0-1.0';
      entry.url = 'https://example.com/font';
      entry.fallback = ['placeholder:art'];
    });
    outcome = validate(contentDir);
    expect(outcome.result.status).toBe(1);
    expectIssue(outcome.report, 'ASSET-FONT-LICENSE', 'assets.font:body.license');
    expectStructuredIssues(outcome.report);
  });
});
