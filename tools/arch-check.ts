import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SyntaxKind, computeLineStarts, createScanner } from 'typescript/ast';

interface LayerRule {
  allowedInternal: readonly string[];
  allowedExternal: readonly string[] | null;
  headless: boolean;
}

const LAYERS: Record<string, LayerRule> = {
  '@pokeworld/core': { allowedInternal: [], allowedExternal: ['zod'], headless: true },
  '@pokeworld/application': {
    allowedInternal: ['@pokeworld/core'],
    allowedExternal: [],
    headless: true,
  },
  '@pokeworld/adapters': {
    allowedInternal: ['@pokeworld/core', '@pokeworld/application'],
    allowedExternal: null,
    headless: false,
  },
  '@pokeworld/content-pipeline': {
    allowedInternal: ['@pokeworld/core'],
    allowedExternal: null,
    headless: false,
  },
  '@pokeworld/web': {
    allowedInternal: ['@pokeworld/core', '@pokeworld/application', '@pokeworld/adapters'],
    allowedExternal: null,
    headless: false,
  },
};

const FORBIDDEN_HEADLESS_GLOBALS = new Set([
  'window',
  'document',
  'navigator',
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'EventSource',
  'indexedDB',
  'localStorage',
  'sessionStorage',
  'caches',
  'self',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'process',
  'Buffer',
  'require',
  'module',
  'exports',
  '__dirname',
  '__filename',
  'global',
]);

const DECLARATION_PREFIXES = new Set([
  'const',
  'let',
  'var',
  'function',
  'class',
  'type',
  'interface',
  'enum',
  'import',
  'export',
]);

const PROPERTY_ACCESS_PREVIOUS = new Set<SyntaxKind>([
  SyntaxKind.DotToken,
  SyntaxKind.QuestionDotToken,
]);

const DEPENDENCY_SECTIONS = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
] as const;

const SKIPPED_DIRECTORIES = new Set([
  'node_modules',
  'dist',
  'dist-types',
  'dist-tools',
  '.generated',
  'coverage',
]);

export interface ArchitectureIssue {
  code: string;
  location: string;
  message: string;
  expected?: string;
  actual?: string;
}

export interface ArchitectureCheckResult {
  ok: boolean;
  packages: string[];
  issues: ArchitectureIssue[];
}

interface SourceToken {
  kind: SyntaxKind;
  text: string;
  start: number;
}

function compareStrings(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function sortIssues(issues: ArchitectureIssue[]): ArchitectureIssue[] {
  return [...issues].sort(
    (left, right) =>
      compareStrings(left.location, right.location) ||
      compareStrings(left.code, right.code) ||
      compareStrings(left.message, right.message),
  );
}

function collectSourceFiles(directory: string, output: string[] = []): string[] {
  for (const entry of readdirSync(directory, { withFileTypes: true }).sort((left, right) =>
    compareStrings(left.name, right.name),
  )) {
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRECTORIES.has(entry.name)) {
        collectSourceFiles(path.join(directory, entry.name), output);
      }
    } else if (
      entry.isFile() &&
      (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) &&
      !entry.name.endsWith('.d.ts')
    ) {
      output.push(path.join(directory, entry.name));
    }
  }
  return output;
}

function collectionDirectories(root: string): string[] {
  const directories: string[] = [];
  for (const container of ['packages', 'apps']) {
    try {
      for (const entry of readdirSync(path.join(root, container), { withFileTypes: true }).sort(
        (left, right) => compareStrings(left.name, right.name),
      )) {
        if (entry.isDirectory()) directories.push(path.join(root, container, entry.name));
      }
    } catch {
      // A workspace without packages or apps contributes no layers.
    }
  }
  return directories;
}

function tokenize(sourceText: string): SourceToken[] {
  const scanner = createScanner(true, undefined, sourceText);
  const tokens: SourceToken[] = [];
  const templateBraceDepths: number[] = [];
  for (;;) {
    let kind = scanner.scan();
    if (kind === SyntaxKind.EndOfFile) break;
    if (kind === SyntaxKind.OpenBraceToken && templateBraceDepths.length > 0) {
      templateBraceDepths[templateBraceDepths.length - 1] =
        templateBraceDepths[templateBraceDepths.length - 1]! + 1;
    } else if (kind === SyntaxKind.CloseBraceToken && templateBraceDepths.length > 0) {
      const depth = templateBraceDepths[templateBraceDepths.length - 1]!;
      if (depth > 0) {
        templateBraceDepths[templateBraceDepths.length - 1] = depth - 1;
      } else {
        kind = scanner.reScanTemplateToken(false);
      }
    }
    if (kind === SyntaxKind.TemplateHead) {
      templateBraceDepths.push(0);
    } else if (kind === SyntaxKind.TemplateMiddle) {
      templateBraceDepths[templateBraceDepths.length - 1] = 0;
    } else if (kind === SyntaxKind.TemplateTail) {
      templateBraceDepths.pop();
    }
    tokens.push({
      kind,
      text: kind === SyntaxKind.StringLiteral ? scanner.getTokenValue() : scanner.getTokenText(),
      start: scanner.getTokenStart(),
    });
  }
  return tokens;
}

function lineAndColumn(
  lineStarts: readonly number[],
  offset: number,
): { line: number; column: number } {
  let low = 0;
  let high = lineStarts.length - 1;
  while (low < high) {
    const middle = Math.floor((low + high + 1) / 2);
    if (lineStarts[middle]! <= offset) {
      low = middle;
    } else {
      high = middle - 1;
    }
  }
  return { line: low + 1, column: offset - lineStarts[low]! + 1 };
}

function importSpecifierToken(
  tokens: readonly SourceToken[],
  startIndex: number,
): SourceToken | undefined {
  for (let index = startIndex + 1; index < tokens.length; index += 1) {
    const token = tokens[index]!;
    if (token.kind === SyntaxKind.StringLiteral) return token;
    if (
      token.kind === SyntaxKind.SemicolonToken ||
      token.kind === SyntaxKind.ImportKeyword ||
      token.kind === SyntaxKind.ExportKeyword
    ) {
      return undefined;
    }
  }
  return undefined;
}

function exportSpecifierToken(
  tokens: readonly SourceToken[],
  startIndex: number,
): SourceToken | undefined {
  const next = tokens[startIndex + 1];
  if (!next) return undefined;
  const isFromForm =
    next.kind === SyntaxKind.AsteriskToken ||
    next.kind === SyntaxKind.OpenBraceToken ||
    (next.text === 'type' &&
      (tokens[startIndex + 2]?.kind === SyntaxKind.AsteriskToken ||
        tokens[startIndex + 2]?.kind === SyntaxKind.OpenBraceToken));
  if (!isFromForm) return undefined;
  for (let index = startIndex + 1; index < tokens.length; index += 1) {
    const token = tokens[index]!;
    if (token.kind === SyntaxKind.FromKeyword) {
      const specifier = tokens[index + 1];
      return specifier?.kind === SyntaxKind.StringLiteral ? specifier : undefined;
    }
    if (
      token.kind === SyntaxKind.SemicolonToken ||
      token.kind === SyntaxKind.ImportKeyword ||
      token.kind === SyntaxKind.ExportKeyword
    ) {
      return undefined;
    }
  }
  return undefined;
}

function checkPackage(
  root: string,
  packageDirectory: string,
  issues: ArchitectureIssue[],
): string | null {
  const manifestPath = path.join(packageDirectory, 'package.json');
  const manifestRelative = path.relative(root, manifestPath);
  let manifest: {
    name?: unknown;
    dependencies?: Record<string, unknown>;
    devDependencies?: Record<string, unknown>;
    peerDependencies?: Record<string, unknown>;
    optionalDependencies?: Record<string, unknown>;
  };
  try {
    manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as typeof manifest;
  } catch {
    issues.push({
      code: 'ARCH-PACKAGE-MANIFEST',
      location: manifestRelative,
      message: 'Package manifest is missing or is not valid JSON.',
    });
    return null;
  }
  if (typeof manifest.name !== 'string' || !(manifest.name in LAYERS)) {
    issues.push({
      code: 'ARCH-UNKNOWN-PACKAGE',
      location: manifestRelative,
      message: `Package "${String(manifest.name)}" is not assigned to an accepted layer.`,
      expected: Object.keys(LAYERS).join(', '),
      actual: String(manifest.name),
    });
    return null;
  }
  const packageName = manifest.name;
  const rule = LAYERS[packageName]!;

  for (const section of DEPENDENCY_SECTIONS) {
    for (const dependency of Object.keys(manifest[section] ?? {}).sort()) {
      const location = `${manifestRelative}:${section}.${dependency}`;
      if (dependency.startsWith('@pokeworld/')) {
        if (!(dependency in LAYERS)) {
          issues.push({
            code: 'ARCH-UNKNOWN-PACKAGE',
            location,
            message: `Dependency "${dependency}" is not an accepted workspace layer.`,
            actual: dependency,
          });
        } else if (!rule.allowedInternal.includes(dependency)) {
          issues.push({
            code: 'ARCH-DEPENDENCY-DIRECTION',
            location,
            message: `Package "${packageName}" may not depend on "${dependency}".`,
            expected: `only ${rule.allowedInternal.join(', ') || 'no internal packages'}`,
            actual: dependency,
          });
        }
      } else if (
        rule.headless &&
        rule.allowedExternal !== null &&
        !rule.allowedExternal.includes(dependency)
      ) {
        issues.push({
          code: 'ARCH-HEADLESS-FORBIDDEN-DEPENDENCY',
          location,
          message: `Headless package "${packageName}" may not depend on "${dependency}".`,
          expected: rule.allowedExternal.join(', ') || 'no external packages',
          actual: dependency,
        });
      }
    }
  }

  for (const filePath of collectSourceFiles(packageDirectory)) {
    const fileRelative = path.relative(root, filePath);
    const sourceText = readFileSync(filePath, 'utf8');
    const lineStarts = computeLineStarts(sourceText);
    const tokens = tokenize(sourceText);

    const locationAt = (offset: number): string => {
      const position = lineAndColumn(lineStarts, offset);
      return `${fileRelative}:${position.line}:${position.column}`;
    };

    const checkSpecifier = (specifier: string, offset: number): void => {
      const location = locationAt(offset);
      if (specifier.startsWith('.')) {
        const resolved = path.resolve(path.dirname(filePath), specifier);
        const relativeToPackage = path.relative(packageDirectory, resolved);
        if (relativeToPackage.startsWith('..') || path.isAbsolute(relativeToPackage)) {
          issues.push({
            code: 'ARCH-CROSS-PACKAGE-RELATIVE',
            location,
            message: `Relative import "${specifier}" escapes package "${packageName}".`,
            expected: 'an import by workspace package name',
            actual: specifier,
          });
        }
        return;
      }
      if (specifier.startsWith('@pokeworld/')) {
        const target = Object.keys(LAYERS).find(
          (candidate) => specifier === candidate || specifier.startsWith(`${candidate}/`),
        );
        if (!target) {
          issues.push({
            code: 'ARCH-UNKNOWN-PACKAGE',
            location,
            message: `Import "${specifier}" names an unknown workspace package.`,
            actual: specifier,
          });
        } else if (!rule.allowedInternal.includes(target)) {
          issues.push({
            code: 'ARCH-DEPENDENCY-DIRECTION',
            location,
            message: `Package "${packageName}" may not import "${specifier}".`,
            expected: `only ${rule.allowedInternal.join(', ') || 'its own modules'}`,
            actual: specifier,
          });
        }
        return;
      }
      if (
        rule.headless &&
        (rule.allowedExternal === null || !rule.allowedExternal.includes(specifier))
      ) {
        issues.push({
          code: 'ARCH-HEADLESS-FORBIDDEN-IMPORT',
          location,
          message: `Headless package "${packageName}" may not import "${specifier}".`,
          expected: (rule.allowedExternal ?? []).join(', ') || 'no external packages',
          actual: specifier,
        });
      }
    };

    tokens.forEach((token, index) => {
      if (token.kind === SyntaxKind.ImportKeyword) {
        const specifier = importSpecifierToken(tokens, index);
        if (specifier) checkSpecifier(specifier.text, specifier.start);
      } else if (token.kind === SyntaxKind.ExportKeyword) {
        const specifier = exportSpecifierToken(tokens, index);
        if (specifier) checkSpecifier(specifier.text, specifier.start);
      } else if (
        token.kind === SyntaxKind.Identifier &&
        token.text === 'require' &&
        tokens[index - 1]?.kind !== SyntaxKind.DotToken &&
        tokens[index - 1]?.kind !== SyntaxKind.QuestionDotToken &&
        tokens[index + 1]?.kind === SyntaxKind.OpenParenToken &&
        tokens[index + 2]?.kind === SyntaxKind.StringLiteral
      ) {
        checkSpecifier(tokens[index + 2]!.text, tokens[index + 2]!.start);
      }

      if (
        rule.headless &&
        token.kind === SyntaxKind.Identifier &&
        FORBIDDEN_HEADLESS_GLOBALS.has(token.text)
      ) {
        const previous = tokens[index - 1];
        const next = tokens[index + 1];
        if (previous && PROPERTY_ACCESS_PREVIOUS.has(previous.kind)) return;
        if (previous && DECLARATION_PREFIXES.has(previous.text)) return;
        if (next?.kind === SyntaxKind.ColonToken) return;
        issues.push({
          code: 'ARCH-HEADLESS-FORBIDDEN-GLOBAL',
          location: locationAt(token.start),
          message: `Headless package "${packageName}" may not use the environment global "${token.text}".`,
          actual: token.text,
        });
      }
    });
  }
  return packageName;
}

export function runArchitectureCheck(rootInput?: string): ArchitectureCheckResult {
  const root = rootInput
    ? path.resolve(rootInput)
    : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const issues: ArchitectureIssue[] = [];
  const packages: string[] = [];
  for (const packageDirectory of collectionDirectories(root)) {
    const packageName = checkPackage(root, packageDirectory, issues);
    if (packageName) packages.push(packageName);
  }
  const sortedIssues = sortIssues(issues);
  return {
    ok: sortedIssues.length === 0,
    packages: packages.sort(compareStrings),
    issues: sortedIssues,
  };
}

const invokedPath = process.argv[1];
if (invokedPath && path.resolve(invokedPath) === fileURLToPath(import.meta.url)) {
  const result = runArchitectureCheck();
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  process.exitCode = result.ok ? 0 : 1;
}
