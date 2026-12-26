/**
 * Build-only replacement for Zod's JSON Schema processors.
 *
 * The game validates content and saves with Zod's parse path and never
 * converts a schema to JSON Schema. Zod's classic entry still imports the
 * processors and JSON Schema helpers statically (they are ~18 KB minified),
 * so the production web build aliases those two internal modules to these
 * throwing stubs. If any runtime path ever calls JSON Schema generation it
 * fails loudly instead of silently returning undefined.
 *
 * Tests and the content pipeline keep using the real Zod package.
 */
const unavailable = (): never => {
  throw new Error(
    'Zod JSON Schema generation is not part of the game runtime.',
  );
};

export const aggregateChecks = unavailable;
export const stringProcessor = unavailable;
export const numberProcessor = unavailable;
export const booleanProcessor = unavailable;
export const bigintProcessor = unavailable;
export const symbolProcessor = unavailable;
export const nullProcessor = unavailable;
export const undefinedProcessor = unavailable;
export const voidProcessor = unavailable;
export const neverProcessor = unavailable;
export const anyProcessor = unavailable;
export const unknownProcessor = unavailable;
export const dateProcessor = unavailable;
export const enumProcessor = unavailable;
export const literalProcessor = unavailable;
export const nanProcessor = unavailable;
export const templateLiteralProcessor = unavailable;
export const fileProcessor = unavailable;
export const successProcessor = unavailable;
export const customProcessor = unavailable;
export const functionProcessor = unavailable;
export const transformProcessor = unavailable;
export const mapProcessor = unavailable;
export const setProcessor = unavailable;
export const arrayProcessor = unavailable;
export const objectProcessor = unavailable;
export const unionProcessor = unavailable;
export const intersectionProcessor = unavailable;
export const tupleProcessor = unavailable;
export const recordProcessor = unavailable;
export const nullableProcessor = unavailable;
export const nonoptionalProcessor = unavailable;
export const defaultProcessor = unavailable;
export const prefaultProcessor = unavailable;
export const catchProcessor = unavailable;
export const pipeProcessor = unavailable;
export const readonlyProcessor = unavailable;
export const promiseProcessor = unavailable;
export const optionalProcessor = unavailable;
export const lazyProcessor = unavailable;
export const allProcessors = unavailable;
export const toJSONSchema = unavailable;
