import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildStaticSite, createStaticServer } from '../tools/static-site';
import {
  cleanupTempDirs,
  makeTempDir,
  runCli,
  snapshotTree,
} from './support/content-fixtures';

afterEach(cleanupTempDirs);

function makeInputs(): { distDir: string; contentDir: string } {
  const contentDir = makeTempDir('static-content');
  const built = runCli('build-fixture', ['--out', contentDir]);
  expect(built.status, built.stderr).toBe(0);
  const distDir = makeTempDir('static-dist');
  mkdirSync(path.join(distDir, 'assets'), { recursive: true });
  mkdirSync(path.join(distDir, 'icons'), { recursive: true });
  writeFileSync(
    path.join(distDir, 'index.html'),
    '<!doctype html><html><body><div id="app"></div><script type="module" src="/assets/index-abc.js"></script></body></html>',
    'utf8',
  );
  writeFileSync(
    path.join(distDir, 'assets', 'index-abc.js'),
    'console.log("shell");',
    'utf8',
  );
  writeFileSync(path.join(distDir, 'sw.js'), 'self.addEventListener("install", () => {});', 'utf8');
  writeFileSync(
    path.join(distDir, 'manifest.webmanifest'),
    '{"name":"PokéWorld","display":"standalone"}',
    'utf8',
  );
  writeFileSync(path.join(distDir, 'icons', 'icon-192.png'), 'icon', 'utf8');
  return { distDir, contentDir };
}

describe('downloadable static build', () => {
  it('copies the app shell and the complete content bundle deterministically', () => {
    const { distDir, contentDir } = makeInputs();
    const outDir = makeTempDir('static-out');
    const first = buildStaticSite({ distDir, contentDir, outDir });
    expect(first.ok).toBe(true);
    expect(first.issues).toEqual([]);
    expect(first.files).toBeGreaterThan(0);

    const tree = snapshotTree(outDir);
    expect(tree['index.html']).toContain('<div id="app">');
    // `snapshotTree` skips the top-level `assets/` directory (the copied
    // vendored corpus), so the app-shell script is asserted directly.
    expect(
      readFileSync(path.join(outDir, 'assets', 'index-abc.js'), 'utf8'),
    ).toBe('console.log("shell");');
    expect(tree['sw.js']).toContain('addEventListener');
    expect(tree['manifest.webmanifest']).toContain('PokéWorld');
    const contentTree = snapshotTree(contentDir);
    expect(tree['content/manifest.json']).toBe(contentTree['manifest.json']);
    for (const [relativePath, contents] of Object.entries(contentTree)) {
      expect(tree[path.join('content', relativePath)], relativePath).toBe(
        contents,
      );
    }

    const secondOut = makeTempDir('static-out');
    const second = buildStaticSite({
      distDir,
      contentDir,
      outDir: secondOut,
    });
    expect(second.ok).toBe(true);
    expect(snapshotTree(secondOut)).toEqual(tree);
    const third = buildStaticSite({ distDir, contentDir, outDir });
    expect(third.ok).toBe(true);
    expect(snapshotTree(outDir)).toEqual(tree);
  });

  it('serves the static build over a plain HTTP server without Vite', async () => {
    const { distDir, contentDir } = makeInputs();
    const outDir = makeTempDir('static-serve');
    expect(buildStaticSite({ distDir, contentDir, outDir }).ok).toBe(true);
    const server = createStaticServer(outDir);
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const address = server.address();
    if (address === null || typeof address === 'string') {
      throw new Error('expected a TCP address');
    }
    const base = `http://127.0.0.1:${address.port}`;
    try {
      const index = await fetch(`${base}/`);
      expect(index.status).toBe(200);
      expect(index.headers.get('content-type')).toContain('text/html');
      expect(await index.text()).toContain('<div id="app">');

      const manifest = await fetch(`${base}/content/manifest.json`);
      expect(manifest.status).toBe(200);
      expect(manifest.headers.get('content-type')).toContain(
        'application/json',
      );
      expect(await manifest.text()).toBe(
        snapshotTree(outDir)['content/manifest.json'],
      );

      const shell = await fetch(`${base}/assets/index-abc.js`);
      expect(shell.status).toBe(200);
      expect(shell.headers.get('content-type')).toContain('javascript');

      const missing = await fetch(`${base}/content/nope.json`);
      expect(missing.status).toBe(404);
      const traverse = await fetch(`${base}/..%2Fpackage.json`);
      expect(traverse.status).toBe(404);
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
  });

  it('fails truthfully for missing inputs and refuses unsafe output locations', () => {
    const { distDir, contentDir } = makeInputs();
    expect(
      buildStaticSite({
        distDir,
        contentDir: path.join(contentDir, 'missing'),
        outDir: makeTempDir('static-out'),
      }),
    ).toMatchObject({
      ok: false,
      issues: [expect.objectContaining({ code: 'STATIC-CONTENT-MISSING' })],
    });
    expect(
      buildStaticSite({
        distDir,
        contentDir,
        outDir: distDir,
      }),
    ).toMatchObject({
      ok: false,
      issues: [expect.objectContaining({ code: 'STATIC-OUTPUT-UNSAFE' })],
    });
  });
});
