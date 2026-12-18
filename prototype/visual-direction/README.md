# PROTOTYPE — 2.5D visual direction (throwaway)

**Ticket:** [2.5D visual direction and battle presentation prototype](https://github.com/Kedy1ykh/pokemon_world/issues/13)
**Status:** throwaway blockout for a live decision. Not production art, not production code. Placeholder species, trainer, tiles, and zone name are deliberately invented.

## Question

What should PokéWorld look and feel like in colored 2.5D? Three directions, switchable in one file, share the same map and battle rules so the presentation is the only variable.

| Key | Direction | Question it tests |
| --- | --- | --- |
| A | **GBA-era clarity** | Can flat, high-contrast GBA-style pixels with no lighting carry the scene and stay readable? |
| B | **DS-era depth** | Does a two-screen split — world on top, status and menus below — add useful depth or crowd the play? |
| C | **HD-2D lighting** | Do cinematic light, long shadows and depth of field lift the diorama without hurting gameplay readability? |

Each direction renders the same overworld (three-quarter top-down, depth sorting, a raised cliff, trainer, encounter in tall grass) and the same battle (turn-based, HP/EXP bars, four-move menu, bag, catch flow, run).

## Run

```bash
./prototype/visual-direction/run.sh
```

Then open **http://127.0.0.1:8137/** (or append `?variant=A`, `?variant=B`, `?variant=C`).

The file is self-contained, so `index.html` can also be opened directly in a browser; the script just gives it a shareable URL. Change the port with `PORT=8138 ./prototype/visual-direction/run.sh`. Add `&debug=1` to the URL to expose `window.__protoGame` for a testing script.

## Controls

- **W A S D** — walk. Step into the tall grass twice to trigger an encounter.
- **← / →** — flip between A, B and C. The same world position and battle state carry across.
- **Start encounter** — jump straight into a fresh battle. **Reset** — restart the save state.
- In battle, click the menus: FIGHT → a move, BAG → POKé BALL or POTION, RUN. Catch is deliberately deterministic so the full catch flow is visible.
- "POKéMON" only acknowledges that the demo party has a single member.

## What is placeholder

Everything visual: trainer, the two invented species (SPROUTLE / CINDERPUP), tiles, buildings, zone name, move names. Battle rules are a thin demo stub (fixed damage rolls, full heal after battle, no levels or type chart) and are not a proposal for the ruleset ticket. The map is a test scene, not the continent.

## Verdict

Chosen on 2026-12-19: **A's battle UI with B depth and C lighting**, clarified as depth cues only (no lower screen).

- **Battle UI:** A (GBA-era clarity) — single-screen fixed battle layout, HP/EXP boxes, message + command panel.
- **World depth:** B's depth cues — taller props, drop shadows, layered platforms, larger sprites — on a single full-screen view.
- **Lighting and atmosphere:** C (HD-2D lighting) — dynamic point lights, long shadows, depth of field, particles.
- **Not part of this direction:** B's two-screen split. Overworld HUD/chrome details were not settled by this verdict.

The verdict is recorded on the ticket. This prototype stays on its throwaway branch.
