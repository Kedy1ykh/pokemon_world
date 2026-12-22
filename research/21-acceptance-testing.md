# 21 — End-to-end acceptance for all-species obtainability, unique-slot integrity, and save integrity

**Ticket:** [End-to-end acceptance tests for all-species obtainability, Legendary uniqueness, and save integrity](https://github.com/Kedy1ykh/pokemon_world/issues/43) · **Status:** resolved 2026-12-22

This note records the decisions accepted in the ticket and the acceptance blueprint they imply. It is a decision artifact, not implementation: no game logic, test harness, CI job, fixture file, or browser script is written here. It fixes the proof layers, target counts, one-save scenario, unique-slot and save invariants, fixture and seed policy, browser matrix, and the CI/evidence contract.

Inputs: the map; [Habitat and acquisition design for all species](https://github.com/Kedy1ykh/pokemon_world/issues/19); [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17); [Full-Pokédex completion and Legendary optionality](https://github.com/Kedy1ykh/pokemon_world/issues/9); [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20); [Engine, architecture, and offline delivery](https://github.com/Kedy1ykh/pokemon_world/issues/23); [Pokémon and battle data model](https://github.com/Kedy1ykh/pokemon_world/issues/24); [Save, autosave, and new-game lifecycle](https://github.com/Kedy1ykh/pokemon_world/issues/25); [Quest and dialogue data schema and authoring tooling](https://github.com/Kedy1ykh/pokemon_world/issues/42); [Alternate forms: acquisition, battle behavior, and Pokédex treatment](https://github.com/Kedy1ykh/pokemon_world/issues/18); [Continent layout, route graph, and point-of-interest list](https://github.com/Kedy1ykh/pokemon_world/issues/28); [Controls, menus, accessibility, and presentation](https://github.com/Kedy1ykh/pokemon_world/issues/26); [Battle animation, catch sequence, and feedback](https://github.com/Kedy1ykh/pokemon_world/issues/29); [Evolution and level-up presentation](https://github.com/Kedy1ykh/pokemon_world/issues/44).

## 1. Decisions

- **The unique-slot ledger is a permanent historical ledger.** An acquired unique slot never returns to unacquired. If its owning instance evolves into another unique species, both slots keep the same survivor instance ID; the pre-evolution cannot be reacquired, and the target fills only when free. Load validation permits an acquired slot's owner to be a descendant species, with every unique species on that evolutionary path sharing the owner. This resolves the ambiguity for Cosmog → Cosmoem → Solgaleo/Lunala, Kubfu → Urshifu, Meltan → Melmetal, and the non-unique Type: Null → Silvally edge.
- **The one-save target is 1,025 species + all 99 admitted persistent-form flags.** The canonical completion save makes all four per-save form choices — Galarian Articuno, Galarian Zapdos, Galarian Moltres, and Urshifu Rapid Strike — so it ends with all 99 variant flags. The four base-form branches are proved by separate fixtures; the canonical save does not need, and cannot have, both forms of those four species. Completion remains 1,025 species.
- **Acceptance has three proof layers.** Blocking content invariants live in `pnpm validate`; exhaustive and property-based domain/save tests live in Vitest; and the real-browser journey runs through a test-only command bridge against the real app, IndexedDB, and service worker. UI smoke stays separate.
- **The browser proof is a command pilot, not a 1,025-encounter UI playthrough.** The bridge calls production commands and handlers, never bypasses the save service, and never writes IndexedDB directly. The only fixture-granted state is the labelled bootstrap loadout; it is non-shipping and must be proven absent from release artifacts.
- **The supported-browser gate is Chromium + Firefox.** One Chromium lane represents Chrome and Edge; Firefox is its own lane; WebKit is informational. “Offline” means the full offline download is complete, the network is then disabled, and the app boots and runs the acceptance program with no network access.
- **The canonical completion run starts from a validated bootstrap checkpoint.** The checkpoint is one starter, all field abilities, all 60 waypoints, and a legal test loadout. It contains no other species, no variant flag, no unique slot, no completed unique quest, and no per-save-limited item. A deterministic bootstrap run from a new game proves the checkpoint's access state is reachable.
- **Quota, unavailable-storage, and aborted-commit failures use a production storage-port fault injector.** Real IndexedDB still proves complete writes, reload/restart, corruption, recovery, migrations, and export/import. Acceptance does not depend on filling disk quota or private-mode quirks.
- **Acceptance randomness is an injectable deterministic PRNG.** The acceptance manifest names one seed per lane and derives scenario seeds deterministically. The save persists rolled values, never the seed. Production formulas still decide every outcome; no test directly sets caught flags, form flags, unique slots, quest results, levels during the completion phase, or HP.
- **The canonical completion run resolves all 94 Legendary/Mythical quests.** It obtains every species and form flag through production acquisition paths; the six species with both quest and evolution routes also get separate tests for the alternate route.
- **CI has a bounded PR smoke and a full nightly/pre-release acceptance program.** The PR gate runs content invariants, fast domain tests, build/size checks, and a production-build Chromium UI smoke. The completion and full browser matrices run nightly and at release, with hard timeouts and no automatic retries.
- **Fixtures are generated except for immutable migration fixtures.** Checked-in builders/specs create normal and edge-case saves. One immutable committed save fixture exists per save-schema version. The generated bootstrap and final completion saves are uploaded as artifacts, never committed.
- **The retained recovery depth is active + 3 recovery snapshots.** A successful save makes the previous active the newest recovery snapshot; the three most recent prior successful snapshots are retained. Failed and interrupted writes never consume history.

## 2. Target and vocabulary

The acceptance target is exactly the locked scope:

- **1,025 species** — 453 wild roots, 478 non-Legendary/Mythical evolutions, and 94 quest-routed Legendary/Mythical species (six of which also have evolution routes). All 94 unique species have 3–5-beat quests.
- **99 admitted persistent forms** — 58 regional + 41 persistent non-regional — recorded as optional variant flags. The 19 battle forms are temporary, carry no variant flag, and are exercised by battle tests rather than saved.
- **94 unique slots** — the species-level one-per-save ledger for the 71 Legendary and 23 Mythical species.
- **One save**, not all three slots: the canonical journey follows one save slot. Multiple-slot independence is a separate uniqueness and save test.

Terms used below:

- **Acceptance save** — the single save slot followed from the bootstrap checkpoint through full-Pokédex completion.
- **Bootstrap checkpoint** — the validated access state from which the completion run starts.
- **Completion run** — the deterministic headless and browser run that acquires the remaining species, all 99 flags, and all 94 unique slots on the acceptance save.
- **Acceptance pilot** — the test-only driver that executes the bootstrap and completion plans.
- **Acceptance bridge** — the non-shipping app-command surface used by the browser pilot.

The exact meaning of the unique-slot invariant and the save snapshot/recovery rule is in [GLOSSARY.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/GLOSSARY.md).

## 3. Proof layers and what each proves

| Layer | Runtime and tooling | Proves |
| --- | --- | --- |
| Content invariants | `pnpm validate` | The production content contains every species/form/unique/quest, every route is offline-only, and one simultaneous one-save plan exists. |
| Domain property and table tests | `pnpm test` (Vitest + fast-check, `fake-indexeddb`) | Domain operations preserve the unique-slot, completion, and save invariants; the full save-service failure/migration matrix is decidable without a browser. |
| Headless acceptance pilot | `pnpm acceptance:headless` | The bootstrap and completion plans can execute through the real headless app/domain/save code on one save, producing the full counts. |
| Browser acceptance pilot | `pnpm acceptance:browser` (Playwright Chromium and Firefox) | The same plans survive the real browser, real IndexedDB, real service worker/offline pack, browser reload/restart, and browser storage failures. |
| UI smoke | `pnpm e2e:smoke` (Chromium, production build) | The production build's core user path works without the acceptance bridge. |

No layer substitutes for another. In particular, content validation is necessary but does not prove that one save can compose all acquisitions, and the headless completion run does not prove browser persistence.

## 4. Acceptance pilot, bridge, and fast-forward boundary

The acceptance pilot is one scenario driver used in both hosts. The headless host and browser host load the same production content, use the same checked-in acceptance manifest, and consume the same validated acquisition plan. The browser host runs inside the real app shell with real IndexedDB and a real service worker.

The pilot may fast-forward:

- dialogue, animations, scene transitions, and other presentation;
- walk time and traversal between already discovered waypoints;
- optional side content, the main quest, the league, the Glasshouse, and routine trainer battles that are not acquisition gates;
- routine progression presentation, using the bootstrap test loadout for a legal high-level starter and ordinary supplies.

The pilot may not skip:

- any wild or unique battle on an acquisition route;
- a catch, evolution, quest beat/trial/handler, form change, or acquisition operation;
- any save write, save/load boundary, or world-state mutation required by the acquisition plan;
- the production validation of unique ownership, completion, inventory, or history.

The pilot calls production semantic commands through the application store. It must not set a caught bit, a variant flag, a unique slot, a quest result, a party level during the completion phase, or an instance's HP directly. The only fixture-granted values are the bootstrap test loadout, which contains no species beyond the starter and no limited item.

### The acceptance bridge

- Compiled only in the acceptance build; the release build must not contain the bridge or its enabling flag.
- Exposes the semantic commands the pilot needs, plus the deterministic-session seed and bootstrap loadout setup. It does not expose general state setters. The bootstrap loadout is the sole explicit state-preparation path: it may set the starter's level and ordinary stock, never caught/form/unique/quest state, and is unavailable during the completion phase.
- Uses the production handlers, content loader, battle engine, validation, and save service. It never writes IndexedDB directly.
- The normal fixture path goes through the save service or production import. Direct storage mutation is reserved for deliberately corrupted/interrupted save fixtures.
- The bridge includes pre-commit save barriers used to test browser interruption. A release-build scan or equivalent build assertion fails if the bridge is present in a shippable artifact.

The **production-build PR smoke** does not use the bridge. It drives the real UI and accepts non-deterministic starter rolls while asserting the invariant outcomes (six distinct eligible candidates, chosen starter caught at level 5, one catch, save/reload). The acceptance bridge is used by the nightly/pre-release completion and full save/uniqueness programs.

## 5. Content invariants blocking in `pnpm validate`

The following are already required by earlier decisions and must remain blocking in `pnpm validate`:

- **Roster and form coverage:** 1,025 species, 1,143 form records (1,025 default + 58 regional + 41 persistent non-regional + 19 battle), 99 persistent forms with variant flags, 94 unique species, 4 per-save form alternatives, 522 evolution outcomes, 487 wild entries, 833 appearances, and the six unique species with evolution routes.
- **Offline-only routes:** every species and every admitted persistent form has at least one offline route; no route requires trade, a second game, connectivity, an external clock, or an event; no ordinary species is gift- or quest-only; there are no version exclusives.
- **Unique data:** each of the 94 unique species has one species-level slot, one quest, and the appropriate evolution routes; evolution fills a target slot only when free; every form shares its species' instance.
- **Completion arithmetic:** only the 1,025 species count toward completion; variant flags do not; the completion flag's condition is exactly 1,025 caught species.
- **Excluded content:** the 11 excluded moves, excluded forms/items, post-Gen-IX content, and other locked exclusions are absent.

This ticket adds one blocking content invariant: **a single-save acquisition plan exists**. A deterministic planner, shared with the acceptance pilot, must build one plan from one starter that:

- covers the other 1,024 species and all 99 persistent-form flags;
- chooses all four per-save alternatives rather than both branches of any choice;
- resolves all 94 unique quests, including the six dual-route species;
- respects every per-save limit and reusable/consumable item rule, so no required acquisition spends the same limited resource twice;
- uses only routes, items, quests, zones, handlers, and forms admitted by the content;
- contains no target that requires one of the four base forms that is excluded by its alternative choice;
- orders acquisitions so no step requires a target whose unique slot is already filled, except the authored “resolve against owned instance” quest case.

If no such plan exists, `pnpm validate` fails and the acceptance run cannot start. The plan is deterministic for a `contentVersion`; the plan hash is recorded in the acceptance report. The planner is acceptance tooling, not a second rules engine: each step names a production command/handler path.

For the four per-save choices, the planner also proves that the complementary base branch is reachable in a separate save and that the two branches are mutually exclusive. Those base-branch cases are targeted branch fixtures, not additional all-99-flag plans; the canonical plan chooses all four declared alternatives.

The validator test suite must include negative content mutations that prove these checks fail when data is wrong: a missing species route, an external-only route, a duplicate unique target, a filled-slot evolution, a per-save alternative marked as both branches, a form without an offline route, a missing quest/acquisition record, a route that double-spends a limited resource, and a completion condition that counts form flags. These are validator fixtures, not alternate game content; production content remains the only content the acceptance pilot accepts.

## 6. All-species completion run

### 6.1 Bootstrap phase

Starting from an empty slot, the bootstrap runs a normal new game with the `bootstrap` acceptance seed and chooses one starter from the six offered. The manifest fixes which of the six is chosen so the checkpoint is reproducible. It then follows a deterministic access plan through production commands to obtain:

- the four field abilities — bike/dash, Climb, Swim/Dive, and Glide;
- all 60 waypoints, including the Seam entrance.

The bootstrap test loadout may set the chosen starter to level 100, give it a legal move set derived from its current form's learnset, and supply ample ordinary Poké Balls, medicine, and money. The starter's rolled ability and nature are retained. The loadout must not add any other species, any variant flag, any unique slot, any completed unique quest, or any per-save-limited item. It is identified in the report as test scaffolding, not as earned progression.

At the checkpoint the save must validate, and the evidence must assert:

- exactly one species is caught: the starter;
- all 99 variant flags are absent;
- all 94 unique slots are unacquired and have no owner;
- 0 of 94 unique quests are complete;
- all four field abilities and all 60 waypoints are present;
- onboarding is complete, no main, side, or Legendary/Mythical quest is complete, and no per-save-limited item is present.

The bootstrap save is uploaded as an artifact. The new-game, starter-pending, starter handoff, and basic save/reload behavior are also covered by the production-build UI smoke and by domain tests.

### 6.2 Completion phase

The completion run resumes the bootstrap save (not a new save) and executes the validated one-save plan. It must:

- register the other 1,024 species through production acquisition paths;
- obtain all 99 variant flags, selecting all four per-save alternatives;
- resolve all 94 unique quests to their authored acquisition;
- fill all 94 unique slots;
- complete all 94 unique quests, including the six whose authored acquisition may involve evolution;
- never rely on the Glasshouse or any other optional shortcut for a species or flag.

The plan determines the order. The acceptance assertions include:

- **Before the final species:** a fixture with 1,024 species + all 99 flags has no full-Pokédex completion flag.
- **At the 1,025th registration:** the completion flag is set in the same committed save write as that registration. No earlier species has set it; no later save is needed to set it.
- **Final state:** 1,025 caught species, 99 variant flags, 94 acquired unique slots, 94 completed unique quests, and all four field abilities/60 waypoints still present. The four excluded base forms are absent and are not a failure.
- **Atomicity of the final acquisition:** if the final species is a unique species, its slot fill and completion mark commit together with the dex registration.
- **Post-completion:** reload the final save, perform one additional production action (for example an overworld move or a repeatable encounter), save again, and confirm the save remains open and completion marks remain set.

### 6.3 Forced save/load boundaries

The completion run forces a save/load boundary at these points, in both hosts:

1. after the bootstrap checkpoint, including a full browser reload and a browser-context restart;
2. after each zone batch of ordinary acquisitions (14 zones + the Seam), rather than after every ordinary species;
3. after every unique quest acquisition and every unique-slot evolution (all 94 unique species);
4. immediately before and immediately after the 1,025th registration;
5. after the check of a failed unique encounter and after its retry, before the retry is allowed to fill the slot;
6. after any form-change route involving a per-save alternative or a persistent form;
7. after export and after import.

Unit and table tests additionally force a save/load boundary after every individual operation for the unique-slot and save-integrity matrices. The browser run uses these boundaries to prove persistence, not just in-memory correctness.

### 6.4 Browser and offline proof

The full browser acceptance journey runs on Chromium and Firefox. It starts from a clean app profile, completes the real full offline download, disables network access, and only then runs the bootstrap and completion phases. The run must boot the shell, resolve content, execute the plan, and finish with the network still disabled. The browser report records that no successful external network request occurred during the offline phases.

The full offline download is a real product action, not a test-only fixture. Browser install-prompt behavior is gated only where the browser implements the install flow. Both gating browsers must support the offline run; WebKit is informational.

The browser run uses the acceptance build and the bridge. A separate production-build Chromium smoke proves the shipping app path. The release gate also runs the shipping PWA/offline-delivery checks from [Engine, architecture, and offline delivery](https://github.com/Kedy1ykh/pokemon_world/issues/23).

## 7. Unique-slot acceptance

### 7.1 Invariant

Every save state, after every operation, load, recovery, migration, import, and test-generated rollback must satisfy:

- Each of the 94 unique species has exactly one ledger row.
- A unique species is either unacquired, with no owner and no current owned instance of that species, or acquired, with a non-null owner instance ID that resolves to an owned instance in the party or boxes.
- An acquired slot never returns to unacquired, including after evolution, reload, migration, export/import, recovery from a corrupt snapshot, or fast travel.
- A species has at most one current owned instance. A unique instance cannot be released.
- If an acquired slot's owner instance is no longer of the slot's species, the owner must have reached its current species through an evolution chain from the slot's species. Every unique species on that chain must also be acquired with the same owner instance ID. A single survivor instance may therefore own its whole unique evolution chain, but no other slot.
- An evolution into a unique species is permitted only when the target slot is unacquired. It advances and reuses the same instance, fills the target with that owner, and never creates a second instance. If the target slot is acquired, the evolution is refused with no state change.
- A save with an acquired slot whose owner is missing, a current unique instance whose slot is unacquired, a duplicate current unique instance, a slot owned by an out-of-lineage instance, an incomplete unique ancestor chain, or an acquired target with a second acquisition fails load validation and enters the recovery path.

This is the permanent historical ledger accepted for [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17) and [Save, autosave, and new-game lifecycle](https://github.com/Kedy1ykh/pokemon_world/issues/25). It replaces neither the one-per-save rule nor the “target slot must be free” rule; it makes the post-evolution meaning of the source slot explicit. Evolution advances the same stable instance ID, per [Evolution and level-up presentation](https://github.com/Kedy1ykh/pokemon_world/issues/44), so an instance can carry its acquired unique ancestry with it.

### 7.2 Test matrix

The following tests are table-driven across all 94 unique species where the operation applies. Each test forces a save/load boundary after its final state. Domain property tests also generate legal operation sequences over representative chains and assert the invariant after every step.

| ID | Scenario | Pass criteria |
| --- | --- | --- |
| U1 | Initial ledger | 94 rows, all unacquired, no owner, no unique instance, no unique quest complete. |
| U2 | Capture acquisition | Exactly one instance; slot acquired with its ID; second capture/encounter/quest cannot create a second instance. |
| U3 | Quest gift/choice acquisition | The authored quest acquisition fills the slot once; replaying the quest against the owned species resolves without a second capture or instance. |
| U4 | Evolution into a free unique target | The same instance survives; target slot fills; a unique-to-unique chain retains every ancestor slot on the same owner; no duplicate instance. |
| U5 | Evolution into a filled target | Refused no-op; source instance and its slots unchanged; target retains its original single owner; no extra instance. |
| U6 | Failed unique encounter: defeat, flee, or knockout | Slot remains unacquired; no pending instance, failure counter, cooldown, or RNG state is persisted; the quest remains at its confrontation stage; the site remains retryable. |
| U7 | Retry and acquisition after failure | The retry can acquire the same species once; fresh rolls occur; no second instance exists after acquisition. |
| U8 | Save/load after each unique operation | Owner IDs, acquired flags, instances, and quest stages survive exactly; an invalid state is refused and enters recovery. |
| U9 | Fast travel and re-entry | Fast travel from a discovered waypoint and re-entry to a unique site never spawn a duplicate, never clear an acquired slot, and never mark a quest complete; fast travel remains disabled inside instanced layers and never triggers an encounter. |
| U10 | Form changes | Persistent/battle form changes keep the same instance ID and unique-slot owner; persistent forms set the correct variant flag; battle forms are not persisted; no form change fills another unique slot. |
| U11 | Export/import | A round-trip preserves the 94-row ledger, owner IDs, instances, flags, and completion state; import as a new slot is independent; import never merges duplicates. |
| U12 | Corruption fallback | A recovered snapshot satisfies the invariant; recovery may legitimately roll back to a pre-acquisition state (no anti-save-scumming), but never produces a dangling owner, duplicate, or half-filled slot. |
| U13 | Multi-slot independence | The same unique species may be acquired once in each of the three slots; completion in one slot does not affect another. |
| U14 | Release refusal | A unique instance cannot be released or otherwise removed from the save. |
| U15 | Reload/rollback | Reloading or restoring an earlier snapshot may undo an acquisition as a whole; it cannot leave a slot filled without its instance or an instance without its slot. |
| U16 | Quest after evolution | A unique species acquired by evolution has its quest resolve against the owned instance; no second capture occurs; the quest completes without a dead end. |
| U17 | All 94 unique quests | The canonical completion run resolves every quest to its authored acquisition, including any authored evolution episode, and leaves all 94 slots filled. |
| U18 | Per-save form alternatives | Each of the four choices commits one branch; the other branch is unavailable; choosing a branch never creates a second instance. If the non-default branch is chosen, its flag is set; the base branch sets no flag; the base form is not required in the canonical all-99 save. |
| U19 | The three unique-to-unique chains | Cosmog → Cosmoem → Solgaleo/Lunala, Kubfu → Urshifu, and Meltan → Melmetal exercise the lineage rules, ancestor-slot retention, refusal on filled targets, and no reacquisition of an evolved pre-evolution. Type: Null → Silvally exercises non-unique source into a unique target. |
| U20 | Duplicate/import rejection | A save or import with a duplicate unique instance, dangling owner, or invalid lineage fails validation and does not become active. |
| U21 | No unique overworld spawn | Unique species never appear as ordinary wild entries or secondary spawns; only their quest confrontation (or authored evolution/gift) can fill the slot. |

The canonical completion run covers U17, the success paths of U2/U3/U4/U10/U11/U16, and the final 1,025th registration. The remaining operation/error paths are table/property/browser tests; no species is accepted through a sampled subset.

### 7.3 Fixtures and boundaries

Generated unique fixtures cover: fresh ledger; acquired by capture; acquired by quest gift; acquired by quest choice; acquired by evolution from a non-unique species; each unique-to-unique chain at every stage; acquisition by evolution into a filled target (refusal); one failed encounter; one retry; a form-changed instance; export/import; a pre-acquisition rollback; and a multi-slot collision. Each fixture builder produces a schema-valid save through the normal save/import path; corrupted variants are deliberately mutated only for recovery tests.

The full completion run forces a save/load after every unique quest acquisition and every unique evolution, as listed in §6.3. A test that only checks the final aggregate would not prove the boundary behavior, so each unique completion is a separate checkpoint.

## 8. Save-integrity acceptance

### 8.1 Snapshot and recovery rules

- A successful save writes one complete immutable snapshot with a schema version, content version, and checksum. The slot's active pointer becomes the new snapshot only as part of the same atomic commit.
- The retained window is **active + 3 recovery snapshots**. The previous active becomes the newest recovery snapshot on each successful save; any pre-migration copy also occupies a recovery slot. Failed, aborted, and quota-rejected writes never replace or consume history.
- Load validates checksum, schema, content compatibility, and save invariants. If the active snapshot fails, load falls back to the newest valid recovery snapshot and tells the player. If none is valid, the recovery screen preserves the bad data and offers raw export or a new game without deleting it.
- A failed write is reported as not saved. The last good snapshot remains active.
- Migrations are pure chained functions applied on load and on import. A pre-migration copy enters recovery history. A failed migration leaves the original untouched; a newer schema is refused with a clear message.

### 8.2 Test matrix

| ID | Scenario | Layer | Pass criteria |
| --- | --- | --- | --- |
| S1 | Successful write | fake-IDB + real browser | One complete snapshot, checksum, schema/content version, and active pointer exist; a reader sees the old or new complete state, never a partial one. |
| S2 | Abort before commit / interrupted write | fake-IDB + browser fault injection + browser close/reload barrier | Transaction rolls back; active pointer and recovery window are unchanged; no false saved confirmation; the next trigger retries successfully. |
| S3 | Quota / unavailable storage | Port-level fault injection in fake-IDB and browser | The write is reported as not saved; the last active snapshot and history remain; no partial snapshot becomes active; retry behavior is correct. |
| S4 | Retention window | fake-IDB + real browser | After successful saves, exactly active + the 3 newest prior successful snapshots are retained in newest-first order; older snapshots are pruned; failed/interrupted writes consume nothing; a pre-migration copy is included. |
| S5 | Active corruption | fake-IDB + real browser | Bad checksum, truncation, invalid schema, missing content ID, or invalid save invariant rejects the active; load falls to the newest valid recovery and tells the player; no silent mutation of the bad snapshot. |
| S6 | Multiple corrupt recovery snapshots / all corrupt | fake-IDB + real browser | Load walks newest-to-oldest through the recovery window; if none is valid, the recovery screen appears and the bad data is preserved. |
| S7 | Every schema migration | fake-IDB + real browser | Each immutable schema-version fixture migrates through the full chain to current; a successful migration leaves the pre-migration copy in the recovery window; failed migration leaves the original untouched; a newer schema is refused; imports migrate before admission. |
| S8 | Content-version changes | fake-IDB | Additions need no save migration; removed or renamed IDs fail validation unless an alias migration exists; the IndexedDB database version is independent of save-schema versions. |
| S9 | Export | fake-IDB + browser | The envelope contains format marker, schema version, content version, `exportedAt`, checksum, and snapshot; current snapshot and valid recovery snapshots export correctly. |
| S10 | Import validation | fake-IDB + browser + cross-browser | Valid import validates, migrates, and writes as a new slot; full slots require an explicit replacement choice; import never merges; device settings are absent; a corrupt/invalid import is rejected without touching existing slots. |
| S11 | Cross-browser import | Chromium and Firefox | A save exported in one gating browser imports and loads in the other with identical playable state and counts. |
| S12 | New-game/lifecycle edges | fake-IDB + browser acceptance (narrow UI checks) | Starter-pending saves persist the six rolled candidates; deleting/overwriting clears that slot's recovery history and offers export first; there is no in-play reset; slots are independent; import into a full set offers replacement. |
| S13 | Autosave triggers and debounce | fake-IDB + headless acceptance | Every listed autosave trigger writes; debounce collapses bursts; one write is in flight at a time; a hidden/closing best-effort write is attempted; whiteout is not a save point; manual save is limited to safe states; completion triggers an autosave. |
| S14 | No false saved / failure surfacing | Browser acceptance (narrow UI checks) | Failed writes never show a saved indicator; recovery is announced to the player; success is shown only after the commit resolves. |
| S15 | No transient/derived state in snapshots | fake-IDB + headless | Saves do not contain an RNG stream, starter regeneration seed, in-progress battle, pending unique instance, transient dialogue position, device settings, or derived weather/battle-form state. |
| S16 | Recovery / migration UI paths | Browser acceptance (narrow UI checks) | The recovery UI can export raw bad data and start a new game without deleting the bad slot; migration failure preserves the original and surfaces recovery. |

`fake-indexeddb` carries the exhaustive transaction, retention, migration, and injected-failure cases. Chromium and Firefox carry the real-database lifecycle: successful writes, full browser reload/restart, corruption injection, recovery fallback, migration fixtures, and export/import. Private mode and literal disk-quota filling are not acceptance mechanisms; the fault injector supplies the corresponding error paths deterministically.

### 8.3 Save-service fault seam

The production save service depends on a storage port. The acceptance build wraps that port with a fault-injecting decorator that can fail a write, abort a transaction, or hold it at a named pre-commit barrier. This is a test seam, not a second persistence implementation. The real IndexedDB implementation runs underneath it in the browser lane; `fake-indexeddb` runs underneath it in the fast lane. The fault injector and pre-commit barrier are non-shipping like the acceptance bridge and are checked by the release-build assertion.

## 9. Fixtures, seeds, and browser journeys

### 9.1 Seeded acceptance manifest

One checked-in acceptance manifest is the single source of scenario seeds and metadata:

- lane seeds: `bootstrap`, `completion`, `uniqueness`, and `save-integrity`;
- scenario identifiers and their deterministic derivation from the lane seed;
- the bootstrap plan and expected bootstrap counts;
- the canonical acquisition plan (or the content version and planner inputs from which it is generated);
- expected final counts and the browser matrix.

Concrete seed values are pinned literals in the manifest once the harness is implemented; changing a lane seed or its derived scenario is a reviewed manifest change, not an incidental test edit. The report records the seed and resulting key rolls. The save persists rolled values, not the seed. The headless and browser lanes use the same manifest and plan to allow direct comparison. The production-build UI smoke is outside this seeded program and asserts invariants on whatever valid roll occurs.

### 9.2 Fixtures

- **Generated saved-state fixtures:** fresh new-game starter-pending; starter chosen; bootstrap; each schema-valid unique state in §7.3; the 1,024-species + 99-flag completion boundary; form-alternative states; corruption variants; quota/unavailable failure states; and export envelopes. These are generated by checked-in builders and scenario specs.
- **Immutable migration fixtures:** one saved-state fixture per released save-schema version, generated when that version is current and committed as an opaque save blob. It is never edited or regenerated. Later versions add new fixtures; the full chain is tested.
- **No committed completion save:** the bootstrap and final completion saves are CI artifacts. The final save is not a golden fixture.
- **Production content only:** the acceptance pilot runs the full production roster and content. It does not accept a reduced test roster. Negative validator mutations are small in-memory fixtures for validator tests, not a substitute content set.
- **Content version pinning:** reports record the `contentVersion` and plan hash; a content change that changes the plan must update the manifest reviewably.

### 9.3 Browser journeys

1. **PR production smoke (Chromium):** from a clean profile, new game → starter handoff → one catch → save/reload. It uses the production build, no acceptance bridge, and accepts a random valid roll.
2. **Nightly/pre-release acceptance (Chromium and Firefox):** full offline download; offline bootstrap; offline completion to 1,025 species/99 flags/94 unique quests/all 94 slots; forced save/load boundaries; save-integrity matrix with real IndexedDB and fault injection; migration and import/export checks; cross-browser export/import.
3. **Browser restart:** at the bootstrap checkpoint, after a unique finish, and after completion, the persistent browser context is closed and reopened before continuing. The save must be discoverable and valid.
4. **Informational WebKit:** the same browser acceptance program may run against WebKit and report results, but it never gates. Safari remains best-effort per the engine decision.
5. **No network in offline acceptance:** once the full offline download is complete and the network is disabled, the browser program must boot and progress with no successful external request.
6. **Narrow real-UI checks (nightly):** the recovery screen, export/import file flows, and save-failure surfacing use the production UI in separate nightly browser checks. They are not part of the completion bridge and do not add UI traversal of the 1,025 acquisitions.

The full browser journey uses the acceptance build's bridge; the production smoke and the release PWA checks cover the shipping artifact.

## 10. Commands, CI jobs, and budgets

### 10.1 Commands

| Command | Purpose | Required content |
| --- | --- | --- |
| `pnpm validate` | Blocking content and simultaneous-plan invariants | All checks in §5, offline |
| `pnpm test` | Fast domain, unique-slot, save, migration, and fault-injection suites | Vitest + fast-check + `fake-indexeddb`, no browser |
| `pnpm acceptance:headless` | Bootstrap + completion on one save through headless app code | The seeded acceptance manifest and production content |
| `pnpm acceptance:browser` | Full browser acceptance program in the selected Playwright project | Acceptance build, real IndexedDB/service worker, full offline download |
| `pnpm e2e:smoke` | Production-build UI smoke | Chromium, production build, no acceptance bridge |

The browser acceptance command accepts a project selector (Chromium/Firefox; WebKit informational). The detailed command flags are implementation choices; the commands and gate membership are fixed here.

### 10.2 CI jobs

- **PR gate:** typecheck, `pnpm validate`, `pnpm test`, production build plus deterministic size checks, and `pnpm e2e:smoke` in Chromium. It does not run the full completion program or the full browser matrix.
- **Nightly acceptance:** `pnpm acceptance:headless`, then `pnpm acceptance:browser` for Chromium and then Firefox. The full save-integrity and uniqueness matrices run here. WebKit may run informationally.
- **Pre-release gate:** the full nightly program plus the existing release checks from [Engine, architecture, and offline delivery](https://github.com/Kedy1ykh/pokemon_world/issues/23).
- **Release gate:** all of the above; the WebKit lane remains informational.

### 10.3 Budgets and retry policy

- PR production smoke: at most **10 minutes**.
- Headless acceptance: at most **20 minutes**.
- Each gating browser acceptance lane: a **30-minute target**; a job exceeding its hard timeout fails.
- Acceptance lanes do not automatically retry. A failure, timeout, skipped required test, or missing report is a failure. Failures must be investigated or the acceptance manifest/plan changed through normal review; they are not hidden by retries.

## 11. Evidence and pass criteria

Each acceptance lane writes a machine-readable report containing:

- lane, run type, browser/engine and version, OS/runner, timestamp, run ID;
- `contentVersion`, save `schemaVersion`, manifest version, plan hash, lane seed, scenario seeds;
- bootstrap counts, total acquisition counts, and final counts;
- the 94-row unique ledger summary (acquired, owner, lineage state), 99 flag summary, 94 quest completion summary, and completion-flag result;
- the ordered 1,025th-registration boundary result;
- save snapshot IDs/checksums and save/load boundary results;
- autosave/save-failure/fault-injection results;
- offline/no-network assertion and browser reload/restart results;
- timings against the budgets;
- test IDs with pass/fail status.

The final exported save (and the bootstrap save) are uploaded on success. On failure, browser lanes also upload a Playwright trace/screenshot; every lane uploads relevant save/storage dumps and the last good/active snapshot. Whole-save textual diffs are not required; the evidence compares targeted fields, counts, owner maps, and checksums so failures are readable and bounded.

A run passes only when:

- every required test ID in §5–§8 passes and none is skipped;
- the one-save bootstrap and completion counts reach 1,025 species, 99 flags, 94 acquired unique slots, and 94 resolved unique quests;
- completion is absent before the 1,025th species and present atomically with it;
- all unique-slot invariant, recovery, migration, import/export, and offline assertions pass;
- the browser lanes run Chromium and Firefox successfully with the network disabled after the full offline download;
- the acceptance build is not a release artifact and the release artifact lacks the acceptance bridge and fault-injection build flag;
- the lane finishes within its budget with a complete report and artifacts.

## 12. Boundaries

- This ticket defines acceptance evidence; implementation of tests, fixtures, the acceptance build, and CI jobs remains out of scope for this map.
- The success path does not require a full UI playthrough of all 1,025 acquisitions. The production-build UI smoke and the explicit UI paths owned by [Controls, menus, accessibility, and presentation](https://github.com/Kedy1ykh/pokemon_world/issues/26) remain separate.
- Battle correctness, battle animations, catch-sequence presentation, and move/ability coverage are proved by [Battle ruleset and move/ability coverage](https://github.com/Kedy1ykh/pokemon_world/issues/15), [Battle animation, catch sequence, and feedback](https://github.com/Kedy1ykh/pokemon_world/issues/29), and their suites; this ticket proves that the acquisition and save paths compose across all species.
- The completion run's test loadout is legal scaffolding, not proof of a player's leveling, economy, or grind experience. The bootstrap access script and content validation prove route reachability; balance and progression presentation are separate.
- No anti-cheat, anti-save-scumming, save-editing protection, mid-battle save/resume, merging, cloud sync, or New Game+ requirement is introduced. Rollback snapshots and save-scumming remain permitted by [Save, autosave, and new-game lifecycle](https://github.com/Kedy1ykh/pokemon_world/issues/25).
- WebKit/Safari is informational, not a gate. Chrome and Edge share the Chromium lane.
- The full offline-media ceiling remains the separate release-stage fog item in the map; this ticket proves the offline completion, not the asset payload ceiling.
