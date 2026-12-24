import { createReadStream, existsSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/**
 * The generated content bundle lives outside `apps/web` so it is not counted
 * in the app-shell size budget. Dev and preview serve it at `/content/`.
 * A production host must map the built `.generated/content` directory there.
 * The path is derived from the Vite root, never from the bundled config file's
 * temporary location.
 */
function contentDirectory(root: string): string {
  return path.basename(path.dirname(root)) === 'apps'
    ? path.resolve(root, '../../.generated/content')
    : path.resolve(root, '.generated/content');
}

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
};

type Middleware = (
  request: IncomingMessage,
  response: ServerResponse,
  next: (error?: unknown) => void,
) => void;

function contentMiddleware(rootDirectory: string): Middleware {
  const root = path.resolve(rootDirectory);
  return (request, response, next) => {
    const rawUrl = request.url;
    if (rawUrl === undefined || !rawUrl.startsWith('/content/')) {
      next();
      return;
    }
    let relative: string;
    try {
      relative = decodeURIComponent(
        rawUrl.slice('/content/'.length).split('?')[0] ?? '',
      );
    } catch {
      next();
      return;
    }
    const filePath = path.resolve(root, relative);
    if (filePath !== root && !filePath.startsWith(`${root}${path.sep}`)) {
      next();
      return;
    }
    if (!existsSync(filePath) || !statSync(filePath).isFile()) {
      next();
      return;
    }
    response.statusCode = 200;
    response.setHeader(
      'Content-Type',
      CONTENT_TYPES[path.extname(filePath).toLowerCase()] ??
        'application/octet-stream',
    );
    response.setHeader('Cache-Control', 'no-cache');
    createReadStream(filePath).pipe(response);
  };
}

function pokeworldContent(): Plugin {
  return {
    name: 'pokeworld-content',
    configureServer(server) {
      server.middlewares.use(
        contentMiddleware(contentDirectory(server.config.root)),
      );
    },
    configurePreviewServer(server) {
      server.middlewares.use(
        contentMiddleware(contentDirectory(server.config.root)),
      );
    },
  };
}

export default defineConfig({
  plugins: [pokeworldContent()],
  build: {
    target: 'es2022',
    sourcemap: false,
    reportCompressedSize: false,
  },
});
