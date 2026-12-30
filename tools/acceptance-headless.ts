/**
 * CLI for the headless acceptance lane (#133).
 *
 * `pnpm acceptance:headless` runs one save through the slice acquisition plan
 * and writes `.generated/acceptance/headless/report.json` plus the bootstrap
 * and final save artifacts. A failed, skipped, timed-out, or invalid run exits
 * non-zero.
 */
import { parseArgs } from 'node:util';
import { runHeadlessAcceptance } from './acceptance/headless-pilot';
import {
  HEADLESS_ACCEPTANCE_BUDGET_MS,
  formatHeadlessReportSummary,
  validateHeadlessEvidenceReport,
} from './acceptance/headless-report';

async function main(): Promise<number> {
  const parsed = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: false,
    options: {
      'content-dir': { type: 'string' },
      'acceptance-manifest': { type: 'string' },
      out: { type: 'string' },
      'budget-ms': { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (parsed.values.help === true) {
    process.stdout.write(
      `Usage: tsx tools/acceptance-headless.ts [--out <dir>] [--content-dir <dir>] [--acceptance-manifest <file>] [--budget-ms <ms>]\n\nRuns the slice bootstrap-to-completion acceptance plan on one save through the real headless application, domain, and save code. Writes report.json and the bootstrap/final save artifacts under the output directory.\n`,
    );
    return 0;
  }
  const budgetMs =
    parsed.values['budget-ms'] === undefined
      ? HEADLESS_ACCEPTANCE_BUDGET_MS
      : Number(parsed.values['budget-ms']);
  if (!Number.isFinite(budgetMs) || budgetMs <= 0) {
    process.stderr.write('--budget-ms must be a positive number.\n');
    return 1;
  }
  const timer = setTimeout(() => {
    process.stderr.write(
      `The headless acceptance lane exceeded its ${budgetMs}ms budget.\n`,
    );
    process.exit(1);
  }, budgetMs);
  timer.unref?.();
  try {
    const report = await runHeadlessAcceptance({
      ...(parsed.values['content-dir'] === undefined
        ? {}
        : { contentDir: parsed.values['content-dir'] }),
      ...(parsed.values['acceptance-manifest'] === undefined
        ? {}
        : { acceptanceManifestPath: parsed.values['acceptance-manifest'] }),
      ...(parsed.values.out === undefined
        ? {}
        : { outDir: parsed.values.out }),
      budgetMs,
    });
    const validation = validateHeadlessEvidenceReport(report);
    process.stdout.write(formatHeadlessReportSummary(report));
    if (report.artifacts.report !== null) {
      process.stdout.write(`report: ${report.artifacts.report}\n`);
    }
    if (!validation.ok) {
      process.stderr.write(
        `The headless evidence report is invalid:\n${validation.issues
          .map((issue) => `  - ${issue}`)
          .join('\n')}\n`,
      );
      return 1;
    }
    return report.status === 'passed' ? 0 : 1;
  } catch (error) {
    process.stderr.write(
      `The headless acceptance lane failed: ${
        error instanceof Error ? error.message : String(error)
      }\n`,
    );
    return 1;
  } finally {
    clearTimeout(timer);
  }
}

process.exitCode = await main();
