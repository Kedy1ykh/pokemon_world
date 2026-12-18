# 05 — Browser engine and 2.5D rendering survey

- **Ticket:** [05-engine-survey](https://github.com/Kedy1ykh/pokemon_world/issues/6)
- **Type:** research · **Date:** 2026-12-18 · **Scope:** research only; no implementation.
- **Method:** official engine documentation and release/version records, npm registry metadata, direct measurement of published bundles, and measurement of public Pokémon datasets. The browser binary was unavailable in this session, so there are **no hands-on FPS or load benchmarks**; numbers labelled "proposed" below are acceptance budgets to validate in a prototype. Ratings are judgments from the cited documentation, not benchmarks.

## Recommendation (decision-ready)

**Primary stack:** **TypeScript (strict) + Phaser 4.3.x + Vite + Tiled**, delivering a **3/4 oblique top-down** world on a **WebGL2** baseline, with game rules in pure TypeScript, data-heavy menus (Pokédex, bag, quest log, battle HUD) in DOM/HTML, **IndexedDB** saves, and a **PWA service worker** for offline use.

**Fallback:** **Excalibur 1.x** with the same TypeScript domain, data, UI and test stack. It is TypeScript-first and batteries-included: first-party Tiled/LDtk plugins, isometric tilemaps with built-in depth sorting, 2D lighting, a serialization API and a Web Audio mixer. Switch if Phaser's display-list/tilemap model or 4.x API churn becomes a delivery problem, or if the project chooses true isometric/ECS-first authoring.

**Escape hatch (not the fallback):** **Godot 4.8 web export** only if editor-driven map/quest authoring and built-in 2D lighting outweigh the web runtime costs. Accepting it means: WebGL2-only Compatibility renderer ([Godot web export docs](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html)), no C# on web, roughly 40 MB WASM (~10 MB gzip) before assets ([measurement](https://dev.to/ziva/how-to-export-a-godot-game-to-the-web-and-share-a-playable-link-2g88)), the whole resource pack downloaded before launch ([AsyncPCK PR #114690](https://github.com/godotengine/godot/pull/114690)), and web audio limitations.

**Not recommended:** PixiJS as the primary engine, a custom Canvas/WebGL engine, Unity Web, RPG Maker MZ, GameMaker, or non-JavaScript WASM engines. Reasons in §7.

**One-sentence rationale:** Phaser is the only shortlisted option that ships Tiled tilemaps, 2.5D depth sorting, normal-mapped dynamic lighting, particles, audio, keyboard/gamepad input and a headless test mode out of the box at ~0.41 MB gzip; the project's real scale risk is content (1,025 species plus art and audio), so the stack should minimize bespoke engine work. Godot's web runtime overhead and asset front-loading are the wrong trade for an asset-heavy offline browser game.

---

## 1. Version and status snapshot (as of 2026-12-18)

| Option | Current stable | Released | License | Web renderer | Engine code size (minified; gzip) |
|---|---|---|---|---|---|
| **Phaser** | 4.3.0 "Arrakis" | 2026-12-10 | MIT | WebGL; `Phaser.AUTO` can fall back to Canvas since 4.3, but Canvas is deprecated and many features are WebGL-only | **411 KB** (1.56 MB raw) |
| **PixiJS** | 8.23.0 (2D); 3D 0.1.0 | 2026-11-11 | MIT | WebGL / WebGPU; WebGPU is still experimental per its docs; Canvas fallback experimental | **256 KB** (0.91 MB raw) |
| **Excalibur** | 1.0.1 | 2026-11-13 | BSD-2-Clause | WebGL by default; Canvas2D fallback (post-processing/custom renderers unavailable there) | **184 KB** (0.79 MB raw) |
| **Godot** | 4.8 | 2026-12-10 | MIT | **WebGL2 only**, via Compatibility renderer; no Forward+/Mobile, no WebGPU on web | ~**10.1 MB gzip** WASM baseline (39.5 MB raw, 4.7.2 measurement) + PCK content |
| **Custom Canvas/WebGL** | n/a | n/a | n/a | WebGL2 | whatever you ship |

Sources: Phaser [release list](https://phaser.io/download/phaser4) and [npm](https://www.npmjs.com/package/phaser); Phaser 4.0.0/4.2.1/4.3.0 dates and npm package metadata (4.3.0 published 2026-12-10; Phaser 3.90.0 is still published at 2025-05-23). PixiJS [home page](https://pixijs.com/) (2D v8.23.0, 3D v0.1.0) and [npm](https://www.npmjs.com/package/pixi.js). Excalibur [v1.0.0 release post](https://excaliburjs.com/blog/excalibur-1-0-0-released/), [npm](https://www.npmjs.com/package/excalibur). Godot [4.8 release](https://godotengine.org/article/godot-4-8-putting-all-the-pieces-together/), [release policy](https://docs.godotengine.org/en/stable/about/release_policy.html), [license](https://godotengine.org/license/). Godot WASM size: third-party measurement of Godot 4.7.2 single-threaded export ([dev.to](https://dev.to/ziva/how-to-export-a-godot-game-to-the-web-and-share-a-playable-link-2g88)); official docs note the WASM compresses to about a quarter with gzip ([docs](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html#serving-the-files)). Bundle sizes measured from `dist/phaser.min.js` (4.3.0), `dist/pixi.min.js` (8.23.0) and `build/esm/excalibur.min.js` (1.0.1) via unpkg on 2026-12-18; `gzip -c` default level. They are framework-only lower bounds, not app bundles.

**Cadence / maturity notes**

- Phaser 4 is new: 4.0.0 on 2026-04-10, 4.2.1 on 2026-07-09, 4.3.0 on 2026-12-10. Phaser 3 (3.90.0) is the older line; most existing tutorials and third-party plugins target 3.x. Phaser 4 removed things (e.g. the `Light2D` pipeline and BitmapMask) and changed defaults ([lighting docs](https://phaser.io/oss/docs/phaser/concepts/gameobjects/light), [display docs](https://phaser.io/oss/docs/phaser/concepts/display)). Official docs are now 4.x.
- Godot 4.8 is current stable (2026-12-10); 4.7 (June 2026) remains supported; 4.9 is estimated Q2/Q3 2027 and is development-only. Godot supports at least the current and previous minor branches, not LTS ([release policy](https://docs.godotengine.org/en/stable/about/release_policy.html)).
- PixiJS v8 has been stable since 2024 and is at 8.23.0; Excalibur reached 1.0 in November 2026.

---

## 2. Requirements this evaluation is against

From the [map](https://github.com/Kedy1ykh/pokemon_world/issues/1) and [ticket](https://github.com/Kedy1ykh/pokemon_world/issues/6):

- Single-player, desktop-first, **offline** browser game; no online dependency or server backend; local saves.
- All **1,025 species** through Generation IX plus regional forms; moves, abilities, items, learnsets, encounters. Every species must be findable offline.
- Colored **2.5D pixel art**; Skyrim-style open exploration; optional main quest, side quests and league; full Pokédex completion goal.
- Mainline-style single battles (18 types, full chart, stats, abilities, natures, status, four moves, items, catching, evolution, levelling); **no gimmicks and no doubles**.
- Bike-shed constraints: solo/small team, buildable scope, authored 2.5D content over procedural sprawl, no mandatory grind, no mandatory native app, no 3D camera.
- This ticket decides **engine and 2.5D rendering approach**. Art/audio sourcing is ticket 04; data sources/licensing is ticket 02; completion rules are another ticket.

---

## 3. Evaluation matrix

Ratings are qualitative and summarize the findings in §4. "Workable" means feasible but with material custom work or material product compromise.

| Criterion | Phaser 4 | PixiJS 8 | Excalibur 1 | Godot 4.8 web | Custom WebGL2 |
|---|---|---|---|---|---|
| Static/offline delivery & browser reach | **Strong** | **Strong** | **Strong** | Workable | Strong |
| 2.5D tilemaps & depth sorting | **Strong** | Workable | **Strong** | **Strong** | Weak |
| Lighting, weather, parallax | **Strong** | Weak (custom shaders) | Good (lighting cost) | **Strong** | Weak |
| Data scale & lazy loading | **Strong** | Good | Good | Workable (whole PCK) | Good |
| Map/quest authoring | **Strong** (Tiled) | Weak | **Strong** (Tiled/LDtk) | **Strong** (native editor) | Weak |
| Save/load | Good (custom IndexedDB) | Good (custom) | **Strong** (Serializer API) | Good (user:// → IndexedDB) | Good |
| Input & audio | **Strong** | Workable (separate libs) | **Strong** | Good (web audio limits) | Weak |
| Testability | **Strong** | Good | Good | Good | Weak |
| Solo/small-team maintainability | Good (4.x churn is the risk) | Workable (high glue) | Good (smaller ecosystem) | Good (editor leverage) | Weak |
| Startup/download footprint | **Good** (411 KB gz) | **Strong** (256 KB gz) | **Strong** (184 KB gz) | Weak (~10 MB gz + PCK) | Strong |
| Ecosystem/maturity risk | Good | **Strong** | Good | **Strong** | Weak |

---

## 4. Findings by criterion

### 4.1 Static/offline delivery, browser support, and "no server"

**All five options are static, backend-free deliverables.** "No server requirement" should mean *no application server or API*, not *no HTTP server at all*. Browsers do not reliably run modern ES-module/fetch-based games from `file://`: module scripts are delivered as JavaScript from a server, and the MDN modules guide has you start a local server to run examples ([MDN: JavaScript modules](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Modules)). Offline delivery therefore has three honest forms:

1. **Hosted + installed PWA:** static host serves the build; a service worker caches the shell and assets so later loads work offline. Service workers require a secure context — HTTPS, or localhost for development ([MDN: Service Worker API](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API)). This is the best default for a browser game.
2. **Downloadable static build + local server:** a zip of `dist/` plus a one-line static server, fully offline and independent of any cache. This is the safest guarantee for "no online dependency" and should be an output of the build.
3. **Double-click `index.html`:** not viable for this stack without wrapping in a desktop shell. Native desktop apps are out of scope for the map; note that if a double-clickable offline package ever becomes mandatory, a Tauri/Electron wrapper is the route, not a browser-engine choice.

**Phaser / PixiJS / Excalibur** produce ordinary static files (HTML/JS/CSS + assets). There are no special COOP/COEP headers, MIME requirements or WASM boot steps. The only hard runtime prerequisites are WebGL2 (for lighting/filters and the modern render path) and, for offline, a service worker. PixiJS also supports a Canvas2D fallback in v8.16+ (experimental) and Phaser can fall back from WebGL to Canvas since 4.3, but both fallbacks lose key features: Phaser's Canvas renderer is deprecated and unlit, and PixiJS's Canvas renderer is experimental ([PixiJS v8.16 notes](https://github.com/pixijs/pixijs.com/blob/1997de6738fdb481803a68e7d18d0b745d70d1e5/blog/2026-02-04-pixi-v8.16.0.mdx)). Treat **WebGL2 as required** and give a clear "browser not supported" screen otherwise.

**Godot web export** is static too, but has a heavier serving contract: WebAssembly + WebGL2 are required; the `.wasm` must be served as `application/wasm`; `.pck` as `application/octet-stream`; serving with gzip/Brotli is recommended; renaming exported files breaks the export ([Godot web export](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html)). Since Godot 4.3 the default export is single-threaded, avoiding the `SharedArrayBuffer` requirement and COOP/COEP headers; enabling threads requires those headers or the PWA service-worker workaround. Godot recommends Chromium or Firefox because Safari has WebGL2 issues. It also offers built-in PWA support with a service worker and an offline page, while noting the browser may evict cached data.

**Browser reach measured on 2026-12-18** ([caniuse](https://caniuse.com/)):

| Capability | Global support | Used by |
|---|---|---|
| WebGL 2.0 | 97.26% | all shortlisted web engines (Godot requires it) |
| WebAssembly | 97.35% | Godot only |
| IndexedDB | 97.34% (+0.19 partial) | saves, Godot's `user://` on web |
| Service Workers | 97.33% | offline/PWA |
| WebGPU | 86.74% (+3.25 partial) | optional only; PixiJS calls it experimental for production |

Sources: [WebGL 2](https://caniuse.com/webgl2), [WebGPU](https://caniuse.com/webgpu), [WebAssembly](https://caniuse.com/wasm), [IndexedDB](https://caniuse.com/indexeddb), [Service Workers](https://caniuse.com/serviceworkers).

**Target policy:** Chromium (Chrome/Edge) and Firefox are the supported browsers; Safari is best-effort (Godot explicitly warns about Safari WebGL2, and WebKit's PWA/storage behavior differs). Do not require WebGPU: 13% of browsers lack full WebGPU and PixiJS itself says WebGPU is still experimental for production. Desktop-first means keyboard + gamepad + mouse, 16:9, no touch-first work.

**Offline caveats (all web stacks):** browser storage is best-effort by default and can be evicted; `navigator.storage.persist()` requests persistent storage; private/incognito mode usually clears data on exit ([MDN: storage quotas and eviction](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)). A PWA install plus persistent storage reduces eviction risk but cannot guarantee it; saves should also be exportable. The map's "offline" requirement is therefore best satisfied by **PWA + downloadable local build + export/import saves**, not by relying on a single cache.

### 4.2 2.5D tilemap rendering

#### Recommended presentation: 3/4 oblique top-down, not true isometric

The ticket's own wording ("top-down with depth sorting, oblique/three-quarter tiles") points to the Pokémon-like **3/4 camera**: an orthogonal grid whose tile art shows tile fronts/height, with actors and tall props sorted by their feet. True 2:1 isometric is a different, more expensive production pipeline (diamond collision, multi-face art, sorting by x+y/elevation, occluded sides). It should only be chosen if the visual direction explicitly demands it.

**Layer stack for the primary stack**

1. **Parallax backdrop** (sky/clouds/distant silhouettes): `scrollFactor` < 1; optional indoors.
2. **Ground tilemap**: collision, terrain tags, fixed depth; large outdoor regions can use Phaser's GPU tilemap layer.
3. **Ground detail/decals**: non-colliding tiles or sprites (puddles, flowers, shadows).
4. **Y-sorted object layer**: player, NPCs, wild spawns, trees, signposts, doors, tall props. Depth = foot Y. Keep these directly on the display list, not nested in a Container.
5. **Overhead layer**: roofs, canopies, archways, awnings; fixed depth above actors, optionally faded when the actor walks behind. Tall buildings are split into a base sprite (y-sorted) and a roof/canopy piece (overhead).
6. **Lighting/weather overlay**: local lights + ambient colour; screen-space particles and tint for rain/snow/fog; optional post filter.
7. **UI**: DOM/HTML overlay above the canvas for data-heavy screens.

**Depth rules**

- Static tile layers have fixed depths; only actors and tall props need per-frame Y depth.
- In Phaser, the display list is flat; the depth sort is automatic and queued when a depth changes. Game Objects inside a Container or Layer are drawn as a unit by that parent, so mixing y-sorted world objects into containers defeats y-sorting ([Display List](https://phaser.io/oss/docs/phaser/concepts/gameobjects/display-list)). Assign `setDepth(y)` (or a bucketed equivalent) to world actors/props; use `layer.setDepth(...)` for terrain and overhead layers.
- Split tall props into base/top so the player can pass behind them; avoid giant single sprites whose Y origin cannot express depth.
- Sort only what moves. Static props can get a fixed depth at map load; dynamic actors update depth when moving. For large regions, stream/chunk objects by camera bounds to bound the display list ([PixiJS similarly warns that nothing is culled unless enabled](https://github.com/pixijs/pixijs/blob/dev/skills/pixijs/references/performance.md)).
- For overlapping tile images (tiles taller than the grid), Phaser's `layer.setRenderOrder(...)` controls draw order independently of Tiled's saved order ([Tilemaps](https://phaser.io/oss/docs/phaser/concepts/tilemaps)).

#### Engine-by-engine 2.5D findings

**Phaser 4 — strongest fit.** First-party Tiled JSON/CSV import, including object layers (`map.objects`), custom tile properties, animated tiles and collision metadata ([Tilemaps](https://phaser.io/oss/docs/phaser/concepts/tilemaps)). Two layer classes: `TilemapLayer` (WebGL and Canvas, all orientations, culls to the camera, dynamic edits visible immediately) and `TilemapGPULayer` (one shader quad; orthogonal only; one tileset; up to 4096×4096 tiles; cost independent of tile count; requires rebuilding layer data after tile edits). Tiled export caveats: embed tilesets, use CSV or uncompressed Base64, and note compressed layers are skipped; infinite maps are supported and grouped layers load as `Group/Layer`. Tiled's render order, flips, rotations and tints are preserved. Animated tiles require WebGL. Isometric/honeycomb/staggered orientations are supported by `TilemapLayer` (shape queries on isometric since 4.3), while the GPU layer is orthogonal-only — which reinforces choosing 3/4 orthogonal.

Lighting is built in: `this.lights.enable()`, `setLighting(true)` on lit objects and on `TilemapLayer`, optional normal maps loaded alongside textures, ambient colour, point and cone lights (cone lights added in 4.2), and self-shadowing added in 4.3 ([Light](https://phaser.io/oss/docs/phaser/concepts/gameobjects/light)). Constraints: lights work **only in WebGL**; Canvas draws unlit; lights cannot be added to Containers (place them in world coordinates); `maxLights` defaults to **10 per camera**; every light costs time on every lit pixel; lit objects batch together only while sharing a texture (put lit art in one atlas with one normal map). Phaser 4's renderer was rebuilt (WebGL2 support, indexed drawing, automatic WebGL context restoration) ([renderer post](https://phaser.io/news/2026/04/phaser-4-renderer-faster-cleaner-and-built-for-modern-games)).

Weather/particles: Phaser 4 has a `ParticleEmitter` Game Object — one emitter per effect, on the display list, depth-sortable ([Particles](https://phaser.io/oss/docs/phaser/concepts/gameobjects/particles)). Weather is best done as a screen-space overlay emitter plus tint/filter and ambient light change, not as per-drop world physics.

Parallax: tile layers/sprites expose `scrollFactor`; TileSprite handles repeating backdrops; camera follow/lerp handles the world. Pixel-art config: `pixelArt: true` sets nearest filtering and `roundPixels`; `smoothPixelArt` keeps large pixels crisp while smoothing scaled/rotated edges; `roundPixels` default changed to `false` in v4 ([Phaser 4.3 config reference](https://github.com/phaserjs/phaser/blob/master/skills/game-setup-and-config/SKILL.md)).

**Godot 4.8 — strong native 2.5D tooling; web runtime cost.** `TileMapLayer` nodes with `TileSet` editing, per-tile properties, collision, navigation and Y-sort origin; the old multi-layer `TileMap` was split into individual nodes in 4.3 ([using TileMaps](https://docs.godotengine.org/en/stable/tutorials/2d/using_tilemaps.html), [4.3 migration](https://docs.godotengine.org/en/stable/tutorials/migrating/upgrading_to_godot_4.3.html)). Y-sorting is enabled on the `CanvasItem` (`y_sort_enabled`); nodes sort relative to each other only at the same `z_index`; `TileMapLayer.y_sort_origin` shifts each tile's sort origin; Y-sorted layers draw tiles grouped by Y and do not use quadrant culling in the same way ([CanvasItem](https://docs.godotengine.org/en/stable/classes/class_canvasitem.html), [using TileMaps](https://docs.godotengine.org/en/stable/tutorials/2d/using_tilemaps.html)).

2D lighting is first-class: `PointLight2D`, `DirectionalLight2D`, `LightOccluder2D` (which can be part of a TileMapLayer), normal/specular maps, colour and shadow filters; the docs note PCF13 is expensive, lighting is computed at viewport pixel resolution, and background colour is unlit ([2D lights and shadows](https://docs.godotengine.org/en/stable/tutorials/2d/2d_lights_and_shadows.html)). The official 2D lights/shadows demo is marked **Renderer: Compatibility**, and the demo README says this ensures visuals identical to a web export ([demo README](https://gitlab.com/godotengine/godot-demo-projects/-/blob/31d1c0c1122717b3ad74aeb94255bc38def52747/2d/lights_and_shadows/README.md)). Godot 4.8's web export is WebGL2/Compatibility only; Forward+/Mobile and WebGPU are unavailable on web ([web export](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html), [renderers](https://docs.godotengine.org/en/stable/tutorials/rendering/renderers.html)).

Parallax: `Parallax2D` supports `scroll_scale`, repeat, autoscroll, limits and manual scrolling ([Parallax2D](https://docs.godotengine.org/en/stable/classes/class_parallax2d.html)). Particles: `GPUParticles2D` exists, but Compatibility does not support particle trails or `emit_particle` ([GPUParticles2D](https://docs.godotengine.org/en/stable/classes/class_gpuparticles2d.html), [renderers](https://docs.godotengine.org/en/stable/tutorials/rendering/renderers.html)); plan weather on `CPUParticles2D` or verify each effect in the web export.

Godot's map authoring is excellent (TileSet terrain/autotile, tile collision/occlusion, scenes, editor). However, importing Tiled `.tmx/.tmj` maps is **not built in**; it requires a community add-on such as YATI (MIT, Asset Library) ([YATI](https://godotengine.org/asset-library/asset/1772)). That matters if the team wants to author in Tiled and/or keep maps as portable JSON.

**Excalibur 1 — strong and underrated for 2.5D.** First-class `IsometricMap`/`IsometricTile` with `IsometricEntityComponent` + `IsometricEntitySystem` for elevation-aware draw order, colliders, and a Tiled plugin; docs call isometric tilemaps "2.5D" and recommend the Tiled plugin for multi-layer maps ([Isometric TileMaps](https://excaliburjs.com/docs/isometric)). It also has Tiled, LDtk, SpriteFusion and Aseprite plugins ([Why Excalibur](https://excaliburjs.com/docs/why-excalibur)). Lighting is built in: ambient, point and cone lights plus occluders ([v1.0 post](https://excaliburjs.com/blog/excalibur-1-0-0-released/)). Important caveat: the lighting overlay is rasterized with the 2D Canvas API and re-uploaded to the GPU every frame, which the release post flags as a performance cost — budget for it and prefer smaller radii/culling ([v1.0 post](https://excaliburjs.com/blog/excalibur-1-0-0-released/)). Rendering defaults to WebGL, with a Canvas2D fallback; the engine can automatically fall back when performance is poor (default: ≤20 fps for 100+ frames), and post-processing/custom renderers do not work in Canvas2D ([Graphics Context](https://excaliburjs.com/docs/graphics-context/)). Particles are built in ([Particles](https://excaliburjs.com/docs/particles/)); parallax and pixel snapping are documented features.

**PixiJS 8 — powerful renderer, not a 2.5D engine.** Core PixiJS is a rendering/creation engine with a ticker, scene graph, events and assets; depth sorting across parents is available via `RenderLayer`, but the docs spell out the pitfalls: sorting is off by default, the layer sorts only when its render group rebuilds, assigning `zIndex` triggers a rebuild while moving x/y does not, and a custom sort function goes stale for moving objects; the documented y-sort pattern sets `zIndex = y` and re-runs it every frame ([layers reference](https://github.com/pixijs/pixijs/blob/dev/skills/pixijs/references/scene-core-concepts/layers.md)). Tilemaps are a separate userland package, `@pixi/tilemap`, described as a low-level rectangular tilemap with no advertised Tiled map loader; you parse Tiled JSON yourself or use a third-party parser ([README](https://github.com/pixijs-userland/tilemap)). There is **no built-in lighting system** in core; 2.5D normal-mapped lighting would be a custom shader/render-pipe project. The old `@pixi/lights` package is for PixiJS v6/v7 (latest 4.1.0, July 2023) ([npm](https://www.npmjs.com/package/@pixi/lights)). The widely used `@pixi/particle-emitter` 5.0.10 declares peer support only up to PixiJS v7 (`@pixi/core <8`) ([npm](https://www.npmjs.com/package/@pixi/particle-emitter)); v8 users rely on `ParticleContainer` plus custom/third-party emitters. Nothing is culled by default; enabling `CullerPlugin` is an explicit step. Pixi is viable if the project wants a bespoke renderer, but for a solo/small team it converts solved engine problems into custom work.

**Custom Canvas/WebGL.** Canvas2D cannot practically deliver normal-mapped lighting, additive glow, many blend modes or large particle counts at 60 fps for an open world; it is not a candidate. A custom WebGL2 renderer could deliver exactly the desired look and the smallest runtime, but the engine work (batched sprite/tilemap renderer, atlasing, culling, depth sort, lighting, animation, input, audio, asset loading, UI, save) comes before any Pokémon content. For a solo/small team this is the highest-risk option; if bespoke rendering is truly required, use PixiJS as the renderer and keep the game layer custom rather than writing the renderer from zero.

#### 2.5D technique summary

| Technique | Recommendation | Phaser 4 | Godot 4.8 (web) | Excalibur 1 | PixiJS 8 |
|---|---|---|---|---|---|
| 3/4 oblique tiles + Y-sort | **Primary look** | Built-in layers + display-list depth | `TileMapLayer` + `y_sort_enabled` | Tilemaps + z-index | Manual layer/zIndex sort |
| True isometric | Only if art direction demands | `TilemapLayer` isometric (GPU layer is orthogonal-only) | Isometric TileSet; verify web | First-class isometric + Tiled plugin | Custom |
| Depth sorting | Y-sort actors/props; fixed terrain layers | Automatic display-list sort; containers flatten | CanvasItem Y-sort; same z-index only | zIndex / IsometricEntitySystem | `RenderLayer`/`zIndex` manual |
| Dynamic lighting | Ambient + ≤8–10 local lights; normal maps; no real-time shadow maps | Built-in, WebGL-only; maxLights 10 | Built-in 2D lights/shadows; Compatibility demo | Built-in; Canvas overlay cost | Custom shaders |
| Weather | Screen-space particles + overlay + ambient tint | Built-in `ParticleEmitter` | `CPUParticles2D` (web-safe); GPU limits | Built-in particles | Custom/third-party |
| Parallax | 2–3 backdrop layers, `scrollFactor`/scroll scale | `setScrollFactor`, TileSprite | `Parallax2D` | Parallax component | Container scroll math |
| Pixel art | Fixed internal res, nearest filter, integer scale | `pixelArt: true`, `smoothPixelArt` option | nearest filter + viewport scaling | `snapToPixel`, pixel-art docs | nearest filter |

---

### 4.3 Data scale and loading

**Measured counts and payloads (2026-12-18).** PokeAPI counts from its list endpoints: 1,025 species, 1,351 Pokémon forms, 938 moves, 375 abilities, 2,223 items, 540 evolution chains, 1,104 locations ([PokeAPI](https://pokeapi.co/api/v2/pokemon-species?limit=1) and sibling endpoints). These are the raw counts; the game's scoped roster (1,025 + regional forms, no gimmick forms) will be a curated subset. Pokémon Showdown's public data files give a realistic size order for compiled data ([Showdown data](https://play.pokemonshowdown.com/data/)):

| Dataset | Raw JSON | gzip | Entries |
|---|---|---|---|
| Showdown `pokedex.json` | 524 KB | 85 KB | 1,519 |
| Showdown `moves.json` | 261 KB | 32 KB | 954 |
| Showdown `learnsets.json` | 3.19 MB | 402 KB | 1,290 |
| Showdown `abilities.json` / `items.json` | not fetched (404 at guessed paths) | — | — |
| **Measured core total (3 files)** | **~3.98 MB** | **~0.52 MB** | |

That is the whole "data scale" problem in one line: **all species, forms, moves and learnsets are on the order of a few MB raw and well under 1 MB gzip after compilation.** The 1,025-species roster is not what will make the game heavy; art and audio are. (Exact source-of-truth, licensing and field coverage are ticket 02's job; this survey only uses order-of-magnitude sizes.)

PokeAPI's per-record representation is verbose and should not be shipped or fetched at runtime: a single `pokemon/25` (Pikachu) response is **351 KB raw / 9.6 KB gzip**, `pokemon-species/25` is 99 KB / 16 KB, `move/85` is 77 KB / 7 KB, `ability/9` is 42 KB / 3.4 KB, `item/1` is 46 KB / 3 KB ([PokeAPI](https://pokeapi.co/api/v2/pokemon/25)). Compile a trimmed dataset at build time instead, and validate it against source counts and referential integrity.

**Loading implications**

- **Bundle the compact dataset** as static JSON (split by domain), not as one monolithic file. Core boot data: species/forms, natures/types, moves/abilities/items, encounter tables for the starting area, quest data. Learnset data is the largest slice and can be lazy-loaded per species/battle or by generation; a Pokédex page only needs base data + sprites.
- **Phaser** loads JSON via the Loader and can load per-scene/per-area asset packs; **PixiJS** has `Assets` with manifests and bundles (`Assets.loadBundle`, lazy `load`/unload); **Excalibur** has a resource loader; **Godot** parses JSON or loads Resources from the PCK. The first three can stream assets and data on demand; Godot's default web export downloads the entire PCK before launch (see §4.8/§4.1).
- **Cache-friendly delivery:** gzip/Brotli on the static host; immutable hashed asset filenames; service-worker precache for shell + core data and runtime caching for area/biome assets. A "download all content" option can fill the cache for fully offline play.
- **Validate in CI:** exact species/form count, every learnset move exists, every encounter species/area exists, every evolution chain terminates, every item/move referenced by quests exists. This is independent of engine and catches the real data risks early.

---

### 4.4 Map and quest authoring

**Maps.** The best authoring economics are **Tiled + a schema-validated JSON build step**. Tiled is a mature map editor ([mapeditor.org](https://www.mapeditor.org/)) and Phaser imports its JSON directly ([Tilemaps](https://phaser.io/oss/docs/phaser/concepts/tilemaps)). Recommended conventions for Phaser:

- One Tiled map per region/chunk (not one map for the continent); embed tilesets in the map JSON; export layers as CSV or uncompressed Base64; keep infinite maps only where needed.
- Ground/detail/overhead as separate tile layers; collision and terrain tags as tile properties; NPCs, triggers, warp points, encounters, quest markers and props as object layers (Phaser exposes `map.objects` and per-tile custom properties).
- Use Tiled's object layers for gameplay data, but **compile** them into typed game data in a build script; do not read Tiled JSON ad hoc throughout game code.
- Phaser caveats to encode in the pipeline: external tilesets are not loaded; compressed layers are skipped; grouped layers arrive named `Group/Layer`; animated tiles need WebGL.

**Godot** has the strongest native map editor (`TileSet` terrain/autotile, collision, occlusion, `TileMapLayer`); if the team is comfortable in the Godot editor, authoring velocity is high. But Tiled import requires the YATI add-on, and the whole map/scene becomes Godot resources rather than portable JSON. The map's [Not yet specified](https://github.com/Kedy1ykh/pokemon_world/issues/1) "world/quest authoring format" should favour a portable, testable data format; Godot's editor is a strong reason to pick Godot only if the team wants editor-first authoring.

**Excalibur** supports Tiled and LDtk (plus SpriteFusion/Aseprite tooling) and is a strong alternative if Tiled/LDtk authoring is central ([Why Excalibur](https://excaliburjs.com/docs/why-excalibur)). **PixiJS** has no map-authoring integration; Tiled JSON parsing is custom.

**Quests.** None of the engines ships a quest system worth adopting for this game (Godot's is scene/script-centric; Phaser/PixiJS/Excalibur have no built-in quest model). Author quests as **data** with a typed schema (e.g. Zod/TypeBox) and a small interpreter:

- Steps/beats: trigger (talk/interact/enter area/defeat/catch/item), conditions (flags, dex count, party state, time/weather), actions (dialogue, give item, start battle, spawn wild encounter, set flag, start/complete quest), rewards.
- Content validator runs in CI; a small in-repo editor/generator can come later. Keeping quests out of engine scene files preserves testability and makes a future renderer switch cheap. Legendary/Mythical quest content is a separate ticket, but the schema should support unique-per-save flags (per the map's charter) without the engine deciding the rules.
- A 1,025-species game needs hundreds of small quests/encounters; data-driven content + validators is the only solo/small-team-viable path. Engine-side editors help with maps, not with this scale of data.

---

### 4.5 Save/load

**Recommendation: IndexedDB (via `idb`) for saves, with a versioned schema and export/import, not `localStorage`.** `localStorage` is string-only, synchronous and capped at **5 MiB per origin** (10 MiB total local+session) ([MDN: storage quotas](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)); it is not appropriate for structured saves. IndexedDB is designed for large structured data and indexed queries ([MDN: IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API)), and quotas are generous: Chromium allows up to 60% of disk per origin; Firefox uses the smaller of 10% of disk or 10 GiB best-effort; Safari gives browser apps around 60% of disk (15% in embedded webviews) ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)). A full save (party/boxes/items, dex flags for 1,025 species + forms, quest/world flags, RNG state) is expected to be well under a few MB; IndexedDB is the right store.

**Data model / process**

- Version every save (`schemaVersion`), write migrations as pure functions, and test every migration. Keep saves in IndexedDB and optionally expose a compressed export/import JSON (download/upload) so users can back up or move machines; note that browser storage is origin-scoped, so changing host/domain loses saves.
- Atomic writes: write to a temp record/key, then swap the active pointer; keep 3 rotating autosaves plus manual slots. Save on area transition, pause, `visibilitychange`/tab hide, and before battle resolution; do not rely on background timers (browsers pause/throttle background tabs; Phaser pauses the loop and emits `PAUSE`/`RESUME` when hidden ([Phaser config reference](https://github.com/phaserjs/phaser/blob/master/skills/game-setup-and-config/SKILL.md))).
- Request persistent storage (`navigator.storage.persist()`), handle private mode and quota failure, and show a clear "storage unavailable" state. Handle corrupt saves by falling back to the last good snapshot.
- Save the RNG state used by the battle/encounter engine (the sea of deterministic tests depends on it). Phaser's `seed` config only seeds `Phaser.Math.RND`; keep the gameplay PRNG in the domain layer and serialize its state ([Phaser config reference](https://github.com/phaserjs/phaser/blob/master/skills/game-setup-and-config/SKILL.md)).

**Engine differences:** Phaser/PixiJS/Excalibur have no first-class save system; this is custom work in all three (Excalibur's Serializer API can serialize tagged actors/components and is genuinely useful, but a Pokémon save is better modelled as domain data than as scene actor snapshots). Godot writes `user://` files with `FileAccess`/`JSON` ([Saving games](https://docs.godotengine.org/en/stable/tutorials/io/saving_games.html)); on web, `user://` is stored in IndexedDB, with the same persistence/eviction caveats ([web export](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html)). Godot still needs export/import and versioned migrations for a good player experience.

---

### 4.6 Input and audio

**Input.** Phaser has one input system for mouse, touch, keyboard and gamepads; it exposes pointer events, per-object hit areas, drag/drop, keyboard and gamepad ([Input](https://phaser.io/oss/docs/phaser/concepts/input)). That is enough out of the box for desktop controls (WASD/arrows, interact/confirm/cancel, menu keys, optional gamepad with remapping). Excalibur also ships input and gamepads; Godot has an action map and gamepads (web caveats: the Gamepad API requires a secure context, a button press before detection, and mapping can vary by browser/OS — [Godot web export](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html)); PixiJS documents pointer/mouse/touch/wheel events only ([events reference](https://github.com/pixijs/pixijs/blob/dev/skills/pixijs/references/events.md)), so keyboard/gamepad are your own DOM listeners. Design inputs as **actions** in the domain layer so tests can inject actions rather than raw key events.

**Audio.** Phaser's Sound Manager is the most complete out-of-the-box: Web Audio by default with HTML5 Audio fallback, spatial audio/pan, audio sprites, loops/markers, volume/rate control, and automatic unlock on the first user gesture ([Audio](https://phaser.io/oss/docs/phaser/concepts/audio)). Browser autoplay policy means nothing plays until a click/keypress; show a title "press any key" prompt and hook the `UNLOCKED` event. Phaser decodes each Web Audio file as it loads, which can take a while for long music ([Audio](https://phaser.io/oss/docs/phaser/concepts/audio)) — keep music tracks lazy and consider HTML5 Audio for long loops; use Web Audio for SFX and audio sprites. Provide multiple formats (e.g. OGG/MP3/M4A) and let the engine pick the first playable.

Excalibur rebuilt its sound manager as a Web Audio mixer with channels, gain and spatial audio ([v1.0 post](https://excaliburjs.com/blog/excalibur-1-0-0-released/)). PixiJS has no audio loader; use `@pixi/sound` (v6.2.0, peer `pixi.js ^8.0.0`) or another library ([assets reference](https://github.com/pixijs/pixijs/blob/dev/skills/pixijs/references/assets.md), [@pixi/sound](https://www.npmjs.com/package/@pixi/sound)).

**Godot's web audio is the weakest of the shortlist:** since 4.3 web exports use the Web Audio API with Sample playback; AudioEffects, reverb/doppler, procedural audio and some positional-audio cases are not supported, and switching to Stream increases latency (especially single-threaded) ([web export docs](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html#audio-playback)). A Pokémon-style game mostly needs music loops + short SFX (fine in Sample mode), but any richer mixing plan should be tested early if Godot is chosen.

---

### 4.7 Testability and maintainability

**Recommended shape:** keep game rules engine-agnostic. Concretely:

- `domain/`: species/forms, moves, abilities, type chart, stats/damage/status, catch, evolution, encounters, quests, save schema, seeded RNG. Pure TypeScript, no Phaser imports.
- `data/`: generated JSON + schemas + validators; a build script from the ticket-02 source of truth.
- `world/`: Phaser scenes/tilemaps/sprites/lighting/audio/input adapters; the only layer that imports Phaser.
- `ui/`: DOM overlay (Pokédex, bag, quest log, battle HUD) with its own components; Phaser exposes DOM Element Game Objects, and you can also simply overlay an HTML layer above the canvas ([DOM Element](https://phaser.io/oss/docs/phaser/concepts/gameobjects/dom-element)). This gives accessible, easy-to-test, data-dense menus and avoids drawing thousands of text rows in canvas.
- `platform/`: saves (IndexedDB), asset loading, PWA registration, export/import, settings.

**Tooling (current versions on 2026-12-18):** Vite 8.4.4, Vitest 5.1.2 (Vite-based; Node ≥22.12), Playwright 1.66.1, `vite-plugin-pwa` 2.0.0, `idb` 8.0.4, Zod 4.6.7, fast-check 5.0.1 ([npm](https://www.npmjs.com/), [Vitest](https://vitest.dev/guide/), [Playwright](https://playwright.dev/docs/intro)). Phaser ships its own TypeScript definitions and Vite/TS project templates ([npm](https://www.npmjs.com/package/phaser/v/4.3.0), [templates](https://phaser.io/oss/docs/phaser/getting-started/project-templates)); PixiJS has a Vite bundler template ([create-pixi](https://pixijs.io/create-pixi/docs/guide/cli/)).

**Test layers**

1. **Unit/property tests (Vitest):** type chart, damage bounds, status interactions, catch odds, evolution branches, encounter table probabilities, save migrations, quest predicates, dataset validators. Seed RNG everywhere; fast-check for invariants and round-trips.
2. **Scene/logic tests:** Phaser's `Phaser.HEADLESS` renderer runs the loop without drawing, but still requires a DOM; it is meant for unit testing ([HEADLESS example](https://phaser.io/oss/examples/v4.1.0/game%20config/view/headless-renderer), [API](https://phaser.io/oss/docs/api-documentation/constant/phaser)). Use it for scene boot/state-flow tests, not as a substitute for domain tests.
3. **Browser E2E (Playwright):** Playwright Test runs headless by default across Chromium, Firefox and WebKit, with headed mode and CI support ([Playwright](https://playwright.dev/docs/intro)); it can test service workers and offline flows. With Playwright, note that headless WebGL performance/availability depends on the CI GPU/software rasterizer; keep visual and performance checks on a headed or GPU-enabled runner, and keep gameplay assertions deterministic. Phaser's browser E2E can drive keyboard input and assert on DOM state, exposed debug hooks, and screenshots.
4. **Content tests:** all 1,025 species/forms present and obtainable under their intended acquisition path; every learnset move/ability/item exists; every encounter references a valid area/species; every quest target exists; counts match the canonical roster. (Acquisition/legendary rules are owned by other tickets.)
5. **Offline/upgrade tests:** install PWA, go offline, reload; save, reload, migrate; cache-version upgrade; corrupt-save fallback; quota failure; tab hide/show.
6. **Performance smoke:** boot time, first-interaction time, area-switch time, frame-time sample in a fixed combat/world scene, draw-call/light counts. Record budgets from §4.8 and fail CI on regressions where stable.

**Maintainability comparison**

- **Phaser:** largest community and documentation of the shortlist; TypeScript definitions; MIT. The risk is Phaser 4's youth: v4 removed/renamed APIs (Light2D pipeline, BitmapMask, static/dynamic layers), the renderer is new, and much community content is still 3.x. Mitigate by pinning 4.3.x, reading the changelog before upgrades, using official 4.x docs/examples, and not relying on undocumented renderer internals. Phaser's `version` is new enough that plugin/tutorial mismatch will happen.
- **Excalibur:** TypeScript-first, clean ECS/scene model, Tiled/LDtk, serialization, sound, physics, particles, lighting. Smaller community than Phaser; 1.0 only since November 2026; the lighting overlay performance caveat is real. A good bet if the team values a smaller, more coherent engine API and ECS.
- **Godot:** superb editor and built-in 2D tooling; MIT; active. Costs are web-specific (WASM size/PCK/audio/C#-less web) and process-specific (6-month minor cadence; support only current/previous; GDScript learning; export templates in CI; Tiled via add-on). For a team already fluent in Godot, it could win; for a web-first TS team it adds a second toolchain and runtime.
- **PixiJS:** mature, fast renderer with excellent asset tooling and a large ecosystem, but the game-level pieces (tilemaps, depth sort, lighting, particles, audio, keyboard, physics, save, quest, UI) are a mix of separate packages and custom code. Maintenance burden is highest of the viable options. Its stale lighting/particle packages for v8 are a warning sign for a long project.
- **Custom:** maintenance dominates; reject for solo/small team.

**Team-familiarity note:** the survey assumes a small team comfortable with TypeScript/web tooling and not necessarily with GDScript/Godot. That assumption is the main reason Phaser/Excalibur rank above Godot; if the actual team is Godot-fluent and prefers editor-driven content, revisit the recommendation (the web costs in §4.8 remain).

---

### 4.8 Concrete performance constraints and risks

**Engine-imposed limits (facts)**

- Phaser: `maxLights` default **10 per camera**; every light costs per lit pixel; lights are WebGL-only; lights can't live in containers; lit batches require a shared texture; Canvas renderer deprecated and unlit; `TilemapGPULayer` is orthogonal-only, one tileset, ≤4096×4096 tiles, and requires a rebuild after tile edits; animated tiles are WebGL-only; Tiled external tilesets/compressed layers unsupported ([Light](https://phaser.io/oss/docs/phaser/concepts/gameobjects/light), [Tilemaps](https://phaser.io/oss/docs/phaser/concepts/tilemaps), [renderer post](https://phaser.io/news/2026/04/phaser-4-renderer-faster-cleaner-and-built-for-modern-games)).
- PixiJS: nothing is culled by default; batch breaks on >~16 texture sources (typical limit), blend-mode changes, topology changes, filters/masks, particle containers, custom-shader meshes; textures over 4096 on either axis fail on some GPUs; texture destruction can hitch; RenderLayer sorting has rebuild semantics ([performance](https://github.com/pixijs/pixijs/blob/dev/skills/pixijs/references/performance.md), [layers](https://github.com/pixijs/pixijs/blob/dev/skills/pixijs/references/scene-core-concepts/layers.md)).
- Excalibur: lighting overlay is Canvas-rasterized and re-uploaded every frame; automatic Canvas2D fallback at low FPS loses post-processing/custom renderers ([v1.0 post](https://excaliburjs.com/blog/excalibur-1-0-0-released/), [Graphics Context](https://excaliburjs.com/docs/graphics-context/)).
- Godot web: ~39.5 MB WASM (~10.1 MB gzip) before assets; whole PCK downloaded/installed before launch until AsyncPCK lands; WebGL2/Compatibility only; no C#; GPU particle trails/`emit_particle` unavailable in Compatibility; web audio limitations; background tab pauses the project; service-worker cache can be evicted ([web export](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html), [AsyncPCK PR](https://github.com/godotengine/godot/pull/114690), [measurement](https://dev.to/ziva/how-to-export-a-godot-game-to-the-web-and-share-a-playable-link-2g88)). Both AsyncPCK PRs (#114690 and #116673) were open, not merged, as of 2026-12-18 ([#116673](https://github.com/godotengine/godot/pull/116673)).
- Browser: React/WebGL context loss can happen (Phaser 4 restores its own WebGL resources automatically; still test); background tabs throttle animation and audio; autoplay is locked until a gesture; storage can be evicted; Safari WebGL2 differs ([renderer post](https://phaser.io/news/2026/04/phaser-4-renderer-faster-cleaner-and-built-for-modern-games), [MDN storage](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)).

**Proposed acceptance budgets (to validate in a prototype; not measured in this ticket)**

| Budget | Target | Why / how to check |
|---|---|---|
| App shell (HTML+JS+CSS, gzip/Brotli) | ≤ 600 KB | Phaser 4.3.0 alone is 411 KB gzip; leave ~150 KB for app code. Measure the production build; code-split non-critical screens. |
| Boot data | ≤ 1 MB gzip | Showdown's pokedex+moves+learnsets are ~0.52 MB gzip; keep core data under 1 MB and lazy-load the rest. |
| First interactive (cold, desktop broadband) | ≤ 3 s | Complete boot skeleton, core data, title screen; assets for first area stream after input. Measure locally with cache disabled and on a throttled profile. |
| Cached reload | ≤ 1 s | Service-worker cached shell; no network fetch. |
| Area transition | ≤ 500 ms once cached | Stream area tileset + props; preload adjacent area. |
| Frame rate | 60 fps at 1920×1080; 16.6 ms budget | Fixed internal pixel-art resolution, integer scaling; test 1080p and 1440p; profile combat + weather. |
| Dynamic lights | ≤ 8–10 active; keep per-pixel lit area bounded | Phaser default cap is 10 per camera; light cost is per lit pixel; put lit art in one atlas. |
| Visible dynamic objects | ≤ ~200–300 sprites/props plus tile layers | Chunk/stream regions; static props baked; avoid per-frame global sorts. |
| Texture atlas size | ≤ 4096×4096 per page | Safe across GPUs (PixiJS guidance); compress with WebP; separate small Pokédex icon atlas from battle sprites. |
| Weather particles | Screen-space overlay; a few hundred particles | Prefer one overlay emitter + tint/shader to world-space physics; avoid GPU trails on Godot web. |
| Save size / save latency | < 2 MB JSON; < 50 ms write | IndexedDB async; 3 autosaves; export/import; test quota failure. |
| Working memory | < 500 MB tab working set (proposed) | Lazy-load sprites/audio and unload by region; measure with browser task manager. |
| Offline media | Track total size; precache shell+core; optional "download all" | Total sprite/audio payload is the largest unknown and is ticket 04's input; don't block boot on it. |
| Godot (if chosen) | ≥ 3–5 s cold load, ≥ 10 MB gzip before content | Baseline cost; budget and test; use a size-optimized custom export template and compression ([optimizing for size](https://docs.godotengine.org/en/stable/engine_details/development/compiling/optimizing_for_size.html)). |

**Top risks and mitigations**

| Risk | Impact | Mitigation |
|---|---|---|
| Phaser 4 API churn / v3 tutorial mismatch | Medium | Pin 4.3.x; upgrade deliberately with changelog + regression tests; use official 4.x docs; avoid internal RenderNode APIs unless needed. |
| WebGL2-only feature set / Canvas fallback | Medium | Declare WebGL2 minimum; detect and show a requirements screen; test `AUTO` fallback path; never rely on Canvas for lighting/filters/animated tiles. |
| Lighting/weather performance | High | Design day/night around ambient colour/tint with a small number of local lights; atlas lit art; profile on integrated GPUs; offer a reduced-lighting setting. |
| Offline/PWA cache eviction, update, origin change | High | Request persistent storage; provide downloadable local build and save export/import; version caches; test offline reload and upgrades; state in README that saves are origin-bound. |
| Asset payload (1,025+ forms, music/SFX) | High | Lazy-load by area/domain; atlases + WebP; audio sprite + lazy music; separate dex thumbnails; set a total size budget with ticket 04; precache only shell+core. |
| Tiled import constraints | Low/Medium | Embed tilesets; CSV/uncompressed Base64; validate map exports in CI; use object layers, then compile to typed data. |
| Data correctness/licensing | High | Ticket 02 hierarchy + build-time validator; no runtime PokeAPI; count/reference tests in CI. |
| Save corruption/migration | High | Versioned schema; atomic temp-then-swap; rotating backups; export/import; migration tests; RNG state embedded. |
| Background tab / context loss | Medium | Auto-pause and save on `HIDDEN`/blur; rely on Phaser 4 context restoration; test tab switch and GPU reset. |
| Safari / WebGL2 differences | Low/Medium | Chromium/Firefox supported; Safari best-effort; test WebKit in Playwright; avoid exotic extensions. |
| Godot web (if chosen) | High | Accept ~10 MB gzip WASM, full PCK front-load, C#-free, audio limits, Tiled add-on; track AsyncPCK; budget loading UX; consider custom export templates. |
| Excalibur (if fallback chosen) | Medium | Budget lighting overlay cost; limit radii/culling; test auto Canvas fallback; accept smaller ecosystem. |
| Scope/content sprawl | High | Authored 2.5D content + data pipeline; reuse tilesets/atlas; validator-backed content; the engine choice is not the project's main risk. |

---

## 5. Recommended stack and architecture

### 5.1 Primary stack

| Layer | Choice | Notes |
|---|---|---|
| Language/build | TypeScript (strict) + Vite (current 8.4.4) | Phaser ships TS types; official Vite/TS templates; Vitest reuses Vite config. |
| Rendering/game | **Phaser 4.3.x** | WebGL2; pinned minor; `pixelArt: true`; internal resolution chosen in visual direction. |
| Maps | **Tiled** → Tiled JSON (embedded tilesets; CSV/Base64 uncompressed) | Ground/detail/overhead tile layers; object layers for NPCs/triggers/encounters; build script compiles to typed data. |
| 2.5D look | 3/4 oblique top-down; Y-sorted actors/props; split tall props; overhead layer; 2–3 parallax backdrops | See §4.2; true isometric only if visual direction demands it. |
| Lighting/weather | Phaser LightsManager + normal maps; ambient day/night; screen-space particle overlay + tint/filter | ≤ 8–10 local lights; lit art in one atlas; weather as overlay; no real-time shadow maps. |
| UI | DOM/HTML overlay (optionally Preact/React) for Pokédex/bag/quest log/battle HUD | Phaser DOM Element Game Objects or a plain absolutely positioned layer; accessible, testable, data-dense. |
| Data | Build-time compiled compact JSON; Zod schemas; split core/learnsets/encounters; content validator | Ticket 02 owns sources/licensing; no runtime PokeAPI. |
| Domain | Pure TS: battle engine, stats/damage/status, catching, evolution, encounters, quests, RNG, save schema | No Phaser imports; deterministic; seedable/testable. |
| Save | IndexedDB via `idb`; versioned schema + migrations; 3 autosaves + manual slots; export/import JSON | Request persistent storage; atomic writes; origin-scoped warning. |
| Offline | `vite-plugin-pwa` service worker: precache shell + core data; runtime cache by area/domain; optional "download all" | Host statically, or ship a downloadable static build + local server. |
| Audio | Phaser Sound Manager (Web Audio; HTML5 fallback; audio sprites; lazy music) | Autoplay unlock on first gesture; multiple codecs; lazy decode. |
| Input | Phaser keyboard + gamepad + pointer; action mapping in domain | Remapping; gamepad optional; desktop-first. |
| Test/tooling | Vitest 5 + fast-check + Playwright 1.66 + Phaser HEADLESS; content validator; offline/save/perf smoke tests | Chromium/Firefox primary; WebKit best-effort; headed/GPU CI for visual/perf. |
| Versions (current at research date) | Vite 8.4.4, `vite-plugin-pwa` 2.0.0, `idb` 8.0.4, Zod 4.6.7, fast-check 5.0.1, Vitest 5.1.2, Playwright 1.66.1 | Pin in lockfile; re-check peer ranges on upgrade. |

### 5.2 Module boundaries (engine-swap insurance)

```
src/
  domain/        pure TS game rules + data types + seeded RNG + save schema/migrations
  data/          generated compact JSON + schemas + validators + build pipeline
  world/         Phaser scenes, tilemap loading, Y-sort, lighting, particles, camera
  ui/            DOM components (Pokédex, battle HUD, bag, quests, menus)
  platform/      IndexedDB saves, asset loading, PWA, audio setup, input mapping
  app/           bootstrap, scene/UI routing, integration
```

The `domain/` and `data/` layers stay identical if the presentation layer moves from Phaser to Excalibur; `world/` is the only part that gets rewritten.

### 5.3 What this buys, and what it costs

- **Buys:** one language and toolchain; a single data pipeline; deterministic battles testable without a browser; Tiled authoring; 2.5D out of the box; static offline delivery; small runtime; active ecosystem.
- **Costs:** bespoke save/quest/content tooling; Phaser 4 ecosystem immaturity; WebGL2 requirement; custom lighting/weather tuning; asset payload management.
- **Does not buy:** a complete Pokémon rules engine (none of the engines provides battle semantics, moves, abilities, catching, evolution); those are domain-layer work regardless of engine.

---

## 6. Fallback and escape-hatch details

### 6.1 Fallback: Excalibur 1.x (preferred fallback)

- **Why:** same TypeScript/data/domain/UI/test stack; Tiled/LDtk plugins; first-class isometric tilemaps and depth sorting; built-in 2D lighting, particles, sound mixer, serialization, physics/ECS; small 184 KB gzip runtime ([Why Excalibur](https://excaliburjs.com/docs/why-excalibur), [Isometric](https://excaliburjs.com/docs/isometric), [v1.0 post](https://excaliburjs.com/blog/excalibur-1-0-0-released/)).
- **Triggers:** Phaser's flat display list/Container semantics or TilemapGPU limitations fight the world design; Phaser 4 upgrades repeatedly break the project; Excalibur's isometric/ECS/serialization model better fits the selected visual direction.
- **Costs to accept:** lighting overlay is Canvas-rasterized/re-uploaded per frame (budget it); Canvas2D fallback loses post-processing/custom renderers; smaller community/docs than Phaser; 1.0 is new; Tiled plugin is a separate repo (actively maintained — pushed 2026-12-16) ([excalibur-tiled](https://github.com/excaliburjs/excalibur-tiled)).

### 6.2 Escape hatch: Godot 4.8 web export

- **When it wins:** the team is Godot-fluent and wants editor-driven `TileSet`/`TileMapLayer` authoring, built-in 2D lights/shadows, `Parallax2D`, Control-node UI and scenes; content authoring velocity and built-in lighting outweigh first-load size.
- **Non-negotiable costs:** ~10 MB gzip WASM baseline plus PCK (all resources downloaded before launch while AsyncPCK is unmerged); no C#; web audio feature limits; Tiled via add-on; Chromium/Firefox-first (Safari caveat); no WebGPU/Forward+; browser background pause; service-worker cache eviction. An asset-heavy 1,025-species game makes PCK front-loading the deciding problem — it would need a strong loading UX, aggressive asset trimming, or a custom streaming solution, none of which is first-class today.
- **Trigger:** only a deliberate product decision that local/editor-first authoring and built-in lighting outweigh brower first-load and runtime constraints. It is not a drop-in fallback for the Phaser plan.

---

## 7. Rejected options

| Option | Verdict | Reason |
|---|---|---|
| **PixiJS 8 as primary** | Reject as primary; viable for a bespoke renderer with a graphics-strong team | Renderer/creation engine, not a game engine: no Tiled loader, no tilemap in core, no lighting, particle/audio/keyboard packages separate and partly stale for v8, manual depth-sort/culling; every game system becomes custom ([core concepts](https://github.com/pixijs/pixijs/blob/dev/skills/pixijs/references/core-concepts.md), [tilemap](https://github.com/pixijs-userland/tilemap), [@pixi/lights](https://www.npmjs.com/package/@pixi/lights), [@pixi/particle-emitter](https://www.npmjs.com/package/@pixi/particle-emitter)). High maintenance for a solo/small team. |
| **Custom Canvas 2D** | Reject | No normal-mapped lighting/filters; poor fit for weather/atlas-heavy scenes at 60 fps. |
| **Custom WebGL2** | Reject for now | Highest control, highest engine-building cost; only rational if rendering itself is the product differentiator; use PixiJS as renderer if so. |
| **Unity 6 Web** | Reject | Full C# engine; Web build memory defaults 2048 MB (up to 4096 MB) and large runtime for a 2D pixel game; toolchain/asset-size overhead not justified ([Unity web player settings](https://docs.unity3d.com/6000.3/Documentation/Manual/web-optimization-player.html)). |
| **RPG Maker MZ** | Reject | Commercial EULA-licensed JRPG engine with a built-in top-down tilemap and JRPG battle framework; wrong abstraction for a 1,025-species, custom-battle, 2.5D-lighting open world; web export and plugin ecosystem target JRPG conventions ([product](https://www.rpgmakerweb.com/products/rpg-maker-mz), [EULA](https://www.rpgmakerweb.com/eula)). |
| **GameMaker (HTML5)** | Reject | GML/IDE; free with web export, but not a TypeScript/data-heavy UI stack and no better 2.5D authoring for this team than Phaser/Godot ([FAQ](https://gamemaker.io/en/help/articles/gamemaker-faq)). |
| **Bevy / Ebitengine / Love2D / other WASM-native engines** | Reject | Viable only with strong Rust/Go/Lua expertise; smaller UI/data/asset ecosystem for a 1,025-species data game; extra toolchain without solving a problem this project has. |
| **No-code tools (Construct/GDevelop)** | Reject | Insufficient for complex data-driven battle/quest logic and 1,025-species validation. |

---

## 8. Handoffs and open items

- **Ticket 04 (asset survey)** should return total sprite/audio size and formats; that drives the offline media budget and whether "download all" is practical. Engine choice does not change the recommendation to atlas sprites, compress images/audio, and lazy-load.
- **Ticket 02 (data sources)** should define the source-of-truth hierarchy and a compiled dataset schema; this survey's measurements use Showdown/PokeAPI only as scale evidence. The build-time compiler + validator belong to that pipeline.
- **Visual direction / prototype** should decide 3/4 oblique vs true isometric, internal resolution, pixel scale, lighting mood, and whether DOM UI is acceptable stylistically. The survey recommends 3/4 oblique; if true isometric is chosen, Excalibur's first-class isometric support rises in value.
- **Completion / Legendary rules** determine unique-per-save flags and quest/encounter data, but not the engine. The quest schema should support those flags without hard-coding rules in the engine.
- **Map items this resolves or informs:** "World/quest authoring format and map-building pipeline" (Tiled + validated JSON; engine choice here), "Browser performance budgets and acceptance tests" (proposed budgets §4.8), "Audio direction, music/SFX sourcing and implementation plan" (Phaser Sound Manager, lazy audio, formats), "Save compatibility" (IndexedDB + versioned schema + export/import).
- **Not decided here:** final title-screen/battle UI design, battle rules details, content volume per region, exact browser minimum versions, total asset payload, and whether a desktop wrapper is ever desired (out of scope).

---

## Appendix A — measurement notes

- Bundle sizes downloaded on 2026-12-18 from unpkg: `https://unpkg.com/phaser@4.3.0/dist/phaser.min.js` (1,561,258 bytes; gzip 410,706; brotli 327,058), `https://unpkg.com/phaser@3.90.0/dist/phaser.min.js` (1,196,122; gzip 316,743), `https://unpkg.com/pixi.js@8.23.0/dist/pixi.min.js` (912,519; gzip 255,859), `https://unpkg.com/excalibur@1.0.1/build/esm/excalibur.min.js` (788,579; gzip 184,287). Gzip via `gzip -c` default level; Brotli only measured for Phaser 4.3.0 (`brotli -c`, 327,058). These are minified framework distributions, not tree-shaken application bundles.
- Godot 4.7.2 web WASM measurement (third-party): 39,514,754 bytes raw, 10,084,297 bytes `gzip -9` ([dev.to](https://dev.to/ziva/how-to-export-a-godot-game-to-the-web-and-share-a-playable-link-2g88)); 4.8 is the current stable and was not measured here. Official guidance is to precompress `.wasm` and `.pck` with gzip/Brotli and prefer Brotli ([docs](https://docs.godotengine.org/en/stable/engine_details/development/compiling/optimizing_for_size.html)).
- Data sizes fetched from `https://play.pokemonshowdown.com/data/{pokedex,moves,learnsets}.json` on 2026-12-18 (raw bytes / `gzip -c` bytes / JSON entry count): pokedex 524,492 / 85,047 / 1,519; moves 261,001 / 32,059 / 954; learnsets 3,192,593 / 402,077 / 1,290. `abilities.json`, `items.json`, `typechart.json` returned 404 at that path at fetch time.
- PokeAPI counts fetched from `/api/v2/{pokemon-species,pokemon,move,ability,item,evolution-chain,location}?limit=1`. PokeAPI per-record sizes fetched from `/api/v2/pokemon/25`, `/api/v2/pokemon-species/25`, `/api/v2/move/85`, `/api/v2/ability/9`, `/api/v2/item/1`, `/api/v2/evolution-chain/10`, `/api/v2/pokemon/1025`; raw and per-record gzip sizes recorded in §4.3.
- caniuse usage percentages fetched from the `Fyrd/caniuse` feature data on 2026-12-18: `webgl2` 97.26%, `webgpu` 86.74% + 3.25% partial, `wasm` 97.35%, `indexeddb` 97.34% + 0.19% partial, `serviceworkers` 97.33% + 0.02% partial. Percentages are global usage shares in that dataset, not per-browser versions.
- No browser binary was available; no live FPS, startup, memory or network-waterfall measurements were taken. Performance budgets in §4.8 are proposed targets, not measurements.

## Appendix B — source index

**Phaser:** [Phaser 4 releases](https://phaser.io/download/phaser4) · [What is Phaser?](https://phaser.io/oss/docs/phaser/getting-started/what-is-phaser) · [Tilemaps](https://phaser.io/oss/docs/phaser/concepts/tilemaps) · [Light](https://phaser.io/oss/docs/phaser/concepts/gameobjects/light) · [Display List](https://phaser.io/oss/docs/phaser/concepts/gameobjects/display-list) · [Audio](https://phaser.io/oss/docs/phaser/concepts/audio) · [Input](https://phaser.io/oss/docs/phaser/concepts/input) · [Particles](https://phaser.io/oss/docs/phaser/concepts/gameobjects/particles) · [DOM Element](https://phaser.io/oss/docs/phaser/concepts/gameobjects/dom-element) · [Project Templates](https://phaser.io/oss/docs/phaser/getting-started/project-templates) · [Phaser 4.3 config reference](https://github.com/phaserjs/phaser/blob/master/skills/game-setup-and-config/SKILL.md) · [Headless renderer example](https://phaser.io/oss/examples/v4.1.0/game%20config/view/headless-renderer) · [Renderer article](https://phaser.io/news/2026/04/phaser-4-renderer-faster-cleaner-and-built-for-modern-games) · [npm](https://www.npmjs.com/package/phaser/v/4.3.0)

**PixiJS:** [Home](https://pixijs.com/) · [Core concepts](https://github.com/pixijs/pixijs/blob/dev/skills/pixijs/references/core-concepts.md) · [Layers](https://github.com/pixijs/pixijs/blob/dev/skills/pixijs/references/scene-core-concepts/layers.md) · [Performance](https://github.com/pixijs/pixijs/blob/dev/skills/pixijs/references/performance.md) · [Assets](https://github.com/pixijs/pixijs/blob/dev/skills/pixijs/references/assets.md) · [Events](https://github.com/pixijs/pixijs/blob/dev/skills/pixijs/references/events.md) · [Ticker](https://github.com/pixijs/pixijs/blob/dev/skills/pixijs/references/ticker.md) · [@pixi/tilemap README](https://github.com/pixijs-userland/tilemap) · [@pixi/lights](https://www.npmjs.com/package/@pixi/lights) · [@pixi/particle-emitter](https://www.npmjs.com/package/@pixi/particle-emitter) · [@pixi/sound](https://www.npmjs.com/package/@pixi/sound) · [@pixi/ui](https://www.npmjs.com/package/@pixi/ui) · [v8.16 notes](https://github.com/pixijs/pixijs.com/blob/1997de6738fdb481803a68e7d18d0b745d70d1e5/blog/2026-02-04-pixi-v8.16.0.mdx)

**Excalibur:** [Why Excalibur](https://excaliburjs.com/docs/why-excalibur) · [Isometric TileMaps](https://excaliburjs.com/docs/isometric) · [Graphics Context](https://excaliburjs.com/docs/graphics-context/) · [Particles](https://excaliburjs.com/docs/particles/) · [v1.0.0 release](https://excaliburjs.com/blog/excalibur-1-0-0-released/) · [Tiled plugin](https://github.com/excaliburjs/excalibur-tiled) · [npm](https://www.npmjs.com/package/excalibur)

**Godot:** [Exporting for the Web](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html) · [Renderer overview](https://docs.godotengine.org/en/stable/tutorials/rendering/renderers.html) · [2D lights and shadows](https://docs.godotengine.org/en/stable/tutorials/2d/2d_lights_and_shadows.html) · [Using TileMaps](https://docs.godotengine.org/en/stable/tutorials/2d/using_tilemaps.html) · [CanvasItem](https://docs.godotengine.org/en/stable/classes/class_canvasitem.html) · [Parallax2D](https://docs.godotengine.org/en/stable/classes/class_parallax2d.html) · [GPUParticles2D](https://docs.godotengine.org/en/stable/classes/class_gpuparticles2d.html) · [Saving games](https://docs.godotengine.org/en/stable/tutorials/io/saving_games.html) · [Optimizing for size](https://docs.godotengine.org/en/stable/engine_details/development/compiling/optimizing_for_size.html) · [Release policy](https://docs.godotengine.org/en/stable/about/release_policy.html) · [4.8 release](https://godotengine.org/article/godot-4-8-putting-all-the-pieces-together/) · [2D lights demo README](https://gitlab.com/godotengine/godot-demo-projects/-/blob/31d1c0c1122717b3ad74aeb94255bc38def52747/2d/lights_and_shadows/README.md) · [YATI Tiled importer](https://godotengine.org/asset-library/asset/1772) · [AsyncPCK PR #114690](https://github.com/godotengine/godot/pull/114690) · [AsyncPCK PR #116673](https://github.com/godotengine/godot/pull/116673) · [GUT](https://github.com/bitwes/Gut) · [GdUnit4](https://github.com/MikeSchulze/gdUnit4)

**Web platform / browser / storage:** [MDN storage quotas](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria) · [MDN Service Worker API](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API) · [MDN JavaScript modules](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Modules) · [MDN IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API) · [caniuse WebGL2](https://caniuse.com/webgl2) · [caniuse WebGPU](https://caniuse.com/webgpu) · [caniuse IndexedDB](https://caniuse.com/indexeddb) · [caniuse Service Workers](https://caniuse.com/serviceworkers) · [caniuse WebAssembly](https://caniuse.com/wasm)

**Tooling / alternatives:** [Vitest](https://vitest.dev/guide/) · [Playwright](https://playwright.dev/docs/intro) · [Vite npm](https://www.npmjs.com/package/vite) · [vite-plugin-pwa npm](https://www.npmjs.com/package/vite-plugin-pwa) · [idb npm](https://www.npmjs.com/package/idb) · [Zod npm](https://www.npmjs.com/package/zod) · [fast-check npm](https://www.npmjs.com/package/fast-check) · [Tiled](https://www.mapeditor.org/) · [Unity web player settings](https://docs.unity3d.com/6000.3/Documentation/Manual/web-optimization-player.html) · [RPG Maker MZ](https://www.rpgmakerweb.com/products/rpg-maker-mz) · [RPG Maker MZ EULA](https://www.rpgmakerweb.com/eula) · [GameMaker FAQ](https://gamemaker.io/en/help/articles/gamemaker-faq) · [PokeAPI](https://pokeapi.co/) · [Pokémon Showdown data](https://play.pokemonshowdown.com/data/)

*All links accessed 2026-12-18.*
