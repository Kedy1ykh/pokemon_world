import { sha256Hex, utf8ByteLength } from '../hash';
import { contentChunkPayloadSchema, type ContentChunkPayload } from './chunk-payload';
import {
  validateContentManifest,
  type ContentChunk,
  type ContentManifest,
} from './manifest';
import {
  STARTER_SELECTION_FAMILY_ID,
  STARTER_SELECTION_RECORD_ID,
  STARTERS_FAMILY_ID,
  starterPoolEntrySchema,
  starterSelectionRecordSchema,
  type StarterPoolEntry,
  type StarterSelectionConfig,
} from './records/starters';
import {
  LIMITS_FAMILY_ID,
  saveLimitRecordSchema,
  type SaveLimitRecord,
} from './records/limits';
import {
  UNIQUE_SPECIES_FAMILY_ID,
  VARIANT_FORMS_FAMILY_ID,
  uniqueSpeciesFactSchema,
  variantFormFactSchema,
  type UniqueSpeciesFact,
  type VariantFormFact,
} from './records/uniqueness';

export interface ContentChunkDescriptor {
  id: string;
  contentHash: string;
}

export interface ChunkSource {
  loadChunk(chunk: ContentChunkDescriptor): Promise<string> | string;
}

export interface ContentRecordCodec<T> {
  parse(input: unknown): T;
}

export class ContentLoaderError extends Error {
  readonly code: string;

  constructor(code: string, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'ContentLoaderError';
    this.code = code;
  }
}

function isContentHash(hash: string): boolean {
  return /^sha256-[0-9a-f]{64}$/.test(hash);
}

export class ContentLoader {
  private readonly chunksById: ReadonlyMap<string, ContentChunk>;
  private readonly loadedChunkIds = new Set<string>();
  private readonly pendingChunks = new Map<string, Promise<void>>();
  private readonly payloads = new Map<string, ContentChunkPayload>();
  private booted = false;

  private constructor(
    private readonly manifest: ContentManifest,
    private readonly source: ChunkSource,
  ) {
    this.chunksById = new Map(manifest.chunks.map((chunk) => [chunk.id, chunk]));
  }

  static create(manifestInput: unknown, source: ChunkSource): ContentLoader {
    const { manifest, issues } = validateContentManifest(manifestInput);
    if (manifest === null || issues.length > 0) {
      const detail = issues
        .map((issue) => `${issue.code} at ${issue.location}`)
        .join('; ');
      throw new ContentLoaderError(
        'CONTENT-MANIFEST-INVALID',
        `Invalid content manifest${detail ? `: ${detail}` : ''}.`,
      );
    }
    return new ContentLoader(manifest, source);
  }

  get contentVersion(): string {
    return this.manifest.contentVersion;
  }

  async loadBoot(): Promise<void> {
    for (const chunkId of this.manifest.bootChunks) {
      await this.ensureChunk(chunkId);
    }
    this.booted = true;
  }

  async ensureChunk(chunkId: string): Promise<void> {
    if (this.loadedChunkIds.has(chunkId)) return;
    const pending = this.pendingChunks.get(chunkId);
    if (pending) {
      await pending;
      return;
    }
    const promise = this.loadChunk(chunkId);
    this.pendingChunks.set(chunkId, promise);
    try {
      await promise;
    } finally {
      this.pendingChunks.delete(chunkId);
    }
  }

  listRecordIds(familyId: string): readonly string[] {
    const family = this.manifest.families.find((candidate) => candidate.id === familyId);
    if (!family) {
      throw new ContentLoaderError(
        'CONTENT-UNKNOWN-FAMILY',
        `Unknown content family "${familyId}".`,
      );
    }
    return Object.keys(family.records);
  }

  async getRecord<T>(
    familyId: string,
    recordId: string,
    codec: ContentRecordCodec<T>,
  ): Promise<T> {
    if (!this.booted) {
      throw new ContentLoaderError(
        'CONTENT-NOT-BOOTED',
        'Content loader has not loaded boot content.',
      );
    }
    const family = this.manifest.families.find((candidate) => candidate.id === familyId);
    if (!family) {
      throw new ContentLoaderError(
        'CONTENT-UNKNOWN-FAMILY',
        `Unknown content family "${familyId}".`,
      );
    }
    const chunkId = family.records[recordId];
    if (chunkId === undefined) {
      throw new ContentLoaderError(
        'CONTENT-UNKNOWN-RECORD',
        `Unknown record "${recordId}" in content family "${familyId}".`,
      );
    }
    await this.ensureChunk(chunkId);
    const payload = this.payloads.get(chunkId);
    const record = payload?.records[recordId];
    if (record === undefined) {
      throw new ContentLoaderError(
        'CONTENT-CHUNK-RECORD-MISSING',
        `Record "${recordId}" is indexed to chunk "${chunkId}" but absent from that chunk.`,
      );
    }
    try {
      return codec.parse(record);
    } catch (error) {
      throw new ContentLoaderError(
        'CONTENT-RECORD-INVALID',
        `Record "${recordId}" in content family "${familyId}" does not match its schema.`,
        { cause: error },
      );
    }
  }

  private async listFamilyRecords<T>(
    familyId: string,
    codec: ContentRecordCodec<T>,
  ): Promise<readonly T[]> {
    const ids = this.listRecordIds(familyId);
    return Promise.all(ids.map((id) => this.getRecord(familyId, id, codec)));
  }

  async getStarter(id: string): Promise<StarterPoolEntry> {
    return this.getRecord(STARTERS_FAMILY_ID, id, starterPoolEntrySchema);
  }

  async listStarters(): Promise<readonly StarterPoolEntry[]> {
    return this.listFamilyRecords(STARTERS_FAMILY_ID, starterPoolEntrySchema);
  }

  async getStarterPool(): Promise<readonly StarterPoolEntry[]> {
    return this.listStarters();
  }

  async getStarterSelection(): Promise<StarterSelectionConfig> {
    const record = await this.getRecord(
      STARTER_SELECTION_FAMILY_ID,
      STARTER_SELECTION_RECORD_ID,
      starterSelectionRecordSchema,
    );
    return record.selection;
  }

  async getLimit(id: string): Promise<SaveLimitRecord> {
    return this.getRecord(LIMITS_FAMILY_ID, id, saveLimitRecordSchema);
  }

  async listLimits(): Promise<readonly SaveLimitRecord[]> {
    return this.listFamilyRecords(LIMITS_FAMILY_ID, saveLimitRecordSchema);
  }

  async getUniqueSpecies(id: string): Promise<UniqueSpeciesFact> {
    return this.getRecord(
      UNIQUE_SPECIES_FAMILY_ID,
      id,
      uniqueSpeciesFactSchema,
    );
  }

  async listUniqueSpecies(): Promise<readonly UniqueSpeciesFact[]> {
    return this.listFamilyRecords(
      UNIQUE_SPECIES_FAMILY_ID,
      uniqueSpeciesFactSchema,
    );
  }

  async getVariantForm(id: string): Promise<VariantFormFact> {
    return this.getRecord(
      VARIANT_FORMS_FAMILY_ID,
      id,
      variantFormFactSchema,
    );
  }

  async listVariantForms(): Promise<readonly VariantFormFact[]> {
    return this.listFamilyRecords(
      VARIANT_FORMS_FAMILY_ID,
      variantFormFactSchema,
    );
  }

  private async loadChunk(chunkId: string): Promise<void> {
    if (this.loadedChunkIds.has(chunkId)) return;
    const descriptor = this.chunksById.get(chunkId);
    if (!descriptor) {
      throw new ContentLoaderError('CONTENT-UNKNOWN-CHUNK', `Unknown content chunk "${chunkId}".`);
    }
    await Promise.all(descriptor.dependencies.map((dependency) => this.ensureChunk(dependency)));
    if (this.loadedChunkIds.has(chunkId)) return;

    const raw = await this.source.loadChunk({
      id: descriptor.id,
      contentHash: descriptor.contentHash,
    });
    const hash = `sha256-${sha256Hex(raw)}`;
    if (
      !isContentHash(hash) ||
      hash !== descriptor.contentHash ||
      utf8ByteLength(raw) !== descriptor.byteSize
    ) {
      throw new ContentLoaderError(
        'CONTENT-CHUNK-INTEGRITY',
        `Content chunk "${descriptor.id}" does not match its manifest hash and size.`,
      );
    }

    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch (error) {
      throw new ContentLoaderError(
        'CONTENT-CHUNK-SCHEMA',
        `Content chunk "${descriptor.id}" is not valid JSON.`,
        { cause: error },
      );
    }
    const parsed = contentChunkPayloadSchema.safeParse(json);
    if (!parsed.success) {
      throw new ContentLoaderError(
        'CONTENT-CHUNK-SCHEMA',
        `Content chunk "${descriptor.id}" does not match the chunk payload schema.`,
      );
    }
    if (parsed.data.chunkId !== descriptor.id) {
      throw new ContentLoaderError(
        'CONTENT-CHUNK-MISMATCH',
        `Chunk "${descriptor.id}" carries payload chunk id "${parsed.data.chunkId}".`,
      );
    }
    const family = this.manifest.families.find(
      (candidate) => candidate.id === parsed.data.familyId,
    );
    if (!family || family.schemaVersion !== parsed.data.schemaVersion) {
      throw new ContentLoaderError(
        'CONTENT-CHUNK-MISMATCH',
        `Chunk "${descriptor.id}" does not match a manifest family and schema version.`,
      );
    }
    for (const recordId of Object.keys(parsed.data.records)) {
      if (family.records[recordId] !== descriptor.id) {
        throw new ContentLoaderError(
          'CONTENT-CHUNK-MISMATCH',
          `Chunk "${descriptor.id}" carries record "${recordId}" that the manifest indexes to another chunk.`,
        );
      }
    }

    this.payloads.set(chunkId, parsed.data);
    this.loadedChunkIds.add(chunkId);
  }
}
