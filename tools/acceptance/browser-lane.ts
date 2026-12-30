/**
 * One browser acceptance lane (#134 / #43 §6.4, §9.3, §11).
 *
 * Each lane starts from a clean persistent browser profile, downloads the
 * complete offline pack through the product's Settings screen, disables the
 * network, reloads the acceptance build offline, and runs the shared slice
 * acquisition plan through the real app controller, real IndexedDB save
 * service, and real service worker. It forces page reloads and browser-context
 * restarts at the required boundaries, runs the browser save-integrity checks,
 * and records one machine-readable report with artifacts.
 */
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  chromium,
  firefox,
  webkit,
  type BrowserContext,
  type BrowserType,
  type Page,
} from 'playwright';
import {
  SAVE_AUTOSAVE_TRIGGERS,
  canonicalJson,
  parseSaveExport,
  validateSaveSnapshot,
  type AcquisitionPlan,
  type AcquisitionPlanStep,
  type SaveContentFacts,
  type SaveSlotId,
  type SaveSnapshot,
} from '@pokeworld/core';
import type { QuestCatalog } from '@pokeworld/application';
import {
  PILOT_BOUNDARY_REQUIRED_PREFIX,
  type AcceptanceBridge,
  type AcceptanceManifest,
  type AcceptancePilotWriteRecord,
  type AcceptancePilotDriver,
} from '@pokeworld/application/acceptance';
import {
  BROWSER_ACCEPTANCE_BUDGET_MS,
  BROWSER_REPORT_SCHEMA_VERSION,
  type BrowserCrossBrowserEvidence,
  type BrowserEvidenceReport,
  type BrowserProject,
} from './browser-report';
import type {
  HeadlessBoundaryRecord,
  HeadlessEvidenceReport,
  HeadlessMatrixSummary,
  HeadlessPendingRecord,
  HeadlessStepEvidence,
  HeadlessWriteRecord,
} from './headless-report';
import {
  TestRecorder,
  collectSnapshotKeys,
  compareIds,
  snapshotCounts,
} from './headless-pilot';
import {
  buildBrowserFinalSummary,
  validateBootstrapCheckpoint,
  validateFinalBrowserSave,
  validateFinalSaveFields,
  validateFinalUniqueLedger,
  validateInitialUniqueLedger,
} from './browser-content';

type AcceptanceGlobals = {
  readonly __POKEWORLD_ACCEPTANCE_BRIDGE__: AcceptanceBridge;
  readonly __POKEWORLD_ACCEPTANCE_PILOT__: AcceptancePilotDriver;
};

export interface BrowserLaneContent {
  readonly manifest: AcceptanceManifest;
  readonly plan: AcquisitionPlan;
  readonly matrices: {
    readonly unique: HeadlessMatrixSummary;
    readonly saveIntegrity: HeadlessMatrixSummary;
  };
  readonly pending: readonly HeadlessPendingRecord[];
  readonly contentVersion: string;
  readonly contentFormatVersion: number;
  readonly saveSchemaVersion: number;
  readonly manifestVersion: number;
  readonly planHash: string | null;
  readonly facts: SaveContentFacts;
  readonly quests: QuestCatalog;
  readonly access: {
    readonly fieldAbilityIds: readonly string[];
    readonly waypointIds: readonly string[];
  };
  readonly itemLimits: readonly {
    readonly itemIds: readonly string[];
  }[];
  readonly migrationFixture: {
    readonly text: string;
    readonly originalSchemaVersion: number;
  };
  readonly content: HeadlessEvidenceReport['content'];
}

export interface BrowserLaneOptions {
  readonly project: BrowserProject;
  readonly informational: boolean;
  readonly baseURL: string;
  readonly outDir: string;
  readonly contentDir: string;
  readonly runId: string;
  readonly budgetMs?: number;
  readonly content: BrowserLaneContent;
  readonly chromiumExport?: {
    readonly path: string;
    readonly checksum: string;
    readonly text: string;
  } | null;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function browserTypeFor(project: BrowserProject): BrowserType {
  if (project === 'chromium') return chromium;
  if (project === 'firefox') return firefox;
  return webkit;
}

/**
 * CI always has Playwright's bundled browsers. A local machine may only have
 * system Chrome, so the Chromium lane falls back to `chrome` when Playwright's
 * bundled executable is absent, matching the production smoke. Firefox and
 * WebKit never silently substitute an incompatible system binary.
 */
function browserLaunchOptions(
  project: BrowserProject,
): { readonly channel?: string; readonly executablePath?: string } {
  if (project === 'chromium') {
    const executablePath = process.env.PW_EXECUTABLE_PATH;
    if (executablePath !== undefined && executablePath.length > 0) {
      return { executablePath };
    }
    const channel = process.env.PW_CHANNEL;
    if (channel !== undefined && channel.length > 0) return { channel };
    try {
      if (existsSync(chromium.executablePath())) return {};
    } catch {
      // Fall through to the system Chrome channel.
    }
    return { channel: 'chrome' };
  }
  if (project === 'firefox') {
    const executablePath = process.env.PW_FIREFOX_EXECUTABLE_PATH;
    return executablePath !== undefined && executablePath.length > 0
      ? { executablePath }
      : {};
  }
  const executablePath = process.env.PW_WEBKIT_EXECUTABLE_PATH;
  return executablePath !== undefined && executablePath.length > 0
    ? { executablePath }
    : {};
}

export async function runBrowserLane(
  options: BrowserLaneOptions,
): Promise<BrowserEvidenceReport> {
  const { project, informational, content } = options;
  const budgetMs = Math.min(
    options.budgetMs ?? BROWSER_ACCEPTANCE_BUDGET_MS,
    BROWSER_ACCEPTANCE_BUDGET_MS,
  );
  const laneStartedAt = Date.now();
  const deadline = laneStartedAt + budgetMs;
  const timestamp = new Date(laneStartedAt).toISOString();
  const outDir = path.resolve(options.outDir);
  const reportPath = path.join(outDir, 'report.json');
  const bootstrapSavePath = path.join(outDir, 'bootstrap-save.json');
  const finalSavePath = path.join(outDir, 'final-save.json');
  const tracePath = path.join(outDir, 'trace.zip');
  const screenshotPath = path.join(outDir, 'failure.png');
  const storageDumpPath = path.join(outDir, 'storage-dump.json');
  const profileDir = path.join(outDir, 'profile');
  const reportArtifacts: {
    contentDir: string | null;
    bootstrapSave: string | null;
    finalSave: string | null;
    report: string | null;
    trace: string | null;
    screenshot: string | null;
    storageDump: string | null;
    profile: string | null;
  } = {
    contentDir: path.resolve(options.contentDir),
    bootstrapSave: null,
    finalSave: null,
    report: reportPath,
    trace: null,
    screenshot: null,
    storageDump: null,
    profile: profileDir,
  };

  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  rmSync(profileDir, { recursive: true, force: true });
  mkdirSync(profileDir, { recursive: true });

  const recorder = new TestRecorder();
  const errors: string[] = [];
  const boundaries: HeadlessBoundaryRecord[] = [];
  const stepEvidence: HeadlessStepEvidence[] = [];
  let bootstrap: HeadlessEvidenceReport['bootstrap'] = null;
  let completion: HeadlessEvidenceReport['completion'] = null;
  let final: HeadlessEvidenceReport['final'] = null;
  let save: HeadlessEvidenceReport['save'] = null;
  let faultInjection: HeadlessEvidenceReport['faultInjection'] = null;
  let quotaObservedFailed = false;
  let crossBrowser: BrowserCrossBrowserEvidence | null = null;
  let autosaveTriggerCounts: Record<string, number> = {};
  let finalValidationIssueCount = 0;

  let context: BrowserContext | null = null;
  let page: Page | null = null;
  let browserVersion = 'unknown';
  let tracingActive = false;
  let offlinePhase = false;
  let offlineEnforced = false;
  let downloadComplete = false;
  let networkDisabledAt: string | null = null;
  let serviceWorkerControlled = false;
  let externalRequests = 0;
  let nonServiceWorkerResponses = 0;
  let cancelledRequests = 0;
  const externalRequestUrls: string[] = [];
  const nonServiceWorkerRequests: string[] = [];
  let pageReloads = 0;
  let contextRestarts = 0;
  let timedOut = false;
  const aggregatedWrites: HeadlessWriteRecord[] = [];
  let sessionWriteCursor = 0;
  let globalWriteSequence = 0;
  const origin = new URL(options.baseURL).origin;

  const assertWithinBudget = (): void => {
    if (Date.now() > deadline) {
      throw new Error(
        `The ${project} browser lane exceeded its ${budgetMs}ms budget.`,
      );
    }
  };

  function trackPage(target: Page): void {
    target.on('request', (request) => {
      if (!offlinePhase) return;
      const url = request.url();
      if (!url.startsWith('http://') && !url.startsWith('https://')) return;
      if (new URL(url).origin !== origin) {
        externalRequests += 1;
        if (externalRequestUrls.length < 50) externalRequestUrls.push(url);
      }
    });
    target.on('response', (response) => {
      if (!offlinePhase) return;
      const url = response.url();
      if (!url.startsWith('http://') && !url.startsWith('https://')) return;
      if (new URL(url).origin !== origin) return;
      if (!response.fromServiceWorker()) {
        nonServiceWorkerResponses += 1;
        if (nonServiceWorkerRequests.length < 50) {
          nonServiceWorkerRequests.push(
            `${response.status()} ${response.request().method()} ${url}`,
          );
        }
      }
    });
    target.on('requestfailed', (request) => {
      if (!offlinePhase) return;
      const url = request.url();
      if (!url.startsWith('http://') && !url.startsWith('https://')) return;
      if (new URL(url).origin !== origin) return;
      const failure = request.failure()?.errorText ?? '';
      if (/ABORTED|NS_ERROR_ABORT|frame was detached/i.test(failure)) {
        cancelledRequests += 1;
        return;
      }
      nonServiceWorkerResponses += 1;
      if (nonServiceWorkerRequests.length < 50) {
        nonServiceWorkerRequests.push(
          `failed ${request.method()} ${url} ${failure}`,
        );
      }
    });
  }

  async function stopTracing(targetPath?: string): Promise<boolean> {
    if (!tracingActive || context === null) return false;
    tracingActive = false;
    try {
      if (targetPath === undefined) {
        await context.tracing.stop();
      } else {
        await context.tracing.stop({ path: targetPath });
      }
      return targetPath !== undefined;
    } catch {
      return false;
    }
  }

  async function openContext(
    offline: boolean,
  ): Promise<{ readonly context: BrowserContext; readonly page: Page }> {
    const browserType = browserTypeFor(project);
    const launched = await browserType.launchPersistentContext(profileDir, {
      headless: process.env.PW_HEADED !== '1',
      serviceWorkers: 'allow',
      viewport: { width: 1280, height: 900 },
      locale: 'en-US',
      ...browserLaunchOptions(project),
    });
    if (offline) await launched.setOffline(true);
    if (browserVersion === 'unknown') {
      browserVersion = launched.browser()?.version() ?? 'unknown';
    }
    const pages = launched.pages();
    const launchedPage = pages[0] ?? (await launched.newPage());
    launchedPage.setDefaultTimeout(30_000);
    trackPage(launchedPage);
    try {
      await launched.tracing.start({ screenshots: true, snapshots: false });
      tracingActive = true;
    } catch {
      tracingActive = false;
    }
    return { context: launched, page: launchedPage };
  }

  async function closeContext(): Promise<void> {
    const current = context;
    context = null;
    page = null;
    if (current === null) return;
    await stopTracing();
    try {
      await current.close();
    } catch {
      // The lane may already be failing because the context was closed.
    }
  }

  async function waitForApp(target: Page, timeout = 120_000): Promise<void> {
    await target.waitForFunction(
      () => {
        const candidate = window as unknown as Partial<AcceptanceGlobals>;
        return Boolean(
          candidate.__POKEWORLD_ACCEPTANCE_BRIDGE__ &&
            candidate.__POKEWORLD_ACCEPTANCE_PILOT__,
        );
      },
      undefined,
      { timeout },
    );
    await target
      .getByRole('button', { name: 'Settings' })
      .waitFor({ timeout });
  }

  async function readSlot(slotId: SaveSlotId): Promise<{
    readonly outcome: string;
    readonly activeSnapshotId: string | null;
    readonly recoveredSnapshotId: string | null;
    readonly recoveryCount: number;
    readonly snapshot: SaveSnapshot | null;
  }> {
    if (page === null) throw new Error('The browser page is not open.');
    return page.evaluate(
      async (targetSlot) => {
        const globals = window as unknown as AcceptanceGlobals;
        await globals.__POKEWORLD_ACCEPTANCE_BRIDGE__.flushAutosave();
        const read =
          await globals.__POKEWORLD_ACCEPTANCE_BRIDGE__.readSlot(targetSlot);
        return {
          outcome: read.outcome,
          activeSnapshotId: read.activeSnapshotId ?? null,
          recoveredSnapshotId: read.recoveredSnapshotId ?? null,
          recoveryCount: read.recoveryCount,
          snapshot: read.snapshot ?? null,
        };
      },
      slotId,
    );
  }

  async function currentSnapshot(): Promise<SaveSnapshot | null> {
    if (page === null) throw new Error('The browser page is not open.');
    return page.evaluate(() => {
      const globals = window as unknown as AcceptanceGlobals;
      return globals.__POKEWORLD_ACCEPTANCE_BRIDGE__.currentSnapshot();
    });
  }

  /**
   * Page reloads reset the in-page write log, so collect the log from the
   * current page session before a boundary and number the records globally.
   */
  async function captureWrites(): Promise<void> {
    if (page === null || page.isClosed()) return;
    const records = (await page.evaluate(() => {
      const globals = window as unknown as AcceptanceGlobals;
      return globals.__POKEWORLD_ACCEPTANCE_PILOT__.writeLog();
    })) as readonly AcceptancePilotWriteRecord[];
    for (const record of records.slice(sessionWriteCursor)) {
      globalWriteSequence += 1;
      aggregatedWrites.push({
        sequence: globalWriteSequence,
        slotId: record.slotId,
        snapshotId: record.snapshotId,
        checksum: record.checksum,
        ok: record.ok,
        reason: record.reason,
        startedAt: record.startedAt,
        durationMs: record.durationMs,
      });
    }
    sessionWriteCursor = records.length;
  }

  async function performBoundary(input: {
    readonly kind: 'reload' | 'restart';
    readonly id: string;
    readonly label: string;
    readonly afterStepId: string | null;
    readonly complete: boolean;
    readonly slotId?: SaveSlotId;
  }): Promise<HeadlessBoundaryRecord> {
    assertWithinBudget();
    const target = page;
    if (target === null) throw new Error('The browser page is not open.');
    const slotId = input.slotId ?? 'slot-1';
    await target.evaluate(async () => {
      const globals = window as unknown as AcceptanceGlobals;
      await globals.__POKEWORLD_ACCEPTANCE_BRIDGE__.flushAutosave();
    });
    const before = await readSlot(slotId);
    if (before.outcome !== 'loaded' || before.snapshot === null) {
      throw new Error(
        `The ${input.label} boundary did not load the active save (${before.outcome}).`,
      );
    }
    const beforeIssues = validateSaveSnapshot(before.snapshot, content.facts);
    if (beforeIssues.length > 0) {
      throw new Error(`The ${input.label} boundary save is invalid before reload.`);
    }
    const beforeCounts = snapshotCounts(before.snapshot);
    await captureWrites();
    sessionWriteCursor = 0;
    if (input.kind === 'reload') {
      await target.reload({ waitUntil: 'domcontentloaded', timeout: 120_000 });
      pageReloads += 1;
    } else {
      await closeContext();
      const reopened = await openContext(true);
      context = reopened.context;
      page = reopened.page;
      await page.goto(options.baseURL, {
        waitUntil: 'domcontentloaded',
        timeout: 120_000,
      });
      contextRestarts += 1;
    }
    const activePage = page;
    if (activePage === null) throw new Error('The browser page is not open.');
    await waitForApp(activePage);
    if (input.complete) {
      await activePage.evaluate(() => {
        const globals = window as unknown as AcceptanceGlobals;
        globals.__POKEWORLD_ACCEPTANCE_PILOT__.beginCompletion();
      });
    }
    await activePage.evaluate(async (targetSlot) => {
      const globals = window as unknown as AcceptanceGlobals;
      await globals.__POKEWORLD_ACCEPTANCE_PILOT__.continueSlot(targetSlot);
    }, slotId);
    const after = await readSlot(slotId);
    if (after.outcome !== 'loaded' || after.snapshot === null) {
      throw new Error(`The ${input.label} boundary did not restore a save.`);
    }
    const afterIssues = validateSaveSnapshot(after.snapshot, content.facts);
    if (afterIssues.length > 0) {
      throw new Error(`The ${input.label} boundary save is invalid after reload.`);
    }
    if (after.snapshot.checksum !== before.snapshot.checksum) {
      throw new Error(`The ${input.label} boundary changed the save checksum.`);
    }
    const afterCounts = snapshotCounts(after.snapshot);
    if (
      afterCounts.caughtSpecies !== beforeCounts.caughtSpecies ||
      afterCounts.uniqueSlotsAcquired !== beforeCounts.uniqueSlotsAcquired ||
      afterCounts.questsComplete !== beforeCounts.questsComplete
    ) {
      throw new Error(`The ${input.label} boundary changed the saved counts.`);
    }
    const record: HeadlessBoundaryRecord = {
      id: input.id,
      label: input.label,
      afterStepId: input.afterStepId,
      reloaded: true,
      outcome: before.outcome,
      activeSnapshotId: after.activeSnapshotId,
      checksum: after.snapshot.checksum,
      valid: true,
      caughtSpecies: beforeCounts.caughtSpecies,
      uniqueSlotsAcquired: beforeCounts.uniqueSlotsAcquired,
      questsComplete: beforeCounts.questsComplete,
      detail:
        input.kind === 'reload'
          ? 'reloaded through a fresh browser page and the production IndexedDB service'
          : 'closed and reopened the persistent browser context, then continued the production IndexedDB save',
    };
    boundaries.push(record);
    assertWithinBudget();
    return record;
  }

  async function executeStep(
    step: AcquisitionPlanStep,
    stepInstanceIds: Readonly<Record<string, string>>,
  ): Promise<{
    readonly result: Awaited<
      ReturnType<AcceptancePilotDriver['executeStep']>
    >;
    readonly durationMs: number;
  }> {
    const activePage = page;
    if (activePage === null) throw new Error('The browser page is not open.');
    let seed: number | null = null;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const started = Date.now();
      try {
        const result = await activePage.evaluate(
          async (input) => {
            const globals = window as unknown as AcceptanceGlobals;
            return globals.__POKEWORLD_ACCEPTANCE_PILOT__.executeStep(
              input.stepId,
              input.instanceIds,
              input.seed === null ? undefined : { seed: input.seed },
            );
          },
          {
            stepId: step.id,
            instanceIds: stepInstanceIds,
            seed,
          },
        );
        return { result, durationMs: Date.now() - started };
      } catch (error) {
        const message = errorMessage(error);
        if (!message.includes(PILOT_BOUNDARY_REQUIRED_PREFIX)) throw error;
        await recorder.check(
          `browser.boundary.failed-unique:${step.id}:${attempt + 1}`,
          async () => {
            const record = await performBoundary({
              kind: 'reload',
              id: `failed-unique:${step.id}:${attempt + 1}`,
              label: 'after a failed unique encounter',
              afterStepId: null,
              complete: true,
            });
            return `${record.id}: ${record.checksum}`;
          },
        );
        seed = content.manifest.seeds.completion;
      }
    }
    throw new Error(
      `The browser lane could not finish the step ${step.id} after its retries.`,
    );
  }

  async function captureFailureArtifacts(): Promise<void> {
    if (page !== null && !page.isClosed()) {
      try {
        await page.screenshot({ path: screenshotPath, timeout: 10_000 });
        reportArtifacts.screenshot = screenshotPath;
      } catch {
        // A closed or hung page cannot produce a screenshot.
      }
      try {
        const dump = await page.evaluate(async () => {
          const globals = window as unknown as Partial<AcceptanceGlobals>;
          const cacheNames =
            typeof caches === 'undefined' ? [] : await caches.keys();
          const bridge = globals.__POKEWORLD_ACCEPTANCE_BRIDGE__;
          const slots = bridge === undefined ? [] : await bridge.readSlot('slot-1');
          return {
            cacheNames,
            serviceWorkerController:
              typeof navigator !== 'undefined' &&
              navigator.serviceWorker !== undefined &&
              navigator.serviceWorker.controller !== null,
            save: slots,
          };
        });
        writeFileSync(storageDumpPath, `${canonicalJson(dump)}\n`, 'utf8');
        reportArtifacts.storageDump = storageDumpPath;
      } catch {
        // Best-effort failure evidence only.
      }
      try {
        const file = await page.evaluate(async () => {
          const globals = window as unknown as Partial<AcceptanceGlobals>;
          const bridge = globals.__POKEWORLD_ACCEPTANCE_BRIDGE__;
          return bridge === undefined
            ? null
            : bridge.exportSaveFile('slot-1', { raw: true });
        });
        if (file !== null) {
          writeFileSync(
            path.join(outDir, 'last-good-save.json'),
            file.text,
            'utf8',
          );
        }
      } catch {
        // Best-effort failure evidence only.
      }
    }
    try {
      if (await stopTracing(tracePath)) {
        reportArtifacts.trace = tracePath;
      }
    } catch {
      // Best-effort failure evidence only.
    }
  }

  const timer = setTimeout(() => {
    timedOut = true;
    void (async () => {
      // Best effort: give the normal failure-artifact capture a short chance
      // before forcing the hung context closed.
      await Promise.race([
        captureFailureArtifacts(),
        new Promise<void>((resolve) => {
          setTimeout(resolve, 5_000);
        }),
      ]);
      await closeContext();
    })().catch(() => undefined);
  }, budgetMs);
  timer.unref?.();

  try {
    const launched = await openContext(false);
    context = launched.context;
    page = launched.page;

    await recorder.check('browser.launch', async () => {
      await page!.goto(options.baseURL, {
        waitUntil: 'domcontentloaded',
        timeout: 120_000,
      });
      await waitForApp(page!);
      await page!.evaluate(async () => {
        await navigator.serviceWorker.ready;
      });
      return `${project} ${browserVersion}`;
    });

    await recorder.check('browser.offline-download', async () => {
      await page!.getByRole('button', { name: 'Settings' }).click();
      const dialog = page!.getByRole('dialog', { name: 'Settings' });
      await dialog.waitFor({ timeout: 30_000 });
      await dialog
        .getByRole('button', { name: 'Download All Content', exact: true })
        .click();
      await dialog
        .getByText('All content is available offline.')
        .waitFor({ timeout: 240_000 });
      downloadComplete = true;
      return 'full offline download completed';
    });

    await recorder.check('browser.offline-boot', async () => {
      offlinePhase = true;
      networkDisabledAt = new Date().toISOString();
      await context!.setOffline(true);
      offlineEnforced = true;
      await page!.reload({
        waitUntil: 'domcontentloaded',
        timeout: 120_000,
      });
      await waitForApp(page!);
      const controlled = await page!.evaluate(
        () => navigator.serviceWorker.controller !== null,
      );
      if (!controlled) {
        throw new Error(
          'The service worker did not control the page after the offline reload.',
        );
      }
      serviceWorkerControlled = true;
      return 'offline reload booted to the title under the service worker';
    });

    await recorder.check('browser.acceptance-build', async () => {
      const info = await page!.evaluate(() => {
        const globals = window as unknown as AcceptanceGlobals;
        return {
          contentVersion:
            globals.__POKEWORLD_ACCEPTANCE_BRIDGE__.manifest.contentVersion,
          planHash: globals.__POKEWORLD_ACCEPTANCE_PILOT__.planHash,
          hasBridge: true,
          hasPilot: true,
        };
      });
      if (info.contentVersion !== content.contentVersion) {
        throw new Error(
          `The acceptance build content version ${info.contentVersion} differs from the generated content ${content.contentVersion}.`,
        );
      }
      if (info.planHash !== content.planHash) {
        throw new Error(
          'The acceptance build plan hash differs from the accepted manifest plan hash.',
        );
      }
      return `acceptance build content ${info.contentVersion}`;
    });

    let starterInstanceId = '';

    await recorder.check('browser.bootstrap.new-game', async () => {
      const result = await page!.evaluate(async () => {
        const globals = window as unknown as AcceptanceGlobals;
        return globals.__POKEWORLD_ACCEPTANCE_PILOT__.bootstrapNewGame();
      });
      if (
        result.caughtSpeciesIds.length !== 1 ||
        result.caughtSpeciesIds[0] !== content.plan.starter.speciesId
      ) {
        throw new Error(
          `The bootstrap new game caught ${result.caughtSpeciesIds.join(', ')}.`,
        );
      }
      starterInstanceId = result.starterInstanceId;
      return `seed ${content.manifest.seeds.bootstrap} rolled ${result.candidateIds.join(', ')}; chose ${result.starterSpeciesId}`;
    });

    await recorder.check('browser.bootstrap.checkpoint', async () => {
      const exported = await page!.evaluate(async () => {
        const globals = window as unknown as AcceptanceGlobals;
        const loaded =
          await globals.__POKEWORLD_ACCEPTANCE_PILOT__.applyBootstrapLoadout();
        const file =
          await globals.__POKEWORLD_ACCEPTANCE_BRIDGE__.exportSaveFile(
            'slot-1',
          );
        return { loaded, file };
      });
      if (exported.file === null) {
        throw new Error('The bootstrap checkpoint could not be exported.');
      }
      writeFileSync(bootstrapSavePath, exported.file.text, 'utf8');
      reportArtifacts.bootstrapSave = bootstrapSavePath;
      const parsed = parseSaveExport(JSON.parse(exported.file.text));
      if (!parsed.ok) {
        throw new Error(
          `The bootstrap export is invalid: ${parsed.code} ${parsed.message}`,
        );
      }
      const detail = validateBootstrapCheckpoint({
        snapshot: parsed.snapshot,
        facts: content.facts,
        plan: content.plan,
        fieldAbilityIds: content.access.fieldAbilityIds,
        waypointIds: content.access.waypointIds,
        itemLimits: content.itemLimits,
      });
      bootstrap = {
        starterSpeciesId: exported.loaded.starterSpeciesId,
        starterInstanceId,
        caughtSpeciesIds: exported.loaded.caughtSpeciesIds,
        variantFlags: exported.loaded.variantFlags,
        uniqueSlotsAcquired: exported.loaded.uniqueSlotsAcquired,
        completedQuests: exported.loaded.completedQuests,
        fieldAbilityIds: exported.loaded.fieldAbilityIds,
        discoveredWaypoints: exported.loaded.discoveredWaypoints,
        checkpointValid: true,
        snapshotId: exported.loaded.snapshotId,
        checksum: exported.loaded.checksum,
      };
      return detail;
    });

    await recorder.check('browser.bootstrap.boundary', async () => {
      const record = await performBoundary({
        kind: 'reload',
        id: 'bootstrap',
        label: 'bootstrap checkpoint',
        afterStepId: null,
        complete: false,
      });
      return `${record.id}: ${record.checksum}`;
    });

    await recorder.check('browser.bootstrap.restart', async () => {
      const record = await performBoundary({
        kind: 'restart',
        id: 'bootstrap-restart',
        label: 'bootstrap checkpoint after a browser-context restart',
        afterStepId: null,
        complete: false,
      });
      await page!.evaluate(() => {
        const globals = window as unknown as AcceptanceGlobals;
        globals.__POKEWORLD_ACCEPTANCE_PILOT__.beginCompletion();
      });
      return `${record.id}: ${record.checksum}`;
    });

    await recorder.check('browser.unique.initial-ledger', async () => {
      const snapshot = await currentSnapshot();
      if (snapshot === null) throw new Error('There is no active save.');
      return validateInitialUniqueLedger({
        snapshot,
        facts: content.facts,
        quests: content.quests,
      });
    });

    await recorder.check('browser.matrices', async () => {
      const unique = content.matrices.unique;
      const saveIntegrity = content.matrices.saveIntegrity;
      if (unique === null || saveIntegrity === null) {
        throw new Error('The browser report is missing a derived matrix.');
      }
      const pendingUnique = content.pending
        .filter((entry) => entry.id.startsWith('U'))
        .map((entry) => entry.id)
        .sort(compareIds);
      if (
        pendingUnique.join(',') !==
        [...unique.pendingRowIds].sort(compareIds).join(',')
      ) {
        throw new Error(
          'The U-matrix pending rows differ from the report pending entries.',
        );
      }
      const pendingSave = content.pending
        .filter((entry) => entry.id.startsWith('S'))
        .map((entry) => entry.id)
        .sort(compareIds);
      if (
        pendingSave.join(',') !==
        [...saveIntegrity.pendingSubcaseIds].sort(compareIds).join(',')
      ) {
        throw new Error(
          'The S-matrix pending subcases differ from the report pending entries.',
        );
      }
      for (const entry of content.pending) {
        if (entry.pendingContentIds.length === 0) {
          throw new Error(
            `The pending entry ${entry.id} names no missing content.`,
          );
        }
      }
      return `U pending ${unique.pendingRowIds.join(',')}; S pending ${saveIntegrity.pendingSubcaseIds.join(',')}`;
    });

    const planSteps = content.plan.steps;
    const lastStep = planSteps[planSteps.length - 1];
    if (lastStep === undefined) {
      throw new Error('The acquisition plan has no steps.');
    }
    const beforeLast = planSteps[planSteps.length - 2] ?? null;
    const lastWild =
      [...planSteps].reverse().find((step) => step.kind === 'wild') ?? null;
    const lastQuest =
      [...planSteps].reverse().find((step) => step.kind === 'quest') ?? null;
    const stepInstanceIds: Record<string, string> = {};
    let totalThrows = 0;

    for (const step of planSteps) {
      if (step.id === lastStep.id) {
        await recorder.check('browser.boundary.last-target-before', async () => {
          const record = await performBoundary({
            kind: 'reload',
            id: 'before-last-target',
            label: 'before the final target',
            afterStepId: beforeLast?.id ?? null,
            complete: true,
          });
          return `${record.id}: ${record.checksum}`;
        });
      }
      await recorder.check(`browser.plan.step:${step.id}`, async () => {
        await captureWrites();
        const writesBefore = aggregatedWrites.length;
        const executed = await executeStep(step, stepInstanceIds);
        stepInstanceIds[step.id] = executed.result.instanceId;
        totalThrows += executed.result.throws;
        await captureWrites();
        const writesAfter = aggregatedWrites.length;
        const boundary = await performBoundary({
          kind: 'reload',
          id: `after-step:${step.id}`,
          label: `after plan step ${step.id}`,
          afterStepId: step.id,
          complete: true,
        });
        if (step.kind === 'quest') {
          await performBoundary({
            kind: 'restart',
            id: `after-quest-restart:${step.id}`,
            label: `after restarting the browser following ${step.id}`,
            afterStepId: step.id,
            complete: true,
          });
        }
        stepEvidence.push({
          id: executed.result.id,
          kind: executed.result.kind,
          targetSpeciesId: executed.result.targetSpeciesId,
          scenarioSeed: executed.result.scenarioSeed,
          instanceId: executed.result.instanceId,
          durationMs: executed.durationMs,
          writesBefore,
          writesAfter,
          throws: executed.result.throws,
          ...(executed.result.handlers.length === 0
            ? {}
            : { handlers: [...executed.result.handlers] }),
          ...(executed.result.beats.length === 0
            ? {}
            : { beats: [...executed.result.beats] }),
          detail: `${executed.result.detail}; boundary ${boundary.id}`,
        });
        return `${executed.result.detail}; ${executed.result.throws} throws; writes ${writesBefore}->${writesAfter}`;
      });
      assertWithinBudget();
    }

    completion = {
      planStepCount: planSteps.length,
      executedStepCount: stepEvidence.length,
      wildSteps: planSteps.filter((step) => step.kind === 'wild').length,
      evolutionSteps: planSteps.filter((step) => step.kind === 'evolution')
        .length,
      questSteps: planSteps.filter((step) => step.kind === 'quest').length,
      throws: totalThrows,
      steps: [...stepEvidence],
    };

    await recorder.check('browser.boundary.zone-batch', async () => {
      if (lastWild === null) {
        throw new Error('The plan has no wild acquisition to batch.');
      }
      const record = boundaries.find(
        (boundary) =>
          boundary.afterStepId === lastWild.id &&
          boundary.label === `after plan step ${lastWild.id}`,
      );
      if (record === undefined || !record.reloaded || !record.valid) {
        throw new Error(
          `No reloaded valid boundary follows the last wild acquisition ${lastWild.id}.`,
        );
      }
      return `${record.id}: ${record.checksum}`;
    });
    await recorder.check('browser.boundary.unique', async () => {
      if (lastQuest === null) {
        throw new Error('The plan has no unique quest to checkpoint.');
      }
      const record = boundaries.find(
        (boundary) =>
          boundary.afterStepId === lastQuest.id &&
          boundary.label === `after plan step ${lastQuest.id}`,
      );
      if (record === undefined || !record.reloaded || !record.valid) {
        throw new Error(
          `No reloaded valid boundary follows the unique quest ${lastQuest.id}.`,
        );
      }
      return `${record.id}: ${record.checksum}`;
    });
    await recorder.check('browser.boundary.last-target-after', async () => {
      const record = boundaries.find(
        (boundary) =>
          boundary.afterStepId === lastStep.id &&
          boundary.label === `after plan step ${lastStep.id}`,
      );
      if (record === undefined || !record.reloaded || !record.valid) {
        throw new Error(
          `No reloaded valid boundary follows the final target ${lastStep.id}.`,
        );
      }
      return `${record.id}: ${record.checksum}`;
    });

    await recorder.check('browser.boundary.complete-restart', async () => {
      const record = await performBoundary({
        kind: 'restart',
        id: 'after-complete-restart',
        label: 'after completion, restarting the browser',
        afterStepId: lastStep.id,
        complete: true,
      });
      return `${record.id}: ${record.checksum}`;
    });

    await recorder.check('browser.save.fault-injection', async () => {
      const result = await page!.evaluate(async () => {
        const globals = window as unknown as AcceptanceGlobals;
        const bridge = globals.__POKEWORLD_ACCEPTANCE_BRIDGE__;
        const pilot = globals.__POKEWORLD_ACCEPTANCE_PILOT__;
        {
          const waitDeadline = Date.now() + 30_000;
          for (;;) {
            const current = bridge.getState();
            if (
              current.phase === 'overworld' &&
              current.screen === 'overworld' &&
              !current.busy &&
              current.dialogue === null &&
              current.blockers.length === 0
            ) {
              break;
            }
            if (Date.now() > waitDeadline) {
              throw new Error(
                'Timed out waiting for the fault-injection safe state.',
              );
            }
            await new Promise<void>((resolve) => {
              setTimeout(resolve, 0);
            });
          }
        }
        await bridge.flushAutosave();
        const beforeQuota = await bridge.readSlot('slot-1');
        const writesBeforeQuota = pilot.writeLog().length;
        bridge.setSaveWriteFailure('quota');
        bridge.dispatch({ type: 'save.now' });
        {
          const waitDeadline = Date.now() + 30_000;
          for (;;) {
            const current = bridge.getState();
            if (!current.busy && current.saveStatus === 'failed') break;
            if (Date.now() > waitDeadline) {
              throw new Error('Timed out waiting for the quota failure.');
            }
            await new Promise<void>((resolve) => {
              setTimeout(resolve, 0);
            });
          }
        }
        const afterQuota = await bridge.readSlot('slot-1');
        if (
          afterQuota.activeSnapshotId !== beforeQuota.activeSnapshotId ||
          pilot.writeLog().length !== writesBeforeQuota
        ) {
          throw new Error(
            'The quota failure changed the active save or wrote a snapshot.',
          );
        }
        const quotaState = bridge.getState();
        const quotaSaveStatus = quotaState.saveStatus;
        const quotaPendingWrite = quotaState.pendingWrite !== null;
        bridge.setSaveWriteFailure(null);
        bridge.dispatch({ type: 'save.retryPending' });
        {
          const waitDeadline = Date.now() + 30_000;
          for (;;) {
            if (
              pilot.writeLog().length > writesBeforeQuota &&
              !bridge.getState().busy &&
              bridge.getState().saveStatus === 'saved'
            ) {
              break;
            }
            if (Date.now() > waitDeadline) {
              throw new Error('Timed out waiting for the quota retry.');
            }
            await new Promise<void>((resolve) => {
              setTimeout(resolve, 0);
            });
          }
        }
        const retried = await bridge.readSlot('slot-1');
        if (
          retried.outcome !== 'loaded' ||
          retried.activeSnapshotId === beforeQuota.activeSnapshotId
        ) {
          throw new Error(
            'The quota retry did not commit a new active snapshot.',
          );
        }
        const beforeBarrier = await bridge.readSlot('slot-1');
        const writesBeforeBarrier = pilot.writeLog().length;
        bridge.armSaveBarrier('browser-barrier');
        const reached = bridge.waitForSaveBarrier();
        bridge.dispatch({ type: 'save.now' });
        await Promise.race([
          reached,
          new Promise<void>((resolve) => {
            setTimeout(resolve, 10_000);
          }).then(() => {
            throw new Error('The pre-commit save barrier was never reached.');
          }),
        ]);
        const held = bridge.getState();
        if (pilot.writeLog().length !== writesBeforeBarrier) {
          throw new Error(
            'The save reached IndexedDB before the barrier was released.',
          );
        }
        if (!held.busy && held.saveStatus !== 'saving') {
          throw new Error('The held save did not report as saving.');
        }
        bridge.releaseSaveBarrier();
        {
          const waitDeadline = Date.now() + 30_000;
          for (;;) {
            if (
              pilot.writeLog().length > writesBeforeBarrier &&
              !bridge.getState().busy &&
              bridge.getState().saveStatus === 'saved'
            ) {
              break;
            }
            if (Date.now() > waitDeadline) {
              throw new Error(
                'Timed out waiting for the barrier release.',
              );
            }
            await new Promise<void>((resolve) => {
              setTimeout(resolve, 0);
            });
          }
        }
        const afterBarrier = await bridge.readSlot('slot-1');
        if (
          afterBarrier.outcome !== 'loaded' ||
          afterBarrier.activeSnapshotId === beforeBarrier.activeSnapshotId
        ) {
          throw new Error('The barrier release did not commit the save.');
        }
        return {
          quota: {
            failedAsReported: true,
            activeSnapshotUnchanged: true,
            retrySucceeded: true,
          },
          barrier: {
            heldBeforeCommit: true,
            releasedAndCommitted: true,
          },
          quotaSaveStatus,
          quotaPendingWrite,
        };
      });
      faultInjection = { quota: result.quota, barrier: result.barrier };
      quotaObservedFailed =
        result.quotaSaveStatus === 'failed' &&
        result.quotaPendingWrite;
      return 'quota failed truthfully and retried; pre-commit barrier held and released';
    });

    await recorder.check('browser.matrix.S2-precommit-barrier', async () => {
      if (
        faultInjection?.barrier.heldBeforeCommit !== true ||
        faultInjection.barrier.releasedAndCommitted !== true
      ) {
        throw new Error(
          'The browser lane did not hold and release the pre-commit barrier.',
        );
      }
      return 'barrier held before the real save service and released to commit';
    });

    await recorder.check('browser.matrix.S3-quota-failure', async () => {
      if (
        faultInjection?.quota.failedAsReported !== true ||
        faultInjection.quota.activeSnapshotUnchanged !== true ||
        faultInjection.quota.retrySucceeded !== true
      ) {
        throw new Error(
          'The browser lane did not prove the quota failure and retry.',
        );
      }
      return 'quota failure reported truthfully, active unchanged, retry committed';
    });

    await recorder.check('browser.matrix.S14-no-false-saved', async () => {
      if (!quotaObservedFailed) {
        throw new Error(
          'A failed browser write did not report the failed status and pending retry.',
        );
      }
      return 'a failed write never reported saved and kept its pending retry';
    });

    await recorder.check('browser.s13.triggers', async () => {
      autosaveTriggerCounts = await page!.evaluate(async (triggers) => {
        const globals = window as unknown as AcceptanceGlobals;
        const bridge = globals.__POKEWORLD_ACCEPTANCE_BRIDGE__;
        const counts: Record<string, number> = {};
        for (const trigger of triggers) {
          const before = await bridge.readSlot('slot-1');
          const result = await bridge.commitAutosave(
            trigger as Parameters<AcceptanceBridge['commitAutosave']>[0],
          );
          if (!result.ok) {
            throw new Error(
              `The autosave trigger ${trigger} failed: ${result.reason}.`,
            );
          }
          const after = await bridge.readSlot('slot-1');
          if (
            after.outcome !== 'loaded' ||
            after.activeSnapshotId === before.activeSnapshotId
          ) {
            throw new Error(
              `The autosave trigger ${trigger} wrote no active snapshot.`,
            );
          }
          counts[trigger] = (counts[trigger] ?? 0) + 1;
        }
        return counts;
      }, [...SAVE_AUTOSAVE_TRIGGERS]);
      return `${Object.keys(autosaveTriggerCounts).length} accepted triggers wrote active snapshots`;
    });

    let finalSnapshot: SaveSnapshot | null = null;
    let finalSaveText = '';

    await recorder.check('browser.final.artifact', async () => {
      const exported = await page!.evaluate(async () => {
        const globals = window as unknown as AcceptanceGlobals;
        await globals.__POKEWORLD_ACCEPTANCE_BRIDGE__.flushAutosave();
        const file =
          await globals.__POKEWORLD_ACCEPTANCE_BRIDGE__.exportSaveFile(
            'slot-1',
          );
        const read =
          await globals.__POKEWORLD_ACCEPTANCE_BRIDGE__.readSlot('slot-1');
        return {
          file,
          activeSnapshotId: read.activeSnapshotId ?? null,
        };
      });
      if (exported.file === null) {
        throw new Error('The final save could not be exported.');
      }
      finalSaveText = exported.file.text;
      writeFileSync(finalSavePath, exported.file.text, 'utf8');
      reportArtifacts.finalSave = finalSavePath;
      const parsed = parseSaveExport(JSON.parse(exported.file.text));
      if (!parsed.ok) {
        throw new Error(
          `The final export is invalid: ${parsed.code} ${parsed.message}`,
        );
      }
      const snapshot = parsed.snapshot;
      const issues = validateSaveSnapshot(snapshot, content.facts);
      finalValidationIssueCount = issues.length;
      finalSnapshot = snapshot;
      const built = buildBrowserFinalSummary({
        snapshot,
        facts: content.facts,
        quests: content.quests,
        plan: content.plan,
        activeSnapshotId: exported.activeSnapshotId,
      });
      final = built.final;
      return `${exported.file.filename} (${exported.file.text.length} bytes)`;
    });

    const writtenFinal = finalSnapshot as SaveSnapshot | null;
    if (writtenFinal === null) {
      throw new Error('The final save snapshot was not exported.');
    }

    await recorder.check('browser.final.save-valid', async () => {
      const issues = validateSaveSnapshot(writtenFinal, content.facts);
      if (issues.length > 0) {
        throw new Error(
          `The final save is invalid: ${issues
            .slice(0, 5)
            .map((issue) => `${issue.code} ${issue.location}`)
            .join('; ')}`,
        );
      }
      return 'production save invariants pass';
    });

    await recorder.check('browser.completion.final', async () => {
      return validateFinalBrowserSave({
        snapshot: writtenFinal,
        facts: content.facts,
        plan: content.plan,
      });
    });

    await recorder.check('browser.final.no-new-fields', async () => {
      return validateFinalSaveFields(writtenFinal);
    });

    await recorder.check('browser.unique.final-ledger', async () => {
      return validateFinalUniqueLedger({
        snapshot: writtenFinal,
        facts: content.facts,
        quests: content.quests,
        plan: content.plan,
      });
    });

    await recorder.check('browser.s15.no-transient-fields', async () => {
      const keys = new Set<string>(collectSnapshotKeys(writtenFinal));
      for (const forbidden of [
        'rng',
        'rngState',
        'seed',
        'battle',
        'battleState',
        'dialogue',
        'deviceSettings',
        'settings',
        'weather',
        'pendingUniqueInstance',
      ]) {
        if (keys.has(forbidden)) {
          throw new Error(
            `The final save snapshot carries transient field "${forbidden}".`,
          );
        }
      }
      return `${keys.size} nested snapshot keys, no transient fields`;
    });

    await recorder.check('browser.boundary.export', async () => {
      const record = await performBoundary({
        kind: 'reload',
        id: 'after-export',
        label: 'after exporting the final save',
        afterStepId: lastStep.id,
        complete: true,
      });
      return `${record.id}: ${record.checksum}`;
    });

    await recorder.check('browser.matrix.S1-complete-snapshot', async () => {
      const current = await currentSnapshot();
      const read = await readSlot('slot-1');
      if (read.outcome !== 'loaded' || read.snapshot === null) {
        throw new Error('The browser active save did not load a snapshot.');
      }
      if (current === null || read.snapshot.checksum !== current.checksum) {
        throw new Error(
          'The browser active snapshot differs from the controller snapshot.',
        );
      }
      const issues = validateSaveSnapshot(read.snapshot, content.facts);
      if (issues.length > 0) {
        throw new Error(
          `The browser active snapshot is invalid: ${issues
            .slice(0, 5)
            .map((issue) => `${issue.code} ${issue.location}`)
            .join('; ')}`,
        );
      }
      return `slot-1 ${read.activeSnapshotId ?? 'no-active'} ${read.snapshot.checksum}`;
    });

    await recorder.check('browser.matrix.S4-retention-window', async () => {
      const read = await readSlot('slot-1');
      if (read.outcome !== 'loaded') {
        throw new Error(
          `The retention-window check loaded ${read.outcome}, not the active save.`,
        );
      }
      if (read.recoveryCount !== 3) {
        throw new Error(
          `The browser save retained ${read.recoveryCount} recovery snapshots, expected 3.`,
        );
      }
      return 'active + 3 recovery snapshots retained';
    });

    await recorder.check('browser.matrix.S10-invalid-import', async () => {
      const result = await page!.evaluate(async () => {
        const globals = window as unknown as AcceptanceGlobals;
        const bridge = globals.__POKEWORLD_ACCEPTANCE_BRIDGE__;
        const imported = await bridge.importSaveFile(
          'slot-3',
          '{"format":"not-a-save"}',
        );
        const read = await bridge.readSlot('slot-3');
        return {
          ok: imported.ok,
          code: imported.ok ? null : imported.code,
          outcome: read.outcome,
        };
      });
      if (result.ok) {
        throw new Error('The browser import accepted an invalid save file.');
      }
      if (result.outcome !== 'empty') {
        throw new Error(
          `The invalid import touched slot 3 (${result.outcome}).`,
        );
      }
      return `invalid import rejected with ${result.code ?? 'unknown code'}`;
    });

    await recorder.check('browser.matrix.S7-import-migrates', async () => {
      const result = await page!.evaluate(
        async (text) => {
          const globals = window as unknown as AcceptanceGlobals;
          const bridge = globals.__POKEWORLD_ACCEPTANCE_BRIDGE__;
          const imported = await bridge.importSaveFile('slot-3', text);
          if (!imported.ok) {
            return {
              ok: false as const,
              code: imported.code,
              message: imported.message,
            };
          }
          const read = await bridge.readSlot('slot-3');
          return {
            ok: true as const,
            migratedFrom: imported.migratedFrom,
            originalSchemaVersion: imported.originalSchemaVersion,
            schemaVersion: imported.snapshot.schemaVersion,
            outcome: read.outcome,
            readSchemaVersion: read.snapshot?.schemaVersion ?? null,
          };
        },
        content.migrationFixture.text,
      );
      if (!result.ok) {
        throw new Error(
          `The v1 fixture failed to import in the browser: ${result.code} ${result.message}`,
        );
      }
      if (
        result.originalSchemaVersion !==
          content.migrationFixture.originalSchemaVersion ||
        result.migratedFrom !== content.migrationFixture.originalSchemaVersion
      ) {
        throw new Error(
          `The browser import reported migration v${String(result.originalSchemaVersion)}->v${String(result.migratedFrom)}.`,
        );
      }
      if (
        result.schemaVersion !== content.saveSchemaVersion ||
        result.outcome !== 'loaded' ||
        result.readSchemaVersion !== content.saveSchemaVersion
      ) {
        throw new Error(
          `The browser migrated save is v${String(result.schemaVersion)} (read ${String(result.readSchemaVersion)}, ${result.outcome}).`,
        );
      }
      return `v1 fixture migrated to v${result.schemaVersion} in slot 3`;
    });

    await recorder.check('browser.matrix.S5-active-corruption-recovery', async () => {
      const result = await page!.evaluate(
        async (saveText) => {
          const globals = window as unknown as AcceptanceGlobals;
          const bridge = globals.__POKEWORLD_ACCEPTANCE_BRIDGE__;
          const pilot = globals.__POKEWORLD_ACCEPTANCE_PILOT__;
          const imported = await bridge.importSaveFile('slot-3', saveText);
          if (!imported.ok) {
            throw new Error(
              `The slot-3 seed import failed: ${imported.code} ${imported.message}`,
            );
          }
          await pilot.continueSlot('slot-3');
          for (let index = 0; index < 3; index += 1) {
            const committed = await bridge.commitAutosave('quest-beat');
            if (!committed.ok) {
              throw new Error(
                `The slot-3 history write failed: ${committed.reason}.`,
              );
            }
          }
          const before = await bridge.readSlot('slot-3');
          if (
            before.outcome !== 'loaded' ||
            before.activeSnapshotId === undefined ||
            before.activeSnapshotId === null
          ) {
            throw new Error('The slot-3 history did not load an active snapshot.');
          }
          const activeId = before.activeSnapshotId;
          const openRequest = indexedDB.open('pokeworld-saves');
          const db = await new Promise<IDBDatabase>((resolve, reject) => {
            openRequest.onsuccess = () => resolve(openRequest.result);
            openRequest.onerror = () => reject(openRequest.error);
          });
          const tx = db.transaction('snapshots', 'readwrite');
          const txDone = new Promise<void>((resolve, reject) => {
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
            tx.onabort = () => reject(tx.error);
          });
          const store = tx.objectStore('snapshots');
          const getRequest = store.get(activeId);
          const row = await new Promise<
            { id: string; snapshot: { checksum: string } } | undefined
          >((resolve, reject) => {
            getRequest.onsuccess = () =>
              resolve(
                getRequest.result as
                  | { id: string; snapshot: { checksum: string } }
                  | undefined,
              );
            getRequest.onerror = () => reject(getRequest.error);
          });
          if (row === undefined) {
            throw new Error('The active snapshot row is missing.');
          }
          row.snapshot.checksum = `sha256-${'0'.repeat(64)}`;
          store.put(row);
          await txDone;
          db.close();
          const after = await bridge.readSlot('slot-3');
          return {
            outcome: after.outcome,
            recoveredSnapshotId: after.recoveredSnapshotId ?? null,
            checksum: after.snapshot?.checksum ?? null,
          };
        },
        finalSaveText,
      );
      if (result.outcome !== 'recovered') {
        throw new Error(
          `The browser corrupted active save did not recover (${result.outcome}).`,
        );
      }
      if (result.recoveredSnapshotId === null || result.checksum === null) {
        throw new Error(
          'The browser recovered no valid recovery snapshot.',
        );
      }
      return `corrupt active recovered from ${result.recoveredSnapshotId}`;
    });

    await recorder.check('browser.matrix.S6-all-corrupt-preserved', async () => {
      const result = await page!.evaluate(async () => {
        const globals = window as unknown as AcceptanceGlobals;
        const bridge = globals.__POKEWORLD_ACCEPTANCE_BRIDGE__;
        const openRequest = indexedDB.open('pokeworld-saves');
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          openRequest.onsuccess = () => resolve(openRequest.result);
          openRequest.onerror = () => reject(openRequest.error);
        });
        const tx = db.transaction('snapshots', 'readwrite');
        const txDone = new Promise<void>((resolve, reject) => {
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error);
        });
        const store = tx.objectStore('snapshots');
        const index = store.index('bySlot');
        const rows = await new Promise<
          Array<{ id: string; snapshot: { checksum: string } }>
        >((resolve, reject) => {
          const request = index.getAll('slot-3');
          request.onsuccess = () =>
            resolve(
              request.result as Array<{
                id: string;
                snapshot: { checksum: string };
              }>,
            );
          request.onerror = () => reject(request.error);
        });
        for (const row of rows) {
          row.snapshot.checksum = `sha256-${'0'.repeat(64)}`;
          store.put(row);
        }
        await txDone;
        db.close();
        const after = await bridge.readSlot('slot-3');
        const raw = await bridge.exportSaveFile('slot-3', { raw: true });
        let snapshotCount = 0;
        if (raw !== null) {
          const parsed = JSON.parse(raw.text) as {
            snapshots?: Record<string, unknown>;
          };
          snapshotCount = Object.keys(parsed.snapshots ?? {}).length;
        }
        return {
          outcome: after.outcome,
          issueCodes: (after.issues ?? []).map((issue) => issue.code),
          rawIsRaw: raw === null ? false : raw.raw,
          snapshotCount,
        };
      });
      if (result.outcome !== 'unrecoverable') {
        throw new Error(
          `The fully corrupt browser slot returned ${result.outcome}.`,
        );
      }
      if (result.issueCodes.length === 0) {
        throw new Error('The fully corrupt browser slot reported no issues.');
      }
      if (!result.rawIsRaw || result.snapshotCount !== 4) {
        throw new Error(
          `The raw recovery export preserved ${result.snapshotCount} snapshots (raw=${String(result.rawIsRaw)}).`,
        );
      }
      return `all ${result.snapshotCount} snapshots corrupt, unrecoverable, raw export preserved`;
    });

    await recorder.check('browser.matrix.S12-slots-independent', async () => {
      const result = await page!.evaluate(async (expectedChecksum) => {
        const globals = window as unknown as AcceptanceGlobals;
        const bridge = globals.__POKEWORLD_ACCEPTANCE_BRIDGE__;
        const pilot = globals.__POKEWORLD_ACCEPTANCE_PILOT__;
        await pilot.continueSlot('slot-1');
        const read = await bridge.readSlot('slot-1');
        return {
          outcome: read.outcome,
          checksum: read.snapshot?.checksum ?? null,
          matches: read.snapshot?.checksum === expectedChecksum,
        };
      }, writtenFinal.checksum);
      if (result.outcome !== 'loaded' || !result.matches) {
        throw new Error(
          'Corrupting slot 3 changed slot 1 or made it unloadable.',
        );
      }
      return 'corrupting slot 3 left slot 1 intact and loadable';
    });

    if (project === 'chromium') {
      crossBrowser = {
        role: 'export',
        counterpart: 'firefox',
        slotId: 'slot-1',
        artifact: finalSavePath,
        checked: false,
        identicalState: false,
        checksum: writtenFinal.checksum,
      };
    }

    if (project === 'firefox') {
      await recorder.check('browser.s11.cross-browser', async () => {
        const chromiumExport = options.chromiumExport ?? null;
        if (chromiumExport === null) {
          throw new Error(
            'The Firefox lane has no Chromium export artifact for the S11 cross-browser import.',
          );
        }
        const imported = await page!.evaluate(
          async (input) => {
            const globals = window as unknown as AcceptanceGlobals;
            const result =
              await globals.__POKEWORLD_ACCEPTANCE_BRIDGE__.importSaveFile(
                'slot-2',
                input.text,
              );
            if (!result.ok) {
              return {
                ok: false as const,
                code: result.code,
                message: result.message,
              };
            }
            return {
              ok: true as const,
              slotId: result.slotId,
              checksum: result.snapshot.checksum,
              migratedFrom: result.migratedFrom,
              originalSchemaVersion: result.originalSchemaVersion,
            };
          },
          { text: chromiumExport.text },
        );
        if (!imported.ok) {
          throw new Error(
            `The Chromium save failed to import in Firefox: ${imported.code} ${imported.message}`,
          );
        }
        if (imported.checksum !== chromiumExport.checksum) {
          throw new Error(
            'The Firefox import changed the Chromium save checksum.',
          );
        }
        await page!.evaluate(async () => {
          const globals = window as unknown as AcceptanceGlobals;
          await globals.__POKEWORLD_ACCEPTANCE_PILOT__.continueSlot('slot-2');
        });
        const loaded = await page!.evaluate(() => {
          const globals = window as unknown as AcceptanceGlobals;
          const snapshot =
            globals.__POKEWORLD_ACCEPTANCE_BRIDGE__.currentSnapshot();
          if (snapshot === null) return null;
          return {
            checksum: snapshot.checksum,
            caughtSpecies: snapshot.dexRecords.filter((record) => record.caught)
              .length,
            uniqueSlotsAcquired: snapshot.uniqueSlots.filter(
              (slot) => slot.state === 'acquired',
            ).length,
            questsComplete: Object.values(snapshot.quests).filter(
              (quest) => quest.status === 'complete',
            ).length,
          };
        });
        if (loaded === null || loaded.checksum !== imported.checksum) {
          throw new Error(
            'Firefox did not load the imported save with identical playable state.',
          );
        }
        const importBoundary = await performBoundary({
          kind: 'reload',
          id: 'after-import',
          label: 'after importing the Chromium save into slot 2',
          afterStepId: null,
          complete: false,
          slotId: 'slot-2',
        });
        crossBrowser = {
          role: 'import',
          counterpart: 'chromium',
          slotId: 'slot-2',
          artifact: chromiumExport.path,
          checked: true,
          identicalState: true,
          checksum: loaded.checksum,
        };
        return `slot-2 imported ${loaded.checksum} from Chromium; caught ${loaded.caughtSpecies}, unique ${loaded.uniqueSlotsAcquired}, quests ${loaded.questsComplete}; boundary ${importBoundary.id}`;
      });
    }

    await recorder.check('browser.offline', async () => {
      if (!offlineEnforced || !offlinePhase) {
        throw new Error('The browser lane never enforced the offline state.');
      }
      if (externalRequests !== 0) {
        throw new Error(
          `The browser lane attempted ${externalRequests} external requests during offline phases.`,
        );
      }
      if (nonServiceWorkerResponses !== 0) {
        throw new Error(
          `The browser lane saw ${nonServiceWorkerResponses} non-service-worker requests during offline phases: ${nonServiceWorkerRequests.slice(0, 5).join(' | ')}`,
        );
      }
      return 'no network request succeeded outside the service worker during offline phases';
    });

    await captureWrites();
    const writes = [...aggregatedWrites];
    save = {
      writeCount: writes.length,
      successfulWrites: writes.filter((write) => write.ok).length,
      failedWrites: writes.filter((write) => !write.ok).length,
      writes: [...writes],
      autosaveTriggerCounts: { ...autosaveTriggerCounts },
      validationIssueCount: finalValidationIssueCount,
    };
  } catch (error) {
    const message = timedOut
      ? `The ${project} browser lane exceeded its ${budgetMs}ms budget.`
      : errorMessage(error);
    errors.push(message);
    recorder.fail('browser.fatal', timedOut ? new Error(message) : error);
    await captureFailureArtifacts();
  } finally {
    clearTimeout(timer);
    await closeContext();
  }

  recorder.fillMissingRequired();
  const networkRequests = nonServiceWorkerResponses + externalRequests;
  const report: BrowserEvidenceReport = {
    schemaVersion: BROWSER_REPORT_SCHEMA_VERSION,
    lane: 'browser',
    runType: 'acceptance',
    host: 'browser',
    project,
    informational,
    engine: project,
    engineVersion: browserVersion,
    browserVersion,
    os: {
      platform: os.platform(),
      release: os.release(),
      arch: os.arch(),
    },
    timestamp,
    runId: options.runId,
    status: errors.length === 0 ? 'passed' : 'failed',
    budgetMs,
    durationMs: Date.now() - laneStartedAt,
    contentVersion: content.contentVersion,
    contentFormatVersion: content.contentFormatVersion,
    saveSchemaVersion: content.saveSchemaVersion,
    manifestVersion: content.manifestVersion,
    planHash: content.planHash,
    seeds: { ...content.manifest.seeds },
    content: content.content,
    matrices: {
      unique: content.matrices.unique,
      saveIntegrity: content.matrices.saveIntegrity,
    },
    bootstrap,
    completion,
    final,
    save,
    boundaries: [...boundaries],
    reloadRestart: {
      count: pageReloads + contextRestarts,
      pageReloads,
      contextRestarts,
    },
    faultInjection,
    offline: {
      downloadComplete,
      networkDisabledAt,
      serviceWorkerControlled,
    },
    network: {
      offline: offlineEnforced,
      requests: networkRequests,
      externalRequests,
      enforced: offlineEnforced,
      ...(nonServiceWorkerRequests.length === 0
        ? {}
        : { nonServiceWorkerRequests: [...nonServiceWorkerRequests] }),
      ...(externalRequestUrls.length === 0
        ? {}
        : { externalRequestUrls: [...externalRequestUrls] }),
      ...(cancelledRequests === 0 ? {} : { cancelledRequests }),
    },
    crossBrowser,
    pending: [...content.pending],
    requiredTestIds: [...recorder.requiredIds],
    tests: [...recorder.tests],
    artifacts: reportArtifacts,
    errors,
  };
  mkdirSync(outDir, { recursive: true });
  writeFileSync(reportPath, `${canonicalJson(report)}\n`, 'utf8');
  return report;
}
