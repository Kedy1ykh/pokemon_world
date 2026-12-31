import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';
import {
  compareStrings,
  contentHashDigest,
  sortIssues,
  validateContentManifest,
  validationIssue,
  type ValidationIssue,
} from '@pokeworld/core';

export const APP_SHELL_BUDGET_GZIP_BYTES = 600 * 1024;
export const BOOT_BUDGET_GZIP_BYTES = 1024 * 1024;
export const MAP_CHUNK_BUDGET_GZIP_BYTES = 1024 * 1024;
export const AUDIO_BUDGET_BYTES = 20 * 1024 * 1024;

/**
 * Phaser's default entry ships Arcade and Matter physics. The slice uses
 * neither and resolves `phaser` to its no-physics entry (ADR-0002), so these
 * names must not appear in the production shell. The check is a guard for the
 * build decision, not a substitute for the gzip budget.
 */
const PHASER_PHYSICS_MARKERS = ['ArcadePhysics', 'MatterPhysics'] as const;
const SCRIPT_EXTENSIONS = new Set(['.js', '.mjs', '.cjs', '.html']);

export interface SizeCheck {
  id: string;
  files: number;
  /** Gzip budgets are used for the app shell, boot content and map chunks. */
  budgetGzipBytes?: number;
  actualGzipBytes?: number;
  /** Raw-byte budgets are used for the first-build audio package. */
  budgetBytes?: number;
  actualBytes?: number;
}

export interface SizeCheckReport {
  ok: boolean;
  checks: SizeCheck[];
  issues: ValidationIssue[];
}

export interface SizeCheckOptions {
  distDir: string;
  contentDir?: string;
}

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * The first-build audio package is pinned by the checked-in M2 gate. Its
 * required audio slots are the M1 first-build cues; M3 loops, SFX and the
 * full cry corpus are reported separately and do not consume this budget.
 */
function loadFirstBuildAudioSlotIds(): Set<string> {
  const pinPath = path.join(
    REPO_ROOT,
    'content/pokemon/design/m2-gate.json',
  );
  const pin = JSON.parse(readFileSync(pinPath, 'utf8')) as {
    assetScope?: { requiredAudioSlots?: unknown };
  };
  const slots = pin.assetScope?.requiredAudioSlots;
  if (!Array.isArray(slots) || !slots.every((slot) => typeof slot === 'string')) {
    throw new Error('m2-gate.json is missing assetScope.requiredAudioSlots');
  }
  return new Set(slots);
}

/**
 * A cry slot belongs to the first-build package when its form is one of the
 * 86 M1 slice forms. Those forms are identified by the preserved #86
 * provenance of their fallback entry; the rest of the 1,143 form-keyed
 * corpus is M3 full-corpus audio.
 */
const FIRST_BUILD_CRY_FALLBACK_SOURCE =
  'AI-generated synthesized cry fallback for #86';

function isFirstBuildAudioEntry(
  entryId: string,
  firstBuildSlots: ReadonlySet<string>,
  sliceFormKeys: ReadonlySet<string>,
): boolean {
  if (entryId.startsWith('placeholder:')) return true;
  if (entryId.startsWith('cry:')) {
    return sliceFormKeys.has(entryId.slice('cry:'.length));
  }
  if (entryId.startsWith('cry-fallback:')) {
    return sliceFormKeys.has(entryId.slice('cry-fallback:'.length));
  }
  return firstBuildSlots.has(entryId);
}

function collectFiles(directory: string, relative = ''): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(path.join(directory, relative), { withFileTypes: true }).sort(
    (left, right) => compareStrings(left.name, right.name),
  )) {
    const child = relative ? path.join(relative, entry.name) : entry.name;
    if (entry.isDirectory()) {
      files.push(...collectFiles(directory, child));
    } else if (entry.isFile()) {
      files.push(child);
    }
  }
  return files;
}

function gzipBytes(filePath: string): number {
  return gzipSync(readFileSync(filePath), { level: 9 }).length;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function runSizeCheck(options: SizeCheckOptions): SizeCheckReport {
  const distDir = path.resolve(options.distDir);
  const issues: ValidationIssue[] = [];
  const checks: SizeCheck[] = [];

  if (!existsSync(distDir) || !statSync(distDir).isDirectory()) {
    issues.push(
      validationIssue(
        'SIZE-DIST-MISSING',
        path.relative(process.cwd(), distDir) || distDir,
        'Production build output directory is missing.',
      ),
    );
  } else {
    const files = collectFiles(distDir);
    if (files.length === 0) {
      issues.push(
        validationIssue(
          'SIZE-DIST-EMPTY',
          path.relative(process.cwd(), distDir) || distDir,
          'Production build output directory is empty.',
        ),
      );
    }
    const actual = files.reduce((total, file) => total + gzipBytes(path.join(distDir, file)), 0);
    checks.push({
      id: 'app-shell',
      budgetGzipBytes: APP_SHELL_BUDGET_GZIP_BYTES,
      actualGzipBytes: actual,
      files: files.length,
    });
    for (const file of files) {
      if (!SCRIPT_EXTENSIONS.has(path.extname(file).toLowerCase())) continue;
      const contents = readFileSync(path.join(distDir, file), 'utf8');
      const marker = PHASER_PHYSICS_MARKERS.find((candidate) =>
        contents.includes(candidate),
      );
      if (marker !== undefined) {
        issues.push(
          validationIssue(
            'SIZE-PHASER-PHYSICS',
            file,
            `Production app shell file "${file}" contains "${marker}", so it includes Phaser physics instead of the no-physics entry (#94).`,
          ),
        );
      }
    }
    if (actual > APP_SHELL_BUDGET_GZIP_BYTES) {
      issues.push(
        validationIssue(
          'SIZE-SHELL-BUDGET',
          path.relative(process.cwd(), distDir) || distDir,
          `Production app shell is ${actual} gzip bytes, over the ${APP_SHELL_BUDGET_GZIP_BYTES}-byte budget.`,
          APP_SHELL_BUDGET_GZIP_BYTES,
          actual,
        ),
      );
    }
  }

  if (options.contentDir !== undefined) {
    const contentDir = path.resolve(options.contentDir);
    const manifestPath = path.join(contentDir, 'manifest.json');
    if (!existsSync(manifestPath)) {
      issues.push(
        validationIssue(
          'SIZE-CONTENT-MISSING',
          path.relative(process.cwd(), manifestPath) || manifestPath,
          'Content manifest is missing; boot content cannot be checked.',
        ),
      );
    } else {
      let manifestInput: unknown;
      try {
        manifestInput = JSON.parse(readFileSync(manifestPath, 'utf8'));
      } catch {
        issues.push(
          validationIssue(
            'SIZE-CONTENT-MANIFEST',
            path.relative(process.cwd(), manifestPath) || manifestPath,
            'Content manifest is not valid JSON.',
          ),
        );
      }
      if (manifestInput !== undefined) {
        const validation = validateContentManifest(manifestInput);
        if (validation.manifest === null || validation.issues.length > 0) {
          for (const manifestIssue of validation.issues) {
            issues.push(
              validationIssue(
                'SIZE-CONTENT-MANIFEST',
                path.relative(process.cwd(), manifestPath) || manifestPath,
                `${manifestIssue.code} at ${manifestIssue.location}: ${manifestIssue.message}`,
              ),
            );
          }
        } else {
          const manifest = validation.manifest;
          const chunksById = new Map(manifest.chunks.map((chunk) => [chunk.id, chunk]));
          const bootClosure = new Set<string>();
          const visitChunk = (chunkId: string): void => {
            if (bootClosure.has(chunkId)) return;
            const chunk = chunksById.get(chunkId);
            if (!chunk) {
              issues.push(
                validationIssue(
                  'SIZE-BOOT-CHUNK-MISSING',
                  `manifest.chunks.${chunkId}`,
                  `Boot dependency chunk "${chunkId}" is not described by the manifest.`,
                ),
              );
              return;
            }
            bootClosure.add(chunkId);
            for (const dependency of chunk.dependencies) visitChunk(dependency);
          };
          for (const chunkId of manifest.bootChunks) visitChunk(chunkId);

          let actual = 0;
          let chunkCount = 0;
          for (const chunkId of [...bootClosure].sort(compareStrings)) {
            const chunk = chunksById.get(chunkId)!;
            const chunkPath = path.join(
              contentDir,
              'chunks',
              `${contentHashDigest(chunk.contentHash)}.json`,
            );
            if (!existsSync(chunkPath)) {
              issues.push(
                validationIssue(
                  'SIZE-BOOT-CHUNK-MISSING',
                  path.relative(process.cwd(), chunkPath) || chunkPath,
                  `Boot chunk "${chunkId}" is missing from generated output.`,
                ),
              );
              continue;
            }
            actual += gzipBytes(chunkPath);
            chunkCount += 1;
          }
          checks.push({
            id: 'boot-content',
            budgetGzipBytes: BOOT_BUDGET_GZIP_BYTES,
            actualGzipBytes: actual,
            files: chunkCount,
          });
          if (actual > BOOT_BUDGET_GZIP_BYTES) {
            issues.push(
              validationIssue(
                'SIZE-BOOT-BUDGET',
                path.relative(process.cwd(), contentDir) || contentDir,
                `Boot content is ${actual} gzip bytes, over the ${BOOT_BUDGET_GZIP_BYTES}-byte budget.`,
                BOOT_BUDGET_GZIP_BYTES,
                actual,
              ),
            );
          }

          // The first-build audio package is measured as raw vendored bytes
          // (#21/#48). Every audio logical entry names a local file; fallback
          // format entries may share a file, so each unique file counts once.
          const assetsFamily = manifest.families.find(
            (family) => family.id === 'assets',
          );
          if (assetsFamily !== undefined) {
            const firstBuildSlots = loadFirstBuildAudioSlotIds();
            // file -> whether at least one first-build entry names it.
            const audioFiles = new Map<string, boolean>();
            const audioEntries: {
              entryId: string;
              file: string;
              source?: string;
            }[] = [];
            const audioChunkIds = [
              ...new Set(Object.values(assetsFamily.records)),
            ].sort(compareStrings);
            for (const chunkId of audioChunkIds) {
              const chunk = chunksById.get(chunkId);
              if (chunk === undefined) {
                issues.push(
                  validationIssue(
                    'SIZE-AUDIO-CHUNK-MISSING',
                    `manifest.chunks.${chunkId}`,
                    `Audio asset chunk "${chunkId}" is not described by the manifest.`,
                  ),
                );
                continue;
              }
              const chunkPath = path.join(
                contentDir,
                'chunks',
                `${contentHashDigest(chunk.contentHash)}.json`,
              );
              if (!existsSync(chunkPath)) {
                issues.push(
                  validationIssue(
                    'SIZE-AUDIO-CHUNK-MISSING',
                    `manifest.chunks.${chunkId}`,
                    `Audio asset chunk "${chunkId}" is missing from generated output.`,
                  ),
                );
                continue;
              }
              let payload: unknown;
              try {
                payload = JSON.parse(readFileSync(chunkPath, 'utf8'));
              } catch {
                issues.push(
                  validationIssue(
                    'SIZE-AUDIO-CHUNK-MANIFEST',
                    path.relative(process.cwd(), chunkPath) || chunkPath,
                    `Audio asset chunk "${chunkId}" is not valid JSON.`,
                  ),
                );
                continue;
              }
              if (
                !isPlainRecord(payload) ||
                !isPlainRecord(payload['records'])
              ) {
                issues.push(
                  validationIssue(
                    'SIZE-AUDIO-CHUNK-MANIFEST',
                    path.relative(process.cwd(), chunkPath) || chunkPath,
                    `Audio asset chunk "${chunkId}" has no records object.`,
                  ),
                );
                continue;
              }
              for (const [entryId, raw] of Object.entries(
                payload['records'],
              )) {
                if (!isPlainRecord(raw) || raw['audio'] === undefined) continue;
                const file = raw['file'];
                if (typeof file !== 'string' || file.length === 0) {
                  issues.push(
                    validationIssue(
                      'SIZE-AUDIO-ENTRY',
                      'assets',
                      'An audio asset record is missing its local file path.',
                    ),
                  );
                  continue;
                }
                audioEntries.push({
                  entryId,
                  file,
                  ...(typeof raw['source'] === 'string'
                    ? { source: raw['source'] }
                    : {}),
                });
                audioFiles.set(file, audioFiles.get(file) ?? false);
              }
            }

            const sliceFormKeys = new Set(
              audioEntries
                .filter(
                  (entry) =>
                    entry.entryId.startsWith('cry-fallback:') &&
                    entry.source === FIRST_BUILD_CRY_FALLBACK_SOURCE,
                )
                .map((entry) =>
                  entry.entryId.slice('cry-fallback:'.length),
                ),
            );
            for (const entry of audioEntries) {
              if (
                isFirstBuildAudioEntry(
                  entry.entryId,
                  firstBuildSlots,
                  sliceFormKeys,
                )
              ) {
                audioFiles.set(entry.file, true);
              }
            }

            let fullAudioBytes = 0;
            let fullAudioFileCount = 0;
            let firstBuildAudioBytes = 0;
            let firstBuildAudioFileCount = 0;
            for (const file of [...audioFiles.keys()].sort(compareStrings)) {
              const audioPath = path.join(contentDir, 'assets', file);
              if (!existsSync(audioPath) || !statSync(audioPath).isFile()) {
                issues.push(
                  validationIssue(
                    'SIZE-AUDIO-FILE-MISSING',
                    `assets/${file}`,
                    `Audio asset file "${file}" is missing from generated output.`,
                    'a local audio file under assets/',
                    file,
                  ),
                );
                continue;
              }
              const bytes = statSync(audioPath).size;
              fullAudioBytes += bytes;
              fullAudioFileCount += 1;
              if (audioFiles.get(file) === true) {
                firstBuildAudioBytes += bytes;
                firstBuildAudioFileCount += 1;
              }
            }
            checks.push({
              id: 'first-build-audio',
              budgetBytes: AUDIO_BUDGET_BYTES,
              actualBytes: firstBuildAudioBytes,
              files: firstBuildAudioFileCount,
            });
            if (firstBuildAudioBytes > AUDIO_BUDGET_BYTES) {
              issues.push(
                validationIssue(
                  'SIZE-AUDIO-BUDGET',
                  path.relative(process.cwd(), contentDir) || contentDir,
                  `First-build audio package is ${firstBuildAudioBytes} bytes, over the ${AUDIO_BUDGET_BYTES}-byte budget.`,
                  AUDIO_BUDGET_BYTES,
                  firstBuildAudioBytes,
                ),
              );
            }
            // The full vendored corpus is reported without a cap; the
            // measured full offline-media ceiling remains M4 (#50).
            checks.push({
              id: 'full-corpus-audio',
              actualBytes: fullAudioBytes,
              files: fullAudioFileCount,
            });
          }

          // One runtime map chunk has its own accepted budget (#48/#72).
          const mapsFamily = manifest.families.find(
            (family) => family.id === 'maps',
          );
          if (mapsFamily !== undefined) {
            const mapChunks = [
              ...new Set(Object.values(mapsFamily.records)),
            ].sort(compareStrings);
            for (const chunkId of mapChunks) {
              const chunk = chunksById.get(chunkId);
              const chunkPath =
                chunk === undefined
                  ? null
                  : path.join(
                      contentDir,
                      'chunks',
                      `${contentHashDigest(chunk.contentHash)}.json`,
                    );
              if (chunk === undefined || chunkPath === null || !existsSync(chunkPath)) {
                issues.push(
                  validationIssue(
                    'SIZE-MAP-CHUNK-MISSING',
                    `manifest.chunks.${chunkId}`,
                    `Runtime map chunk "${chunkId}" is missing from generated output.`,
                  ),
                );
                continue;
              }
              const mapGzipBytes = gzipBytes(chunkPath);
              checks.push({
                id: `runtime-map:${chunkId}`,
                budgetGzipBytes: MAP_CHUNK_BUDGET_GZIP_BYTES,
                actualGzipBytes: mapGzipBytes,
                files: 1,
              });
              if (mapGzipBytes > MAP_CHUNK_BUDGET_GZIP_BYTES) {
                issues.push(
                  validationIssue(
                    'SIZE-MAP-BUDGET',
                    `manifest.chunks.${chunkId}`,
                    `Runtime map chunk "${chunkId}" is ${mapGzipBytes} gzip bytes, over the ${MAP_CHUNK_BUDGET_GZIP_BYTES}-byte budget.`,
                    MAP_CHUNK_BUDGET_GZIP_BYTES,
                    mapGzipBytes,
                  ),
                );
              }
            }
          }
        }
      }
    }
  }

  const sortedIssues = sortIssues(issues);
  return { ok: sortedIssues.length === 0, checks, issues: sortedIssues };
}

const invokedPath = process.argv[1];
if (invokedPath && path.resolve(invokedPath) === fileURLToPath(import.meta.url)) {
  const parsed = parseArgs({
    args: process.argv.slice(2),
    options: {
      dist: { type: 'string', default: 'apps/web/dist' },
      content: { type: 'string', default: '.generated/content' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (parsed.values.help) {
    process.stdout.write(
      'Usage: tsx tools/size-check.ts [--dist <dir>] [--content <dir>]\n',
    );
    process.exitCode = 0;
  } else {
    const report = runSizeCheck({
      distDir: parsed.values.dist,
      contentDir: parsed.values.content,
    });
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    process.exitCode = report.ok ? 0 : 1;
  }
}
