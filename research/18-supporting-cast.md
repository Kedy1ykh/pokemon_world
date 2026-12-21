# 18 — Supporting cast and NPC roster

**Ticket:** [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41) · **Status:** resolved 2026-12-21

This note records the named supporting cast accepted in the ticket: 30 working names, their roles, home sites, personas, side-quest anchors, presentation budget, and the role-coverage map for the generation-quest role references. It is a design artifact, not implementation.

Inputs: [Side-quest system and open-world narrative density](https://github.com/Kedy1ykh/pokemon_world/issues/22), [Continent geography, biomes, and region-inspired zones](https://github.com/Kedy1ykh/pokemon_world/issues/14), [Continent layout, route graph, and point-of-interest list](https://github.com/Kedy1ykh/pokemon_world/issues/28), [Gym, Elite Four, Champion, rival, and ordinary trainer teams](https://github.com/Kedy1ykh/pokemon_world/issues/40), the generation-batch quest notes ([Generation IV](https://github.com/Kedy1ykh/pokemon_world/issues/34), [Generation V](https://github.com/Kedy1ykh/pokemon_world/issues/35), [Generation VI](https://github.com/Kedy1ykh/pokemon_world/issues/36), [Generation VII](https://github.com/Kedy1ykh/pokemon_world/issues/37), [Generation VIII](https://github.com/Kedy1ykh/pokemon_world/issues/38), [Generation IX](https://github.com/Kedy1ykh/pokemon_world/issues/39)), and the map. Fixed inputs are the cast structure, caps, one-local-per-zone rule, one-sprite / 2–4-state rule, no-schedules/no-branching rule, and content-only dialogue boundary from [Side-quest system and open-world narrative density](https://github.com/Kedy1ykh/pokemon_world/issues/22); the settlement/outpost pattern from [Continent geography, biomes, and region-inspired zones](https://github.com/Kedy1ykh/pokemon_world/issues/14); and the battle-cast boundary from [Gym, Elite Four, Champion, rival, and ordinary trainer teams](https://github.com/Kedy1ykh/pokemon_world/issues/40).

**Artifacts:** [roster CSV](18-supporting-cast.csv) · [validator](18-supporting-cast-validate.py)

## 1. Roster shape

The named supporting cast is **30 working names**:

- **14 zone locals** — one per zone, including Spireward's local at the Spireward Pass.
- **13 site residents** — one additional named resident at each of the 13 settlement/outpost/observatory sites.
- **3 arc roles** — the recurring named roles of multi-quest arcs: the Sword-heir and Shield-heir (Canopy Reach terraced camp) and the Maskwright's heir (Harborline).

The 27 site-anchored cast (14 locals + 13 residents) are the fixed formula; the three arc roles use the 27–30 ceiling. The named battle cast of [Gym, Elite Four, Champion, rival, and ordinary trainer teams](https://github.com/Kedy1ykh/pokemon_world/issues/40) and the core cast (Archivist, rival Wren, Concord Director, Concord field lead) are outside this roster. All names are working names.

The League complex at the Crown uses core cast only; the four labs use the site residents plus the core cast. No other named supporting cast is added by this ticket.

## 2. Zone locals (14)

| Name | Role | Home site | Persona |
|---|---|---|---|
| **Orris** | Orchard-keeper | Hearthplain starter town | Patient keeper of the starter town's orchard rows and the Old Barrow terraces, who reads the weather in the blossom. |
| **Bracken** | Garden-keeper | Hollowheart treehouse town | Soft-spoken tender of the treehouse town's hanging gardens who notices when the forest's quiet changes. |
| **Sedge** | Fen-warden | Mirewood stilt hamlet | Patient warden of the delta's reeds and spring who speaks slowly and listens to the water. |
| **Tilda** | Festival-master | Harborline city | Bright, organized keeper of the Loyalty Festival's stalls and vow-post who remembers every promise made there. |
| **Hollis** | Works-engineer | Cinderworks industrial town | Grease-stained, methodical engineer who treats the old steam mains and Dead Line rails like stubborn patients. |
| **Yarrow** | Bathhouse keeper | Cinder Caldera hot-springs town | Unhurried keeper of the town's bathhouse who knows each pool's temper and keeps travellers warm. |
| **Vesper** | Star-reader | Sunscar oasis town | Dry-witted star-reader who charts the desert night from the oasis roof and reads omens only for good questions. |
| **Hedda** | Memory-keeper | Frostveil ice-fishing town | Grave, warm-handed keeper of the town's memories who can name every winter the lake has frozen shut. |
| **Merrin** | Orchard-keeper | Canopy Reach terraced camp | Sun-browned keeper of the terraced orchards who coaxes fruit from the high slopes and remembers every seedling. |
| **Quill** | Dig-camp epigrapher | Wayfarer Ruins dig camp | Ink-stained epigrapher who reads the Written Stair's script and corrects the stones' grammar under his breath. |
| **Kestrel** | Dojo-master | Spireward Pass | Weathered, precise master of the old Dojo who keeps the pass gate and trial bells and measures travellers by their breath. |
| **Emrys** | Entrance-post researcher | Deepreach entrance post | Watchful keeper of the research post who logs every tremor from the Underthroat and every Cell that wanders up. |
| **Nim** | Star-counter | Cloudspire Observatory | Quick, exacting star-counter who keeps the observatory's tallies and complains that the sky never holds still. |
| **Isla** | Tide-priest | Tideglass fishing hamlet | Salt-voiced tide-priest who keeps the Island Shrines' offerings and reads the weather in the water's mood. |

## 3. Site residents (13)

| Name | Role | Home site | Persona |
|---|---|---|---|
| **Cobb** | Archive aide | Hearthplain starter town | Meticulous assistant who shelves the Archivist's field notes and keeps the starter lab's Poké Balls polished. |
| **Nettle** | Shadow-boxer | Hollowheart treehouse town | Wry, quick-footed boxer who spars with forest echoes and treats the Haunted Grove as a training yard. |
| **Fenwick** | Lock-keeper | Mirewood stilt hamlet | Spare, practical sluice-keeper who reads the delta's levels at a glance and never opens a gate in vain. |
| **Cora** | Academy librarian | Harborline city | Dry, exacting keeper of the Academy's shelves who keeps the Glasshouse's keys on a long brass ring. |
| **Gorse** | Forge-master | Cinderworks industrial town | Blunt, soot-aproned forge-master who judges metal and people by how they hold under heat. |
| **Nell** | Bathhouse collector | Cinder Caldera hot-springs town | Chatty collector of bathhouse tales and tokens who trades in small courtesies and local gossip. |
| **Tobin** | Fossil Lab apprentice | Sunscar oasis town | Eager, sunburnt apprentice who labels fossil trays in careful capitals and dreams of the next dig. |
| **Pell** | Ice-festival keeper | Frostveil ice-fishing town | Weather-beaten keeper of the ice festival who reads the snows before dawn and keeps the lanterns dry. |
| **Thistle** | Weald-warden | Canopy Reach terraced camp | Prickly, practical warden of the Tanglefall who walks its paths and knows which trails the mist hides. |
| **Osric** | Testament Chamber reader | Wayfarer Ruins dig camp | Measured reader of the Testament stanzas who keeps the chamber's rhythm and refuses to guess at a broken line. |
| **Garnet** | Crystal-expedition scholar | Deepreach entrance post | Impatient scholar of the Crystal Gallery who catalogues the hour-crystals and argues with rock samples. |
| **Mica** | Shell-carver | Cloudspire Observatory | Deft shell-carver who cuts the spires' wind-shells into charms and listens to the mountain's echoes. |
| **Heron** | Storm-watch fisher | Tideglass fishing hamlet | Laconic storm-watch fisher who rows out before the gulls and knows which clouds mean trouble. |

## 4. Recurring arc roles (3)

| Name | Role | Home site | Persona |
|---|---|---|---|
| **Corwin** | Maskwright's heir | Harborline city | Soft-spoken mask-carver who keeps the old Harborline workshop and measures the festival's praises against the truth. |
| **Alaric** | Sword-heir | Canopy Reach terraced camp | Proud, upright heir of the first Crown-wards who believes the old sword-watch should be renewed by right of descent. |
| **Edda** | Shield-heir | Canopy Reach terraced camp | Quiet, doubting heir of the first Crown-wards who keeps the shield's old watch and doubts the tale that calls it cowardice. |

## 5. Side-quest anchors

- Every zone local is the zone's side-quest hub: the named **Request** giver, the hub and optional in-world lead for the zone's **Mystery** (the Mystery still needs no giver), and the **Site trial** lead where one exists.
- Site trials exist in the three first-hour zones (Hearthplain, Glimmerwood, Mirewood Basin). The other up-to-three Site-trial zones stay open to content authoring; every other local is already its zone's hub and Site-trial lead if one is later authored there.
- The 13 site residents and 3 arc roles are never side-quest hubs or givers. They are eligible secondary named speakers and world-state subjects, and no resident or arc role is required for any side quest.
- Side-quest content itself stays with the side-quest content tickets; this roster defines only the named cast and anchors.

## 6. Presentation budget

- **Sprites:** one unique original overworld sprite per named supporting NPC — **30 sprites**. No trainer battle sprites; the named supporting cast is not battle cast. Site-trial mini-boss identity and teams remain with side-quest content; the roster pre-assigns no mini-boss and adds no battle-sprite budget.
- **Dialogue states:** **94 states** — 4 per zone local (14 × 4 = 56), 2 per site resident (13 × 2 = 26), 4 per arc role (3 × 4 = 12). The 2–4 states are ambient/talk states keyed to quest and world flags; quest-scene dialogue stays inside each quest's own dialogue budget. Hard cap 4 per NPC.
- **State keys:** locals `base;request;mystery;world`; residents `base;changed`; arc roles `base;arc-early;arc-late;arc-done`. `base` is the initial state; the remaining keys are the state slots content authors key to the zone's Request/Mystery/Site-trial or the arc's quest flags.
- **Presentation rules:** no schedules, relationships, romance, dialogue trees, or branching; no portraits required. The existing GBA-style text-box, staging, and journal rules from [Side-quest system and open-world narrative density](https://github.com/Kedy1ykh/pokemon_world/issues/22) and [Controls, menus, accessibility, and presentation](https://github.com/Kedy1ykh/pokemon_world/issues/26) apply.

## 7. Role-coverage map

All 68 role references from the generation-quest role bullets ([Generation IV](https://github.com/Kedy1ykh/pokemon_world/issues/34), [Generation V](https://github.com/Kedy1ykh/pokemon_world/issues/35), [Generation VI](https://github.com/Kedy1ykh/pokemon_world/issues/36), [Generation VII](https://github.com/Kedy1ykh/pokemon_world/issues/37), [Generation VIII](https://github.com/Kedy1ykh/pokemon_world/issues/38), [Generation IX](https://github.com/Kedy1ykh/pokemon_world/issues/39)) are listed below as the source notes wrote them (leading conjunctions and trailing periods normalized). A resolution is a named roster entry, an existing battle-cast day job, or **unnamed ambient** (the role stays an unnamed ambient NPC or site-scripted state per [Side-quest system and open-world narrative density](https://github.com/Kedy1ykh/pokemon_world/issues/22)). Compound references are kept as written; the resolution lists one answer per role.

| Source note | Role reference | Resolution |
|---|---|---|
| IV | Frostveil's memory-keeper | **Hedda** (zone local) |
| IV | Mirewood's fen-warden | **Sedge** (zone local) |
| IV | Cinder Caldera's hot-springs keeper | **Rhea** (battle cast, Springkeeper) |
| IV | the Wayfarer Ruins dig-camp epigrapher and the Testament Chamber's reader | **Quill** (zone local); **Osric** (site resident) |
| IV | Tideglass's tide-priest | **Isla** (zone local) |
| IV | Hollowheart's garden-keeper and the three thanked Glimmerwood folk | **Bracken** (zone local); unnamed ambient |
| IV | the Lunar/Solar Observatory's keeper | **Osric** (site resident) |
| V | Harborline's Harborlight keeper | **Maren** (battle cast, Lighthouse keeper) |
| V | Harborline's festival-master | **Tilda** (zone local) |
| V | Canopy Reach's grove-keeper | **Merrin** (zone local) |
| V | Cinderworks' forge-master | **Gorse** (site resident) |
| V | Hollowheart's grove-keeper | **Bracken** (zone local) |
| V | Tanglefall's falls-warden | **Thistle** (site resident) |
| V | the Old Barrow's orchard-warden | **Orris** (zone local) |
| V | the Terraced Camp farmer | **Merrin** (zone local) |
| V | Cinderworks' engineer | **Hollis** (zone local) |
| V | Cloudspire Observatory's star-reader | **Nim** (zone local) |
| V | the Skyreach shell-carver | **Mica** (site resident) |
| V | the Wayfarer Ruins dig-camp epigrapher | **Quill** (zone local) |
| V | the Sunscar Fossil Lab's apprentice | **Tobin** (site resident) |
| V | the two harbor folk for Meloetta's verses | unnamed ambient |
| VI | the Terraced Camp's grove-keeper | **Merrin** (zone local) |
| VI | the Old Cemetery's sexton | unnamed ambient |
| VI | the Deepreach entrance post's cell-watcher | **Emrys** (zone local) |
| VI | the Quarry Stair's quarry-master | unnamed ambient |
| VI | the Sunscar Oasis Town's vault-keeper | unnamed ambient |
| VI | the Spireward Pass's spring-keeper | unnamed ambient |
| VII | the Dead Line's rail-warden | **Hollis** (zone local) |
| VII | the Deepreach entrance post's beast-watcher | **Emrys** (zone local) |
| VII | the Tideglass fishing hamlet's storm-watch fisher | **Heron** (site resident) |
| VII | the Mirewood stilt hamlet's spring-keeper | **Sedge** (zone local) |
| VII | the Canopy Reach terraced camp's orchard-keeper | **Merrin** (zone local) |
| VII | the Tideglass fishing hamlet's shrine-keeper | **Isla** (zone local) |
| VII | the Sunscar oasis town's star-reader | **Vesper** (zone local) |
| VII | the Cloudspire Observatory's star-counter | **Nim** (zone local) |
| VII | the Cinder Caldera hot-springs town's hot-springs keeper | **Rhea** (battle cast, Springkeeper) |
| VII | the Lunar/Solar Observatory's observatory keeper | **Osric** (site resident) |
| VII | the Wayfarer Ruins dig camp's epigrapher | **Quill** (zone local) |
| VII | the Mirewood stilt hamlet's lock-keeper | **Fenwick** (site resident) |
| VII | the Hollowheart treehouse town's shadow-boxer | **Nettle** (site resident) |
| VII | the Spireward Pass's storm-warden | unnamed ambient |
| VII | the Hearthplain millrace's miller | **Marlow** (battle cast, Millkeeper) |
| VII | Cinderworks' forge-master | **Gorse** (site resident) |
| VIII | the Tanglefall weald-warden | **Thistle** (site resident) |
| VIII | the Spireward Pass gate-warden | **Kestrel** (zone local) |
| VIII | the Sword-heir and Shield-heir | **Alaric** (arc role); **Edda** (arc role) |
| VIII | the Cloudspire Observatory star-counter | **Nim** (zone local) |
| VIII | the Meteor Field star-prospector | unnamed ambient |
| VIII | the Spireward Pass Dojo-master and the rival school's master | **Kestrel** (zone local); unnamed ambient |
| VIII | the Cinderworks engineer | **Hollis** (zone local) |
| VIII | the Wayfarer Ruins dig-camp epigrapher (reused) | **Quill** (zone local) |
| VIII | the Sunscar Fossil Lab apprentice | **Tobin** (site resident) |
| VIII | the Frostveil ice-festival keeper and the night-watch | **Pell** (site resident); unnamed ambient |
| VIII | the Spireward harvest-keeper | unnamed ambient |
| VIII | the Old Barrow orchard-warden | **Orris** (zone local) |
| VIII | the Canopy Reach terraced camp's orchard-keeper and grove-warden | **Merrin** (zone local); **Thistle** (site resident) |
| IX | the Canopy Reach terraced camp's orchard-keeper | **Merrin** (zone local) |
| IX | the Wayfarer Ruins dig-camp epigrapher (reused) | **Quill** (zone local) |
| IX | the Frostveil ice-fishing town's avalanche-watch | **Pell** (site resident) |
| IX | the Cinderworks works-engineer (spoil-mine foreman) | **Hollis** (zone local) |
| IX | the Hot-Springs Town spring-keeper and bathhouse collector | **Rhea** (battle cast, Springkeeper); **Nell** (site resident) |
| IX | the Maskwright's heir | **Corwin** (arc role) |
| IX | the festival vow-post keeper | **Tilda** (zone local) |
| IX | the three fortune-tellers | unnamed ambient |
| IX | the robbed beauty contestants | unnamed ambient |
| IX | the antique-shop keeper | unnamed ambient |
| IX | the Deepreach entrance-post researcher | **Emrys** (zone local) |
| IX | the crystal-expedition scholar | **Garnet** (site resident) |

## 8. Boundaries and handoffs

- **Core cast and battle cast.** Their identities, teams, and sprites are owned by [Main quest premise, tone, and optional league](https://github.com/Kedy1ykh/pokemon_world/issues/11) and [Gym, Elite Four, Champion, rival, and ordinary trainer teams](https://github.com/Kedy1ykh/pokemon_world/issues/40). The roster adds none of them. Three generation-quest roles reuse existing battle-cast day jobs (Marlow, Maren, Rhea), not new named cast.
- **Labs.** The four labs use the site residents here plus the core cast: Cobb (archive aide), Cora (Academy librarian, also keeping the Glasshouse's keys), and Tobin (Fossil Lab apprentice); the Glasshouse shares Harborline's resident.
- **Side-quest content.** Per-zone side quests, first-hour side quests, dialogue scripts, and mini-boss identities/teams stay with side-quest content, [First-hour route and tutorial content](https://github.com/Kedy1ykh/pokemon_world/issues/30), and implementation. This roster supplies the named cast and anchors only.
- **Schema and rendering.** The per-quest data schema stays with [Quest and dialogue data schema and authoring tooling](https://github.com/Kedy1ykh/pokemon_world/issues/42); the quest-log/dialogue rendering stays with [Controls, menus, accessibility, and presentation](https://github.com/Kedy1ykh/pokemon_world/issues/26). The 30 names here are inputs to both.
- **Map.** No implementation ticket is added to the map. The up-to-three non-first-hour Site-trial zones remain open.
