import {
  createReadStream,
  existsSync,
  readFileSync,
  statSync,
} from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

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
  '.gif': 'image/gif',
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

/**
 * The game validates saves and content with Zod's parse path and never turns a
 * schema into JSON Schema. Zod's classic entry still imports its JSON Schema
 * processors and helpers statically (~18 KB minified), so the production build
 * resolves those two internal modules to throwing stubs. Tests and the content
 * pipeline keep the real package.
 */
function zodJsonSchemaStubs(): Plugin {
  return {
    name: 'pokeworld-zod-json-schema-stubs',
    enforce: 'pre',
    resolveId(source, importer) {
      if (importer === undefined || !importer.includes(`${path.sep}zod${path.sep}`)) {
        return null;
      }
      if (source.endsWith('/json-schema-processors.js')) {
        return path.join(
          import.meta.dirname,
          'src',
          'zod-json-schema-processors-stub.ts',
        );
      }
      if (source.endsWith('/to-json-schema.js')) {
        return path.join(
          import.meta.dirname,
          'src',
          'zod-to-json-schema-stub.ts',
        );
      }
      return null;
    },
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

/**
 * Vite-only module aliases for the app bundle; TypeScript still resolves
 * Phaser's normal declarations from the package entry, so scene code keeps the
 * full types.
 *
 * The default `phaser` entry includes Arcade and Matter physics, which the
 * slice does not use, so bare `phaser` imports resolve to the package's
 * supported no-physics entry (ADR-0002). `phaser3spectorjs` is Phaser's
 * optional DEBUG-only dependency: the WebGL renderer requires it only under
 * `typeof WEBGL_DEBUG`, which production never defines, but the bundler still
 * resolves the require, so it points at a local stub.
 *
 * Paths are resolved from the package that owns this config, never from the
 * temporary location Vite may bundle the config into.
 */
function phaserAliases(): Record<string, string> {
  return {
    phaser3spectorjs: path.join(
      import.meta.dirname,
      'src',
      'phaser-specter-stub.ts',
    ),
  };
}

/**
 * Phaser's supported core entry plus the game-object factories this app's
 * scenes use. It has no physics and leaves out feature families the scenes
 * never instantiate (tilemaps, video, particles, 3D). Keep this list to the
 * modules the scenes actually use; the app-shell budget is unchanged.
 */
function phaserCoreEntry(): Plugin {
  const webRequire = createRequire(
    path.join(import.meta.dirname, 'package.json'),
  );
  const phaserSource = path.join(
    path.dirname(webRequire.resolve('phaser/package.json')),
    'src',
  );
  const source = (relative: string): string =>
    JSON.stringify(path.join(phaserSource, relative));
  const id = '\0pokeworld-phaser-core';
  return {
    name: 'pokeworld-phaser-core-entry',
    enforce: 'pre',
    resolveId(specifier) {
      return specifier === 'phaser' ? id : null;
    },
    load(moduleId) {
      if (moduleId !== id) return null;
      return [
        `import Phaser from ${source('phaser-core.js')};`,
        `import ${source('gameobjects/container/ContainerFactory.js')};`,
        `import ${source('gameobjects/tilesprite/TileSpriteFactory.js')};`,
        `import ${source('gameobjects/shape/ellipse/EllipseFactory.js')};`,
        `import ${source('gameobjects/shape/rectangle/RectangleFactory.js')};`,
        `import ${source('gameobjects/shape/arc/ArcFactory.js')};`,
        'export const AUTO = Phaser.AUTO;',
        'export const HEADLESS = Phaser.HEADLESS;',
        'export const Scale = Phaser.Scale;',
        'export const BlendModes = Phaser.BlendModes;',
        'export const Game = Phaser.Game;',
        'export const Scene = Phaser.Scene;',
        'export default Phaser;',
      ].join('\n');
    },
  };
}

/**
 * The acceptance build is a separate Vite mode, never the production build.
 * The production build statically resolves the runtime seam to the disabled
 * module, so the bridge, deterministic seeds, and fault-injecting save port
 * are not merely tree-shaken but never reachable from the release graph at
 * all. The acceptance mode gets the real runtime plus the checked-in manifest.
 */
function acceptanceBuildPlugin(acceptance: boolean): Plugin {
  const root = import.meta.dirname;
  const runtimeId = path.join(root, 'src', 'acceptance', 'runtime.ts');
  const disabledId = path.join(
    root,
    'src',
    'acceptance',
    'runtime-disabled.ts',
  );
  const manifestPath = path.resolve(root, '../../acceptance/manifest.json');
  const manifestModuleId = '\0pokeworld-acceptance-manifest';
  return {
    name: 'pokeworld-acceptance-build',
    enforce: 'pre',
    resolveId(source) {
      if (source === './acceptance/runtime') {
        return acceptance ? runtimeId : disabledId;
      }
      if (source === 'virtual:pokeworld-acceptance-manifest') {
        return manifestModuleId;
      }
      return null;
    },
    load(id) {
      if (id !== manifestModuleId) return null;
      const text = readFileSync(manifestPath, 'utf8');
      // Parse now so a malformed checked-in manifest fails the acceptance
      // build instead of shipping an unreadable virtual module.
      JSON.parse(text);
      return `export default ${text};`;
    },
  };
}

export default defineConfig(({ mode }) => {
  const acceptance = mode === 'acceptance';
  return {
    plugins: [
      acceptanceBuildPlugin(acceptance),
      zodJsonSchemaStubs(),
      pokeworldContent(),
      phaserCoreEntry(),
      VitePWA({
        // A waiting worker never takes over an open game mid-session; the new
        // shell activates on the next restart. Saves and the offline pack stay
        // untouched either way.
        registerType: 'prompt',
        injectRegister: 'script-defer',
        strategies: 'injectManifest',
        srcDir: '.',
        filename: 'sw.js',
        manifest: false,
        injectManifest: {
          globPatterns: ['**/*.{js,css,html,png,svg,ico,webmanifest,woff2,json}'],
          minify: false,
          rollupFormat: 'iife',
        },
      }),
    ],
    resolve: {
      alias: phaserAliases(),
    },
    // Phaser's source entries, including the no-physics entry, finish with
    // `global.Phaser = Phaser` for browser consumers. The browser build has no
    // Node `global`, so map the unbound identifier to `globalThis`. This is
    // scope-aware: local variables named `global` inside Phaser (for example
    // text measurement offsets) are left untouched.
    define: {
      global: 'globalThis',
      __POKEWORLD_ACCEPTANCE_BUILD__: JSON.stringify(acceptance),
      // Both shipped Phaser games configure `audio: { noAudio: true }`, and
      // the WebGL debug bridge is never enabled in production. Phaser's build
      // flags are `typeof` checks; leaving them undefined makes `typeof`
      // return the truthy string "undefined", so state them explicitly the
      // way Phaser's own production bundle does.
      'typeof FEATURE_SOUND': 'false',
      'typeof WEBGL_DEBUG': 'false',
    },
    build: {
      outDir: acceptance ? 'dist-acceptance' : 'dist',
      target: 'es2022',
      // Property tree-shake flags are deliberately absent. With
      // `propertyWriteSideEffects: false`, Rolldown drops Phaser's
      // `Geom.Triangle` and both Phaser scenes throw on construction
      // ("Triangle is not a constructor"); `propertyReadSideEffects: false`
      // breaks the production React boot.
      sourcemap: false,
      reportCompressedSize: false,
    },
  };
});
