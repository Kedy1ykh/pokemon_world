# 10 — Continent layout, route graph, and point-of-interest list

**Ticket:** [Continent layout, route graph, and point-of-interest list](https://github.com/Kedy1ykh/pokemon_world/issues/28) · **Status:** resolved 2026-12-20
**Artifacts:** [schematic](10-continent-layout.svg) · [layout data](10-continent-layout.json) · [validator](10-continent-layout-validate.py)

This note records the continent-layout decisions accepted in #28 and the machine-readable layout that carries the detail. It is a design artifact, not implementation. It builds on [Open-world exploration, traversal, and soft gating](https://github.com/Kedy1ykh/pokemon_world/issues/12), [Continent geography, biomes, and region-inspired zones](https://github.com/Kedy1ykh/pokemon_world/issues/14), [Habitat and acquisition design for all species](https://github.com/Kedy1ykh/pokemon_world/issues/19), [Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20), [Pokémon and battle data model](https://github.com/Kedy1ykh/pokemon_world/issues/24), and [Controls, menus, accessibility, and presentation](https://github.com/Kedy1ykh/pokemon_world/issues/26).

![Troth — continent layout schematic](10-continent-layout.svg)

## 1. Headline decisions

- **Continent.** Troth is one contiguous mainland on a north-up map: ocean to the south and east, Harborline's bay on the south coast, a fjord/cliff north coast, the Spireward Range as a north–south spine through the centre-north, Tideglass's three islands in the southern sea, and no other playable landmasses. The in-world boundary is authored coastline, cliff, or the Tideglass storm/reef line.
- **Macro placement.** The first-hour belt (Hearthplain, Glimmerwood, Mirewood Basin) sits in the south-west; Cinderworks and Cinder Caldera are the south-centre works and volcano; Sunscar is the eastern rain-shadow desert; Canopy Reach is the south-east monsoon coast; Frostveil is the north-west snow/fjord highland; Wayfarer Ruins is the central-west dry plateau; Spireward is the central-north spine; Skyreach is the cloud-sea massif north/north-east above it; Deepreach lies under the Spireward; the Seam lies at Deepreach's bottom; Tideglass is offshore in the southern sea.
- **Borders.** 21 mainland-border edges plus three special connections: Harborline–Tideglass (sea), Spireward–Deepreach (underground), and Deepreach–Seam (chasm).
- **Sub-areas.** 57 overworld sub-areas (3–5 per zone, target 4; Deepreach 5) plus four named instanced interiors: the Glasshouse and the Seam's Warp, Rift, and Inverse. Sub-area names use the fixed landmark/role names plus plain descriptive labels; proper town/outpost names remain deferred to the narrative tickets.
- **Route graph.** 24 primary routes: the 21 mainland-border routes plus the Harborline–Tideglass sea crossing, the Spireward–Deepreach entrance route, and the Deepreach–Seam chasm. The primary road network is the old shrine-road network, partly modernized by the Concord; there is no separate hidden road layer. The old rail line is a walkable corridor and scenery (Harborline port–Mirewood north causeway–Hearthplain millrace–Cinderworks works), with the abandoned Dead Line spur as the Cinderworks–Sunscar route. No ferries and no player rail transit; mainland rivers are bridged, forded, or carried on causeways; Swim/Dive gates only Tideglass as a whole zone. The Spireward Pass is the walkable east–west crossing.
- **Route stones.** The 14 Wayfarer waystones are the “marks”, one per zone at the ancient sites in §7; discovering one makes it a waypoint and a mark.
- **Waypoints.** 60 fast-travel waypoint sites: the 14 settlement/facility sites, the 42 lairs, the Sealed Ruin, the Harborlight, the Steamheart, and the Seam entrance. The other 13 route stones are co-located with lairs or the starter town. Everything else is a POI, not a waypoint; the Glasshouse and the Seam's three layers are instanced and not waypoints; fast travel is disabled inside instanced interiors.
- **Field-healing points.** 14 additional field-healing points, one per zone, at the walkable foot/entrance of the zone's signature landmark (or the fixed Spireward pass), never beyond that landmark's ability gate; on top of the fixed healing services at the 14 settlement/facility sites.
- **Lairs and gates.** The 42 overworld lairs are exactly the [Continent geography](https://github.com/Kedy1ykh/pokemon_world/issues/14) table (one primary plus two secondary per zone), placed in the §5 sub-areas; the gate mapping in §9 follows #14; the Seam entrance is at the bottom of Deepreach beyond the Glide-gated chasm, and the Warp/Rift/Inverse are the three instanced layers.
- **Boundary of this ticket.** Layout level only: zones, borders, sub-areas, routes, POIs, waypoints, healing points, lairs, gates, and the Seam entrance. Per-appearance spawn nodes, `spawnAnchorId` values, item pickups, and shop stock are content/implementation detail handed off (the scope answer in the resolution); see §10.

## 2. Counts at a glance

| Area | Count |
|---|---|
| Zones | 14 (13 mainland plus the Tideglass Archipelago) |
| Overworld sub-areas | 57 (3–5 per zone; target 4; Deepreach 5) |
| Instanced interiors | 4 (the Glasshouse plus the Seam's Warp, Rift, Inverse) |
| Mainland-border edges | 21 |
| Special connections | 3 (Harborline–Tideglass sea; Spireward–Deepreach underground; Deepreach–Seam chasm) |
| Primary routes | 24 |
| Overworld lairs | 42 (one primary plus two secondary per zone) |
| Seam lair layers | 3 (Warp, Rift, Inverse) |
| Route stones | 14 (one per zone) |
| Field-healing points | 14 (one per zone) |
| Settlement/facility healing sites | 14 (1 city, 6 towns, 5 outposts, 1 observatory, 1 League complex) |
| Signature landmarks | 14 (one per zone) |
| Waypoint sites | 60 |
| Gyms | 8 (six towns, Harborline, Cloudspire Observatory) |
| Labs | 4 (the Archivist's archive, Harborline Academy, Sunscar Fossil Lab, the Glasshouse) |
| Field-ability tasks | 4 (bike/dash, Climb, Swim/Dive, Glide) |

## 3. Continent shape, orientation, and zone bands

North is up. The free-exploration continent is deliberately compact: the 13 mainland zones are compressed into the stated 3–5 sub-areas each, the mainland crossing stays 20–40 minutes on foot at base speed, a zone is crossed in a few minutes, and the content is authored rather than generated. The world edge is authored coastline, cliff, or the Tideglass storm/reef line; there is no second landmass, no sky realm beyond Skyreach's peaks, and no deep realm beyond Deepreach and the Seam. Fast travel is the only non-walking transit and goes only to discovered waypoints.

| Zone | Level band | Signature landmark | Settlement/facility | Route stone | Field-healing point |
|---|---|---|---|---|---|
| Hearthplain | 5-10 | The Hearthmark | Hearthplain starter town | The Hearthmark | The Hearthmark |
| Glimmerwood | 8-14 | The Hollowheart | Hollowheart treehouse town | The Moss Shrines | The Hollowheart |
| Mirewood Basin | 8-14 | The Drowned Bell | Mirewood stilt hamlet | The Drowned Bell | The Drowned Bell |
| Harborline | 12-18 | The Harborlight | Harborline | The Old Cemetery | The Harborlight |
| Cinderworks | 15-22 | The Steamheart | Cinderworks industrial town | The Works Tunnels | The Steamheart |
| Cinder Caldera | 20-28 | The Boiling Crown | Cinder Caldera hot-springs town | The Ash Shrine | The Boiling Crown |
| Sunscar Badlands | 18-26 | The Starfall Sinkhole | Sunscar oasis town | The Sun-Tombs | The Starfall Sinkhole |
| Frostveil Highlands | 28-36 | The Aurora Spire | Frostveil ice-fishing town | The Snowbound Ruins | The Aurora Spire |
| Canopy Reach | 24-32 | The Tanglefall | Canopy Reach terraced camp | The Overgrown Temple | The Tanglefall |
| Wayfarer Ruins | 34-44 | The Written Stair | Wayfarer Ruins dig camp | The Written Stair | The Written Stair |
| Spireward Range | 40-50 | The Crown | The Crown (League complex) | The First Marker | The pass field-healing point |
| Deepreach | 52-64 | The Underthroat | Deepreach entrance post | The Sealed Ruin | The Underthroat |
| Skyreach Spires | 48-58 | The Cloudspire | Cloudspire Observatory | The Sky Ruins | The Cloudspire |
| Tideglass Archipelago | 36-46 | The Tideglass Deep | Tideglass fishing hamlet | The Island Shrines | The Tideglass Deep |

## 4. Zone borders

The mainland zone graph is the fixed [Continent geography](https://github.com/Kedy1ykh/pokemon_world/issues/14) zone roster arranged into shared borders. The 21 mainland-border edges are the routes R1–R21 in §6.

| Zone | Mainland borders |
|---|---|
| Hearthplain | Glimmerwood, Mirewood Basin, Cinderworks |
| Glimmerwood | Hearthplain, Frostveil Highlands, Wayfarer Ruins |
| Mirewood Basin | Hearthplain, Harborline, Cinderworks |
| Harborline | Mirewood Basin, Cinderworks, Canopy Reach |
| Cinderworks | Hearthplain, Mirewood Basin, Harborline, Cinder Caldera, Sunscar Badlands |
| Cinder Caldera | Cinderworks, Sunscar Badlands, Spireward Range, Wayfarer Ruins |
| Sunscar Badlands | Cinderworks, Cinder Caldera, Spireward Range, Canopy Reach |
| Frostveil Highlands | Glimmerwood, Wayfarer Ruins, Spireward Range, Skyreach Spires |
| Canopy Reach | Harborline, Sunscar Badlands |
| Wayfarer Ruins | Glimmerwood, Cinder Caldera, Frostveil Highlands, Spireward Range |
| Spireward Range | Cinder Caldera, Sunscar Badlands, Frostveil Highlands, Wayfarer Ruins, Skyreach Spires |
| Deepreach | — |
| Skyreach Spires | Frostveil Highlands, Spireward Range |
| Tideglass Archipelago | — |

**Special connections:** Harborline–Tideglass (sea crossing, Swim/Dive whole-zone gate); Spireward–Deepreach (entrance post at the Spireward's South Foot; the Underthroat descent inside Deepreach is Climb-gated); Deepreach–Seam (Glide chasm; the Seam's three layers are instanced).

## 5. Sub-areas

57 overworld sub-areas (3–5 per zone; Deepreach 5). The hub is the zone's route-graph hub; hubs are marked ●. The 14 settlement/facility sites are listed in §8; all other sub-areas are wild, landmark, or service sites. The lair table in §9 places the 42 lair slots, the route stones are in §7, and the field-healing points are in §8.

| Zone | Sub-area | Hub | Kind | Role |
|---|---|---|---|---|
| Hearthplain | Starter Town | ● | town | Hearthplain starter town: the Hearthmark, the Archivist's archive, starter lab, gym, healing/shops. |
| Hearthplain | Millrace Run |  | wild | Millrace/river, mill, flower meadow; bike/dash task; Millrace Cave lair; bridge to Mirewood; rail to Cinderworks. |
| Hearthplain | Quarry Stair |  | wild | Quarry and stair; Climb task; primary lair Quarry Stair (wild annex of the Hearthmark). |
| Hearthplain | Old Barrow |  | wild | Old barrow, orchards/olive terraces, prairie; secondary lair Old Barrow; road to Glimmerwood. |
| Glimmerwood | Hollowheart | ● | town | Hollowheart treehouse town: gym, healing/shops; Canopy Sail (Glide task); signature landmark; Root Caves below. |
| Glimmerwood | Root Caves |  | wild | Root Caves under the Hollowheart; primary lair. |
| Glimmerwood | Moss Shrines |  | wild | Moss Shrines; secondary lair; roads to Frostveil and Wayfarer Ruins. |
| Glimmerwood | Haunted Grove |  | wild | Haunted Grove; secondary lair. |
| Mirewood Basin | Stilt Hamlet | ● | outpost | Stilt-hamlet service outpost: healing/shop; delta causeway to Harborline. |
| Mirewood Basin | Drowned Bell |  | wild | The Drowned Bell sunken bog shrine; primary lair; signature landmark. |
| Mirewood Basin | Sunken Lock |  | wild | The Sunken Lock sluice; secondary lair; Swim/Dive task site; river bridge to Hearthplain. |
| Mirewood Basin | Bog Sinkhole |  | wild | The Bog Sinkhole; secondary lair; Bloodmoon Fen apex; route to Cinderworks. |
| Harborline | Market/Port | ● | city | Harborline city: market/port, gym, healing/shops, Ball Artisan; bay/beach; roads to Mirewood and Canopy Reach; harbor to Tideglass. |
| Harborline | Harborlight |  | coast | The Harborlight lighthouse, dunes/tidepools/cliffs; signature landmark; Sea Caves primary lair (Swim/Dive). |
| Harborline | Academy/Library |  | city | Harborline Academy lab and library; Glasshouse entrance; Old Cemetery secondary lair. |
| Harborline | Sewers/Works |  | city | Sewers/works; Drowned Tier secondary lair; road/rail to Cinderworks. |
| Cinderworks | Industrial Town | ● | town | Cinderworks industrial town: gym, healing/shops, rail station. |
| Cinderworks | Steamheart |  | wild | The Steamheart geothermal engine tower; signature landmark; Works Tunnels primary lair; road to Cinder Caldera. |
| Cinderworks | Spoil Mines |  | wild | Spoil heaps/mines; Spoil Mines secondary lair; route to Mirewood. |
| Cinderworks | Dead Line |  | wild | Abandoned rail line; Dead Line secondary lair; abandoned rail bed to Sunscar. |
| Cinder Caldera | Hot-Springs Town | ● | town | Cinder Caldera hot-springs town: gym, healing/shops; roads to Cinderworks, Sunscar, Spireward. |
| Cinder Caldera | Boiling Crown |  | wild | The Boiling Crown caldera rim; primary lair; signature landmark; Climb up/Glide down; crater lake. |
| Cinder Caldera | Lava Tubes |  | wild | Lava Tubes; secondary lair; ash fields. |
| Cinder Caldera | Ash Shrine |  | wild | Ash Shrine; secondary lair; old shrine-road to Wayfarer Ruins. |
| Sunscar Badlands | Oasis Town | ● | town | Sunscar oasis town: gym, Sunscar Fossil Lab, healing/shops; roads to Cinder Caldera and Canopy Reach. |
| Sunscar Badlands | Starfall Sinkhole |  | wild | The Starfall Sinkhole under the star observatory; primary lair; signature landmark. |
| Sunscar Badlands | Sun-Tombs |  | wild | The Sun-Tombs; secondary lair. |
| Sunscar Badlands | Bone Quarry |  | wild | The Bone Quarry/fossil dig/abandoned mine; secondary lair; routes to Cinderworks and Spireward. |
| Frostveil Highlands | Ice-Fishing Town | ● | town | Frostveil ice-fishing town: gym, healing/shops; hot springs; frozen lake. |
| Frostveil Highlands | Aurora Spire |  | wild | The Aurora Spire glacier peak; primary lair; signature landmark; Climb (glacier shelves). |
| Frostveil Highlands | Ice Caves |  | wild | Ice Caves; secondary lair; fjord coast/boreal forest. |
| Frostveil Highlands | Snowbound Ruins |  | wild | Snowbound Ruins; secondary lair; roads to Glimmerwood, Wayfarer Ruins, Spireward, Skyreach. |
| Canopy Reach | Terraced Camp | ● | outpost | Terraced-camp service outpost: healing/shop; terraced farms; roads to Harborline and Sunscar. |
| Canopy Reach | Tanglefall |  | wild | The Tanglefall waterfall staircase; primary lair; signature landmark. |
| Canopy Reach | Canopy Cave |  | wild | Canopy Cave; secondary lair. |
| Canopy Reach | Overgrown Temple |  | wild | Overgrown Temple; secondary lair. |
| Wayfarer Ruins | Dig Camp | ● | outpost | Wayfarer Ruins dig-camp service outpost: healing/shop. |
| Wayfarer Ruins | Written Stair |  | wild | The Written Stair script ascent to the summit altar; primary lair; signature landmark; roads to Glimmerwood, Frostveil, Spireward. |
| Wayfarer Ruins | Tombs |  | wild | The Tombs; secondary lair; road to Cinder Caldera. |
| Wayfarer Ruins | Lunar/Solar Observatory |  | wild | Lunar/Solar Observatory terrace; secondary lair; dream/psychic anchor. |
| Spireward Range | South Foot | ● | wild | South Foot approach: First Marker secondary lair; Deepreach entrance post; roads to Cinder Caldera and Wayfarer Ruins. |
| Spireward Range | Pass |  | pass | Spireward Pass: walkable east-west crossing; pass field-healing point; Pass Caves secondary lair; roads to Sunscar, Frostveil, Skyreach. |
| Spireward Range | Upper Range |  | wild | Upper Range: Climb-gated; Crown Shrine primary lair. |
| Spireward Range | Crown |  | league | The Crown: highest plateau; League complex, healing/shop; badges gate entry; Climb-gated approach. |
| Deepreach | Entrance Post | ● | outpost | Entrance research-post service outpost: healing/shop; surface mouth at the Spireward's South Foot. |
| Deepreach | Underthroat |  | wild | The Underthroat vertical descent; primary lair; signature landmark; Climb-gated. |
| Deepreach | Crystal Gallery |  | wild | Crystal Gallery; secondary lair; chargestone/limestone crystals. |
| Deepreach | Underground Lake |  | wild | Underground Lake; secondary lair; flooded levels require Swim/Dive. |
| Deepreach | Sealed Ruin/Seam Approach |  | wild | Sealed Ruin and Seam Approach; sealed ruin (route stone); chasm to the Seam (Glide). |
| Skyreach Spires | Cloudspire Observatory | ● | observatory | Cloudspire Observatory: base approach, eighth gym, healing/shop; roads to Frostveil and Spireward. |
| Skyreach Spires | Cloudspire |  | wild | The Cloudspire wild spire; primary lair; signature landmark; Climb (spires). |
| Skyreach Spires | Meteor Field |  | wild | Meteor Field; secondary lair; Glide. |
| Skyreach Spires | Sky Ruins |  | wild | Sky Ruins; secondary lair; Glide. |
| Tideglass Archipelago | Fishing Hamlet | ● | outpost | Fishing-hamlet service outpost: healing/shop; open-sea arrival. |
| Tideglass Archipelago | Tideglass Deep |  | wild | The Tideglass Deep blue hole/trench; primary lair; signature landmark; Dive. |
| Tideglass Archipelago | Island Shrines |  | wild | Island Shrines; secondary lair; Swim/Dive (zone). |
| Tideglass Archipelago | Storm-Wreck |  | wild | Storm-Wreck and storm-island overlook; secondary lair; Swim/Dive (zone); overlook Glide. |

**Instanced interiors (4):**

| Interior | Kind | Zone | Entrance sub-area | Notes |
|---|---|---|---|---|
| The Glasshouse | conservatory | Harborline | Academy/Library | Four curated biomes (savanna, coastal, canyon, polar); eight fixed-level exhibits. |
| The Warp | Seam layer | Deepreach | Sealed Ruin/Seam Approach | Ultra Space breach; 10 Ultra Beast wild roots; the deep-sea pod needs Dive. |
| The Rift | Seam layer | Deepreach | Sealed Ruin/Seam Approach | Time/space rift; 20 Paradox wild roots. |
| The Inverse | Seam layer | Deepreach | Sealed Ruin/Seam Approach | Reverse/otherworld; unique-quest encounters only; no wild roots. |

The Glasshouse is an instanced sub-area of Harborline (entrance in Academy/Library), not a zone and not one of the 57 overworld sub-areas. The Warp, Rift, and Inverse are the three instanced Seam layers. The Seam is not a zone and adds no overworld sub-areas.

## 6. Route graph

24 primary routes. R1–R21 are the 21 mainland-border routes; R22–R24 are the three special connections. Route IDs are the machine-readable keys in the layout JSON; route names remain descriptive working labels and proper route names are narrative handoff.

| Route | Gateway sub-areas | Type | Gates | Notes |
|---|---|---|---|---|
| R1 | Hearthplain — Old Barrow ↔ Glimmerwood — Hollowheart | road | — | streams bridged/forded |
| R2 | Hearthplain — Millrace Run ↔ Mirewood Basin — Sunken Lock | road/bridge | — | Millrace river bridge/sluice |
| R3 | Hearthplain — Millrace Run ↔ Cinderworks — Industrial Town | road/rail | — | old rail corridor; walkable alongside |
| R4 | Glimmerwood — Moss Shrines ↔ Frostveil Highlands — Snowbound Ruins | trail | — | road/trail into the snowline |
| R5 | Glimmerwood — Moss Shrines ↔ Wayfarer Ruins — Written Stair | old road | — | shrine-road up to the plateau |
| R6 | Mirewood Basin — Stilt Hamlet ↔ Harborline — Market/Port | causeway | — | delta causeway/bridge |
| R7 | Mirewood Basin — Bog Sinkhole ↔ Cinderworks — Spoil Mines | trail | — | bog/works edge path |
| R8 | Harborline — Sewers/Works ↔ Cinderworks — Industrial Town | road/rail | — | works road + rail |
| R9 | Harborline — Market/Port ↔ Canopy Reach — Terraced Camp | road | — | coastal road |
| R10 | Cinderworks — Steamheart ↔ Cinder Caldera — Hot-Springs Town | road | — | — |
| R11 | Cinderworks — Dead Line ↔ Sunscar Badlands — Bone Quarry | old rail bed | — | abandoned Dead Line spur |
| R12 | Cinder Caldera — Hot-Springs Town ↔ Sunscar Badlands — Oasis Town | road | — | across the ash fields |
| R13 | Cinder Caldera — Hot-Springs Town ↔ Spireward Range — South Foot | road | — | up to the range's south foot |
| R14 | Cinder Caldera — Ash Shrine ↔ Wayfarer Ruins — Tombs | old road | — | shrine-road up the plateau |
| R15 | Sunscar Badlands — Bone Quarry ↔ Spireward Range — Pass | canyon trail | — | — |
| R16 | Sunscar Badlands — Oasis Town ↔ Canopy Reach — Terraced Camp | road/trail | — | — |
| R17 | Frostveil Highlands — Snowbound Ruins ↔ Wayfarer Ruins — Written Stair | high trail | — | — |
| R18 | Frostveil Highlands — Snowbound Ruins ↔ Spireward Range — Pass | high trail | — | — |
| R19 | Frostveil Highlands — Snowbound Ruins ↔ Skyreach Spires — Cloudspire Observatory | high trail | — | to the Skyreach base |
| R20 | Wayfarer Ruins — Written Stair ↔ Spireward Range — South Foot | old road | — | — |
| R21 | Spireward Range — Pass ↔ Skyreach Spires — Cloudspire Observatory | high trail | — | to the Skyreach base |
| R22 | Harborline — Market/Port ↔ Tideglass Archipelago — Fishing Hamlet | sea | Swim/Dive | open-sea crossing; whole-zone gate; no ferry |
| R23 | Spireward Range — South Foot ↔ Deepreach — Entrance Post | underground | — | surface mouth; Underthroat Climb-gated inside Deepreach |
| R24 | Deepreach — Sealed Ruin/Seam Approach ↔ the Seam entrance | chasm | Glide | chasm crossing to the Seam; Seam layers instanced |

**Internal links.** Each zone hub connects to its other sub-areas; Spireward and Deepreach are chains. The complete link list is:

- Hearthplain: Millrace Run–Starter Town
- Hearthplain: Quarry Stair–Starter Town
- Hearthplain: Old Barrow–Starter Town
- Glimmerwood: Hollowheart–Root Caves
- Glimmerwood: Hollowheart–Moss Shrines
- Glimmerwood: Haunted Grove–Hollowheart
- Mirewood Basin: Stilt Hamlet–Sunken Lock
- Mirewood Basin: Drowned Bell–Stilt Hamlet
- Mirewood Basin: Bog Sinkhole–Stilt Hamlet
- Harborline: Market/Port–Sewers/Works
- Harborline: Harborlight–Market/Port
- Harborline: Academy/Library–Market/Port
- Cinderworks: Industrial Town–Steamheart
- Cinderworks: Industrial Town–Spoil Mines
- Cinderworks: Dead Line–Industrial Town
- Cinder Caldera: Hot-Springs Town–Lava Tubes
- Cinder Caldera: Boiling Crown–Hot-Springs Town
- Cinder Caldera: Ash Shrine–Hot-Springs Town
- Sunscar Badlands: Oasis Town–Starfall Sinkhole
- Sunscar Badlands: Oasis Town–Sun-Tombs
- Sunscar Badlands: Bone Quarry–Oasis Town
- Frostveil Highlands: Ice-Fishing Town–Snowbound Ruins
- Frostveil Highlands: Aurora Spire–Ice-Fishing Town
- Frostveil Highlands: Ice Caves–Ice-Fishing Town
- Canopy Reach: Tanglefall–Terraced Camp
- Canopy Reach: Canopy Cave–Terraced Camp
- Canopy Reach: Overgrown Temple–Terraced Camp
- Wayfarer Ruins: Dig Camp–Written Stair
- Wayfarer Ruins: Dig Camp–Tombs
- Wayfarer Ruins: Dig Camp–Lunar/Solar Observatory
- Spireward Range: Pass–South Foot
- Spireward Range: Pass–Upper Range
- Spireward Range: Crown–Upper Range
- Deepreach: Entrance Post–Underthroat
- Deepreach: Crystal Gallery–Underthroat
- Deepreach: Crystal Gallery–Underground Lake
- Deepreach: Crystal Gallery–Sealed Ruin/Seam Approach
- Skyreach Spires: Cloudspire Observatory–Meteor Field
- Skyreach Spires: Cloudspire Observatory–Sky Ruins
- Skyreach Spires: Cloudspire–Cloudspire Observatory
- Tideglass Archipelago: Fishing Hamlet–Tideglass Deep
- Tideglass Archipelago: Fishing Hamlet–Island Shrines
- Tideglass Archipelago: Fishing Hamlet–Storm-Wreck

**Rail corridor.** One old line: Harborline port (Market/Port) → Mirewood north causeway (Stilt Hamlet/Sunken Lock) → Hearthplain millrace (Millrace Run) → Cinderworks works (Industrial Town), plus the abandoned Dead Line spur (Cinderworks Dead Line → Sunscar Bone Quarry). It is scenery and a walkable corridor only; there is no player-operated train. The line crosses Mirewood because Harborline and Hearthplain do not share a border.

**Rivers and the pass.** Mainland rivers are crossed only by bridges, fords, or causeways; Swim/Dive never gates a mainland zone. Examples: the Glimmerwood streams and the Millrace river on R1/R2; the Mirewood delta causeway on R6; the Harborline–Canopy coastal river mouth on R9; the Canopy Tanglefall stairs; the Frostveil fjord and alpine streams; the Spireward Pass streams. The Spireward Pass is the walkable east–west crossing: R15, R18, and R21 enter the Pass; R13 and R20 enter the South Foot; the internal South Foot–Pass link is walkable, and the Pass–Upper Range link is Climb-gated. The pass field-healing point and the Pass Caves lair sit there.

**Sea and underground.** R22 is the only sea route: the open-sea crossing from Harborline's harbor (Market/Port) to the Tideglass fishing hamlet, gated by Swim/Dive for the whole zone; there is no ferry. Within Tideglass, travel between the fishing hamlet and the Deep/Island Shrines/Storm-Wreck is Swim/Dive; the storm-island overlook is Glide. R23 is the walkable Spireward–Deepreach route to the entrance post at the South Foot; the Underthroat descent inside Deepreach is Climb-gated. R24 is the Glide-gated chasm from the Sealed Ruin/Seam Approach to the Seam entrance; the Warp, Rift, and Inverse are instanced.

**Field-ability task sites** (fixed in #14, placed here): bike/dash at the Millrace Run (Hearthplain); Climb at the Quarry Stair (Hearthplain); Swim/Dive at the Sunken Lock (Mirewood Basin); Glide at the Canopy Sail at the Hollowheart (Glimmerwood). All four sit in the first-hour belt; their gates are in §9.

## 7. Route stones, waypoints, and fast travel

**Route stones.** The 14 route stones are the Wayfarers' waystones — the “marks” — one per zone at an ancient site. Discovering one makes it a waypoint and a main-quest mark. The primary route network is the old shrine-road network (partly modernized by the Concord); there is no separate hidden shrine-road layer. Proper mark names and chapter use stay with the main-quest content tickets; this ticket fixes the sites.

| Zone | Route stone site | Sub-area | Notes |
|---|---|---|---|
| Hearthplain | The Hearthmark | Starter Town | Founding-era waystone in the starter town. |
| Glimmerwood | The Moss Shrines | Moss Shrines | Ancient mossy shrines. |
| Mirewood Basin | The Drowned Bell | Drowned Bell | Sunken bog shrine. |
| Harborline | The Old Cemetery | Academy/Library | Old burial ground at the city's edge. |
| Cinderworks | The Works Tunnels | Steamheart | Old energy vein under the Steamheart. |
| Cinder Caldera | The Ash Shrine | Ash Shrine | Ancient shrine on the ash fields. |
| Sunscar Badlands | The Sun-Tombs | Sun-Tombs | Ancient tombs. |
| Frostveil Highlands | The Snowbound Ruins | Snowbound Ruins | Ancient ruins in the snowfield. |
| Canopy Reach | The Overgrown Temple | Overgrown Temple | Ancient jungle temple. |
| Wayfarer Ruins | The Written Stair | Written Stair | Script-carved ascent. |
| Spireward Range | The First Marker | South Foot | Ancient marker at the range's south foot. |
| Deepreach | The Sealed Ruin | Sealed Ruin/Seam Approach | Sealed ruin in the deep underdepths. |
| Skyreach Spires | The Sky Ruins | Sky Ruins | Ancient ruins of the sky. |
| Tideglass Archipelago | The Island Shrines | Island Shrines | Ancient shrines of the archipelago. |

**Waypoints.** Fast-travel waypoints are the visited sites in five sets: the 14 settlement/facility sites, the 42 lairs, the 14 route stones, the 14 signature landmarks, and the Seam entrance. After deduplication that is 60 waypoint sites: the 14 settlements, the 42 lairs, the Sealed Ruin route stone, the Harborlight, the Steamheart, and the Seam entrance. The other 13 route stones are co-located with lairs or the starter town. Everything else is a POI, not a waypoint: the Glasshouse, the Seam's three layers, the Spireward Pass as such, the plain labs/services/field-healing points, and non-landmark sub-areas (for example Millrace Run, Harborline Academy/Library and Sewers/Works as such, the Spireward South Foot as such). Fast travel remains disabled inside instanced interiors.

| Zone | Waypoint site | Category | Sub-area |
|---|---|---|---|
| Harborline | Harborline | settlement/facility | Market/Port |
| Hearthplain | Hearthplain starter town | settlement/facility | Starter Town |
| Glimmerwood | Hollowheart treehouse town | settlement/facility | Hollowheart |
| Cinderworks | Cinderworks industrial town | settlement/facility | Industrial Town |
| Cinder Caldera | Cinder Caldera hot-springs town | settlement/facility | Hot-Springs Town |
| Sunscar Badlands | Sunscar oasis town | settlement/facility | Oasis Town |
| Frostveil Highlands | Frostveil ice-fishing town | settlement/facility | Ice-Fishing Town |
| Mirewood Basin | Mirewood stilt hamlet | settlement/facility | Stilt Hamlet |
| Canopy Reach | Canopy Reach terraced camp | settlement/facility | Terraced Camp |
| Wayfarer Ruins | Wayfarer Ruins dig camp | settlement/facility | Dig Camp |
| Deepreach | Deepreach entrance post | settlement/facility | Entrance Post |
| Tideglass Archipelago | Tideglass fishing hamlet | settlement/facility | Fishing Hamlet |
| Skyreach Spires | Cloudspire Observatory | settlement/facility | Cloudspire Observatory |
| Spireward Range | The Crown (League complex) | settlement/facility | Crown |
| Hearthplain | Quarry Stair | lair | Quarry Stair |
| Hearthplain | Old Barrow | lair | Old Barrow |
| Hearthplain | Millrace Cave | lair | Millrace Run |
| Glimmerwood | Root Caves | lair | Root Caves |
| Glimmerwood | Moss Shrines | lair | Moss Shrines |
| Glimmerwood | Haunted Grove | lair | Haunted Grove |
| Mirewood Basin | Drowned Bell | lair | Drowned Bell |
| Mirewood Basin | Sunken Lock | lair | Sunken Lock |
| Mirewood Basin | Bog Sinkhole | lair | Bog Sinkhole |
| Harborline | Sea Caves | lair | Harborlight |
| Harborline | Old Cemetery | lair | Academy/Library |
| Harborline | Drowned Tier | lair | Sewers/Works |
| Cinderworks | Works Tunnels | lair | Steamheart |
| Cinderworks | Spoil Mines | lair | Spoil Mines |
| Cinderworks | Dead Line | lair | Dead Line |
| Cinder Caldera | Boiling Crown | lair | Boiling Crown |
| Cinder Caldera | Lava Tubes | lair | Lava Tubes |
| Cinder Caldera | Ash Shrine | lair | Ash Shrine |
| Sunscar Badlands | Starfall Sinkhole | lair | Starfall Sinkhole |
| Sunscar Badlands | Sun-Tombs | lair | Sun-Tombs |
| Sunscar Badlands | Bone Quarry | lair | Bone Quarry |
| Frostveil Highlands | Aurora Spire | lair | Aurora Spire |
| Frostveil Highlands | Ice Caves | lair | Ice Caves |
| Frostveil Highlands | Snowbound Ruins | lair | Snowbound Ruins |
| Canopy Reach | Tanglefall | lair | Tanglefall |
| Canopy Reach | Canopy Cave | lair | Canopy Cave |
| Canopy Reach | Overgrown Temple | lair | Overgrown Temple |
| Wayfarer Ruins | Written Stair | lair | Written Stair |
| Wayfarer Ruins | Tombs | lair | Tombs |
| Wayfarer Ruins | Lunar/Solar Observatory | lair | Lunar/Solar Observatory |
| Spireward Range | Crown Shrine | lair | Upper Range |
| Spireward Range | Pass Caves | lair | Pass |
| Spireward Range | First Marker | lair | South Foot |
| Deepreach | Underthroat | lair | Underthroat |
| Deepreach | Crystal Gallery | lair | Crystal Gallery |
| Deepreach | Underground Lake | lair | Underground Lake |
| Skyreach Spires | Cloudspire | lair | Cloudspire |
| Skyreach Spires | Meteor Field | lair | Meteor Field |
| Skyreach Spires | Sky Ruins | lair | Sky Ruins |
| Tideglass Archipelago | Tideglass Deep | lair | Tideglass Deep |
| Tideglass Archipelago | Island Shrines | lair | Island Shrines |
| Tideglass Archipelago | Storm-Wreck | lair | Storm-Wreck |
| Deepreach | The Sealed Ruin | route stone | Sealed Ruin/Seam Approach |
| Harborline | The Harborlight | signature landmark | Harborlight |
| Cinderworks | The Steamheart | signature landmark | Steamheart |
| Deepreach | The Seam entrance | seam entrance | Sealed Ruin/Seam Approach |

## 8. Field-healing points and settlement healing

**Field-healing points.** One additional field-healing point per zone, at the walkable foot/entrance of the zone's signature landmark (or the fixed Spireward pass), never beyond that landmark's ability gate. Hearthplain, Glimmerwood, and Harborline sit at their settlement landmarks (in addition to the settlement healing service); Deepreach, Skyreach, and Tideglass sit before the landmark's Climb/Dive gate. Field-healing points are not waypoints by themselves.

| Zone | Field-healing point | Sub-area | Position |
|---|---|---|---|
| Hearthplain | The Hearthmark | Starter Town | at the landmark in the starter town |
| Glimmerwood | The Hollowheart | Hollowheart | at the treehouse town |
| Mirewood Basin | The Drowned Bell | Drowned Bell | at the shrine's approach |
| Harborline | The Harborlight | Harborlight | at the lighthouse |
| Cinderworks | The Steamheart | Steamheart | at the engine tower's base |
| Cinder Caldera | The Boiling Crown | Boiling Crown | at the walkable foot of the rim |
| Sunscar Badlands | The Starfall Sinkhole | Starfall Sinkhole | at the sinkhole/observatory rim |
| Frostveil Highlands | The Aurora Spire | Aurora Spire | at the foot of the glacier shelves |
| Canopy Reach | The Tanglefall | Tanglefall | at the waterfall-stair foot |
| Wayfarer Ruins | The Written Stair | Written Stair | at the stair's foot |
| Spireward Range | The pass field-healing point | Pass | at the Spireward Pass (fixed) |
| Deepreach | The Underthroat | Underthroat | at the top landing/entrance |
| Skyreach Spires | The Cloudspire | Cloudspire | at the spire's foot (base approach) |
| Tideglass Archipelago | The Tideglass Deep | Tideglass Deep | at the reef-island shelter |

**Settlement/facility healing sites.** Every city, town, outpost, gym venue, and the League complex has healing and a supply shop (fixed in #14/#20). The 14 sites are:

| Site | Kind | Zone | Sub-area | Gym | Lab | Notes |
|---|---|---|---|---|---|---|
| Harborline | city | Harborline | Market/Port | yes | — | Ball Artisan; harbor to Tideglass; city sub-areas Market/Port, Harborlight, Academy/Library, Sewers/Works. |
| Hearthplain starter town | town | Hearthplain | Starter Town | yes | The Archivist's archive and starter lab | The Hearthmark. |
| Hollowheart treehouse town | town | Glimmerwood | Hollowheart | yes | — | The Canopy Sail (Glide task). |
| Cinderworks industrial town | town | Cinderworks | Industrial Town | yes | — | Rail station. |
| Cinder Caldera hot-springs town | town | Cinder Caldera | Hot-Springs Town | yes | — | — |
| Sunscar oasis town | town | Sunscar Badlands | Oasis Town | yes | Sunscar Fossil Lab | — |
| Frostveil ice-fishing town | town | Frostveil Highlands | Ice-Fishing Town | yes | — | — |
| Mirewood stilt hamlet | outpost | Mirewood Basin | Stilt Hamlet | — | — | — |
| Canopy Reach terraced camp | outpost | Canopy Reach | Terraced Camp | — | — | — |
| Wayfarer Ruins dig camp | outpost | Wayfarer Ruins | Dig Camp | — | — | — |
| Deepreach entrance post | outpost | Deepreach | Entrance Post | — | — | Surface mouth at the Spireward's South Foot. |
| Tideglass fishing hamlet | outpost | Tideglass Archipelago | Fishing Hamlet | — | — | Open-sea arrival. |
| Cloudspire Observatory | observatory | Skyreach Spires | Cloudspire Observatory | yes | — | Research shop (Ability Capsule/Patch and the 21 mints). |
| The Crown (League complex) | league | Spireward Range | Crown | — | — | Fixed 55-70 League challenge; badges gate entry. |

That gives 28 healing points in total: 14 settlement/facility services plus 14 field-healing points. The four labs are the Archivist's archive (Starter Town), Harborline Academy (Academy/Library), Sunscar Fossil Lab (Oasis Town), and the Glasshouse (instanced; entrance in Academy/Library). The eight gyms are the six towns, Harborline, and the Cloudspire Observatory.

## 9. Lairs, gates, and the Seam

**Lairs.** The 42 overworld lairs are exactly the [Continent geography](https://github.com/Kedy1ykh/pokemon_world/issues/14) table: one primary plus two secondary per zone, placed in the sub-areas below. Lairs are visible landmarks enterable at any character level; an ability gate may guard the approach but not the encounter; defeat or fleeing returns the player to the last healing point and the instance stays; no lair sits in a settlement or the League complex; per-species assignment and encounter interiors stay with the generation-batch tickets [Generation I](https://github.com/Kedy1ykh/pokemon_world/issues/31) through [Generation IX](https://github.com/Kedy1ykh/pokemon_world/issues/39).

| Zone | Lair | Slot | Sub-area | Field-ability gates |
|---|---|---|---|---|
| Hearthplain | Quarry Stair | primary | Quarry Stair | — |
| Hearthplain | Old Barrow | secondary | Old Barrow | — |
| Hearthplain | Millrace Cave | secondary | Millrace Run | — |
| Glimmerwood | Root Caves | primary | Root Caves | — |
| Glimmerwood | Moss Shrines | secondary | Moss Shrines | — |
| Glimmerwood | Haunted Grove | secondary | Haunted Grove | — |
| Mirewood Basin | Drowned Bell | primary | Drowned Bell | — |
| Mirewood Basin | Sunken Lock | secondary | Sunken Lock | — |
| Mirewood Basin | Bog Sinkhole | secondary | Bog Sinkhole | — |
| Harborline | Sea Caves | primary | Harborlight | Swim/Dive |
| Harborline | Old Cemetery | secondary | Academy/Library | — |
| Harborline | Drowned Tier | secondary | Sewers/Works | — |
| Cinderworks | Works Tunnels | primary | Steamheart | — |
| Cinderworks | Spoil Mines | secondary | Spoil Mines | — |
| Cinderworks | Dead Line | secondary | Dead Line | — |
| Cinder Caldera | Boiling Crown | primary | Boiling Crown | Climb (rim), Glide (rim descent) |
| Cinder Caldera | Lava Tubes | secondary | Lava Tubes | — |
| Cinder Caldera | Ash Shrine | secondary | Ash Shrine | — |
| Sunscar Badlands | Starfall Sinkhole | primary | Starfall Sinkhole | — |
| Sunscar Badlands | Sun-Tombs | secondary | Sun-Tombs | — |
| Sunscar Badlands | Bone Quarry | secondary | Bone Quarry | — |
| Frostveil Highlands | Aurora Spire | primary | Aurora Spire | Climb (glacier shelves) |
| Frostveil Highlands | Ice Caves | secondary | Ice Caves | — |
| Frostveil Highlands | Snowbound Ruins | secondary | Snowbound Ruins | — |
| Canopy Reach | Tanglefall | primary | Tanglefall | — |
| Canopy Reach | Canopy Cave | secondary | Canopy Cave | — |
| Canopy Reach | Overgrown Temple | secondary | Overgrown Temple | — |
| Wayfarer Ruins | Written Stair | primary | Written Stair | — |
| Wayfarer Ruins | Tombs | secondary | Tombs | — |
| Wayfarer Ruins | Lunar/Solar Observatory | secondary | Lunar/Solar Observatory | — |
| Spireward Range | Crown Shrine | primary | Upper Range | Climb (upper range) |
| Spireward Range | Pass Caves | secondary | Pass | — |
| Spireward Range | First Marker | secondary | South Foot | — |
| Deepreach | Underthroat | primary | Underthroat | Climb |
| Deepreach | Crystal Gallery | secondary | Crystal Gallery | Climb (via Underthroat) |
| Deepreach | Underground Lake | secondary | Underground Lake | Climb (via Underthroat), Swim/Dive (flooded levels) |
| Skyreach Spires | Cloudspire | primary | Cloudspire | Climb (spires) |
| Skyreach Spires | Meteor Field | secondary | Meteor Field | Glide |
| Skyreach Spires | Sky Ruins | secondary | Sky Ruins | Glide |
| Tideglass Archipelago | Tideglass Deep | primary | Tideglass Deep | Swim/Dive (zone), Dive (deep water) |
| Tideglass Archipelago | Island Shrines | secondary | Island Shrines | Swim/Dive (zone) |
| Tideglass Archipelago | Storm-Wreck | secondary | Storm-Wreck | Swim/Dive (zone) |

Harborline's three lairs are the city's outlying annexes: the Sea Caves at the Harborlight cliffs, the Old Cemetery at the Academy/Library edge, and the Drowned Tier beneath the Sewers/Works; none sits inside the settlement hub.

**Gates.** The gate mapping follows [Continent geography](https://github.com/Kedy1ykh/pokemon_world/issues/14) exactly:

| Ability | Task site | Opens |
|---|---|---|
| Bike/dash | the Millrace Run (Hearthplain) | No gate; baseline speed |
| Climb | the Quarry Stair (Hearthplain) | Spireward Upper Range and Crown approach (Crown Shrine lair; League complex approach)<br>Skyreach's spires (Cloudspire lair; Cloudspire Observatory gym)<br>Deepreach's Underthroat descent (Underthroat lair; Crystal Gallery, Underground Lake and Sealed Ruin below it)<br>Frostveil's glacier shelves (Aurora Spire lair)<br>Cinder Caldera's rim (Boiling Crown lair) |
| Swim/Dive | the Sunken Lock (Mirewood Basin) | Tideglass Archipelago's whole zone (open-sea crossing) and its reef/blue-hole/trench and sea caves (Tideglass Deep, Island Shrines, Storm-Wreck)<br>Deepreach's flooded lower levels (Underground Lake)<br>Harborline's sea caves (Sea Caves lair)<br>the Warp's deep-sea pod |
| Glide | the Canopy Sail at the Hollowheart (Glimmerwood) | Skyreach's far sky ruins and Meteor Field (Sky Ruins and Meteor Field lairs)<br>Deepreach's chasm crossing to the Seam (Seam entrance)<br>Cinder Caldera's rim descent (Boiling Crown sub-area)<br>Tideglass's storm-island overlook (Storm-Wreck sub-area) |

- **No ability gate:** all other lairs, including the Drowned Tier (Sewers/Works) and the Ice Caves (Frostveil). The seven town/city gyms and all settlement/outpost/observatory services are also open; the Cloudspire Observatory is the one gym behind Climb (it sits on the spires). The League complex's approach is Climb-gated; badges gate entry inside.
- **Seam entrance:** at the bottom of Deepreach, in the Sealed Ruin/Seam Approach sub-area, beyond the Glide-gated chasm. It is a visited waypoint. The three instanced lair layers are **the Warp** (10 Ultra Beast wild roots; the deep-sea pod needs Dive), **the Rift** (20 Paradox wild roots), and **the Inverse** (unique-quest encounters only; no wild roots). Fast travel is disabled inside the layers; there is no shop (Deepreach stocks); the Seam is band 60–70 and adds no overworld sub-areas.

## 10. Handoffs and out of scope

- **Spawn nodes, spawnAnchorId values, item pickups, and shop stock** are content/implementation detail, per the scope answer in the resolution. The layout fixes the zones, sub-areas, POIs, waypoints, healing points, lairs, and gates they sit in; the per-appearance placement is handed to the content layer. The data-model handoff ([Pokémon and battle data model](https://github.com/Kedy1ykh/pokemon_world/issues/24)) and the economy handoff ([Progression, catching, and battle economy](https://github.com/Kedy1ykh/pokemon_world/issues/20)) at that level are not resolved here; the named sites (for example the Tombs, the Written Stair, the Lunar/Solar Observatory, the Cloudspire Observatory, Harborline) are in the POI tables above.
- **Per-species lair assignment, encounter interiors, and quest beats** stay with the generation-batch tickets (#31–#39) and [Legendary and Mythical quest framework](https://github.com/Kedy1ykh/pokemon_world/issues/17).
- **Main-quest mark names, chapter use, and scene content** stay with the narrative/world-content work ([Main quest premise, tone, and optional league](https://github.com/Kedy1ykh/pokemon_world/issues/11)); the 14 stones are placed here.
- **First-hour route and tutorial content** stay with [First-hour route and tutorial content](https://github.com/Kedy1ykh/pokemon_world/issues/30); it uses the three belt sub-areas and the four task sites above.
- **Supporting cast and NPC roster** stay with [Supporting cast and NPC roster](https://github.com/Kedy1ykh/pokemon_world/issues/41); **gym/Elite Four/Champion/rival/ordinary trainer teams** stay with [Gym, Elite Four, Champion, rival, and ordinary trainer teams](https://github.com/Kedy1ykh/pokemon_world/issues/40); **side-quest content** stays with [Side-quest system and open-world narrative density](https://github.com/Kedy1ykh/pokemon_world/issues/22) and content authoring.
- **Map presentation, controls, fog-of-war UI, and fast-travel interaction** stay with [Controls, menus, accessibility, and presentation](https://github.com/Kedy1ykh/pokemon_world/issues/26); this ticket supplies the POI/waypoint/lair/fast-travel data.
- **Runtime data schema, IDs, chunks, and validation** stay with [Pokémon and battle data model](https://github.com/Kedy1ykh/pokemon_world/issues/24); this note's JSON is the layout layer, not the runtime schema.
- **Out of scope:** implementation of the game; final game-art maps, in-engine tiles, and full route-map art; per-appearance spawn nodes, `spawnAnchorId` values, item pickups, and shop stock; battle gimmicks, multiplayer, and the other map-wide out-of-scope items already listed on the map.
- No new tickets were created by this resolution; the map's fog is unchanged.

## 11. Validation

Run from the repo root:

```text
python3 research/10-continent-layout-validate.py
```

The validator reads `research/10-continent-layout.json` and checks the 14 zones and bands, 57 overworld sub-areas with 3–5 per zone, the 4 instanced interiors, the 14 signature landmarks, the 14 route stones, the 14 field-healing points, the 14 settlement/facility sites with 8 gyms and 4 labs, the 42 lairs (one primary plus two secondary per zone), the 60 waypoint sites, the 24 routes (21 mainland borders plus the three special connections), the internal links and zone connectivity, the four field-ability tasks and gate mapping, and the Seam entrance/layers. It exits 0 only when every check passes.

