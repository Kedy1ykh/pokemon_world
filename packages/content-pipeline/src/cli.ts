import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { canonicalJson, validationIssue } from '@pokeworld/core';
import { runFixturePipeline } from './pipeline';
import {
  runProductionAssetCoverage,
  runProductionM3Report,
  runProductionAcquisitionPlan,
  runProductionCoverage,
  runProductionHandlerCoverage,
  runProductionContentBuild,
  runProductionValidation,
} from './production/content';
import { runProductionFetch } from './production/fetch';
import { runProductionImport } from './production/importBaseTables';
import type { ProductionReport } from './production/report';

const USAGE = `Usage:
  tsx packages/content-pipeline/src/cli.ts fetch [--content-dir <dir>] [--cache-dir <dir>]
  tsx packages/content-pipeline/src/cli.ts import [--content-dir <dir>] [--cache-dir <dir>]
  tsx packages/content-pipeline/src/cli.ts validate [--content-dir <dir>] [--quests-dir <dir>] [--assets-dir <dir>] [--maps-dir <dir>]
  tsx packages/content-pipeline/src/cli.ts acquisition-plan [--content-dir <dir>] [--quests-dir <dir>] [--assets-dir <dir>] [--maps-dir <dir>]
  tsx packages/content-pipeline/src/cli.ts coverage-slice [--content-dir <dir>] [--quests-dir <dir>] [--assets-dir <dir>] [--maps-dir <dir>]
  tsx packages/content-pipeline/src/cli.ts coverage-handlers [--content-dir <dir>] [--quests-dir <dir>] [--assets-dir <dir>] [--maps-dir <dir>]
  tsx packages/content-pipeline/src/cli.ts coverage-assets [--content-dir <dir>] [--quests-dir <dir>] [--assets-dir <dir>] [--maps-dir <dir>]
  tsx packages/content-pipeline/src/cli.ts coverage-m3 [--content-dir <dir>] [--quests-dir <dir>] [--assets-dir <dir>] [--maps-dir <dir>]
  tsx packages/content-pipeline/src/cli.ts build-content [--content-dir <dir>] [--quests-dir <dir>] [--assets-dir <dir>] [--maps-dir <dir>] [--out <dir>]
  tsx packages/content-pipeline/src/cli.ts build-fixture [--fixture-dir <dir>] [--out <dir>]
  tsx packages/content-pipeline/src/cli.ts validate-fixture [--fixture-dir <dir>]

Commands:
  fetch            Download every file pinned by upstream.lock.json into the snapshot cache.
                   This is the only command that uses the network.
  import           Offline. Verify the snapshot cache against the lock and write canonical data,
                   the upstream crosswalk, and the rejection report.
  validate         Offline. Merge canonical, overrides, and design, then validate the result.
  acquisition-plan Offline. Report the content-derived single-save acquisition plan and its hash.
  coverage-slice   Offline. Report the slice-reachable content, handlers, and staging status.
  coverage-handlers Offline. Report the full in-scope handler set, declarations,
                   implementations, gaps, and the declarative/inert behavior table.
  coverage-assets  Offline. Report whole-corpus asset coverage with M2-required and
                   M3-pending classification, placeholder and fallback findings.
  coverage-m3      Offline. Report the full-corpus M3 content expectations, actual
                   counts, and M3 gaps without running the cumulative gate.
  build-content    Offline. Validate and write manifest.json plus content-addressed chunks.
  build-fixture    Validate the test-only fixture family and write its bundle.
  validate-fixture Validate the test-only fixture family without writing output.

Defaults:
  --content-dir  content/pokemon
  --quests-dir   content/quests (sibling of --content-dir by default)
  --assets-dir   content/assets (sibling of --content-dir by default)
  --maps-dir     content/maps (sibling of --content-dir by default)
  --cache-dir    .cache/upstream
  --fixture-dir  packages/content-pipeline/fixtures/fixture-family
  --out          .generated/content (build-content) or .generated/fixture-content (build-fixture)

Gate mode:
  --m1-gate      Validate (or report) the M1 gate: every configured slice root must be
                 authored, and every slice-reachable handler must be declared M1 and
                 implemented. The slice starter selection comes from the checked-in
                 design/m1-gate.json pin.
  --m2-gate      Validate the cumulative M2 gate: the retained slice-root checks plus
                 every in-scope handler declared and implemented, the full-pool starter
                 selection, and the full-roster declarative/inert behavior coverage.
                 This is the package default (pnpm validate); the M1 gate stays
                 pinned to its checked-in configuration.
  --m3-gate      Validate the cumulative M3 gate: the retained M2 contract against
                 its checked-in pin plus the full-corpus M3 content expectations.
                 Missing M3 content is reported as M3 gaps (M3-GAP). The default
                 stays the M2 gate until the M3 close-out flips it.
                 --m1-gate, --m2-gate, and --m3-gate are mutually exclusive.

The fixture family is test-only and is not admitted game content.
`;

function fixtureErrorReport(message: string) {
  return {
    ok: false,
    scope: 'test-fixture' as const,
    issues: [validationIssue('FIXTURE-IO', 'fixture', message)],
    counts: { records: 0, chunks: 0, bootChunks: 0 },
  };
}

function productionErrorReport(message: string): ProductionReport {
  return {
    ok: false,
    scope: 'production',
    issues: [validationIssue('CONTENT-IO', 'content', message)],
    counts: {},
  };
}

async function clearGeneratedOutput(outDir: string): Promise<void> {
  await rm(path.join(outDir, 'chunks'), { recursive: true, force: true });
  await rm(path.join(outDir, 'assets'), { recursive: true, force: true });
  await rm(path.join(outDir, 'manifest.json'), { force: true });
  await rm(path.join(outDir, 'ASSETS.md'), { force: true });
  await rm(path.join(outDir, 'OFL-NOTICES.md'), { force: true });
}

async function main(): Promise<number> {
  const parsed = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    options: {
      'fixture-dir': { type: 'string' },
      'content-dir': { type: 'string' },
      'quests-dir': { type: 'string' },
      'assets-dir': { type: 'string' },
      'maps-dir': { type: 'string' },
      'cache-dir': { type: 'string' },
      'm1-gate': { type: 'boolean' },
      'm2-gate': { type: 'boolean' },
      'm3-gate': { type: 'boolean' },
      'acceptance-manifest': { type: 'string' },
      out: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  const command = parsed.positionals[0];
  if (parsed.values.help) {
    process.stdout.write(USAGE);
    return 0;
  }
  if (
    command !== 'fetch' &&
    command !== 'import' &&
    command !== 'validate' &&
    command !== 'acquisition-plan' &&
    command !== 'coverage-slice' &&
    command !== 'coverage-handlers' &&
    command !== 'coverage-assets' &&
    command !== 'coverage-m3' &&
    command !== 'build-content' &&
    command !== 'build-fixture' &&
    command !== 'validate-fixture'
  ) {
    if (command !== undefined) process.stderr.write(`Unknown command: ${command}\n`);
    process.stderr.write(USAGE);
    return 1;
  }

  const fixtureDir = path.resolve(
    process.cwd(),
    parsed.values['fixture-dir'] ?? 'packages/content-pipeline/fixtures/fixture-family',
  );
  const contentDir = path.resolve(
    process.cwd(),
    parsed.values['content-dir'] ?? 'content/pokemon',
  );
  const cacheDir = path.resolve(process.cwd(), parsed.values['cache-dir'] ?? '.cache/upstream');
  const questsDir = path.resolve(
    process.cwd(),
    parsed.values['quests-dir'] ?? path.join(path.dirname(contentDir), 'quests'),
  );
  const assetsDir = path.resolve(
    process.cwd(),
    parsed.values['assets-dir'] ?? path.join(path.dirname(contentDir), 'assets'),
  );
  const mapsDir = path.resolve(
    process.cwd(),
    parsed.values['maps-dir'] ?? path.join(path.dirname(contentDir), 'maps'),
  );

  if (command === 'fetch') {
    const report = await runProductionFetch(contentDir, cacheDir);
    process.stdout.write(`${canonicalJson(report)}\n`);
    return report.ok ? 0 : 1;
  }
  if (command === 'import') {
    const result = await runProductionImport(contentDir, cacheDir);
    if (result.report.ok && result.files) {
      for (const [relativePath, content] of result.files) {
        const absolutePath = path.join(contentDir, relativePath);
        await mkdir(path.dirname(absolutePath), { recursive: true });
        await writeFile(absolutePath, content, 'utf8');
      }
    }
    process.stdout.write(`${canonicalJson(result.report)}\n`);
    return result.report.ok ? 0 : 1;
  }
  if (command === 'validate') {
    const report = await runProductionValidation(contentDir, {
      questsDir,
      assetsDir,
      mapsDir,
      m1Gate: parsed.values['m1-gate'] === true,
      m2Gate: parsed.values['m2-gate'] === true,
      m3Gate: parsed.values['m3-gate'] === true,
      acceptanceManifestPath: parsed.values['acceptance-manifest'],
    });
    process.stdout.write(`${canonicalJson(report)}\n`);
    return report.ok ? 0 : 1;
  }
  if (command === 'acquisition-plan') {
    const report = await runProductionAcquisitionPlan(contentDir, {
      questsDir,
      assetsDir,
      mapsDir,
    });
    process.stdout.write(`${canonicalJson(report)}\n`);
    return report.ok ? 0 : 1;
  }
  if (command === 'coverage-slice') {
    const report = await runProductionCoverage(contentDir, {
      questsDir,
      assetsDir,
      mapsDir,
      m1Gate: parsed.values['m1-gate'] === true,
    });
    process.stdout.write(`${canonicalJson(report)}\n`);
    return report.ok ? 0 : 1;
  }
  if (command === 'coverage-handlers') {
    const report = await runProductionHandlerCoverage(contentDir, {
      questsDir,
      assetsDir,
      mapsDir,
    });
    process.stdout.write(`${canonicalJson(report)}\n`);
    return report.ok ? 0 : 1;
  }
  if (command === 'coverage-assets') {
    const report = await runProductionAssetCoverage(contentDir, {
      questsDir,
      assetsDir,
      mapsDir,
      m1Gate: parsed.values['m1-gate'] === true,
    });
    process.stdout.write(`${canonicalJson(report)}\n`);
    return report.ok ? 0 : 1;
  }
  if (command === 'coverage-m3') {
    const report = await runProductionM3Report(contentDir, {
      questsDir,
      assetsDir,
      mapsDir,
    });
    process.stdout.write(`${canonicalJson(report)}\n`);
    return report.ok ? 0 : 1;
  }
  if (command === 'build-content') {
    const outDir = path.resolve(
      process.cwd(),
      parsed.values.out ?? '.generated/content',
    );
    if (outDir === path.parse(outDir).root) {
      process.stdout.write(
        `${canonicalJson(
          productionErrorReport('Refusing to write generated content at the filesystem root.'),
        )}\n`,
      );
      return 1;
    }
    await clearGeneratedOutput(outDir);
    const report = await runProductionContentBuild(contentDir, outDir, {
      questsDir,
      assetsDir,
      mapsDir,
      m1Gate: parsed.values['m1-gate'] === true,
      m2Gate: parsed.values['m2-gate'] === true,
    });
    process.stdout.write(`${canonicalJson(report)}\n`);
    return report.ok ? 0 : 1;
  }

  const outDir = path.resolve(
    process.cwd(),
    parsed.values.out ?? '.generated/fixture-content',
  );
  if (command === 'build-fixture' && outDir === path.parse(outDir).root) {
    process.stdout.write(
      `${canonicalJson(fixtureErrorReport('Refusing to write generated content at the filesystem root.'))}\n`,
    );
    return 1;
  }

  const result = runFixturePipeline(fixtureDir);
  if (!result.report.ok) {
    if (command === 'build-fixture') await clearGeneratedOutput(outDir);
    process.stdout.write(`${canonicalJson(result.report)}\n`);
    return 1;
  }
  if (command === 'validate-fixture') {
    process.stdout.write(`${canonicalJson(result.report)}\n`);
    return 0;
  }

  await mkdir(outDir, { recursive: true });
  await clearGeneratedOutput(outDir);
  for (const [relativePath, content] of result.files ?? []) {
    const absolutePath = path.join(outDir, relativePath);
    await mkdir(path.dirname(absolutePath), { recursive: true });
    await writeFile(absolutePath, content, 'utf8');
  }
  process.stdout.write(`${canonicalJson(result.report)}\n`);
  return 0;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    process.stdout.write(
      `${canonicalJson(
        productionErrorReport(error instanceof Error ? error.message : String(error)),
      )}\n`,
    );
    process.exitCode = 1;
  });
