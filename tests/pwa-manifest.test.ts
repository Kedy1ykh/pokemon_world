import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  OFFLINE_CONTENT_CACHE_PREFIX,
  OFFLINE_CONTENT_META_CACHE_NAME,
  OFFLINE_SHELL_CACHE_PREFIX,
} from '@pokeworld/adapters/browser';
import { repoRoot } from './support/content-fixtures';

const webRoot = path.join(repoRoot, 'apps/web');

interface ManifestIcon {
  readonly src: string;
  readonly sizes: string;
  readonly type: string;
  readonly purpose?: string;
}

function pngSize(filePath: string): { width: number; height: number } {
  const bytes = readFileSync(filePath);
  expect(bytes.subarray(0, 8)).toEqual(
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  );
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
  };
}

describe('installable PWA manifest', () => {
  it('declares the app identity, standalone display, and local 192/512 icons', () => {
    const manifest = JSON.parse(
      readFileSync(path.join(webRoot, 'public/manifest.webmanifest'), 'utf8'),
    ) as {
      name: string;
      short_name: string;
      start_url: string;
      scope: string;
      display: string;
      icons: ManifestIcon[];
    };
    expect(manifest).toMatchObject({
      name: 'PokéWorld',
      short_name: 'PokéWorld',
      start_url: './',
      scope: './',
      display: 'standalone',
    });
    const icons = manifest.icons;
    expect(icons.map((icon) => icon.sizes).sort()).toEqual([
      '192x192',
      '512x512',
      '512x512',
    ]);
    expect(icons.some((icon) => icon.purpose === 'maskable')).toBe(true);
    for (const icon of icons) {
      expect(icon.type).toBe('image/png');
      expect(icon.src).not.toMatch(/^https?:/);
      const file = path.join(webRoot, 'public', icon.src);
      expect(existsSync(file), icon.src).toBe(true);
      const [width, height] = icon.sizes.split('x').map(Number);
      expect(pngSize(file)).toEqual({ width, height });
    }
    const html = readFileSync(path.join(webRoot, 'index.html'), 'utf8');
    expect(html).toContain('rel="manifest" href="/manifest.webmanifest"');
    expect(html).toContain('name="theme-color"');
  });

  it('points the service worker and offline-pack writer at the same cache', () => {
    const config = readFileSync(
      path.join(webRoot, 'vite.config.ts'),
      'utf8',
    );
    expect(config).toContain('VitePWA(');
    expect(config).toContain("strategies: 'injectManifest'");
    expect(config).toContain("filename: 'sw.js'");
    const worker = readFileSync(path.join(webRoot, 'sw.js'), 'utf8');
    expect(worker).toContain('self.__WB_MANIFEST');
    expect(worker).toContain(
      `const SHELL_CACHE_PREFIX = '${OFFLINE_SHELL_CACHE_PREFIX}'`,
    );
    expect(worker).toContain(
      `const CONTENT_CACHE_PREFIX = '${OFFLINE_CONTENT_CACHE_PREFIX}'`,
    );
    expect(worker).toContain(
      `const CONTENT_META_CACHE = '${OFFLINE_CONTENT_META_CACHE_NAME}'`,
    );
    expect(worker).toContain("'content/__offline-meta__'");
  });
});
