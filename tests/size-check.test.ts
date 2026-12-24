import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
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
