import { z } from 'zod';

/** A form key, nature id or ability id; the content records use this regex. */
export const kebabIdSchema = z.string().regex(/^[a-z][a-z0-9-]*$/);
export const formKeySchema = kebabIdSchema;
export const natureIdSchema = kebabIdSchema;
