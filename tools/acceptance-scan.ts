import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import {
  sortIssues,
  validationIssue,
  type ValidationIssue,
} from '@pokeworld/core';

/**
 * Stable strings that identify the acceptance-only runtime. The release build
 * graph must contain none of them; the acceptance build must contain the
 * bridge global. The list includes both the global/property names and the
 * module/function names so an accidental import is caught even before the
 * bundle is minified.
 */
export const ACCEPTANCE_RELEASE_MARKERS = [
  '__POKEWORLD_ACCEPTANCE_BRIDGE__',
  '__POKEWORLD_ACCEPTANCE_BUILD__',
  '__POKEWORLD_ACCEPTANCE__',
  '__POKEWORLD_ACCEPTANCE_PILOT__',
  'POKEWORLD_ACCEPTANCE',
  'createAcceptanceBridge',
  'createAcceptancePilotDriver',
  'createAcceptanceSavePort',
  'createSeededRandomSource',
  'createDeterministicIdGenerator',
  'bootstrapAccessFromWorld',
  'applyBootstrapLoadout',
  'bootstrapLoadout',
  'seedSession',
  'beginCompletion',
  'armSaveBarrier',
  'releaseSaveBarrier',
  'setSaveWriteFailure',
  'exportSaveFile',
  'importSaveFile',
  'acceptanceBridge',
  'AcceptanceBridge',
] as const;

/** The marker that proves the acceptance build actually carries the bridge. */
export const ACCEPTANCE_BRIDGE_MARKER = '__POKEWORLD_ACCEPTANCE_BRIDGE__';

const TEXT_EXTENSIONS = new Set([
  '.js',
  '.mjs',
  '.cjs',
  '.html',
  '.htm',
  '.json',
  '.css',
  '.webmanifest',
  '.txt',
  '.xml',
  '.svg',
]);

export type AcceptanceBuildExpectation = 'absent' | 'present';

export interface AcceptanceScanOptions {
  readonly distDirs: readonly string[];
  readonly expect: AcceptanceBuildExpectation;
}

export interface AcceptanceMarkerFinding {
  readonly marker: string;
  readonly file: string;
}

export interface AcceptanceScanReport {
  readonly ok: boolean;
  readonly expect: AcceptanceBuildExpectation;
  readonly scannedFiles: number;
  readonly findings: readonly AcceptanceMarkerFinding[];
  readonly issues: readonly ValidationIssue[];
}

function collectFiles(directory: string, relative = ''): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(path.join(directory, relative), {
    withFileTypes: true,
  }).sort((left, right) =>
    left.name < right.name ? -1 : left.name > right.name ? 1 : 0,
  )) {
    const child = relative ? path.join(relative, entry.name) : entry.name;
    if (entry.isDirectory()) {
      files.push(...collectFiles(directory, child));
    } else if (
      entry.isFile() &&
      TEXT_EXTENSIONS.has(path.extname(entry.name).toLowerCase())
    ) {
      files.push(child);
    }
  }
  return files;
}

/**
 * Scan the shippable output for acceptance-only code. `absent` is the
 * release-build assertion enforced by `pnpm build`; `present` proves an
 * acceptance build really carries the bridge before a browser pilot runs it.
 */
export function scanAcceptanceBuild(
  options: AcceptanceScanOptions,
): AcceptanceScanReport {
  const issues: ValidationIssue[] = [];
  const findings: AcceptanceMarkerFinding[] = [];
  let scannedFiles = 0;
  for (const directoryInput of options.distDirs) {
    const directory = path.resolve(directoryInput);
    const location = path.relative(process.cwd(), directory) || directory;
    if (!existsSync(directory) || !statSync(directory).isDirectory()) {
      issues.push(
        validationIssue(
          'ACCEPTANCE-SCAN-DIST-MISSING',
          location,
          'The build output directory to scan is missing.',
        ),
      );
      continue;
    }
    const files = collectFiles(directory);
    if (files.length === 0) {
      issues.push(
        validationIssue(
          'ACCEPTANCE-SCAN-DIST-EMPTY',
          location,
          'The build output directory to scan has no shippable text files.',
        ),
      );
      continue;
    }
    scannedFiles += files.length;
    for (const relativeFile of files) {
      const contents = readFileSync(
        path.join(directory, relativeFile),
        'utf8',
      );
      for (const marker of ACCEPTANCE_RELEASE_MARKERS) {
        if (!contents.includes(marker)) continue;
        findings.push({
          marker,
          file: path.join(location, relativeFile).split(path.sep).join('/'),
        });
        if (options.expect === 'absent') {
          issues.push(
            validationIssue(
              'ACCEPTANCE-RELEASE-MARKER',
              path.join(location, relativeFile).split(path.sep).join('/'),
              `The shippable build contains the acceptance-only marker "${marker}".`,
              'a release build without the acceptance bridge or its enabling build flag',
              marker,
            ),
          );
        }
      }
    }
  }
  if (
    options.expect === 'present' &&
    !findings.some((finding) => finding.marker === ACCEPTANCE_BRIDGE_MARKER)
  ) {
    issues.push(
      validationIssue(
        'ACCEPTANCE-BUILD-BRIDGE-MISSING',
        options.distDirs.join(', '),
        'The acceptance build does not expose the acceptance bridge.',
        ACCEPTANCE_BRIDGE_MARKER,
        null,
      ),
    );
  }
  return {
    ok: issues.length === 0,
    expect: options.expect,
    scannedFiles,
    findings: findings.sort(
      (left, right) =>
        left.file.localeCompare(right.file) ||
        left.marker.localeCompare(right.marker),
    ),
    issues: sortIssues(issues),
  };
}

const invokedPath = process.argv[1];
if (
  invokedPath &&
  path.resolve(invokedPath) ===
    path.resolve(import.meta.dirname, 'acceptance-scan.ts')
) {
  const parsed = parseArgs({
    options: {
      dist: { type: 'string', multiple: true },
      expect: { type: 'string' },
    },
  });
  const expect = parsed.values.expect ?? 'absent';
  if (expect !== 'absent' && expect !== 'present') {
    process.stderr.write('--expect must be "absent" or "present".\n');
    process.exitCode = 2;
  } else {
    const defaultDirs = [
      'apps/web/dist',
      ...(existsSync('.generated/static') ? ['.generated/static'] : []),
    ];
    const report = scanAcceptanceBuild({
      distDirs:
        parsed.values.dist !== undefined && parsed.values.dist.length > 0
          ? parsed.values.dist
          : defaultDirs,
      expect,
    });
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    process.exitCode = report.ok ? 0 : 1;
  }
}
