import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

/** Shared command-surface helpers for production content gate tests. */
export const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
);
export const cliPath = path.join(
  repoRoot,
  'packages/content-pipeline/src/cli.ts',
);
export const productionContentPath = path.join(repoRoot, 'content/pokemon');

const tempDirs: string[] = [];

export function makeTempDir(prefix = 'test'): string {
  const parent = path.join(repoRoot, '.generated', 'tests');
  mkdirSync(parent, { recursive: true });
  const dir = mkdtempSync(path.join(parent, `${prefix}-`));
  tempDirs.push(dir);
  return dir;
}

export function cleanupTempDirs(): void {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function runCli(command: string, extra: string[] = []) {
  return spawnSync(process.execPath, ['--import', 'tsx', cliPath, command, ...extra], {
    cwd: repoRoot,
    encoding: 'utf8',
    // The merged M3 corpus can produce a multi-megabyte validation report for
    // a deliberately broken content copy (for example, one cascade from a
    // duplicated item identity). The 1 MiB default would kill the child with
    // ENOBUFS and hide the report under test.
    maxBuffer: 16 * 1024 * 1024,
  });
}

export function readJson<T = any>(filePath: string): T {
  return JSON.parse(readFileSync(filePath, 'utf8')) as T;
}

export function writeJson(filePath: string, value: unknown): void {
  mkdirSync(path.dirname(filePath), { recursive: true });
  writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

export function editJson(filePath: string, edit: (value: any) => void): void {
  const value = readJson(filePath);
  edit(value);
  writeJson(filePath, value);
}

export function snapshotTree(
  root: string,
  relative = '',
): Record<string, string> {
  const files: Record<string, string> = {};
  for (const name of readdirSync(path.join(root, relative)).sort()) {
    // Generated `assets/` output is the copied vendored art and audio corpus
    // (~86 MB after #161). Determinism tests snapshot generated text, not the
    // binary copies; asset presence is asserted directly by the asset tests.
    if (relative === '' && name === 'assets') continue;
    const childRelative = relative ? path.join(relative, name) : name;
    const absolute = path.join(root, childRelative);
    if (statSync(absolute).isDirectory()) {
      Object.assign(files, snapshotTree(root, childRelative));
    } else {
      files[childRelative] = readFileSync(absolute, 'utf8');
    }
  }
  return files;
}

export function chunkFile(outDir: string, contentHash: string): string {
  return path.join(
    outDir,
    'chunks',
    `${contentHash.slice('sha256-'.length)}.json`,
  );
}

export function copyProductionContent(): string {
  const parent = makeTempDir('gate-content');
  const dir = path.join(parent, 'pokemon');
  cpSync(productionContentPath, dir, { recursive: true });
  const assetsSource = path.join(repoRoot, 'content/assets');
  if (existsSync(assetsSource)) {
    cpSync(assetsSource, path.join(parent, 'assets'), { recursive: true });
  }
  const mapsSource = path.join(repoRoot, 'content/maps');
  if (existsSync(mapsSource)) {
    cpSync(mapsSource, path.join(parent, 'maps'), { recursive: true });
  }
  const questsSource = path.join(repoRoot, 'content/quests');
  if (existsSync(questsSource)) {
    cpSync(questsSource, path.join(parent, 'quests'), { recursive: true });
  }
  return dir;
}

/**
 * The production content without its world-service design files (shops, field
 * tasks, and gyms). Tests that swap in the small quest fixture corpus use this
 * shape so the production services (which bind to the production
 * flag/interaction corpus) do not shadow the corpus under test.
 */
export function copyProductionContentWithoutServices(): string {
  const dir = copyProductionContent();
  rmSync(path.join(dir, 'design/shops.json'), { force: true });
  rmSync(path.join(dir, 'design/field-tasks.json'), { force: true });
  rmSync(path.join(dir, 'design/gyms.json'), { force: true });
  rmSync(path.join(dir, 'design/rival-battles.json'), { force: true });
  // Placements bind to a zone's shop tier and to the world trainer/rematch
  // flags in the production quest corpus, so the service-free fixture copy
  // drops them alongside the other service-linked families.
  rmSync(path.join(dir, 'design/trainer-placements.json'), { force: true });
  return dir;
}

/**
 * The M0 empty-quest-corpus shape: no sibling quests directory and no world
 * services that depend on it.
 */
export function copyProductionContentWithoutQuests(): string {
  const dir = copyProductionContentWithoutServices();
  rmSync(path.join(path.dirname(dir), 'quests'), { recursive: true, force: true });
  return dir;
}

/** The asset directory that sits beside a production content directory. */
export function assetsDirForContent(contentDir: string): string {
  return path.join(path.dirname(contentDir), 'assets');
}

/** The map directory that sits beside a production content directory. */
export function mapsDirForContent(contentDir: string): string {
  return path.join(path.dirname(contentDir), 'maps');
}

/** Asserts the report is a structured, blocking failure for the intended rule. */
export function expectIssue(
  report: any,
  code: string,
  location?: string | ReturnType<typeof expect.stringContaining>,
): void {
  expect(report.ok).toBe(false);
  expect(report.issues).toContainEqual(
    expect.objectContaining({
      code,
      severity: 'error',
      ...(location === undefined ? {} : { location }),
    }),
  );
}

/** Asserts a structured failure whose content location starts with a prefix. */
export function expectIssuePrefix(
  report: any,
  code: string,
  locationPrefix: string,
): void {
  expect(report.ok).toBe(false);
  const match = report.issues.find(
    (issue: any) =>
      issue.code === code && issue.location.startsWith(locationPrefix),
  );
  expect(
    match,
    `expected issue ${code} at ${locationPrefix}; got ${JSON.stringify(report.issues)}`,
  ).toBeDefined();
}

/**
 * Every reported failure must be actionable on its own: a stable code, the
 * blocking severity, a content location, and expected/actual values.
 */
export function expectStructuredIssues(report: any): void {
  for (const issue of report.issues) {
    expect(issue).toMatchObject({
      code: expect.stringMatching(/^[A-Z][A-Z0-9]*-[A-Z0-9-]+$/),
      severity: 'error',
      location: expect.stringMatching(/\S/),
      message: expect.stringMatching(/\S/),
    });
    expect(issue).toHaveProperty('expected');
    expect(issue).toHaveProperty('actual');
  }
}

/** Parse the small CSV subset used by the committed research tables. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]!;
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
    } else if (char !== '\r') {
      field += char;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((entry) => entry.length > 0 && entry[0] !== '');
}

/** Read one research CSV as typed records keyed by its header row. */
export function csvRecords(fileName: string): Record<string, string>[] {
  const rows = parseCsv(
    readFileSync(path.join(repoRoot, 'research', fileName), 'utf8'),
  );
  const [header, ...body] = rows;
  if (header === undefined) return [];
  return body.map((row) =>
    Object.fromEntries(header.map((column, index) => [column, row[index] ?? ''])),
  );
}
