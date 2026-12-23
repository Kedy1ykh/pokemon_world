import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { runArchitectureCheck } from '../tools/arch-check';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeWorkspace(
  packages: Record<string, { manifest: unknown; source: string }>,
): string {
  const parent = path.join(repoRoot, '.generated', 'tests');
  mkdirSync(parent, { recursive: true });
  const root = mkdtempSync(path.join(parent, 'arch-'));
  for (const [directory, contents] of Object.entries(packages)) {
    const packageDirectory = path.join(root, 'packages', directory);
    mkdirSync(path.join(packageDirectory, 'src'), { recursive: true });
    writeFileSync(
      path.join(packageDirectory, 'package.json'),
      JSON.stringify(contents.manifest),
      'utf8',
    );
    writeFileSync(path.join(packageDirectory, 'src', 'index.ts'), contents.source, 'utf8');
  }
  return root;
}

describe('package architecture', () => {
  it('keeps workspace dependencies pointing inward and the headless layers environment-free', () => {
    const result = runArchitectureCheck();
    expect(result.issues).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.packages).toEqual([
      '@pokeworld/adapters',
      '@pokeworld/application',
      '@pokeworld/content-pipeline',
      '@pokeworld/core',
      '@pokeworld/web',
    ]);
  });

  it('reports outward dependencies and environment access in the headless layers', () => {
    const root = makeWorkspace({
      core: {
        manifest: { name: '@pokeworld/core', dependencies: { phaser: '4.3.0' } },
        source: [
          "import Phaser from 'phaser';",
          'export const message = `engine ${1} ${2}`;',
          'export const engine = Phaser;',
          'export const title = document.title;',
          "export const lazy = import('phaser');",
        ].join('\n'),
      },
      'content-pipeline': {
        manifest: {
          name: '@pokeworld/content-pipeline',
          dependencies: { '@pokeworld/application': 'workspace:*' },
        },
        source: 'export const value = 1;',
      },
    });
    try {
      const result = runArchitectureCheck(root);
      expect(result.ok).toBe(false);
      expect(result.issues.map((issue) => issue.code)).toEqual(
        expect.arrayContaining([
          'ARCH-HEADLESS-FORBIDDEN-DEPENDENCY',
          'ARCH-HEADLESS-FORBIDDEN-IMPORT',
          'ARCH-HEADLESS-FORBIDDEN-GLOBAL',
          'ARCH-DEPENDENCY-DIRECTION',
        ]),
      );
      expect(
        result.issues.filter((issue) => issue.code === 'ARCH-HEADLESS-FORBIDDEN-IMPORT'),
      ).toHaveLength(2);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
