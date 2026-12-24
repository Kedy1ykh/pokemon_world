import type { ChunkSource, ContentChunkDescriptor } from '@pokeworld/core';

/** In-memory chunk source for tests, tooling and preloaded bundles. */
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
