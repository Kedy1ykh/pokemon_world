import type {
  Clock,
  IdGenerator,
} from '@pokeworld/application';
import type { StarterRandomSource } from '@pokeworld/core';

interface CryptoLike {
  getRandomValues?: <T extends ArrayBufferView>(array: T) => T;
  randomUUID?: () => string;
}

function cryptoApi(): CryptoLike {
  const api = (globalThis as unknown as { crypto?: CryptoLike }).crypto;
  if (api === undefined) {
    throw new Error('This browser does not expose a cryptographic random source.');
  }
  return api;
}

/**
 * Unbiased uint32 stream from the platform CSPRNG for the starter roll. The
 * rolled values are persisted; this source and its state never enter a save.
 */
export function createBrowserRandomSource(): StarterRandomSource {
  const api = cryptoApi();
  return {
    nextUint32: () => {
      if (api.getRandomValues === undefined) {
        throw new Error('This browser cannot generate random values.');
      }
      const buffer = new Uint32Array(1);
      api.getRandomValues(buffer);
      return buffer[0]!;
    },
  };
}

/** Generated instance/box ids. Random, never derived from gameplay state. */
export function createBrowserIdGenerator(): IdGenerator {
  const api = cryptoApi();
  return {
    next: (prefix) => {
      if (api.randomUUID !== undefined) {
        return `${prefix}-${api.randomUUID()}`;
      }
      if (api.getRandomValues === undefined) {
        throw new Error('This browser cannot generate unique ids.');
      }
      const bytes = new Uint8Array(16);
      api.getRandomValues(bytes);
      const hex = Array.from(bytes, (byte) =>
        byte.toString(16).padStart(2, '0'),
      ).join('');
      return `${prefix}-${hex}`;
    },
  };
}

export function createBrowserClock(): Clock {
  return { now: () => new Date() };
}

export interface DownloadTextFile {
  readonly filename: string;
  readonly text: string;
}

/** Save the exported JSON as one local file (no network, no accounts). */
export function downloadTextFile({ filename, text }: DownloadTextFile): void {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
