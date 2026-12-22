import { z } from 'zod';
import { canonicalJson } from '../canonical-json';
import { sha256Hex } from '../hash';
import { sortIssues, validationIssue, type ValidationIssue } from './report';

export const CONTENT_FORMAT_VERSION = 1 as const;

export const chunkIdSchema = z.string().regex(/^[a-z][a-z0-9-]*$/);
export const familyIdSchema = chunkIdSchema;
export const contentHashSchema = z.string().regex(/^sha256-[0-9a-f]{64}$/);

export const contentChunkSchema = z.object({
  id: chunkIdSchema,
  contentHash: contentHashSchema,
  byteSize: z.number().int().nonnegative(),
  dependencies: z.array(chunkIdSchema),
});

export const contentFamilySchema = z.object({
  id: familyIdSchema,
  schemaVersion: z.number().int().positive(),
  records: z.record(z.string().min(1), chunkIdSchema),
});

export const contentManifestSchema = z.object({
  formatVersion: z.literal(CONTENT_FORMAT_VERSION),
  contentVersion: contentHashSchema,
  bootChunks: z.array(chunkIdSchema).min(1),
  chunks: z.array(contentChunkSchema).min(1),
  families: z.array(contentFamilySchema).min(1),
});

export type ContentChunk = z.infer<typeof contentChunkSchema>;
export type ContentFamily = z.infer<typeof contentFamilySchema>;
export type ContentManifest = z.infer<typeof contentManifestSchema>;
export type ContentManifestBody = Omit<ContentManifest, 'contentVersion'>;

export function computeContentVersion(body: ContentManifestBody): string {
  return `sha256-${sha256Hex(canonicalJson(body))}`;
}

export function contentHashDigest(contentHash: string): string {
  return contentHash.startsWith('sha256-')
    ? contentHash.slice('sha256-'.length)
    : contentHash;
}

export interface ContentManifestValidation {
  manifest: ContentManifest | null;
  issues: ValidationIssue[];
}

function locationFromPath(path: readonly PropertyKey[], root: string): string {
  let location = root;
  for (const segment of path) {
    location += typeof segment === 'number' ? `[${segment}]` : `.${String(segment)}`;
  }
  return location;
}

function isSorted(values: readonly string[]): boolean {
  for (let index = 1; index < values.length; index += 1) {
    if (values[index - 1]! > values[index]!) return false;
  }
  return true;
}

export function validateContentManifest(input: unknown): ContentManifestValidation {
  const parsed = contentManifestSchema.safeParse(input);
  if (!parsed.success) {
    return {
      manifest: null,
      issues: sortIssues(
        parsed.error.issues.map((issue) =>
          validationIssue(
            'CONTENT-MANIFEST-SCHEMA',
            locationFromPath(issue.path, 'manifest'),
            issue.message,
          ),
        ),
      ),
    };
  }

  const manifest = parsed.data;
  const issues: ValidationIssue[] = [];
  const chunkIds = new Set(manifest.chunks.map((chunk) => chunk.id));
  const chunksById = new Map(manifest.chunks.map((chunk) => [chunk.id, chunk]));

  const seenChunks = new Set<string>();
  manifest.chunks.forEach((chunk, index) => {
    if (seenChunks.has(chunk.id)) {
      issues.push(
        validationIssue(
          'CONTENT-MANIFEST-DUPLICATE',
          `manifest.chunks[${index}].id`,
          `Duplicate chunk id "${chunk.id}".`,
          'unique chunk id',
          chunk.id,
        ),
      );
    }
    seenChunks.add(chunk.id);
    if (!isSorted(chunk.dependencies)) {
      issues.push(
        validationIssue(
          'CONTENT-MANIFEST-ORDER',
          `manifest.chunks[${index}].dependencies`,
          `Chunk "${chunk.id}" dependencies must be sorted by id.`,
          [...chunk.dependencies].sort(),
          chunk.dependencies,
        ),
      );
    }
    if (new Set(chunk.dependencies).size !== chunk.dependencies.length) {
      issues.push(
        validationIssue(
          'CONTENT-MANIFEST-DEPENDENCY',
          `manifest.chunks[${index}].dependencies`,
          `Chunk "${chunk.id}" declares a dependency more than once.`,
        ),
      );
    }
    for (const dependency of chunk.dependencies) {
      if (!chunkIds.has(dependency)) {
        issues.push(
          validationIssue(
            'CONTENT-MANIFEST-CHUNK-REF',
            `manifest.chunks[${index}].dependencies`,
            `Chunk "${chunk.id}" depends on unknown chunk "${dependency}".`,
            'existing chunk id',
            dependency,
          ),
        );
      }
    }
  });
  if (!isSorted(manifest.chunks.map((chunk) => chunk.id))) {
    issues.push(
      validationIssue(
        'CONTENT-MANIFEST-ORDER',
        'manifest.chunks',
        'Chunks must be sorted by id.',
        [...manifest.chunks.map((chunk) => chunk.id)].sort(),
        manifest.chunks.map((chunk) => chunk.id),
      ),
    );
  }

  const seenBootChunks = new Set<string>();
  manifest.bootChunks.forEach((chunkId, index) => {
    if (seenBootChunks.has(chunkId)) {
      issues.push(
        validationIssue(
          'CONTENT-MANIFEST-DUPLICATE',
          `manifest.bootChunks[${index}]`,
          `Duplicate boot chunk "${chunkId}".`,
          'unique boot chunk id',
          chunkId,
        ),
      );
    }
    seenBootChunks.add(chunkId);
    if (!chunkIds.has(chunkId)) {
      issues.push(
        validationIssue(
          'CONTENT-MANIFEST-CHUNK-REF',
          `manifest.bootChunks[${index}]`,
          `Boot chunk "${chunkId}" is not listed in manifest chunks.`,
          'existing chunk id',
          chunkId,
        ),
      );
    }
  });
  if (!isSorted(manifest.bootChunks)) {
    issues.push(
      validationIssue(
        'CONTENT-MANIFEST-ORDER',
        'manifest.bootChunks',
        'Boot chunks must be sorted by id.',
        [...manifest.bootChunks].sort(),
        manifest.bootChunks,
      ),
    );
  }

  const seenFamilies = new Set<string>();
  manifest.families.forEach((family, index) => {
    if (seenFamilies.has(family.id)) {
      issues.push(
        validationIssue(
          'CONTENT-MANIFEST-DUPLICATE',
          `manifest.families[${index}].id`,
          `Duplicate family id "${family.id}".`,
          'unique family id',
          family.id,
        ),
      );
    }
    seenFamilies.add(family.id);
    const recordIds = Object.keys(family.records);
    if (!isSorted(recordIds)) {
      issues.push(
        validationIssue(
          'CONTENT-MANIFEST-ORDER',
          `manifest.families[${index}].records`,
          `Family "${family.id}" records must be sorted by id.`,
          [...recordIds].sort(),
          recordIds,
        ),
      );
    }
    for (const [recordId, chunkId] of Object.entries(family.records)) {
      if (!chunkIds.has(chunkId)) {
        issues.push(
          validationIssue(
            'CONTENT-MANIFEST-CHUNK-REF',
            `manifest.families[${index}].records.${recordId}`,
            `Record "${recordId}" points at unknown chunk "${chunkId}".`,
            'existing chunk id',
            chunkId,
          ),
        );
      }
    }
  });
  if (!isSorted(manifest.families.map((family) => family.id))) {
    issues.push(
      validationIssue(
        'CONTENT-MANIFEST-ORDER',
        'manifest.families',
        'Families must be sorted by id.',
        [...manifest.families.map((family) => family.id)].sort(),
        manifest.families.map((family) => family.id),
      ),
    );
  }

  const colors = new Map<string, 'visiting' | 'done'>();
  const visit = (chunkId: string, stack: string[]): void => {
    const color = colors.get(chunkId);
    if (color === 'done') return;
    if (color === 'visiting') {
      issues.push(
        validationIssue(
          'CONTENT-MANIFEST-CYCLE',
          `manifest.chunks.${chunkId}.dependencies`,
          `Chunk dependency cycle: ${[...stack, chunkId].join(' -> ')}.`,
        ),
      );
      return;
    }
    colors.set(chunkId, 'visiting');
    for (const dependency of chunksById.get(chunkId)?.dependencies ?? []) {
      visit(dependency, [...stack, chunkId]);
    }
    colors.set(chunkId, 'done');
  };
  for (const chunkId of manifest.chunks.map((chunk) => chunk.id)) {
    visit(chunkId, []);
  }

  const expectedVersion = computeContentVersion({
    formatVersion: manifest.formatVersion,
    bootChunks: manifest.bootChunks,
    chunks: manifest.chunks,
    families: manifest.families,
  });
  if (manifest.contentVersion !== expectedVersion) {
    issues.push(
      validationIssue(
        'CONTENT-MANIFEST-VERSION',
        'manifest.contentVersion',
        'The manifest content version does not match the manifest contents.',
        expectedVersion,
        manifest.contentVersion,
      ),
    );
  }

  return { manifest, issues: sortIssues(issues) };
}
