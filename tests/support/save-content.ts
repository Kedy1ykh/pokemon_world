import { readFileSync } from 'node:fs';
import path from 'node:path';
import { runProductionContentBuild } from '@pokeworld/content-pipeline';
import { DirectoryChunkSource } from '@pokeworld/adapters';
import {
  loadSaveContentFacts,
  loadStarterCatalog,
  openContent,
  type ContentSession,
  type StarterCatalog,
} from '@pokeworld/application';
import type { ContentManifest, SaveContentFacts } from '@pokeworld/core';
import {
  cleanupTempDirs,
  makeTempDir,
  productionContentPath,
} from './content-fixtures';

export interface ProductionSaveContent {
  readonly session: ContentSession;
  readonly facts: SaveContentFacts;
  readonly catalog: StarterCatalog;
  readonly contentVersion: string;
  readonly outDir: string;
}

let cached: Promise<ProductionSaveContent> | null = null;

/**
 * Build and open the real production content once per test module, then
 * derive the same save facts and starter catalog the browser composition root
 * uses. Call `cleanupTempDirs` in `afterAll` (the content directory must live
 * for the whole module, not per test).
 */
export function loadProductionSaveContent(): Promise<ProductionSaveContent> {
  if (cached === null) {
    cached = (async () => {
      const outDir = makeTempDir('save-content');
      const report = await runProductionContentBuild(
        productionContentPath,
        outDir,
      );
      if (!report.ok) {
        throw new Error(
          `build-content failed: ${JSON.stringify(report.issues)}`,
        );
      }
      const manifest = JSON.parse(
        readFileSync(path.join(outDir, 'manifest.json'), 'utf8'),
      ) as ContentManifest;
      const session = await openContent(
        manifest,
        new DirectoryChunkSource(path.join(outDir, 'chunks')),
      );
      const [facts, catalog] = await Promise.all([
        loadSaveContentFacts(session),
        loadStarterCatalog(session, {
          resolveAssetUrl: (file) => `/content/assets/${file}`,
        }),
      ]);
      return {
        session,
        facts,
        catalog,
        contentVersion: session.contentVersion,
        outDir,
      };
    })();
  }
  return cached;
}

export { cleanupTempDirs };
