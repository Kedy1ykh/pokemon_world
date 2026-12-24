import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { contentHashDigest, type ChunkSource, type ContentChunkDescriptor } from '@pokeworld/core';

/** Node-only chunk source that reads the generated content directory. */
export class DirectoryChunkSource implements ChunkSource {
  constructor(private readonly chunksDirectory: string) {}

  async loadChunk(chunk: ContentChunkDescriptor): Promise<string> {
    return readFile(
      path.join(this.chunksDirectory, `${contentHashDigest(chunk.contentHash)}.json`),
      'utf8',
    );
  }
}
