/**
 * CLI for the Chromium + Firefox offline acceptance pilot (#134).
 *
 * `pnpm acceptance:browser` builds the production content and the acceptance
 * shell, verifies the acceptance-only bridge is present in that shell (and
 * absent from a release shell when one exists), then runs each selected
 * browser lane exactly once with no retry. The default lanes are Chromium and
 * Firefox; WebKit is informational and runs only when selected. Each gating
 * lane has a 30-minute target and fails on error, timeout, skip, or a missing
 * or invalid report.
 */
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { spawnSync } from 'node:child_process';
import {
  CONTENT_FORMAT_VERSION,
  SAVE_SCHEMA_VERSION,
  canonicalJson,
  createSaveExportEnvelope,
  serializeSaveFile,
  type ContentManifest,
  type SaveContentFacts,
  type SaveSnapshot,
} from '@pokeworld/core';
import {
  loadGameplayContent,
  loadQuestCatalog,
  loadSaveContentFacts,
  loadWorldCatalog,
  openContent,
  type ContentSession,
  type QuestCatalog,
  type WorldCatalog,
} from '@pokeworld/application';
import {
  ACCEPTANCE_MANIFEST_VERSION,
  bootstrapAccessFromWorld,
  validateAcceptanceManifest,
  type AcceptanceManifest,
} from '@pokeworld/application/acceptance';
import { DirectoryChunkSource } from '@pokeworld/adapters';
import {
  runProductionAcquisitionPlan,
  runProductionContentBuild,
  runProductionValidation,
} from '@pokeworld/content-pipeline';
import type { GameContent } from '@pokeworld/core';
import { scanAcceptanceBuild } from './acceptance-scan';
import {
  BROWSER_PROJECTS,
  GATING_BROWSER_PROJECTS,
  formatBrowserReportSummary,
  validateBrowserEvidenceReport,
  type BrowserEvidenceReport,
  type BrowserProject,
} from './acceptance/browser-report';
import { deriveBrowserMatrices } from './acceptance/browser-content';
import {
  runBrowserLane,
  type BrowserLaneContent,
} from './acceptance/browser-lane';
import { buildStaticSite, createStaticServer } from './static-site';

export interface BrowserAcceptanceOptions {
  readonly projects?: readonly BrowserProject[];
  readonly outDir?: string;
  readonly contentDir?: string;
  readonly acceptanceManifestPath?: string;
  readonly packageRoot?: string;
  readonly skipBuild?: boolean;
}

export interface BrowserAcceptanceSummary {
  readonly exitCode: number;
  readonly runId: string;
  readonly timestamp: string;
  readonly outDir: string;
  readonly lanes: readonly {
    readonly project: BrowserProject;
    readonly informational: boolean;
    readonly status: string;
    readonly report: string;
    readonly durationMs: number;
  }[];
  readonly errors: readonly string[];
}

interface NodeContent {
  readonly manifest: ContentManifest;
  readonly session: ContentSession;
  readonly facts: SaveContentFacts;
  readonly quests: QuestCatalog;
  readonly world: WorldCatalog;
  readonly game: GameContent;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function numericCounts(counts: object): Record<string, number> {
  const result: Record<string, number> = {};
  for (const [key, value] of Object.entries(
    counts as Record<string, unknown>,
  )) {
    if (typeof value === 'number') result[key] = value;
  }
  return result;
}

export function selectProjects(input: readonly string[] | undefined): {
  readonly projects: readonly BrowserProject[];
  readonly error: string | null;
} {
  if (input === undefined || input.length === 0) {
    return { projects: [...GATING_BROWSER_PROJECTS], error: null };
  }
  const selected = new Set<BrowserProject>();
  for (const raw of input) {
    if (raw === 'all') {
      for (const project of BROWSER_PROJECTS) selected.add(project);
      continue;
    }
    if (!(BROWSER_PROJECTS as readonly string[]).includes(raw)) {
      return {
        projects: [],
        error: `Unknown browser project "${raw}". Expected chromium, firefox, webkit, or all.`,
      };
    }
    selected.add(raw as BrowserProject);
  }
  const ordered = BROWSER_PROJECTS.filter((project) => selected.has(project));
  return { projects: ordered, error: null };
}

async function loadNodeContent(contentOutDir: string): Promise<NodeContent> {
  const manifestPath = path.join(contentOutDir, 'manifest.json');
  if (!existsSync(manifestPath)) {
    throw new Error(
      `The generated content manifest is missing at ${manifestPath}; run build:acceptance first.`,
    );
  }
  const manifest = JSON.parse(
    readFileSync(manifestPath, 'utf8'),
  ) as ContentManifest;
  const session = await openContent(
    manifest,
    new DirectoryChunkSource(path.join(contentOutDir, 'chunks')),
  );
  const [facts, quests, world, game] = await Promise.all([
    loadSaveContentFacts(session),
    loadQuestCatalog(session),
    loadWorldCatalog(session),
    loadGameplayContent(session),
  ]);
  return { manifest, session, facts, quests, world, game };
}

function buildAcceptanceShell(repoRoot: string): string | null {
  const webRoot = path.join(repoRoot, 'apps', 'web');
  const viteBin = path.join(webRoot, 'node_modules', 'vite', 'bin', 'vite.js');
  let result;
  if (existsSync(viteBin)) {
    result = spawnSync(
      process.execPath,
      [viteBin, 'build', '--mode', 'acceptance'],
      { cwd: webRoot, stdio: 'inherit' },
    );
  } else {
    result = spawnSync(
      'pnpm',
      ['--filter', '@pokeworld/web', 'build:acceptance'],
      { cwd: repoRoot, stdio: 'inherit' },
    );
  }
  if (result.status !== 0) {
    return `The acceptance build failed with status ${String(result.status)}.`;
  }
  return null;
}

export async function runBrowserAcceptance(
  options: BrowserAcceptanceOptions = {},
): Promise<BrowserAcceptanceSummary> {
  const repoRoot = path.resolve(
    options.packageRoot ??
      path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'),
  );
  const contentDir = path.resolve(
    repoRoot,
    options.contentDir ?? path.join('content', 'pokemon'),
  );
  const acceptanceManifestPath = path.resolve(
    repoRoot,
    options.acceptanceManifestPath ??
      path.join('acceptance', 'manifest.json'),
  );
  const outRoot = path.resolve(
    repoRoot,
    options.outDir ?? path.join('.generated', 'acceptance', 'browser'),
  );
  const contentOutDir = path.join(outRoot, 'content');
  const serveDir = path.join(outRoot, 'serve');
  const fixtureDir = path.join(repoRoot, 'tests', 'fixtures', 'save');
  const distAcceptance = path.join(repoRoot, 'apps', 'web', 'dist-acceptance');
  const distRelease = path.join(repoRoot, 'apps', 'web', 'dist');
  const projectSelection = selectProjects(options.projects);
  if (projectSelection.error !== null) {
    return {
      exitCode: 2,
      runId: randomUUID(),
      timestamp: new Date().toISOString(),
      outDir: outRoot,
      lanes: [],
      errors: [projectSelection.error],
    };
  }
  const projects = projectSelection.projects;
  const runId = randomUUID();
  const timestamp = new Date().toISOString();
  const errors: string[] = [];
  const lanes: {
    project: BrowserProject;
    informational: boolean;
    status: string;
    report: string;
    durationMs: number;
  }[] = [];
  let server: ReturnType<typeof createStaticServer> | null = null;
  let contentValidationOk = false;
  let contentValidationIssueCount = 0;
  let contentBuildOk = false;
  let contentCounts: Record<string, number> | null = null;

  try {
    const validationReport = await runProductionValidation(contentDir, {
      m2Gate: true,
      acceptanceManifestPath,
    });
    contentValidationOk = validationReport.ok;
    contentValidationIssueCount = validationReport.issues.length;
    if (!validationReport.ok) {
      throw new Error(
        `Production content validation failed: ${validationReport.issues
          .slice(0, 5)
          .map((issue) => `${issue.code} ${issue.location}`)
          .join('; ')}`,
      );
    }
    if (options.skipBuild !== true) {
      mkdirSync(outRoot, { recursive: true });
      rmSync(contentOutDir, { recursive: true, force: true });
      rmSync(serveDir, { recursive: true, force: true });
      // Fresh output for every lane that this run will execute, while a
      // Firefox-only run can keep a previous Chromium export for S11.
      for (const project of projects) {
        rmSync(path.join(outRoot, project), { recursive: true, force: true });
      }

      const build = await runProductionContentBuild(
        contentDir,
        contentOutDir,
        { m2Gate: true, acceptanceManifestPath },
      );
      if (!build.ok) {
        throw new Error(
          `Production content build failed: ${build.issues
            .slice(0, 5)
            .map((issue) => `${issue.code} ${issue.location}`)
            .join('; ')}`,
        );
      }
      contentBuildOk = build.ok;
      contentCounts = numericCounts(build.counts);
      const buildError = buildAcceptanceShell(repoRoot);
      if (buildError !== null) throw new Error(buildError);
    } else {
      mkdirSync(outRoot, { recursive: true });
      contentBuildOk = true;
      contentCounts = numericCounts(validationReport.counts);
    }

    if (!existsSync(path.join(contentOutDir, 'manifest.json'))) {
      throw new Error(
        `The generated content is missing at ${contentOutDir}; run without --skip-build first.`,
      );
    }
    if (!existsSync(path.join(distAcceptance, 'index.html'))) {
      throw new Error(
        `The acceptance build is missing at ${distAcceptance}; run without --skip-build first.`,
      );
    }

    const presentScan = scanAcceptanceBuild({
      distDirs: [distAcceptance],
      expect: 'present',
    });
    if (!presentScan.ok) {
      throw new Error(
        `The acceptance build failed its bridge scan: ${presentScan.issues
          .map((issue) => `${issue.code} ${issue.location}`)
          .join('; ')}`,
      );
    }
    if (existsSync(path.join(distRelease, 'index.html'))) {
      const releaseScan = scanAcceptanceBuild({
        distDirs: [distRelease],
        expect: 'absent',
      });
      if (!releaseScan.ok) {
        throw new Error(
          `The release build contains acceptance-only markers: ${releaseScan.issues
            .map((issue) => `${issue.code} ${issue.location}`)
            .join('; ')}`,
        );
      }
    }

    const contentManifest = JSON.parse(
      readFileSync(path.join(contentOutDir, 'manifest.json'), 'utf8'),
    ) as ContentManifest;
    const manifestValidation = validateAcceptanceManifest(
      JSON.parse(readFileSync(acceptanceManifestPath, 'utf8')),
      {
        contentVersion: contentManifest.contentVersion,
        contentFormatVersion: CONTENT_FORMAT_VERSION,
        saveSchemaVersion: SAVE_SCHEMA_VERSION,
        manifestVersion: ACCEPTANCE_MANIFEST_VERSION,
        requirePlanHash: true,
      },
    );
    if (
      manifestValidation.manifest === null ||
      manifestValidation.issues.length > 0
    ) {
      throw new Error(
        `The acceptance manifest does not match the generated content: ${manifestValidation.issues
          .map((issue) => `${issue.code} ${issue.location}`)
          .join('; ')}`,
      );
    }
    const manifest: AcceptanceManifest = manifestValidation.manifest;
    if (manifest.plan === null || manifest.planHash === null) {
      throw new Error('The acceptance manifest records no acquisition plan.');
    }
    const planReport = await runProductionAcquisitionPlan(contentDir, {
      acceptanceManifestPath,
    });
    if (
      !planReport.ok ||
      planReport.plan === null ||
      planReport.planHash === null
    ) {
      throw new Error(
        `The content-derived acquisition plan is invalid: ${planReport.issues
          .slice(0, 5)
          .map((issue) => `${issue.code} ${issue.location}`)
          .join('; ')}`,
      );
    }
    if (
      canonicalJson(planReport.plan) !== canonicalJson(manifest.plan) ||
      planReport.planHash !== manifest.planHash
    ) {
      throw new Error(
        'The content-derived acquisition plan differs from the accepted manifest plan.',
      );
    }

    const nodeContent = await loadNodeContent(contentOutDir);
    const matrices = deriveBrowserMatrices({
      facts: nodeContent.facts,
      quests: nodeContent.quests,
      contentVersion: contentManifest.contentVersion,
      fixtureDir,
      plan: manifest.plan,
    });
    const access = bootstrapAccessFromWorld(nodeContent.world);
    const fixtureV1 = JSON.parse(
      readFileSync(path.join(fixtureDir, 'v1.json'), 'utf8'),
    ) as unknown as SaveSnapshot;
    const migrationFixtureText = serializeSaveFile(
      createSaveExportEnvelope(fixtureV1, '2026-01-02T03:04:05.000Z'),
    );

    const laneContent: BrowserLaneContent = {
      manifest,
      plan: manifest.plan,
      matrices: {
        unique: matrices.unique,
        saveIntegrity: matrices.saveIntegrity,
      },
      pending: matrices.pending,
      contentVersion: contentManifest.contentVersion,
      contentFormatVersion: contentManifest.formatVersion,
      saveSchemaVersion: SAVE_SCHEMA_VERSION,
      manifestVersion: manifest.manifestVersion,
      planHash: manifest.planHash,
      facts: nodeContent.facts,
      quests: nodeContent.quests,
      access: {
        fieldAbilityIds: access.fieldAbilityIds,
        waypointIds: access.waypointIds,
      },
      itemLimits: (nodeContent.game.save.itemLimits ?? []).map((limit) => ({
        itemIds: [...limit.itemIds],
      })),
      migrationFixture: {
        text: migrationFixtureText,
        originalSchemaVersion: 1,
      },
      content: {
        validationOk: contentValidationOk,
        validationIssueCount: contentValidationIssueCount,
        buildOk: contentBuildOk,
        counts: contentCounts,
      },
    };

    const staticBuild = buildStaticSite({
      distDir: distAcceptance,
      contentDir: contentOutDir,
      outDir: serveDir,
    });
    if (!staticBuild.ok) {
      throw new Error(
        `The acceptance static shell could not be assembled: ${staticBuild.issues
          .map((issue) => `${issue.code} ${issue.location}`)
          .join('; ')}`,
      );
    }
    server = createStaticServer(serveDir);
    await new Promise<void>((resolve, reject) => {
      server!.once('error', reject);
      server!.listen(0, '127.0.0.1', resolve);
    });
    const address = server.address();
    const port =
      address !== null && typeof address !== 'string'
        ? address.port
        : 0;
    if (port === 0) throw new Error('The acceptance server did not bind a port.');
    const baseURL = `http://127.0.0.1:${port}/`;

    const reports = new Map<BrowserProject, BrowserEvidenceReport>();
    for (const project of projects) {
      const informational = project === 'webkit';
      const laneOutDir = path.join(outRoot, project);
      let chromiumExport: {
        readonly path: string;
        readonly checksum: string;
        readonly text: string;
      } | null = null;
      if (project === 'firefox') {
        const chromiumReport =
          reports.get('chromium') ?? readSiblingLaneReport(laneOutDir, 'chromium');
        const chromiumFinal = chromiumReport?.artifacts.finalSave ?? null;
        if (
          chromiumReport !== null &&
          chromiumReport.status === 'passed' &&
          chromiumReport.contentVersion === contentManifest.contentVersion &&
          chromiumReport.planHash === manifest.planHash &&
          chromiumFinal !== null &&
          existsSync(chromiumFinal) &&
          chromiumReport.final !== null &&
          chromiumReport.final.checksum !== null
        ) {
          chromiumExport = {
            path: chromiumFinal,
            checksum: chromiumReport.final.checksum,
            text: readFileSync(chromiumFinal, 'utf8'),
          };
        }
      }
      let report: BrowserEvidenceReport;
      try {
        report = await runBrowserLane({
          project,
          informational,
          baseURL,
          outDir: laneOutDir,
          contentDir: contentOutDir,
          runId,
          content: laneContent,
          chromiumExport,
        });
      } catch (error) {
        const message = `The ${project} browser lane could not produce a report: ${errorMessage(error)}`;
        if (informational) {
          process.stderr.write(`${message}\n`);
          lanes.push({
            project,
            informational,
            status: 'failed',
            report: path.join(laneOutDir, 'report.json'),
            durationMs: 0,
          });
        } else {
          errors.push(message);
        }
        continue;
      }
      const validation = validateBrowserEvidenceReport(report);
      if (!validation.ok) {
        report = {
          ...report,
          status: 'failed',
          errors: [...report.errors, ...validation.issues],
        };
        writeFileSync(
          path.join(laneOutDir, 'report.json'),
          `${canonicalJson(report)}\n`,
          'utf8',
        );
      }
      reports.set(project, report);
      const laneFailed = report.status !== 'passed' || !validation.ok;
      if (laneFailed && !informational) {
        errors.push(
          `The ${project} browser lane failed: ${
            report.errors.join('; ') || validation.issues.join('; ')
          }`,
        );
      }
      lanes.push({
        project,
        informational,
        status: report.status,
        report: path.join(laneOutDir, 'report.json'),
        durationMs: report.durationMs,
      });
      process.stdout.write(formatBrowserReportSummary(report));
    }
  } catch (error) {
    errors.push(errorMessage(error));
  } finally {
    if (server !== null) {
      await new Promise<void>((resolve) => {
        server!.close(() => resolve());
      });
    }
  }

  const passed =
    errors.length === 0 &&
    projects.every((project) => {
      if (project === 'webkit') return true;
      const lane = lanes.find((entry) => entry.project === project);
      return lane !== undefined && lane.status === 'passed';
    });
  const summary: BrowserAcceptanceSummary = {
    exitCode: passed ? 0 : 1,
    runId,
    timestamp,
    outDir: outRoot,
    lanes,
    errors,
  };
  try {
    mkdirSync(outRoot, { recursive: true });
    writeFileSync(
      path.join(outRoot, 'summary.json'),
      `${canonicalJson(summary)}\n`,
      'utf8',
    );
  } catch {
    // The lane reports remain the evidence if the summary cannot be written.
  }
  return summary;
}

function readSiblingLaneReport(
  laneOutDir: string,
  project: BrowserProject,
): BrowserEvidenceReport | null {
  // The caller's out root is the parent of the lane directory; the Chromium
  // report is read from there so a Firefox-only rerun can still exercise S11.
  const reportPath = path.join(path.dirname(laneOutDir), project, 'report.json');
  if (!existsSync(reportPath)) return null;
  try {
    const text = readFileSync(reportPath, 'utf8');
    const parsed = JSON.parse(text) as BrowserEvidenceReport;
    return validateBrowserEvidenceReport(parsed).ok ? parsed : null;
  } catch {
    return null;
  }
}

async function main(): Promise<number> {
  const parsed = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: false,
    options: {
      project: { type: 'string', multiple: true },
      out: { type: 'string' },
      'skip-build': { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (parsed.values.help === true) {
    process.stdout.write(
      `Usage: tsx tools/acceptance-browser.ts [--project chromium|firefox|webkit|all]... [--out <dir>] [--skip-build]\n\nBuilds the generated content and acceptance shell, verifies the acceptance bridge is present (and absent from a release shell), and runs each selected browser lane exactly once with no retry. The default lanes are Chromium and Firefox. WebKit is informational and never gates. Each gating lane has a 30-minute budget. Use --skip-build to reuse an existing generated content bundle and acceptance shell.\n`,
    );
    return 0;
  }
  const projectSelection = selectProjects(parsed.values.project);
  if (projectSelection.error !== null) {
    process.stderr.write(`${projectSelection.error}\n`);
    return 2;
  }
  const summary = await runBrowserAcceptance({
    projects: projectSelection.projects,
    ...(parsed.values.out === undefined ? {} : { outDir: parsed.values.out }),
    ...(parsed.values['skip-build'] === true ? { skipBuild: true } : {}),
  });
  for (const error of summary.errors) {
    process.stderr.write(`error: ${error}\n`);
  }
  for (const lane of summary.lanes) {
    process.stdout.write(
      `${lane.project}${lane.informational ? ' (informational)' : ''}: ${lane.status} — ${lane.report}\n`,
    );
  }
  if (summary.exitCode !== 0) {
    process.stderr.write(
      `The browser acceptance pilot failed. Evidence: ${summary.outDir}\n`,
    );
  }
  return summary.exitCode;
}

const invokedPath = process.argv[1];
if (
  invokedPath !== undefined &&
  path.resolve(invokedPath) === path.resolve(fileURLToPath(import.meta.url))
) {
  process.exitCode = await main();
}
