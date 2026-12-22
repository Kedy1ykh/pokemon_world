import { z } from 'zod';
import { chunkIdSchema, familyIdSchema } from './manifest';

export const contentChunkPayloadSchema = z.object({
  chunkId: chunkIdSchema,
  familyId: familyIdSchema,
  schemaVersion: z.number().int().positive(),
  records: z.record(z.string().min(1), z.unknown()),
});

export type ContentChunkPayload = z.infer<typeof contentChunkPayloadSchema>;
