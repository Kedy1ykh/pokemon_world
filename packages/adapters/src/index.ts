import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { contentHashDigest, type ChunkSource, type ContentChunkDescriptor } from '@pokeworld/core';

export class MemoryChunkSource implements ChunkSource {
  private readonly contents: ReadonlyMap<string, string>;

  constructor(contents: ReadonlyMap<string, string> | Record<string, string>) {
    this.contents =
      contents instanceof Map ? contents : new Map(Object.entries(contents));
  }

  async loadChunk(chunk: ContentChunkDescriptor): Promise<string> {
    const content = this.contents.get(chunk.contentHash);
    if (content === undefined) {
      throw new Error(`Missing content for chunk "${chunk.id}" (${chunk.contentHash}).`);
    }
    return content;
  }
}

export class DirectoryChunkSource implements ChunkSource {
  constructor(private readonly chunksDirectory: string) {}

  async loadChunk(chunk: ContentChunkDescriptor): Promise<string> {
    return readFile(
      path.join(this.chunksDirectory, `${contentHashDigest(chunk.contentHash)}.json`),
      'utf8',
    );
  }
}
