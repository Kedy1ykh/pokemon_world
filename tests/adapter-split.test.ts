import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BrowserChunkSource } from '@pokeworld/adapters/browser';
import { DirectoryChunkSource, MemoryChunkSource } from '@pokeworld/adapters';
import { repoRoot } from './support/content-fixtures';

const adaptersSource = path.join(repoRoot, 'packages/adapters/src');
const adaptersRoot = path.join(repoRoot, 'packages/adapters');

function specifiers(filePath: string): string[] {
  const source = readFileSync(filePath, 'utf8');
  const found: string[] = [];
  for (const match of source.matchAll(
    /(?:import|export)[^'"]*?from\s*['"]([^'"]+)['"]/g,
  )) {
    found.push(match[1]!);
  }
  for (const match of source.matchAll(/import\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    found.push(match[1]!);
  }
  return found;
}

function resolveRelative(fromFile: string, specifier: string): string {
  const base = path.resolve(path.dirname(fromFile), specifier);
  for (const candidate of [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx'),
  ]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  throw new Error(`Cannot resolve ${specifier} from ${fromFile}`);
}

function browserGraph(): { files: string[]; external: string[] } {
  const files = new Set<string>();
  const external = new Set<string>();
  const visit = (filePath: string): void => {
    if (files.has(filePath)) return;
    files.add(filePath);
    for (const specifier of specifiers(filePath)) {
      if (specifier.startsWith('.')) {
        visit(resolveRelative(filePath, specifier));
      } else {
        external.add(specifier);
      }
    }
  };
  visit(path.join(adaptersSource, 'browser.ts'));
  return { files: [...files].sort(), external: [...external].sort() };
}

describe('adapter entry split', () => {
  it('keeps the M0 node entry and exposes separate node, browser and audio subpaths', () => {
    const manifest = JSON.parse(
      readFileSync(path.join(adaptersRoot, 'package.json'), 'utf8'),
    );
    expect(Object.keys(manifest.exports).sort()).toEqual([
      '.',
      './audio',
      './browser',
      './node',
      './scenes',
    ]);
    expect(manifest.dependencies['@pokeworld/application']).toBe('workspace:*');
    expect(MemoryChunkSource).toBeTypeOf('function');
    expect(DirectoryChunkSource).toBeTypeOf('function');
  });

  it('never pulls a Node built-in into the browser import graph', () => {
    const { files, external } = browserGraph();
    expect(files.length).toBeGreaterThan(1);
    for (const file of files) {
      expect(path.relative(adaptersRoot, file), file).not.toContain(
        'directory-chunk-source',
      );
      for (const specifier of specifiers(file)) {
        expect(specifier.startsWith('node:'), `${file} -> ${specifier}`).toBe(false);
      }
    }
    expect(external).not.toContain('node:fs');
    expect(external).not.toContain('node:fs/promises');
    expect(external).not.toContain('node:path');
    const browserLibraries = new Set([
      'react',
      'react-dom',
      'react/jsx-runtime',
      'idb',
      'phaser',
    ]);
    for (const specifier of external) {
      expect(
        specifier.startsWith('@pokeworld/') ||
          specifier === 'zod' ||
          browserLibraries.has(specifier),
        specifier,
      ).toBe(true);
    }
    // #71 adds the browser UI and the IndexedDB save service to this graph.
    expect(external).toContain('react');
    expect(external).toContain('idb');
  });

  it('keeps the web shell on the browser subpath and makes no network request', () => {
    const shellFiles = [
      path.join(repoRoot, 'apps/web/src/main.tsx'),
      path.join(repoRoot, 'apps/web/src/audio-shell.ts'),
    ];
    for (const file of shellFiles) {
      for (const specifier of specifiers(file)) {
        expect(specifier).not.toBe('@pokeworld/adapters');
        expect(specifier).not.toBe('@pokeworld/adapters/node');
      }
    }
    const shell = readFileSync(shellFiles[1]!, 'utf8');
    expect(shell).toContain('@pokeworld/adapters/browser');
    expect(shell).not.toMatch(/https?:\/\//);
  });

  it('loads local manifests and hashed chunks through the browser chunk source', async () => {
    const requests: string[] = [];
    const source = new BrowserChunkSource('https://local.test/content', {
      fetcher: async (url) => {
        requests.push(url);
        if (url.endsWith('/manifest.json')) {
          return new Response('{"formatVersion":1}', { status: 200 });
        }
        return new Response('{"chunk":true}', { status: 200 });
      },
    });
    await expect(source.loadManifest()).resolves.toEqual({ formatVersion: 1 });
    const digest = 'a'.repeat(64);
    await expect(
      source.loadChunk({ id: 'assets-boot', contentHash: `sha256-${digest}` }),
    ).resolves.toBe('{"chunk":true}');
    expect(requests).toEqual([
      'https://local.test/content/manifest.json',
      `https://local.test/content/chunks/${digest}.json`,
    ]);
  });
});
