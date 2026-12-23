import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { canonicalJson, validationIssue } from '@pokeworld/core';
import { runFixturePipeline } from './pipeline';

const USAGE = `Usage:
  tsx packages/content-pipeline/src/cli.ts build-fixture [--fixture-dir <dir>] [--out <dir>]
  tsx packages/content-pipeline/src/cli.ts validate-fixture [--fixture-dir <dir>]

Commands:
  build-fixture     Validate the test-only fixture family and write manifest.json and content-addressed chunks.
  validate-fixture  Validate the test-only fixture family without writing output.

Defaults:
  --fixture-dir  packages/content-pipeline/fixtures/fixture-family
  --out          .generated/fixture-content

The fixture family is test-only and is not admitted game content.
`;

function errorReport(message: string) {
  return {
    ok: false,
    scope: 'test-fixture' as const,
    issues: [validationIssue('FIXTURE-IO', 'fixture', message)],
    counts: { records: 0, chunks: 0, bootChunks: 0 },
  };
}

async function clearGeneratedOutput(outDir: string): Promise<void> {
  await rm(path.join(outDir, 'chunks'), { recursive: true, force: true });
  await rm(path.join(outDir, 'manifest.json'), { force: true });
}

async function main(): Promise<number> {
  const parsed = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    options: {
      'fixture-dir': { type: 'string' },
      out: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  const command = parsed.positionals[0];
  if (parsed.values.help) {
    process.stdout.write(USAGE);
    return 0;
  }
  if (command !== 'build-fixture' && command !== 'validate-fixture') {
    if (command !== undefined) process.stderr.write(`Unknown command: ${command}\n`);
    process.stderr.write(USAGE);
    return 1;
  }

  const fixtureDir = path.resolve(
    process.cwd(),
    parsed.values['fixture-dir'] ?? 'packages/content-pipeline/fixtures/fixture-family',
  );
  const outDir = path.resolve(
    process.cwd(),
    parsed.values.out ?? '.generated/fixture-content',
  );
  if (command === 'build-fixture' && outDir === path.parse(outDir).root) {
    process.stdout.write(
      `${canonicalJson(errorReport('Refusing to write generated content at the filesystem root.'))}\n`,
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
        errorReport(error instanceof Error ? error.message : String(error)),
      )}\n`,
    );
    process.exitCode = 1;
  });
