import {
  copyFileSync,
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from 'node:fs';
import { createServer, type Server } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { validationIssue, type ValidationIssue } from '@pokeworld/core';

export interface StaticBuildOptions {
  /** Production web shell output (`apps/web/dist`). */
  readonly distDir: string;
  /** Generated content bundle (`.generated/content`). */
  readonly contentDir: string;
  /** The downloadable static site to write (`.generated/static`). */
  readonly outDir: string;
}

export interface StaticBuildReport {
  readonly ok: boolean;
  readonly files: number;
  readonly bytes: number;
  readonly contentVersion: string | null;
  readonly outDir: string;
  readonly issues: readonly ValidationIssue[];
}

const MIME_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
};

function compareStrings(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function isInside(child: string, parent: string): boolean {
  const relative = path.relative(parent, child);
  return (
    relative === '' ||
    (!relative.startsWith('..') && !path.isAbsolute(relative))
  );
}

function listFiles(directory: string, relative = ''): string[] {
  const files: string[] = [];
  const entries = readdirSync(path.join(directory, relative), {
    withFileTypes: true,
  }).sort((left, right) => compareStrings(left.name, right.name));
  for (const entry of entries) {
    const child = relative ? path.join(relative, entry.name) : entry.name;
    if (entry.isDirectory()) {
      files.push(...listFiles(directory, child));
    } else if (entry.isFile()) {
      files.push(child);
    }
  }
  return files;
}

/**
 * Assemble the downloadable static build: the production shell plus the
 * generated content bundle at `/content/`. Nothing here needs a dev or
 * preview server; any static file server can host the output directory. No
 * timestamps or environment facts enter the output, so repeated builds are
 * byte-identical.
 */
export function buildStaticSite(options: StaticBuildOptions): StaticBuildReport {
  const distDir = path.resolve(options.distDir);
  const contentDir = path.resolve(options.contentDir);
  const outDir = path.resolve(options.outDir);
  const issues: ValidationIssue[] = [];
  const root = path.parse(outDir).root;

  if (
    outDir === root ||
    isInside(outDir, distDir) ||
    isInside(distDir, outDir) ||
    isInside(outDir, contentDir) ||
    isInside(contentDir, outDir)
  ) {
    issues.push(
      validationIssue(
        'STATIC-OUTPUT-UNSAFE',
        path.relative(process.cwd(), outDir) || outDir,
        'The static build output must be a separate directory from the shell and content inputs.',
      ),
    );
  }
  if (
    !existsSync(distDir) ||
    !statSync(distDir).isDirectory() ||
    !existsSync(path.join(distDir, 'index.html'))
  ) {
    issues.push(
      validationIssue(
        'STATIC-DIST-MISSING',
        path.relative(process.cwd(), distDir) || distDir,
        'The production app shell is missing; run build:web first.',
      ),
    );
  }
  if (
    !existsSync(contentDir) ||
    !statSync(contentDir).isDirectory() ||
    !existsSync(path.join(contentDir, 'manifest.json'))
  ) {
    issues.push(
      validationIssue(
        'STATIC-CONTENT-MISSING',
        path.relative(process.cwd(), contentDir) || contentDir,
        'The generated content bundle is missing; run content:build first.',
      ),
    );
  }
  let contentVersion: string | null = null;
  if (issues.length === 0) {
    try {
      const manifest = JSON.parse(
        readFileSync(path.join(contentDir, 'manifest.json'), 'utf8'),
      ) as { contentVersion?: unknown };
      contentVersion =
        typeof manifest.contentVersion === 'string'
          ? manifest.contentVersion
          : null;
    } catch {
      issues.push(
        validationIssue(
          'STATIC-CONTENT-MANIFEST',
          path.relative(process.cwd(), path.join(contentDir, 'manifest.json')),
          'The generated content manifest is not valid JSON.',
        ),
      );
    }
  }
  if (issues.length > 0) {
    return {
      ok: false,
      files: 0,
      bytes: 0,
      contentVersion,
      outDir,
      issues,
    };
  }

  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  let files = 0;
  let bytes = 0;
  const copyTree = (sourceRoot: string, destinationRoot: string): void => {
    for (const relative of listFiles(sourceRoot)) {
      const source = path.join(sourceRoot, relative);
      const destination = path.join(destinationRoot, relative);
      mkdirSync(path.dirname(destination), { recursive: true });
      copyFileSync(source, destination);
      files += 1;
      bytes += statSync(source).size;
    }
  };
  copyTree(distDir, outDir);
  copyTree(contentDir, path.join(outDir, 'content'));
  return {
    ok: true,
    files,
    bytes,
    contentVersion,
    outDir,
    issues: [],
  };
}

/**
 * A minimal static file server for the downloadable build. It is used by the
 * static-build test and for manual offline verification; production hosting
 * can use any static server with the same directory layout.
 */
export function createStaticServer(rootDirectory: string): Server {
  const root = path.resolve(rootDirectory);
  return createServer((request, response) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { 'content-type': 'text/plain; charset=utf-8' });
      response.end('Method not allowed');
      return;
    }
    let pathname: string;
    try {
      pathname = decodeURIComponent(
        new URL(request.url ?? '/', 'http://localhost').pathname,
      );
    } catch {
      response.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
      response.end('Bad request');
      return;
    }
    let relative = pathname.replace(/^\/+/, '');
    if (relative === '') relative = 'index.html';
    const filePath = path.resolve(root, relative);
    const withinRoot = isInside(filePath, root);
    let servePath: string | null = null;
    if (withinRoot && existsSync(filePath) && statSync(filePath).isFile()) {
      servePath = filePath;
    } else if (
      !pathname.startsWith('/content/') &&
      path.extname(relative) === ''
    ) {
      const fallback = path.join(root, 'index.html');
      if (existsSync(fallback) && statSync(fallback).isFile()) {
        servePath = fallback;
      }
    }
    if (servePath === null) {
      response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      response.end('Not found');
      return;
    }
    const size = statSync(servePath).size;
    response.writeHead(200, {
      'content-type':
        MIME_TYPES[path.extname(servePath).toLowerCase()] ??
        'application/octet-stream',
      'content-length': size,
      'cache-control': 'no-cache',
    });
    if (request.method === 'HEAD') {
      response.end();
      return;
    }
    createReadStream(servePath).pipe(response);
  });
}

const invokedPath = process.argv[1];
if (
  invokedPath &&
  path.resolve(invokedPath) === fileURLToPath(import.meta.url)
) {
  const parsed = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    options: {
      dist: { type: 'string', default: 'apps/web/dist' },
      content: { type: 'string', default: '.generated/content' },
      out: { type: 'string', default: '.generated/static' },
      dir: { type: 'string', default: '.generated/static' },
      port: { type: 'string', default: '4174' },
      host: { type: 'string', default: '127.0.0.1' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  const command = parsed.positionals[0] ?? 'build';
  if (parsed.values.help) {
    process.stdout.write(
      'Usage: tsx tools/static-site.ts build [--dist <dir>] [--content <dir>] [--out <dir>]\n' +
        '       tsx tools/static-site.ts serve [--dir <dir>] [--port <port>] [--host <host>]\n',
    );
  } else if (command === 'build') {
    const report = buildStaticSite({
      distDir: parsed.values.dist,
      contentDir: parsed.values.content,
      outDir: parsed.values.out,
    });
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    process.exitCode = report.ok ? 0 : 1;
  } else if (command === 'serve') {
    const server = createStaticServer(parsed.values.dir);
    const port = Number(parsed.values.port);
    server.listen(port, parsed.values.host, () => {
      const address = server.address();
      const shownPort =
        address !== null && typeof address !== 'string' ? address.port : port;
      process.stdout.write(
        `Serving ${path.resolve(parsed.values.dir)} at http://${parsed.values.host}:${shownPort}/\n`,
      );
    });
  } else {
    process.stderr.write(`Unknown command: ${command}\n`);
    process.exitCode = 1;
  }
}
