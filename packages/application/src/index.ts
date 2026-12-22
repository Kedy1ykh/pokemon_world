import {
  ContentLoader,
  type ChunkSource,
  type ContentRecordCodec,
} from '@pokeworld/core';

export interface ContentSession {
  readonly contentVersion: string;
  getRecord<T>(familyId: string, recordId: string, codec: ContentRecordCodec<T>): Promise<T>;
}

export async function openContent(
  manifest: unknown,
  source: ChunkSource,
): Promise<ContentSession> {
  const loader = ContentLoader.create(manifest, source);
  await loader.loadBoot();
  return {
    contentVersion: loader.contentVersion,
    getRecord: (familyId, recordId, codec) => loader.getRecord(familyId, recordId, codec),
  };
}
