# ADR-0003: Mounted Phaser views resolve their scene after the game ready event

- Status: Accepted
- Date: 2026-12-25
- Issue: #94 (production boot fix found during the no-physics build verification)

## Context

Phaser 4's `Game` constructor waits for the DOM and its `TextureManager` loads
the default textures asynchronously. The `SceneManager` creates the configured
scenes only after the game emits its `ready` event. `game.scene.getScene(key)`
can therefore be empty immediately after `new Game`, which is exactly when
`OverworldView` and `BattleView` mounted their games.

In the jsdom HEADLESS scene tests the test waits for the scene before using
it, so the tests passed. In a real Chromium production preview, mounting the
overworld threw `TypeError: Cannot read properties of null (reading
'applyState')` and skipped keyboard binding. This is independent of the
no-physics Phaser entry; the same code path runs with the default entry.

## Decision

`onPhaserScene` in `packages/adapters/src/ui/phaser-scene.ts` attaches a caller
to a scene when it is available:

- if `getScene(sceneKey)` already returns the scene, attach immediately;
- otherwise wait for the game's `ready` event, then attach;
- the returned cleanup function cancels a pending attachment and removes the
  listener.

`OverworldView` and `BattleView` both use it instead of calling `getScene`
directly. The helper is structural over the game's `scene` and `events`
members, so the title/shell bundle still does not import Phaser. `#88`'s
production browser journey can now rely on the mounted views reaching their
scenes.

## Consequences

- The production overworld boot in headless Chrome reaches the Phaser scene:
  `window.Phaser` is 4.3.0, `Phaser.Physics` is absent, one canvas is mounted,
  and there are no page errors.
- `tests/phaser-scene-ready.test.ts` covers immediate attachment, waiting for
  `ready`, and cancelling before readiness.
- Any future Phaser view must use `onPhaserScene` (or wait for `ready`
  equivalently) rather than assuming `getScene` is synchronous after
  construction.
