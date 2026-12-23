import { createHash } from 'node:crypto';
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DirectoryChunkSource } from '@pokeworld/adapters';
import { openContent } from '@pokeworld/application';
import {
  FIXTURE_FAMILY_ID,
  fixtureRecordSchema,
  type FixtureReport,
} from '@pokeworld/content-pipeline';
import {
  ContentLoader,
  type ChunkSource,
  type ContentChunkDescriptor,
  type ContentManifest,
} from '@pokeworld/core';
import {
  chunkFile,
  cleanupTempDirs,
  editJson,
  makeTempDir,
  repoRoot,
  runCli,
  snapshotTree,
} from './support/content-fixtures';

const fixtureRoot = path.join(repoRoot, 'packages/content-pipeline/fixtures/fixture-family');
afterEach(cleanupTempDirs);

function parseReport(stdout: string): FixtureReport {
  return JSON.parse(stdout) as FixtureReport;
}

function copyFixture(): string {
  const dir = makeTempDir();
  cpSync(fixtureRoot, dir, { recursive: true });
  return dir;
}

class RecordingSource implements ChunkSource {
  readonly loaded: ContentChunkDescriptor[] = [];

  constructor(private readonly inner: ChunkSource) {}

  async loadChunk(chunk: ContentChunkDescriptor): Promise<string> {
    this.loaded.push(chunk);
    return this.inner.loadChunk(chunk);
  }
}

describe('content pipeline seam', () => {
  it('imports the pinned fixture through canonical, override, and design layers and loads it by logical ID', async () => {
    const outDir = makeTempDir();
    const result = runCli('build-fixture', ['--out', outDir]);
    expect(result.status).toBe(0);

    const report = parseReport(result.stdout);
    expect(report).toMatchObject({
      ok: true,
      scope: 'test-fixture',
      issues: [],
      counts: { records: 3, chunks: 2, bootChunks: 1 },
    });
    expect(report.contentVersion).toMatch(/^sha256-[0-9a-f]{64}$/);

    const manifest = JSON.parse(
      readFileSync(path.join(outDir, 'manifest.json'), 'utf8'),
    ) as ContentManifest;
    expect(manifest.contentVersion).toBe(report.contentVersion);
    const fixtureFamily = manifest.families.find(
      (family) => family.id === FIXTURE_FAMILY_ID,
    )!;
    const bootChunks = new Set(manifest.bootChunks);
    const chunkIds = new Set(manifest.chunks.map((chunk) => chunk.id));
    for (const recordId of ['alpha', 'beta']) {
      const chunkId = fixtureFamily.records[recordId];
      expect(chunkId, recordId).toBeDefined();
      expect(bootChunks.has(chunkId!), recordId).toBe(true);
    }
    const lazyChunkId = fixtureFamily.records.gamma;
    expect(lazyChunkId).toBeDefined();
    expect(bootChunks.has(lazyChunkId!)).toBe(false);
    for (const chunkId of Object.values(fixtureFamily.records)) {
      expect(chunkIds.has(chunkId), chunkId).toBe(true);
    }

    for (const chunk of manifest.chunks) {
      const bytes = readFileSync(chunkFile(outDir, chunk.contentHash), 'utf8');
      const hash = `sha256-${createHash('sha256').update(bytes, 'utf8').digest('hex')}`;
      expect(hash).toBe(chunk.contentHash);
      expect(Buffer.byteLength(bytes, 'utf8')).toBe(chunk.byteSize);
    }
    for (const chunk of manifest.chunks) {
      expect([...chunk.dependencies].sort()).toEqual(chunk.dependencies);
      for (const dependency of chunk.dependencies) {
        expect(chunkIds.has(dependency), dependency).toBe(true);
      }
    }

    const source = new RecordingSource(new DirectoryChunkSource(path.join(outDir, 'chunks')));
    const session = await openContent(manifest, source);
    expect(session.contentVersion).toBe(report.contentVersion);
    expect(source.loaded.map((chunk) => chunk.id).sort()).toEqual(
      [...manifest.bootChunks].sort(),
    );

    await expect(session.getRecord(FIXTURE_FAMILY_ID, 'alpha', fixtureRecordSchema)).resolves.toEqual({
      id: 'alpha',
      displayName: 'Alpha',
      power: 11,
      tags: ['ember'],
      notes: 'Canonical note',
      design: { role: 'starter' },
    });
    await expect(session.getRecord(FIXTURE_FAMILY_ID, 'beta', fixtureRecordSchema)).resolves.toEqual({
      id: 'beta',
      displayName: 'Beta',
      power: 20,
      tags: ['tide'],
      design: { role: 'wild' },
    });
    expect(source.loaded).toHaveLength(1);

    await expect(session.getRecord(FIXTURE_FAMILY_ID, 'gamma', fixtureRecordSchema)).resolves.toEqual({
      id: 'gamma',
      displayName: 'Gamma',
      power: 30,
      tags: ['thunder'],
      design: { role: 'wild' },
    });
    expect(new Set(source.loaded.map((chunk) => chunk.id))).toEqual(
      new Set([...manifest.bootChunks, lazyChunkId!]),
    );

    await expect(
      session.getRecord(FIXTURE_FAMILY_ID, 'missing', fixtureRecordSchema),
    ).rejects.toMatchObject({ code: 'CONTENT-UNKNOWN-RECORD' });
    await expect(
      session.getRecord('other-family', 'alpha', fixtureRecordSchema),
    ).rejects.toMatchObject({ code: 'CONTENT-UNKNOWN-FAMILY' });
  });

  it('produces byte-identical output with the same content version on repeat and embeds no timestamps', () => {
    const firstOut = makeTempDir();
    const secondOut = makeTempDir();
    const first = runCli('build-fixture', ['--out', firstOut]);
    const second = runCli('build-fixture', ['--out', secondOut]);
    expect(first.status).toBe(0);
    expect(second.status).toBe(0);

    const firstReport = parseReport(first.stdout);
    const secondReport = parseReport(second.stdout);
    expect(secondReport.contentVersion).toBe(firstReport.contentVersion);
    const firstTree = snapshotTree(firstOut);
    expect(snapshotTree(secondOut)).toEqual(firstTree);

    const generated = Object.values(firstTree).join('\n');
    expect(generated).not.toContain('2026-12-23');
    expect(generated).not.toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:/);
  });

  it('validates the fixture without writing generated output', () => {
    const result = runCli('validate-fixture');
    expect(result.status).toBe(0);
    const report = parseReport(result.stdout);
    expect(report).toMatchObject({
      ok: true,
      scope: 'test-fixture',
      issues: [],
      counts: { records: 3, chunks: 2, bootChunks: 1 },
    });
    expect(report.contentVersion).toMatch(/^sha256-[0-9a-f]{64}$/);
  });

  it('rejects a stale override with a structured error', () => {
    const fixtureDir = copyFixture();
    editJson(path.join(fixtureDir, 'overrides.json'), (value) => {
      value.overrides[0].value = 10;
    });
    const outDir = makeTempDir();
    const result = runCli('build-fixture', ['--fixture-dir', fixtureDir, '--out', outDir]);
    expect(result.status).toBe(1);
    const report = parseReport(result.stdout);
    expect(report.ok).toBe(false);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'CONTENT-OVERRIDE-STALE',
        severity: 'error',
        location: 'overrides.overrides[0]',
      }),
    );
    expect(existsSync(path.join(outDir, 'manifest.json'))).toBe(false);
  });

  it('rejects duplicate entity-and-field overrides with a structured error', () => {
    const fixtureDir = copyFixture();
    editJson(path.join(fixtureDir, 'overrides.json'), (value) => {
      value.overrides.push({ ...value.overrides[0] });
    });
    const outDir = makeTempDir();
    const result = runCli('build-fixture', ['--fixture-dir', fixtureDir, '--out', outDir]);
    expect(result.status).toBe(1);
    const report = parseReport(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'CONTENT-OVERRIDE-DUPLICATE',
        location: 'overrides.overrides[2]',
      }),
    );
  });

  it('fails when the pinned snapshot no longer matches its lock hash', () => {
    const fixtureDir = copyFixture();
    editJson(path.join(fixtureDir, 'snapshot/fixture-records.json'), (value) => {
      value.entries[0].power = 999;
    });
    const outDir = makeTempDir();
    const result = runCli('build-fixture', ['--fixture-dir', fixtureDir, '--out', outDir]);
    expect(result.status).toBe(1);
    const report = parseReport(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'FIXTURE-LOCK-MISMATCH',
        location: 'lock.sources[0].files.snapshot/fixture-records.json',
      }),
    );
  });

  it('fails when a record has no design-layer ruling', () => {
    const fixtureDir = copyFixture();
    editJson(path.join(fixtureDir, 'design.json'), (value) => {
      delete value.records.gamma;
    });
    const outDir = makeTempDir();
    const result = runCli('build-fixture', ['--fixture-dir', fixtureDir, '--out', outDir]);
    expect(result.status).toBe(1);
    const report = parseReport(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'CONTENT-DESIGN-MISSING',
        location: 'design.records.gamma',
      }),
    );
  });

  it('clears previously generated output when a later build fails', () => {
    const fixtureDir = copyFixture();
    const outDir = makeTempDir();
    expect(runCli('build-fixture', ['--fixture-dir', fixtureDir, '--out', outDir]).status).toBe(0);
    expect(existsSync(path.join(outDir, 'manifest.json'))).toBe(true);

    editJson(path.join(fixtureDir, 'overrides.json'), (value) => {
      value.overrides[0].value = 10;
    });
    const result = runCli('build-fixture', ['--fixture-dir', fixtureDir, '--out', outDir]);
    expect(result.status).toBe(1);
    const report = parseReport(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({ code: 'CONTENT-OVERRIDE-STALE' }),
    );
    expect(existsSync(path.join(outDir, 'manifest.json'))).toBe(false);
    expect(existsSync(path.join(outDir, 'chunks'))).toBe(false);
  });

  it('rejects a manifest whose content version was tampered with', () => {
    const outDir = makeTempDir();
    expect(runCli('build-fixture', ['--out', outDir]).status).toBe(0);
    const manifest = JSON.parse(
      readFileSync(path.join(outDir, 'manifest.json'), 'utf8'),
    ) as ContentManifest;
    const tampered = { ...manifest, contentVersion: `sha256-${'0'.repeat(64)}` };

    let thrown: unknown;
    try {
      ContentLoader.create(tampered, new DirectoryChunkSource(path.join(outDir, 'chunks')));
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toMatchObject({ code: 'CONTENT-MANIFEST-INVALID' });
  });

  it('rejects a chunk whose bytes do not match its content address', async () => {
    const outDir = makeTempDir();
    expect(runCli('build-fixture', ['--out', outDir]).status).toBe(0);
    const manifest = JSON.parse(
      readFileSync(path.join(outDir, 'manifest.json'), 'utf8'),
    ) as ContentManifest;
    const bootRecordChunk = manifest.families.find(
      (family) => family.id === FIXTURE_FAMILY_ID,
    )!.records.alpha;
    const boot = manifest.chunks.find((chunk) => chunk.id === bootRecordChunk);
    if (!boot) throw new Error('missing boot chunk');
    writeFileSync(chunkFile(outDir, boot.contentHash), '{"tampered":true}', 'utf8');

    await expect(
      openContent(manifest, new DirectoryChunkSource(path.join(outDir, 'chunks'))),
    ).rejects.toMatchObject({ code: 'CONTENT-CHUNK-INTEGRITY' });
  });
});
