import { readFileSync } from 'node:fs';
import { z } from 'zod';
import {
  canonicalJson,
  validationIssue,
  type ValidationIssue,
} from '@pokeworld/core';

export function appendPath(location: string, segments: readonly PropertyKey[]): string {
  let result = location;
  for (const segment of segments) {
    result += typeof segment === 'number' ? `[${segment}]` : `.${String(segment)}`;
  }
  return result;
}

export function deepEqual(left: unknown, right: unknown): boolean {
  return canonicalJson(left) === canonicalJson(right);
}

export function compactContentJson(value: unknown): string {
  return canonicalJson(value);
}

/** Sorted-key, pretty-printed content for committed, reviewable files. */
export function contentJson(value: unknown): string {
  return `${JSON.stringify(JSON.parse(canonicalJson(value)), null, 2)}\n`;
}

export interface LoadJsonOptions<T> {
  filePath: string;
  location: string;
  schema: z.ZodType<T>;
  schemaCode: string;
  issues: ValidationIssue[];
}

export function loadJsonFile<T>(options: LoadJsonOptions<T>): T | null {
  const { filePath, location, schema, schemaCode, issues } = options;
  let text: string;
  try {
    text = readFileSync(filePath, 'utf8');
  } catch {
    issues.push(
      validationIssue('CONTENT-FILE-MISSING', location, `Cannot read ${location}.`),
    );
    return null;
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    issues.push(
      validationIssue('CONTENT-JSON', location, `${location} is not valid JSON.`),
    );
    return null;
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      issues.push(
        validationIssue(schemaCode, appendPath(location, issue.path), issue.message),
      );
    }
    return null;
  }
  return parsed.data;
}

export function compareRecordIds(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}
