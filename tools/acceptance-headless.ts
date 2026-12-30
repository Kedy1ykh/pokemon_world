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
      out: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (parsed.values.help === true) {
    process.stdout.write(
      `Usage: tsx tools/acceptance-headless.ts [--out <dir>]\n\nRuns the slice bootstrap-to-completion acceptance plan on one save through the real headless application, domain, and save code, using the checked-in content and acceptance manifest. Writes report.json and the bootstrap/final save artifacts under the output directory. The hard budget is 20 minutes.\n`,
    );
    return 0;
  }
  const timer = setTimeout(() => {
    process.stderr.write(
      `The headless acceptance lane exceeded its ${HEADLESS_ACCEPTANCE_BUDGET_MS}ms budget.\n`,
    );
    process.exit(1);
  }, HEADLESS_ACCEPTANCE_BUDGET_MS);
  timer.unref?.();
  try {
    const report = await runHeadlessAcceptance({
      ...(parsed.values.out === undefined
        ? {}
        : { outDir: parsed.values.out }),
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
