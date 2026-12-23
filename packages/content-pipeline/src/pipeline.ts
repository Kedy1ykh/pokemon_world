import { readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  CONTENT_FORMAT_VERSION,
  buildValidationReport,
  canonicalJson,
  computeContentVersion,
  contentHashDigest,
  sha256Hex,
  utf8ByteLength,
  validateContentManifest,
  validationIssue,
  type ContentChunk,
  type ContentManifest,
  type ContentManifestBody,
  type ValidationIssue,
  type ValidationReport,
} from '@pokeworld/core';
import {
  FIXTURE_FAMILY_ID,
  FIXTURE_FAMILY_SCHEMA_VERSION,
  canonicalFixtureRecordSchema,
  fixtureBundlePlanSchema,
  fixtureDesignFileSchema,
  fixtureLockSchema,
  fixtureOverridesFileSchema,
  fixtureRecordSchema,
  fixtureSnapshotSchema,
  type CanonicalFixtureRecord,
  type FixtureBundlePlan,
  type FixtureDesignFile,
  type FixtureLock,
  type FixtureOverridesFile,
  type FixtureRecord,
  type FixtureSnapshot,
} from './fixtureFamily';

const SNAPSHOT_PATH = 'snapshot/fixture-records.json';
const EDITABLE_FIELDS = ['displayName', 'notes', 'power', 'tags'] as const;

export interface FixtureCounts {
  records: number;
  chunks: number;
  bootChunks: number;
}

export interface FixtureReport extends ValidationReport {
  scope: 'test-fixture';
  counts: FixtureCounts;
  contentVersion?: string;
}

export interface FixturePipelineResult {
  report: FixtureReport;
  files?: Map<string, string>;
}

function appendPath(location: string, segments: readonly PropertyKey[]): string {
  let result = location;
  for (const segment of segments) {
    result += typeof segment === 'number' ? `[${segment}]` : `.${String(segment)}`;
  }
  return result;
}

function loadJson<T>(
  filePath: string,
  location: string,
  schema: z.ZodType<T>,
  schemaCode: string,
  issues: ValidationIssue[],
): T | null {
  let text: string;
  try {
    text = readFileSync(filePath, 'utf8');
  } catch (error) {
    issues.push(
      validationIssue(
        'FIXTURE-FILE-MISSING',
        location,
        `Cannot read ${location}: ${error instanceof Error ? error.message : String(error)}`,
      ),
    );
    return null;
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    issues.push(validationIssue('FIXTURE-JSON', location, `${location} is not valid JSON.`));
    return null;
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      issues.push(
        validationIssue(schemaCode, appendPath(location, issue.path), issue.message),
      );
    }
    return null;
  }
  return parsed.data;
}

function reportFor(
  issues: readonly ValidationIssue[],
  counts: FixtureCounts,
  contentVersion?: string,
): FixtureReport {
  const base = buildValidationReport(issues);
  const report: FixtureReport = {
    ok: base.ok,
    scope: 'test-fixture',
    issues: base.issues,
    counts,
  };
  if (contentVersion !== undefined) report.contentVersion = contentVersion;
  return report;
}

function deepEqual(left: unknown, right: unknown): boolean {
  return canonicalJson(left) === canonicalJson(right);
}

function verifyPinnedSnapshot(
  fixtureDir: string,
  lock: FixtureLock,
  issues: ValidationIssue[],
): void {
  let pinsSnapshot = false;
  lock.sources.forEach((source, sourceIndex) => {
    for (const [relativePath, expectedHash] of Object.entries(source.files)) {
      if (relativePath === SNAPSHOT_PATH) pinsSnapshot = true;
      const location = `lock.sources[${sourceIndex}].files.${relativePath}`;
      const absolutePath = path.resolve(fixtureDir, relativePath);
      const relativeToFixture = path.relative(fixtureDir, absolutePath);
      if (relativeToFixture.startsWith('..') || path.isAbsolute(relativeToFixture)) {
        issues.push(
          validationIssue(
            'FIXTURE-LOCK-PATH',
            location,
            'Pinned source files must stay inside the fixture directory.',
            'path inside the fixture directory',
            relativePath,
          ),
        );
        continue;
      }
      let text: string;
      try {
        text = readFileSync(absolutePath, 'utf8');
      } catch {
        issues.push(
          validationIssue(
            'FIXTURE-FILE-MISSING',
            location,
            `Pinned source file "${relativePath}" is missing.`,
          ),
        );
        continue;
      }
      const actualHash = `sha256-${sha256Hex(text)}`;
      if (actualHash !== expectedHash) {
        issues.push(
          validationIssue(
            'FIXTURE-LOCK-MISMATCH',
            location,
            `Pinned source file "${relativePath}" does not match the lock hash.`,
            expectedHash,
            actualHash,
          ),
        );
      }
    }
  });
  if (!pinsSnapshot) {
    issues.push(
      validationIssue(
        'FIXTURE-LOCK-UNPINNED',
        'lock.sources',
        `The lock does not pin the fixture snapshot file "${SNAPSHOT_PATH}".`,
      ),
    );
  }
}

function importCanonical(
  snapshot: FixtureSnapshot,
  issues: ValidationIssue[],
): Map<string, CanonicalFixtureRecord> {
  const entriesById = new Map<string, CanonicalFixtureRecord>();
  snapshot.entries.forEach((entry, index) => {
    if (entriesById.has(entry.rawId)) {
      issues.push(
        validationIssue(
          'CONTENT-DUPLICATE-RECORD',
          `snapshot.entries[${index}]`,
          `Duplicate record id "${entry.rawId}" in the fixture snapshot.`,
          'unique record id',
          entry.rawId,
        ),
      );
      return;
    }
    const record: CanonicalFixtureRecord = {
      id: entry.rawId,
      displayName: entry.label,
      power: entry.power,
      tags: [...entry.tags],
    };
    if (entry.notes !== undefined) record.notes = entry.notes;
    entriesById.set(record.id, record);
  });
  const sorted = new Map(
    [...entriesById.entries()]
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0)),
  );
  for (const [id, record] of sorted) {
    const parsed = canonicalFixtureRecordSchema.safeParse(record);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        issues.push(
          validationIssue(
            'CONTENT-SCHEMA',
            appendPath(`records.${id}`, issue.path),
            issue.message,
          ),
        );
      }
    }
  }
  return sorted;
}

function applyOverrides(
  canonical: Map<string, CanonicalFixtureRecord>,
  overridesFile: FixtureOverridesFile,
  issues: ValidationIssue[],
): void {
  const seen = new Set<string>();
  const editable = new Set<string>(EDITABLE_FIELDS);
  overridesFile.overrides.forEach((override, index) => {
    const location = `overrides.overrides[${index}]`;
    const key = `${override.entity}\u0000${override.field}`;
    if (seen.has(key)) {
      issues.push(
        validationIssue(
          'CONTENT-OVERRIDE-DUPLICATE',
          location,
          `Duplicate override for entity "${override.entity}" and field "${override.field}".`,
          'one override per entity and field',
          `${override.entity}.${override.field}`,
        ),
      );
      return;
    }
    seen.add(key);

    const record = canonical.get(override.entity);
    if (!record) {
      issues.push(
        validationIssue(
          'CONTENT-OVERRIDE-TARGET',
          location,
          `Override targets unknown entity "${override.entity}".`,
          'existing canonical record',
          override.entity,
        ),
      );
      return;
    }
    if (!editable.has(override.field)) {
      issues.push(
        validationIssue(
          'CONTENT-OVERRIDE-PATH',
          location,
          `Override path "${override.field}" is not an editable canonical field.`,
          [...EDITABLE_FIELDS],
          override.field,
        ),
      );
      return;
    }

    const mutable = record as unknown as Record<string, unknown>;
    const current = mutable[override.field];
    if (override.operation === 'set') {
      if (deepEqual(current, override.value)) {
        issues.push(
          validationIssue(
            'CONTENT-OVERRIDE-STALE',
            location,
            `Override for "${override.entity}.${override.field}" no longer changes the imported value.`,
            'a value different from the canonical value',
            override.value,
          ),
        );
        return;
      }
      mutable[override.field] = override.value;
    } else {
      if (current === undefined) {
        issues.push(
          validationIssue(
            'CONTENT-OVERRIDE-STALE',
            location,
            `Override for "${override.entity}.${override.field}" removes a field that is already absent.`,
            'an existing canonical field',
            undefined,
          ),
        );
        return;
      }
      delete mutable[override.field];
    }

    const parsed = canonicalFixtureRecordSchema.safeParse(record);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        issues.push(
          validationIssue(
            'CONTENT-OVERRIDE-VALUE',
            appendPath(location, issue.path),
            `Override produced an invalid value: ${issue.message}`,
          ),
        );
      }
    }
  });
}

function applyDesign(
  canonical: Map<string, CanonicalFixtureRecord>,
  design: FixtureDesignFile,
  issues: ValidationIssue[],
): Map<string, FixtureRecord> {
  const merged = new Map<string, FixtureRecord>();
  for (const [id] of canonical) {
    if (design.records[id] === undefined) {
      issues.push(
        validationIssue(
          'CONTENT-DESIGN-MISSING',
          `design.records.${id}`,
          `Record "${id}" has no design-layer ruling.`,
          'a design ruling for every imported record',
          undefined,
        ),
      );
      continue;
    }
    merged.set(id, { ...canonical.get(id)!, design: design.records[id] });
  }
  for (const id of Object.keys(design.records).sort()) {
    if (!canonical.has(id)) {
      issues.push(
        validationIssue(
          'CONTENT-DESIGN-TARGET',
          `design.records.${id}`,
          `Design rule targets unknown record "${id}".`,
          'existing canonical record',
          id,
        ),
      );
    }
  }
  for (const [id, record] of merged) {
    const parsed = fixtureRecordSchema.safeParse(record);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        issues.push(
          validationIssue(
            'CONTENT-SCHEMA',
            appendPath(`records.${id}`, issue.path),
            issue.message,
          ),
        );
      }
    }
  }
  return merged;
}

function planBundle(
  plan: FixtureBundlePlan,
  records: ReadonlyMap<string, FixtureRecord>,
  issues: ValidationIssue[],
): Map<string, string> {
  const chunkIds = new Set(plan.chunks.map((chunk) => chunk.id));
  const assignment = new Map<string, string>();
  const seenChunks = new Set<string>();

  plan.chunks.forEach((chunk, chunkIndex) => {
    if (seenChunks.has(chunk.id)) {
      issues.push(
        validationIssue(
          'CONTENT-BUNDLE-DUPLICATE',
          `bundle.chunks[${chunkIndex}].id`,
          `Duplicate bundle chunk id "${chunk.id}".`,
          'unique chunk id',
          chunk.id,
        ),
      );
    }
    seenChunks.add(chunk.id);
    chunk.dependencies.forEach((dependency, dependencyIndex) => {
      if (!chunkIds.has(dependency)) {
        issues.push(
          validationIssue(
            'CONTENT-BUNDLE-CHUNK-REF',
            `bundle.chunks[${chunkIndex}].dependencies[${dependencyIndex}]`,
            `Chunk "${chunk.id}" depends on unknown chunk "${dependency}".`,
            'existing chunk id',
            dependency,
          ),
        );
      }
    });
    chunk.records.forEach((recordId, recordIndex) => {
      const location = `bundle.chunks[${chunkIndex}].records[${recordIndex}]`;
      if (!records.has(recordId)) {
        issues.push(
          validationIssue(
            'CONTENT-BUNDLE-RECORD',
            location,
            `Bundle chunk "${chunk.id}" names unknown record "${recordId}".`,
            'existing merged record',
            recordId,
          ),
        );
        return;
      }
      if (assignment.has(recordId)) {
        issues.push(
          validationIssue(
            'CONTENT-BUNDLE-RECORD',
            location,
            `Record "${recordId}" is assigned to more than one bundle chunk.`,
            'one chunk per record',
            recordId,
          ),
        );
        return;
      }
      assignment.set(recordId, chunk.id);
    });
  });

  plan.bootChunks.forEach((chunkId, index) => {
    if (!chunkIds.has(chunkId)) {
      issues.push(
        validationIssue(
          'CONTENT-BUNDLE-CHUNK-REF',
          `bundle.bootChunks[${index}]`,
          `Boot chunk "${chunkId}" is not listed in bundle chunks.`,
          'existing chunk id',
          chunkId,
        ),
      );
    }
  });

  for (const id of [...records.keys()].sort()) {
    if (!assignment.has(id)) {
      issues.push(
        validationIssue(
          'CONTENT-BUNDLE-RECORD',
          `bundle.records.${id}`,
          `Merged record "${id}" is not assigned to a bundle chunk.`,
          'assignment to exactly one chunk',
          undefined,
        ),
      );
    }
  }
  return assignment;
}

export function runFixturePipeline(fixtureDirInput: string): FixturePipelineResult {
  const fixtureDir = path.resolve(fixtureDirInput);
  const issues: ValidationIssue[] = [];
  const counts: FixtureCounts = { records: 0, chunks: 0, bootChunks: 0 };

  const lock = loadJson(
    path.join(fixtureDir, 'lock.json'),
    'lock',
    fixtureLockSchema,
    'FIXTURE-LOCK-SCHEMA',
    issues,
  );
  if (!lock) return { report: reportFor(issues, counts) };

  verifyPinnedSnapshot(fixtureDir, lock, issues);
  if (issues.length > 0) return { report: reportFor(issues, counts) };

  const snapshot = loadJson(
    path.join(fixtureDir, SNAPSHOT_PATH),
    'snapshot',
    fixtureSnapshotSchema,
    'FIXTURE-SNAPSHOT-SCHEMA',
    issues,
  );
  if (!snapshot) return { report: reportFor(issues, counts) };

  const canonical = importCanonical(snapshot, issues);
  counts.records = canonical.size;
  if (issues.length > 0) return { report: reportFor(issues, counts) };

  const overridesFile = loadJson(
    path.join(fixtureDir, 'overrides.json'),
    'overrides',
    fixtureOverridesFileSchema,
    'CONTENT-OVERRIDE-SCHEMA',
    issues,
  );
  if (!overridesFile) return { report: reportFor(issues, counts) };

  applyOverrides(canonical, overridesFile, issues);
  if (issues.length > 0) return { report: reportFor(issues, counts) };

  const design = loadJson(
    path.join(fixtureDir, 'design.json'),
    'design',
    fixtureDesignFileSchema,
    'CONTENT-DESIGN-SCHEMA',
    issues,
  );
  if (!design) return { report: reportFor(issues, counts) };

  const records = applyDesign(canonical, design, issues);
  if (issues.length > 0) return { report: reportFor(issues, counts) };

  const plan = loadJson(
    path.join(fixtureDir, 'bundle.json'),
    'bundle',
    fixtureBundlePlanSchema,
    'CONTENT-BUNDLE-SCHEMA',
    issues,
  );
  if (!plan) return { report: reportFor(issues, counts) };

  const assignment = planBundle(plan, records, issues);
  if (issues.length > 0) return { report: reportFor(issues, counts) };

  counts.chunks = plan.chunks.length;
  counts.bootChunks = plan.bootChunks.length;

  const chunkFiles = new Map<string, string>();
  const manifestChunks: ContentChunk[] = [];
  for (const chunk of [...plan.chunks].sort((left, right) =>
    left.id < right.id ? -1 : left.id > right.id ? 1 : 0,
  )) {
    const chunkRecords: Record<string, FixtureRecord> = {};
    for (const recordId of [...chunk.records].sort()) {
      chunkRecords[recordId] = records.get(recordId)!;
    }
    const payload = {
      chunkId: chunk.id,
      familyId: FIXTURE_FAMILY_ID,
      schemaVersion: FIXTURE_FAMILY_SCHEMA_VERSION,
      records: chunkRecords,
    };
    const text = canonicalJson(payload);
    const contentHash = `sha256-${sha256Hex(text)}`;
    chunkFiles.set(`chunks/${contentHashDigest(contentHash)}.json`, text);
    manifestChunks.push({
      id: chunk.id,
      contentHash,
      byteSize: utf8ByteLength(text),
      dependencies: [...chunk.dependencies].sort(),
    });
  }

  const recordIndex: Record<string, string> = {};
  for (const recordId of [...records.keys()].sort()) {
    recordIndex[recordId] = assignment.get(recordId)!;
  }
  const bootChunks = [...plan.bootChunks].sort();
  const body: ContentManifestBody = {
    formatVersion: CONTENT_FORMAT_VERSION,
    bootChunks,
    chunks: manifestChunks,
    families: [
      {
        id: FIXTURE_FAMILY_ID,
        schemaVersion: FIXTURE_FAMILY_SCHEMA_VERSION,
        records: recordIndex,
      },
    ],
  };
  const contentVersion = computeContentVersion(body);
  const manifest: ContentManifest = { ...body, contentVersion };
  const manifestValidation = validateContentManifest(manifest);
  if (manifestValidation.issues.length > 0) {
    issues.push(...manifestValidation.issues);
    return { report: reportFor(issues, counts) };
  }

  const files = new Map<string, string>();
  files.set('manifest.json', canonicalJson(manifest));
  for (const [name, content] of chunkFiles) files.set(name, content);

  return {
    report: reportFor([], counts, contentVersion),
    files,
  };
}
