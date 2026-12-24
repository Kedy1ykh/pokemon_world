import { contentHashDigest, type ChunkSource, type ContentChunkDescriptor } from '@pokeworld/core';

export interface BrowserChunkSourceOptions {
  /** Injected for tests; defaults to the browser's local fetch. */
  fetcher?: (url: string) => Promise<Response>;
}

/**
 * Browser-safe chunk source for a locally served content bundle. It fetches
 * same-origin content files only: the production build serves the generated
 * content directory at the base URL and never reaches the network.
 */
export class BrowserChunkSource implements ChunkSource {
  private readonly baseUrl: string;
  private readonly fetcher: (url: string) => Promise<Response>;

  constructor(baseUrl: string | URL, options: BrowserChunkSourceOptions = {}) {
    const href = typeof baseUrl === 'string' ? baseUrl : baseUrl.href;
    this.baseUrl = href.endsWith('/') ? href : `${href}/`;
    this.fetcher = options.fetcher ?? ((url) => fetch(url));
  }

  async loadManifest(): Promise<unknown> {
    const response = await this.fetcher(new URL('manifest.json', this.baseUrl).href);
    if (!response.ok) {
      throw new Error(`Content manifest is unavailable (${response.status}).`);
    }
    return response.json();
  }

  async loadChunk(chunk: ContentChunkDescriptor): Promise<string> {
    const response = await this.fetcher(
      new URL(
        `chunks/${contentHashDigest(chunk.contentHash)}.json`,
        this.baseUrl,
      ).href,
    );
    if (!response.ok) {
      throw new Error(
        `Missing content chunk "${chunk.id}" (${response.status}).`,
      );
    }
    return response.text();
  }
}
