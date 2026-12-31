import { randomBytes } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  canonicalJson,
  computeContentVersion,
  sha256Hex,
  utf8ByteLength,
} from '@pokeworld/core';
import {
  APP_SHELL_BUDGET_GZIP_BYTES,
  AUDIO_BUDGET_BYTES,
  BOOT_BUDGET_GZIP_BYTES,
  MAP_CHUNK_BUDGET_GZIP_BYTES,
  runSizeCheck,
} from '../tools/size-check';
import {
  cleanupTempDirs,
  makeTempDir,
  runCli,
} from './support/content-fixtures';

afterEach(cleanupTempDirs);

function writeContentBundle(
  contentDir: string,
  chunks: { id: string; dependencies: string[]; records: Record<string, unknown> }[],
  familyId = 'fixture-records',
): void {
  mkdirSync(path.join(contentDir, 'chunks'), { recursive: true });
  const manifestChunks = chunks
    .map((chunk) => {
      const payload = {
        chunkId: chunk.id,
        familyId: 'fixture-records',
        schemaVersion: 1,
        records: chunk.records,
      };
      const text = canonicalJson(payload);
      const digest = sha256Hex(text);
      writeFileSync(path.join(contentDir, 'chunks', `${digest}.json`), text, 'utf8');
      return {
        id: chunk.id,
        contentHash: `sha256-${digest}`,
        byteSize: utf8ByteLength(text),
        dependencies: [...chunk.dependencies].sort(),
      };
    })
    .sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  const recordIndex: Record<string, string> = {};
  for (const chunk of chunks) {
    for (const recordId of Object.keys(chunk.records)) recordIndex[recordId] = chunk.id;
  }
  const body = {
    formatVersion: 1 as const,
    bootChunks: ['boot'],
    chunks: manifestChunks,
    families: [
      {
        id: familyId,
        schemaVersion: 1,
        records: Object.fromEntries(
          Object.entries(recordIndex).sort(([left], [right]) =>
            left < right ? -1 : left > right ? 1 : 0,
          ),
        ),
      },
    ],
  };
  const manifest = { ...body, contentVersion: computeContentVersion(body) };
  writeFileSync(path.join(contentDir, 'manifest.json'), canonicalJson(manifest), 'utf8');
}

describe('deterministic size checks', () => {
  it('reports the shell and boot-content budgets deterministically', () => {
    const contentDir = makeTempDir();
    const built = runCli('build-fixture', ['--out', contentDir]);
    expect(built.status).toBe(0);

    const distDir = makeTempDir();
    mkdirSync(path.join(distDir, 'assets'), { recursive: true });
    writeFileSync(path.join(distDir, 'index.html'), '<!doctype html><div id="app"></div>', 'utf8');
    writeFileSync(path.join(distDir, 'assets', 'main.js'), 'console.log("shell");', 'utf8');

    const first = runSizeCheck({ distDir, contentDir });
    expect(first.ok).toBe(true);
    expect(first.checks).toEqual([
      {
        id: 'app-shell',
        budgetGzipBytes: APP_SHELL_BUDGET_GZIP_BYTES,
        actualGzipBytes: expect.any(Number),
        files: 2,
      },
      {
        id: 'boot-content',
        budgetGzipBytes: BOOT_BUDGET_GZIP_BYTES,
        actualGzipBytes: expect.any(Number),
        files: 1,
      },
    ]);
    expect(runSizeCheck({ distDir, contentDir })).toEqual(first);
  });

  it('fails with a stable code when the app shell exceeds its budget', () => {
    const distDir = makeTempDir();
    writeFileSync(path.join(distDir, 'shell.bin'), randomBytes(700 * 1024));
    const report = runSizeCheck({ distDir });
    expect(report.ok).toBe(false);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'SIZE-SHELL-BUDGET',
        severity: 'error',
        expected: APP_SHELL_BUDGET_GZIP_BYTES,
      }),
    );
  });

  it('fails with a stable code when the shell ships Phaser physics', () => {
    const distDir = makeTempDir();
    writeFileSync(
      path.join(distDir, 'shell.js'),
      'const plugin = "ArcadePhysics";',
      'utf8',
    );
    const report = runSizeCheck({ distDir });
    expect(report.ok).toBe(false);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'SIZE-PHASER-PHYSICS',
        severity: 'error',
        location: 'shell.js',
      }),
    );
  });

  it('counts transitive boot dependencies toward the boot budget', () => {
    const contentDir = makeTempDir();
    writeContentBundle(contentDir, [
      { id: 'boot', dependencies: ['dep'], records: { b: { value: 2 } } },
      { id: 'dep', dependencies: [], records: { a: { value: 1 } } },
    ]);
    const distDir = makeTempDir();
    writeFileSync(path.join(distDir, 'index.html'), '<!doctype html>', 'utf8');
    const report = runSizeCheck({ distDir, contentDir });
    expect(report.ok).toBe(true);
    expect(report.checks.find((check) => check.id === 'boot-content')?.files).toBe(2);
  });

  it('fails with a stable code when boot content exceeds its budget in a temp content dir', () => {
    const contentDir = makeTempDir();
    writeContentBundle(contentDir, [
      {
        id: 'boot',
        dependencies: [],
        records: { payload: { value: randomBytes(2 * 1024 * 1024).toString('base64') } },
      },
    ]);
    const distDir = makeTempDir();
    writeFileSync(path.join(distDir, 'index.html'), '<!doctype html>', 'utf8');
    const report = runSizeCheck({ distDir, contentDir });
    expect(report.ok).toBe(false);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'SIZE-BOOT-BUDGET',
        severity: 'error',
        expected: BOOT_BUDGET_GZIP_BYTES,
      }),
    );
    expect(
      report.checks.find((check) => check.id === 'app-shell')?.actualGzipBytes,
    ).toBeLessThanOrEqual(APP_SHELL_BUDGET_GZIP_BYTES);
  });

  it('fails when the production output or content manifest is missing', () => {
    const missing = path.join(makeTempDir(), 'missing');
    const report = runSizeCheck({ distDir: missing, contentDir: missing });
    expect(report.ok).toBe(false);
    expect(report.issues.map((issue) => issue.code).sort()).toEqual([
      'SIZE-CONTENT-MISSING',
      'SIZE-DIST-MISSING',
    ]);
  });

  function writeAudioBundle(audioBytes: number): {
    contentDir: string;
    distDir: string;
  } {
    const contentDir = makeTempDir();
    const distDir = makeTempDir();
    writeFileSync(path.join(distDir, 'index.html'), '<!doctype html>', 'utf8');
    mkdirSync(path.join(contentDir, 'assets', 'audio'), { recursive: true });
    mkdirSync(path.join(contentDir, 'assets', 'art'), { recursive: true });
    writeFileSync(
      path.join(contentDir, 'assets', 'audio', 'field.ogg'),
      randomBytes(audioBytes),
    );
    // Art files are not part of the first-build audio package.
    writeFileSync(
      path.join(contentDir, 'assets', 'art', 'background.png'),
      randomBytes(1024 * 1024),
    );
    const audioRecord = (id: string, file: string, source?: string) => ({
      id,
      file,
      ...(source === undefined ? {} : { source }),
      audio: {
        durationSeconds: 60,
        loop: true,
        loopStartSeconds: 0,
        loopEndSeconds: 59,
      },
    });
    writeContentBundle(
      contentDir,
      [
        {
          id: 'boot',
          dependencies: [],
          records: {
            // Two first-build logical entries share one vendored file; the
            // package size must count the file once, not once per entry.
            'music:field-hearthplain': audioRecord(
              'music:field-hearthplain',
              'audio/field.ogg',
            ),
            'music:title': audioRecord(
              'music:title',
              'audio/field.ogg',
            ),
            'env:hearthplain-backdrop': {
              id: 'env:hearthplain-backdrop',
              file: 'art/background.png',
            },
          },
        },
      ],
      'assets',
    );
    return { contentDir, distDir };
  }

  it('enforces the first-build audio budget over unique audio files', () => {
    const { contentDir, distDir } = writeAudioBundle(4096);
    const report = runSizeCheck({ distDir, contentDir });
    expect(report.ok).toBe(true);
    expect(report.checks).toContainEqual({
      id: 'first-build-audio',
      budgetBytes: AUDIO_BUDGET_BYTES,
      actualBytes: 4096,
      files: 1,
    });
    expect(report.checks).toContainEqual({
      id: 'full-corpus-audio',
      actualBytes: 4096,
      files: 1,
    });
  });

  it('fails with a stable code when the first-build audio exceeds its budget', () => {
    const { contentDir, distDir } = writeAudioBundle(AUDIO_BUDGET_BYTES + 1);
    const report = runSizeCheck({ distDir, contentDir });
    expect(report.ok).toBe(false);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'SIZE-AUDIO-BUDGET',
        severity: 'error',
        expected: AUDIO_BUDGET_BYTES,
        actual: AUDIO_BUDGET_BYTES + 1,
      }),
    );
    expect(report.checks).toContainEqual({
      id: 'first-build-audio',
      budgetBytes: AUDIO_BUDGET_BYTES,
      actualBytes: AUDIO_BUDGET_BYTES + 1,
      files: 1,
    });
  });

  it('fails when a manifest audio file is missing from the build output', () => {
    const { contentDir, distDir } = writeAudioBundle(4096);
    const missing = path.join(contentDir, 'assets', 'audio', 'field.ogg');
    rmSync(missing);
    const report = runSizeCheck({ distDir, contentDir });
    expect(report.ok).toBe(false);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'SIZE-AUDIO-FILE-MISSING',
        severity: 'error',
        location: 'assets/audio/field.ogg',
      }),
    );
  });

  it('reports the full cry corpus without charging it to first-build audio', () => {
    const contentDir = makeTempDir();
    const distDir = makeTempDir();
    writeFileSync(path.join(distDir, 'index.html'), '<!doctype html>', 'utf8');
    mkdirSync(path.join(contentDir, 'assets', 'audio'), { recursive: true });
    writeFileSync(
      path.join(contentDir, 'assets', 'audio', 'slice.ogg'),
      randomBytes(4096),
    );
    writeFileSync(
      path.join(contentDir, 'assets', 'audio', 'full.ogg'),
      randomBytes(AUDIO_BUDGET_BYTES + 1),
    );
    const audioRecord = (id: string, file: string, source?: string) => ({
      id,
      file,
      ...(source === undefined ? {} : { source }),
      audio: {
        durationSeconds: 0.6,
        loop: false,
        loopStartSeconds: 0,
        loopEndSeconds: 0.6,
      },
    });
    writeContentBundle(
      contentDir,
      [
        {
          id: 'boot',
          dependencies: [],
          records: {
            // A slice form's cries stay in the first-build package.
            'cry:pidgey': audioRecord('cry:pidgey', 'audio/slice.ogg'),
            'cry-fallback:pidgey': audioRecord(
              'cry-fallback:pidgey',
              'audio/slice.ogg',
              'AI-generated synthesized cry fallback for #86',
            ),
            'music:title': audioRecord('music:title', 'audio/slice.ogg'),
            // Non-slice forms are full-corpus audio and have no cap here.
            'cry:bulbasaur': audioRecord(
              'cry:bulbasaur',
              'audio/full.ogg',
            ),
          },
        },
      ],
      'assets',
    );

    const report = runSizeCheck({ distDir, contentDir });
    expect(report.ok).toBe(true);
    expect(report.issues).toEqual([]);
    expect(report.checks).toContainEqual({
      id: 'first-build-audio',
      budgetBytes: AUDIO_BUDGET_BYTES,
      actualBytes: 4096,
      files: 1,
    });
    const full = report.checks.find(
      (check) => check.id === 'full-corpus-audio',
    );
    expect(full).toEqual({
      id: 'full-corpus-audio',
      actualBytes: AUDIO_BUDGET_BYTES + 1 + 4096,
      files: 2,
    });
  });

  it('gives each runtime map chunk its own gzip budget', () => {
    const contentDir = makeTempDir();
    writeContentBundle(
      contentDir,
      [
        { id: 'boot', dependencies: [], records: {} },
        {
          id: 'map-over',
          dependencies: [],
          records: { huge: { payload: randomBytes(2 * 1024 * 1024).toString('base64') } },
        },
      ],
      'maps',
    );
    const distDir = makeTempDir();
    writeFileSync(path.join(distDir, 'index.html'), '<!doctype html>', 'utf8');
    const report = runSizeCheck({ distDir, contentDir });
    expect(report.ok).toBe(false);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'SIZE-MAP-BUDGET',
        severity: 'error',
        expected: MAP_CHUNK_BUDGET_GZIP_BYTES,
      }),
    );
    expect(
      report.checks.find((check) => check.id === 'runtime-map:map-over'),
    ).toMatchObject({
      budgetGzipBytes: MAP_CHUNK_BUDGET_GZIP_BYTES,
      files: 1,
    });
    expect(report.checks.some((check) => check.id === 'runtime-map:boot')).toBe(false);
  });
});
