export type ValidationSeverity = 'error' | 'warning';

export interface ValidationIssue {
  code: string;
  severity: ValidationSeverity;
  location: string;
  message: string;
  expected?: unknown;
  actual?: unknown;
}

export interface ValidationReport {
  ok: boolean;
  issues: ValidationIssue[];
}

export function validationIssue(
  code: string,
  location: string,
  message: string,
  expected?: unknown,
  actual?: unknown,
): ValidationIssue {
  const issue: ValidationIssue = { code, severity: 'error', location, message };
  if (expected !== undefined) issue.expected = expected;
  if (actual !== undefined) issue.actual = actual;
  return issue;
}

export function compareStrings(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

export function compareIssues(left: ValidationIssue, right: ValidationIssue): number {
  return (
    compareStrings(left.location, right.location) ||
    compareStrings(left.code, right.code) ||
    compareStrings(left.message, right.message)
  );
}

export function sortIssues(issues: readonly ValidationIssue[]): ValidationIssue[] {
  return [...issues].sort(compareIssues);
}

export function buildValidationReport(issues: readonly ValidationIssue[]): ValidationReport {
  const sorted = sortIssues(issues);
  return {
    ok: !sorted.some((issue) => issue.severity === 'error'),
    issues: sorted,
  };
}
