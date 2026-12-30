import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { scanAcceptanceBuild } from '../tools/acceptance-scan';
import {
  cleanupTempDirs,
  makeTempDir,
} from './support/content-fixtures';

afterEach(cleanupTempDirs);

function writeDist(
  files: Record<string, string>,
): string {
  const dist = makeTempDir('acceptance-dist');
  for (const [relative, contents] of Object.entries(files)) {
    const target = path.join(dist, relative);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, contents, 'utf8');
  }
  return dist;
}

describe('acceptance release-build scan', () => {
  it('passes a clean production shell and acceptance build with the bridge', () => {
    const clean = writeDist({
      'index.html': '<!doctype html><div id="app"></div>',
      'assets/app.js':
        'function createAcceptanceRuntime() { return null; } console.log("production shell");',
    });
    const absent = scanAcceptanceBuild({ distDirs: [clean], expect: 'absent' });
    expect(absent.ok).toBe(true);
    expect(absent.findings).toEqual([]);
    expect(absent.issues).toEqual([]);

    const acceptance = writeDist({
      'index.html': '<!doctype html><div id="app"></div>',
      'assets/app.js':
        'globalThis.__POKEWORLD_ACCEPTANCE_BRIDGE__ = { seedSession() {} };',
    });
    const present = scanAcceptanceBuild({
      distDirs: [acceptance],
      expect: 'present',
    });
    expect(present.ok).toBe(true);
    expect(present.findings).toContainEqual(
      expect.objectContaining({
        marker: '__POKEWORLD_ACCEPTANCE_BRIDGE__',
      }),
    );
  });

  it('fails the release scan when any bridge or build-flag marker is present', () => {
    const dirty = writeDist({
      'assets/app.js': 'const bridge = createAcceptanceBridge();',
      'assets/nested.js':
        'globalThis.__POKEWORLD_ACCEPTANCE_BRIDGE__ = 1; globalThis.__POKEWORLD_ACCEPTANCE_PILOT__ = {};',
    });
    const report = scanAcceptanceBuild({
      distDirs: [dirty],
      expect: 'absent',
    });
    expect(report.ok).toBe(false);
    expect(
      report.issues.filter((issue) => issue.code === 'ACCEPTANCE-RELEASE-MARKER')
        .length,
    ).toBeGreaterThanOrEqual(2);
    expect(report.findings.map((finding) => finding.marker)).toEqual(
      expect.arrayContaining([
        '__POKEWORLD_ACCEPTANCE_BRIDGE__',
        '__POKEWORLD_ACCEPTANCE_PILOT__',
        'createAcceptanceBridge',
      ]),
    );
  });

  it('fails when an acceptance build does not carry the bridge', () => {
    const dist = writeDist({
      'index.html': '<!doctype html>',
      'assets/app.js': 'console.log("no bridge");',
    });
    const report = scanAcceptanceBuild({ distDirs: [dist], expect: 'present' });
    expect(report.ok).toBe(false);
    expect(report.issues).toContainEqual(
      expect.objectContaining({ code: 'ACCEPTANCE-BUILD-BRIDGE-MISSING' }),
    );
  });

  it('fails truthfully for missing or empty output directories', () => {
    const missing = scanAcceptanceBuild({
      distDirs: [path.join(makeTempDir('acceptance-missing'), 'nope')],
      expect: 'absent',
    });
    expect(missing.ok).toBe(false);
    expect(missing.issues[0]?.code).toBe('ACCEPTANCE-SCAN-DIST-MISSING');

    const empty = makeTempDir('acceptance-empty');
    const report = scanAcceptanceBuild({
      distDirs: [empty],
      expect: 'absent',
    });
    expect(report.ok).toBe(false);
    expect(report.issues[0]?.code).toBe('ACCEPTANCE-SCAN-DIST-EMPTY');
  });
});
