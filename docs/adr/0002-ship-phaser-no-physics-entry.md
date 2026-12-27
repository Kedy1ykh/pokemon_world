# ADR-0002: Ship Phaser's no-physics entry in the M1 web app

- Status: Accepted
- Date: 2026-12-25
- Issue: #94 (M1 build fix; parent #48)

## Context

The M1 app-shell check failed at **638,551 / 614,400 gzip bytes**. The default
`phaser` package entry includes the Arcade and Matter physics engines, while
the slice's scenes use Phaser only for rendering and input; no code references
either physics system. The content budget was not the problem: the shell was
24,151 bytes over.

The app loads Phaser lazily when a Phaser view mounts, so TypeScript still
needs the normal package types even though the browser bundle should not
carry physics. Vite also has to resolve the WebGL renderer's optional
`phaser3spectorjs` require, and that package is not installed.

## Decision

`apps/web/vite.config.ts` adds two Vite-only aliases:

- `phaser` resolves to the package's supported no-physics source entry,
  `<phaser package>/src/phaser-no-physics.js`. (M2-15 later narrows this to
  Phaser's core entry plus the used factories; see the update below.)
- `phaser3spectorjs` resolves to `apps/web/src/phaser-specter-stub.ts`.

The paths are resolved with `createRequire` anchored at
`import.meta.dirname` (the config's own package directory), so they do not
depend on the temporary location Vite bundles the config into, on the
process working directory, or on whether pnpm hoists `phaser`. The aliases
affect Vite only: TypeScript keeps resolving Phaser declarations from the
normal `phaser` package entry. No package file is patched and no budget is
changed.

The same config defines `global` as `globalThis` for the browser build.
Phaser's source entries (including the no-physics one) finish with
`global.Phaser = Phaser`; Vite's browser build has no Node `global`, so the
lazy Phaser chunk otherwise throws `ReferenceError: global is not defined`
at runtime. esbuild's define replacement is scope-aware, so Phaser's local
variables named `global` (for example text-measurement offsets) are left
untouched. A build-only prototype passed without this because it never
loaded the lazy chunk in a browser.

### Why the Specter stub is safe

Phaser's WebGL renderer contains a top-level:

```js
if (typeof WEBGL_DEBUG)
{
    var SPECTOR = require('phaser3spectorjs');
    DEBUG = true;
}
```

and only constructs `SPECTOR.Spector` when `DEBUG` is true. `WEBGL_DEBUG` is
Phaser's optional debug flag; this app's Vite build never defines it, so
`typeof WEBGL_DEBUG` evaluates to `'undefined'` and neither the require's
value nor `Spector` is used in production. The bundler still has to resolve
the static require, which is why the stub exists at all. The stub exports a
`Spector` whose `onCapture.add` is a no-op, matching the only member Phaser
touches when the flag is on. Even if the debug flag were enabled by mistake,
capture registration would be a no-op rather than a module-resolution
failure.

### Build guard

`tools/size-check.ts` scans the emitted shell scripts and HTML for
`ArcadePhysics` and `MatterPhysics` and fails with `SIZE-PHASER-PHYSICS` if
either appears. The existing gzip budget alone would catch today's full
bundle, but the marker guard still catches a return to the full entry after
other size work. `tests/size-check.test.ts` covers the guard. It is a guard
for this M1 decision, not a substitute for the budget.

### M2 build-flag update

M2's app-shell size work adds two `define` entries to
`apps/web/vite.config.ts`: `'typeof FEATURE_SOUND': 'false'` and
`'typeof WEBGL_DEBUG': 'false'`. Both shipped Phaser games already set
`audio: { noAudio: true }`, and the WebGL debug bridge is never enabled in
production; stating Phaser's production build flags explicitly lets the
bundler remove that dead code. The Spector stub above remains as the
resolution fallback, the marker guard still runs, and M2-15 later narrows the
entry further. Deleting the defines or the stub would only re-introduce dead
weight or a module-resolution failure.

### M2-15 core-entry update

The M2-15 Pokédex, certificate, and credits screens pushed the shell to
**620,558 / 614,400 gzip bytes** while the budget was unchanged, because the
no-physics entry still carries feature families the two scenes never use.
`apps/web/vite.config.ts` now resolves `phaser` through a generated virtual
entry built from Phaser's supported `phaser-core.js` plus side-effect imports
for the factories the scenes use (Container, TileSprite, Ellipse, Rectangle,
Arc/circle). The entry keeps the named exports the scenes import (`AUTO`,
`HEADLESS`, `Scale`, `BlendModes`, `Game`, `Scene`) and the default Phaser
namespace, plus the `phaser3spectorjs` stub, the sound/debug defines, and the
no-physics marker guard; no package file is patched and the budget is not
changed. The built shell measures **527,130 / 614,400 gzip bytes**, and the
production Chromium slice journey passes against that bundle. A future Phaser
view that needs another game object adds its factory to this entry (or
returns to a broader entry and re-baselines the budget); it must not weaken
the guard.

## Consequences

- The M1 no-physics entry measured **561,849 / 614,400 gzip bytes**; the
  M2-15 core entry now measures **527,130 / 614,400 gzip bytes**. Boot content
  (169,780 gzip bytes) and every runtime map chunk (largest: 2,449 gzip bytes)
  are unchanged and still pass.
- The app's used Phaser surface (rendering, loader, input, cameras, and the
  shapes/containers/tileSprites the two scenes instantiate) is unchanged; the
  build omits physics and unused feature families. Overworld and battle scenes
  still bundle and boot, the existing HEADLESS/jsdom scene tests pass, and
  the production Chromium slice journey passes.
- If later work needs Phaser physics, restore the default entry, remove the
  alias and the marker guard, and re-baseline the app-shell budget.
- Production browser boot is required verification for this decision; #88
  owns the permanent Playwright journey.
