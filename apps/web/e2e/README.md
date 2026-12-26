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
pending save by delete + new game only when none of the six offered starters
is suitable), starter selection, the Archivist handoff, real keyboard movement on the
compiled maps, visible wild encounters, catch/level/evolution flows, save,
page reload and Continue, export, healing, shop, the Orris quest, Marlow's gym,
the bike/dash task, Diancie's lead/trials/Heart-Cut confrontation, the journal
and the message log. Battle messages are advanced with the same Confirm key
the game accepts, in a tight loop inside the page, to stay in the ten-minute
budget.

The starter roll now draws from the full 312-species pool, so the journey
accepts a nondeterministic legal starter. From the six offered it picks a
suitable candidate whose default form has a level-up or friendship evolution
reachable in the slice within a small Audino-grind budget, whose starting
moves can hit a Normal Audino and need no bespoke damaging move that may still
lack a handler; among those it prefers one with a guaranteed starting
status-condition move. If none of the six is suitable it legally re-rolls the
pending save. It fights Audino in Starter Town until one is captured and the
starter evolves, then keeps fighting until the starter has enough EXP to reach
Lv 15 for Marlow's gym, healing at the Hearthmark field point before every
battle. Healing is deliberately free field/service healing rather than battle
items; battle-use Potions are covered separately by #97's tests.

The later steps assert persistence as they go:

- Orris: all three Millrace seed crates are recovered and returned; the saved
  money is ₽3400, the Miracle Seed is in the Bag and the quest is complete.
- Marlow's gym: all three trainers are beaten; the saved money is ₽4400 and the
  Hearthplain badge is present. The gym's prize message, the Orris request line
  and the millrace-crossing line are checked in the Message Log.
- The second shop visit spends ₽4200 on seven Great Balls, leaving ₽200.
- Bike/dash: crank-pin, mill delivery bike and the millrace test ride set the
  bike-dash flags and unlock the field ability.
- Diancie: the quarry-master lead, three crack-lines, dance-marks, the three
  ledges in bow/brace/bloom order and the three seams in the same order open
  the Heart-Cut. A pre-Diancie export is validated before the confrontation.
- Heart-Cut: the first engagement is retreated from with Run and the retreat
  line (no capture) is asserted. The next engagement uses any status-condition
  move the starter's moves guarantee (preferring a non-damaging one, and
  falling back to weakening and Great Balls when the starter has none),
  weakening and Great Balls. If the low catch rate exhausts the balls, the test
  reloads, fills the other two save slots with pending saves, imports the
  pre-Diancie export over slot 1, Continues and re-enters the Heart-Cut, up to
  six attempts.
- Final export: both quests complete, every required flag, the badge and the
  bike-dash field ability, money ₽200, the Miracle Seed, the evolved starter,
  Diancie in its unique slot as a level-10 instance with Dex seen+caught, and
  Done journal entries for both quests. The final Message Log must contain
  `Gotcha! Diancie was caught!`.

The exported saves are checked with the real content pipeline: the file is
parsed with `parseSaveExport`, the snapshot invariants are re-run with
`validateSaveSnapshot` against `loadSaveContentFacts` for the generated content,
and the journey asserts the expected flags, quest completion, rewards, field
ability and evolved starter.

## Timing and artifacts

The test takes the same legal actions a player would, so it waits for real
state rather than sleeping past a fixed animation:

- `saveNow` waits for the active IndexedDB snapshot to change before an export
  reads the slot, so an export cannot race a slow save write.
- Entering a new map waits for the overworld Menu button (which requires
  `world.transitioning` to be false) and lets the Phaser scene settle before
  walking; otherwise the first movement keys can be dropped and the first
  interaction after a transition silently misses.
- After an overworld dialogue, the helpers wait for the Menu action (the
  dialogue is fully closed and no blocker/busy state owns the world) and let
  the scene settle before moving to the next target. Without that, the first
  interaction after a dialogue can consume a leftover line instead of the
  intended ledge or object.
- Battle Confirm mashing yields when a message-less/readout beat has not
  advanced instead of treating the presentation as a decision point.

Downloaded exports are named `export-after-evolution.json`,
`export-after-orris.json`, `export-after-gym.json`,
`export-after-dance.json`, `export-before-diancie.json` and `export-final.json`
in `.generated/smoke-results/`; the collected Message Log lines are attached as
`journey-messages.json`. A failed run also leaves a screenshot and Playwright
error context in the same folder. A typical pass takes roughly two to three
minutes in the local Chrome fallback; the Playwright test timeout is ten
minutes.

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

For a focused stall investigation:

```bash
PW_SMOKE_DEBUG=1 \
PW_SMOKE_MASH_ITERS=300 \
PW_SMOKE_STALL_LIMIT=2 \
PW_CHANNEL=chrome pnpm smoke:slice
```

`PW_SMOKE_DEBUG=1` logs step timings, battle decisions and, when a battle
presentation stalls, the current beat and React hook/effect dependencies
(read-only inspection of the mounted `BattleSession`). `PW_SMOKE_MASH_ITERS`
and `PW_SMOKE_STALL_LIMIT` shorten only the debugging loop; the default values
are what CI runs.

The smoke files are not in the application `tsconfig`; Playwright transpiles
them. The app's own battle presentation tests cover the move-message to
readout-only beat sequence; the production Chromium journey is the browser
regression that reproduced the original silent-beat stall and also drives the
Confirm fallback.
