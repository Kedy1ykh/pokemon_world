# Production slice smoke journey

`pnpm smoke:slice` at the repo root runs the production-build Chromium journey
against the real app, real IndexedDB saves and the generated content bundle.

```bash
pnpm build            # apps/web/dist + .generated/content
pnpm smoke:slice      # starts its own preview server, runs the journey, stops it
```

The Playwright config (`apps/web/playwright.config.ts`) owns the server: it
runs `vite preview` for `apps/web/dist` on `127.0.0.1:4173` and maps `/content/`
to `.generated/content` through the existing Vite content middleware. The
script does not rebuild the app; if `apps/web/dist` or `.generated/content` is
missing it fails instead of silently testing a stale bundle. Artifacts
(downloaded save exports, failure screenshots) land in
`.generated/smoke-results/`, which is ignored by git.

## Browser

The default is Playwright's bundled Chromium, the same binary the offline CI
gate installs in setup:

```bash
pnpm --filter @pokeworld/web exec playwright install --with-deps chromium
```

Playwright resolves that binary through its own `PLAYWRIGHT_BROWSERS_PATH`
setting, so the same environment used for the install must be present for the
smoke step. Nothing else is needed in CI.

On a machine where the bundled Chromium is not installed, the config falls
back to a system Chrome (`channel: 'chrome'`) when Playwright's bundled
executable is missing. To select a browser explicitly:

```bash
# system Chrome
PW_CHANNEL=chrome pnpm smoke:slice

# an explicit Chromium/Chrome binary
PW_EXECUTABLE_PATH=/usr/bin/google-chrome pnpm smoke:slice
```

`PW_CHANNEL` and `PW_EXECUTABLE_PATH` are ignored whenever the bundled Chromium
exists, so CI always runs bundled Chromium. The fallback only changes which
browser launches; no app code or save path changes.

## What the journey covers

The journey uses one save in slot 1 and never writes gameplay state directly.
It uses the real title/save/new-game UI, the six-starter roll (re-rolling a
pending save by delete + new game only when no candidate can evolve in time),
starter selection, the Archivist handoff, real keyboard movement on the
compiled maps, visible wild encounters, catch/level/evolution flows, save,
page reload and Continue, export, healing, shop, the Orris quest, the bike/dash
task, the journal and the message log. Battle messages are advanced with the
same Confirm key the game accepts, in a tight loop inside the page, to stay in
the ten-minute budget.

The exported saves are checked with the real content pipeline: the file is
parsed with `parseSaveExport`, the snapshot invariants are re-run with
`validateSaveSnapshot` against `loadSaveContentFacts` for the generated content,
and the journey asserts the expected flags, quest completion, rewards, field
ability and evolved starter.

Marlow's gym and Diancie are part of the M1 journey and are asserted once
#83/#84 content is present in the integrated tree.

## Reproducing locally

```bash
HOME=/path/to/writable/home \
XDG_CONFIG_HOME=/path/to/writable/home/.config \
XDG_CACHE_HOME=/path/to/writable/home/.cache \
PW_CHANNEL=chrome \
pnpm smoke:slice
```

The journey itself has a ten-minute test timeout. The test cleans up its
browser context and lets Playwright stop the preview server; no real profile or
IndexedDB data is reused between runs.
