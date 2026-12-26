/**
 * Build-only replacement for Zod's JSON Schema helpers. See
 * `zod-json-schema-processors-stub.ts` for the rationale.
 */
const unavailable = (): never => {
  throw new Error(
    'Zod JSON Schema generation is not part of the game runtime.',
  );
};

export const initializeContext = unavailable;
export const handleUnrepresentable = unavailable;
export const processSchema = unavailable;
export const process = unavailable;
export const extractDefs = unavailable;
export const finalize = unavailable;
export const createToJSONSchemaMethod = unavailable;
export const createStandardJSONSchemaMethod = unavailable;
