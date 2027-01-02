import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  SAVE_INTEGRITY_MATRIX_ROW_IDS,
  SAVE_MIGRATIONS,
  SAVE_SCHEMA_VERSION,
  UNIQUE_SLOT_MATRIX_ROW_IDS,
  saveSnapshotBodyV2Schema,
} from '@pokeworld/core';
import {
  APP_SCREENS,
  UI_SCREEN_ART_KEYS,
  selectFollower,
  selectFollowerView,
} from '@pokeworld/application';
import { runProductionAssetCoverage } from '@pokeworld/content-pipeline';
import {
  productionContentPath,
  readJson,
  repoRoot,
  runCli,
} from './support/content-fixtures';

const manifestPath = path.join(repoRoot, 'acceptance/manifest.json');

describe('final M2 gate', () => {
  it('wires the headless and browser acceptance layer scripts', () => {
    const scripts = readJson(path.join(repoRoot, 'package.json')).scripts;
    expect(scripts['acceptance:headless']).toBe(
      'tsx tools/acceptance-headless.ts',
    );
    expect(scripts['acceptance:browser']).toBe(
      'tsx tools/acceptance-browser.ts',
    );
  });

  it('passes the cumulative M2 gate and verifies the full M2 contract', () => {
    const result = runCli('validate', [
      '--content-dir',
      productionContentPath,
      '--m2-gate',
    ]);
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report).toMatchObject({
      ok: true,
      scope: 'production',
      issues: [],
      counts: {
        species: 1025,
        forms: 1143,
        defaultForms: 1025,
        regionalForms: 58,
        persistentForms: 41,
        battleForms: 19,
        variantFlags: 99,
        perSaveAlternatives: 4,
        moves: 778,
        abilities: 295,
        items: 600,
        itemEconomyRows: 600,
        heldItems: 204,
        balls: 23,
        tms: 277,
        evolutionItems: 46,
        formChangeItems: 13,
        mints: 21,
        evolutionOutcomes: 522,
        evolutionGraphEdges: 522,
        natures: 25,
        types: 18,
        wildEntries: 487,
        zoneAppearances: 833,
        glasshouseExhibits: 8,
        zones: 15,
        naturalHabitats: 25,
        starterPool: 312,
        handlersInScope: 961,
        handlersDeclared: 961,
        handlersImplemented: 961,
        handlersUndeclared: 0,
        handlersUnimplemented: 0,
        declaredUnimplemented: 0,
        moveHandlers: 428,
        declarativeMoves: 350,
        abilityHandlers: 281,
        inertAbilities: 14,
        heldItemHandlers: 204,
        ballHandlers: 23,
        battleUseItems: 25,
        sliceWildEntries: 35,
        sliceStarterSpecies: 27,
        sliceItems: 41,
        sliceMoveHandlers: 122,
        sliceAbilityHandlers: 68,
        sliceItemHandlers: 41,
        sliceHandlersDeclaredM2: 0,
        sliceHandlersUndeclared: 0,
        sliceHandlersUnimplemented: 0,
        slicePendingRoots: 0,
        maps: 183,
        quests: 114,
        shops: 15,
        fieldTasks: 4,
      },
    });
    expect(report.handlerCoverage.counts).toMatchObject({
      handlersInScope: 961,
      handlersDeclared: 961,
      handlersImplemented: 961,
      handlersUndeclared: 0,
      handlersUnimplemented: 0,
      declaredUnimplemented: 0,
    });
    const manifest = readJson(manifestPath);
    expect(manifest.contentVersion).toBe(report.contentVersion);
    expect(manifest.planHash).toMatch(/^sha256-[0-9a-f]{64}$/);
  });

  it('keeps the pinned M1 gate green on the M1 configuration', () => {
    const result = runCli('validate', [
      '--content-dir',
      productionContentPath,
      '--m1-gate',
    ]);
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report).toMatchObject({
      ok: true,
      issues: [],
      counts: {
        species: 1025,
        forms: 1143,
        moves: 778,
        abilities: 295,
        items: 600,
        evolutionOutcomes: 522,
        sliceStarterSpecies: 27,
        sliceWildEntries: 35,
        sliceItems: 41,
        sliceMoveHandlers: 122,
        sliceAbilityHandlers: 68,
        sliceItemHandlers: 41,
        sliceHandlersDeclaredM2: 0,
        sliceHandlersUndeclared: 0,
        sliceHandlersUnimplemented: 0,
        slicePendingRoots: 0,
      },
    });
    const pin = readJson(
      path.join(productionContentPath, 'design/m1-gate.json'),
    );
    expect(pin.starterSelection.kind).toBe('subset');
    expect(pin.starterSelection.speciesIds).toHaveLength(27);
    const live = readJson(
      path.join(productionContentPath, 'design/starters.json'),
    );
    expect(live.selection).toEqual({ kind: 'all' });
    expect(live.records).toHaveLength(312);
  });

  it('verifies the 27 screens, save v2 player pins, and both acceptance matrices', () => {
    expect(APP_SCREENS).toHaveLength(27);
    expect(UI_SCREEN_ART_KEYS).toHaveLength(27);
    const ui = readJson(
      path.join(repoRoot, 'content/assets/manifest/ui.json'),
    );
    for (const key of UI_SCREEN_ART_KEYS) {
      expect(ui.requiredSlots).toContain(`ui:screen-${key}`);
    }

    expect(SAVE_SCHEMA_VERSION).toBe(2);
    expect('pins' in saveSnapshotBodyV2Schema.shape).toBe(true);
    expect(SAVE_MIGRATIONS).toMatchObject([
      { from: 1, to: 2 },
    ]);

    expect(UNIQUE_SLOT_MATRIX_ROW_IDS).toHaveLength(21);
    expect(SAVE_INTEGRITY_MATRIX_ROW_IDS).toHaveLength(16);
  });

  it('verifies manifest coverage, the follower, PWA/offline wiring, and CI lanes', async () => {
    const coverage = await runProductionAssetCoverage(productionContentPath);
    expect(coverage).toMatchObject({
      ok: true,
      issues: [],
      counts: {
        entries: { final: 11129, placeholder: 51, total: 11180 },
        artSlots: { m2Required: 3418 },
        audioSlots: { m2Required: 811 },
        forms: { m2Required: 371, m3Pending: 772, total: 1143 },
        starters: { m2Required: 312, m3Pending: 0, total: 312 },
      },
      gaps: { missingM2Required: [], fallbackProblems: [] },
    });

    expect(typeof selectFollower).toBe('function');
    expect(typeof selectFollowerView).toBe('function');

    const webRoot = path.join(repoRoot, 'apps/web');
    const pwa = readJson(
      path.join(webRoot, 'public/manifest.webmanifest'),
    );
    expect(pwa).toMatchObject({
      name: 'PokéWorld',
      start_url: './',
      scope: './',
      display: 'standalone',
    });
    expect(
      pwa.icons.map((icon: { sizes: string }) => icon.sizes),
    ).toEqual(expect.arrayContaining(['192x192', '512x512']));
    expect(existsSync(path.join(webRoot, 'sw.js'))).toBe(true);
    const viteConfig = readFileSync(
      path.join(webRoot, 'vite.config.ts'),
      'utf8',
    );
    expect(viteConfig).toContain('VitePWA(');
    expect(viteConfig).toContain("strategies: 'injectManifest'");
    const rootScripts = readJson(path.join(repoRoot, 'package.json')).scripts;
    expect(rootScripts.build).toContain('pnpm run build:static');
    expect(rootScripts.build).toContain('pnpm run acceptance:scan');

    const ci = readFileSync(
      path.join(repoRoot, '.github/workflows/ci.yml'),
      'utf8',
    );
    expect(ci).toContain("npm_config_offline: 'true'");
    expect(ci).toMatch(/run: pnpm validate\n/);
    expect(ci).toContain('run: pnpm validate:m1-gate');
    expect(ci).toContain('run: pnpm smoke:slice');
    expect(ci).not.toContain('pnpm acceptance:headless');
    expect(ci).not.toContain('pnpm acceptance:browser');
    const nightly = readFileSync(
      path.join(repoRoot, '.github/workflows/nightly.yml'),
      'utf8',
    );
    expect(nightly).toContain('cron:');
    expect(nightly).toContain('run: pnpm acceptance:headless');
    expect(nightly).toContain(
      'run: pnpm acceptance:browser --project chromium',
    );
    expect(nightly).toContain(
      'run: pnpm acceptance:browser --project firefox',
    );
    expect(nightly).toContain('playwright install --with-deps firefox');
    expect(nightly).toContain('actions/upload-artifact');
    expect(nightly).toContain('needs: headless');
    expect(nightly).toContain('needs: chromium');
    expect(nightly).toContain('no automatic retry');
    expect(
      readFileSync(path.join(webRoot, 'playwright.config.ts'), 'utf8'),
    ).toContain('retries: 0');
  });
});
