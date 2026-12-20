#!/usr/bin/env python3
"""Validate the Troth continent-layout artifacts.

Run from the repo root:
    python3 research/10-continent-layout-validate.py

The script reads research/10-continent-layout.json and checks the fixed
decision set accepted in issue #28: 14 zones and bands, 57 overworld
sub-areas, 4 instanced interiors, 14 signature landmarks, 14 route stones,
14 field-healing points, 14 settlement/facility sites (8 gyms, 4 labs),
42 overworld lairs, 60 waypoint sites, 24 routes, the internal links and
zone connectivity, the four field-ability tasks, the gate mapping, and the
Seam entrance/layers. It exits 0 only when every check passes.
"""
from __future__ import annotations

import json
import sys
from collections import Counter, defaultdict, deque
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = json.loads((HERE / "10-continent-layout.json").read_text(encoding="utf-8"))

EXPECTED_BANDS = {
    "Hearthplain": "5-10", "Glimmerwood": "8-14", "Mirewood Basin": "8-14",
    "Harborline": "12-18", "Cinderworks": "15-22", "Sunscar Badlands": "18-26",
    "Cinder Caldera": "20-28", "Canopy Reach": "24-32", "Frostveil Highlands": "28-36",
    "Wayfarer Ruins": "34-44", "Tideglass Archipelago": "36-46", "Spireward Range": "40-50",
    "Skyreach Spires": "48-58", "Deepreach": "52-64",
}
EXPECTED_SIGNATURES = {
    "Hearthplain": "The Hearthmark", "Glimmerwood": "The Hollowheart",
    "Mirewood Basin": "The Drowned Bell", "Harborline": "The Harborlight",
    "Cinderworks": "The Steamheart", "Cinder Caldera": "The Boiling Crown",
    "Sunscar Badlands": "The Starfall Sinkhole", "Frostveil Highlands": "The Aurora Spire",
    "Canopy Reach": "The Tanglefall", "Wayfarer Ruins": "The Written Stair",
    "Spireward Range": "The Crown", "Deepreach": "The Underthroat",
    "Skyreach Spires": "The Cloudspire", "Tideglass Archipelago": "The Tideglass Deep",
}
EXPECTED_SUB_AREAS = {
    "Hearthplain": ["Starter Town", "Millrace Run", "Quarry Stair", "Old Barrow"],
    "Glimmerwood": ["Hollowheart", "Root Caves", "Moss Shrines", "Haunted Grove"],
    "Mirewood Basin": ["Stilt Hamlet", "Drowned Bell", "Sunken Lock", "Bog Sinkhole"],
    "Harborline": ["Market/Port", "Harborlight", "Academy/Library", "Sewers/Works"],
    "Cinderworks": ["Industrial Town", "Steamheart", "Spoil Mines", "Dead Line"],
    "Cinder Caldera": ["Hot-Springs Town", "Boiling Crown", "Lava Tubes", "Ash Shrine"],
    "Sunscar Badlands": ["Oasis Town", "Starfall Sinkhole", "Sun-Tombs", "Bone Quarry"],
    "Frostveil Highlands": ["Ice-Fishing Town", "Aurora Spire", "Ice Caves", "Snowbound Ruins"],
    "Canopy Reach": ["Terraced Camp", "Tanglefall", "Canopy Cave", "Overgrown Temple"],
    "Wayfarer Ruins": ["Dig Camp", "Written Stair", "Tombs", "Lunar/Solar Observatory"],
    "Spireward Range": ["South Foot", "Pass", "Upper Range", "Crown"],
    "Deepreach": ["Entrance Post", "Underthroat", "Crystal Gallery", "Underground Lake", "Sealed Ruin/Seam Approach"],
    "Skyreach Spires": ["Cloudspire Observatory", "Cloudspire", "Meteor Field", "Sky Ruins"],
    "Tideglass Archipelago": ["Fishing Hamlet", "Tideglass Deep", "Island Shrines", "Storm-Wreck"],
}
# (lair, slot, sub-area name)
EXPECTED_LAIRS = {
    "Hearthplain": [("Quarry Stair", "primary", "Quarry Stair"), ("Old Barrow", "secondary", "Old Barrow"), ("Millrace Cave", "secondary", "Millrace Run")],
    "Glimmerwood": [("Root Caves", "primary", "Root Caves"), ("Moss Shrines", "secondary", "Moss Shrines"), ("Haunted Grove", "secondary", "Haunted Grove")],
    "Mirewood Basin": [("Drowned Bell", "primary", "Drowned Bell"), ("Sunken Lock", "secondary", "Sunken Lock"), ("Bog Sinkhole", "secondary", "Bog Sinkhole")],
    "Harborline": [("Sea Caves", "primary", "Harborlight"), ("Old Cemetery", "secondary", "Academy/Library"), ("Drowned Tier", "secondary", "Sewers/Works")],
    "Cinderworks": [("Works Tunnels", "primary", "Steamheart"), ("Spoil Mines", "secondary", "Spoil Mines"), ("Dead Line", "secondary", "Dead Line")],
    "Cinder Caldera": [("Boiling Crown", "primary", "Boiling Crown"), ("Lava Tubes", "secondary", "Lava Tubes"), ("Ash Shrine", "secondary", "Ash Shrine")],
    "Sunscar Badlands": [("Starfall Sinkhole", "primary", "Starfall Sinkhole"), ("Sun-Tombs", "secondary", "Sun-Tombs"), ("Bone Quarry", "secondary", "Bone Quarry")],
    "Frostveil Highlands": [("Aurora Spire", "primary", "Aurora Spire"), ("Ice Caves", "secondary", "Ice Caves"), ("Snowbound Ruins", "secondary", "Snowbound Ruins")],
    "Canopy Reach": [("Tanglefall", "primary", "Tanglefall"), ("Canopy Cave", "secondary", "Canopy Cave"), ("Overgrown Temple", "secondary", "Overgrown Temple")],
    "Wayfarer Ruins": [("Written Stair", "primary", "Written Stair"), ("Tombs", "secondary", "Tombs"), ("Lunar/Solar Observatory", "secondary", "Lunar/Solar Observatory")],
    "Spireward Range": [("Crown Shrine", "primary", "Upper Range"), ("Pass Caves", "secondary", "Pass"), ("First Marker", "secondary", "South Foot")],
    "Deepreach": [("Underthroat", "primary", "Underthroat"), ("Crystal Gallery", "secondary", "Crystal Gallery"), ("Underground Lake", "secondary", "Underground Lake")],
    "Skyreach Spires": [("Cloudspire", "primary", "Cloudspire"), ("Meteor Field", "secondary", "Meteor Field"), ("Sky Ruins", "secondary", "Sky Ruins")],
    "Tideglass Archipelago": [("Tideglass Deep", "primary", "Tideglass Deep"), ("Island Shrines", "secondary", "Island Shrines"), ("Storm-Wreck", "secondary", "Storm-Wreck")],
}
EXPECTED_LAIR_GATES = {
    "Sea Caves": ["Swim/Dive"],
    "Boiling Crown": ["Climb (rim)", "Glide (rim descent)"],
    "Aurora Spire": ["Climb (glacier shelves)"],
    "Crown Shrine": ["Climb (upper range)"],
    "Underthroat": ["Climb"],
    "Crystal Gallery": ["Climb (via Underthroat)"],
    "Underground Lake": ["Climb (via Underthroat)", "Swim/Dive (flooded levels)"],
    "Cloudspire": ["Climb (spires)"],
    "Meteor Field": ["Glide"],
    "Sky Ruins": ["Glide"],
    "Tideglass Deep": ["Swim/Dive (zone)", "Dive (deep water)"],
    "Island Shrines": ["Swim/Dive (zone)"],
    "Storm-Wreck": ["Swim/Dive (zone)"],
}
EXPECTED_ROUTE_STONES = {
    "Hearthplain": ("The Hearthmark", "Starter Town"),
    "Glimmerwood": ("The Moss Shrines", "Moss Shrines"),
    "Mirewood Basin": ("The Drowned Bell", "Drowned Bell"),
    "Harborline": ("The Old Cemetery", "Academy/Library"),
    "Cinderworks": ("The Works Tunnels", "Steamheart"),
    "Cinder Caldera": ("The Ash Shrine", "Ash Shrine"),
    "Sunscar Badlands": ("The Sun-Tombs", "Sun-Tombs"),
    "Frostveil Highlands": ("The Snowbound Ruins", "Snowbound Ruins"),
    "Canopy Reach": ("The Overgrown Temple", "Overgrown Temple"),
    "Wayfarer Ruins": ("The Written Stair", "Written Stair"),
    "Spireward Range": ("The First Marker", "South Foot"),
    "Deepreach": ("The Sealed Ruin", "Sealed Ruin/Seam Approach"),
    "Skyreach Spires": ("The Sky Ruins", "Sky Ruins"),
    "Tideglass Archipelago": ("The Island Shrines", "Island Shrines"),
}
EXPECTED_FIELD_HEALING = {
    "Hearthplain": ("The Hearthmark", "Starter Town"),
    "Glimmerwood": ("The Hollowheart", "Hollowheart"),
    "Mirewood Basin": ("The Drowned Bell", "Drowned Bell"),
    "Harborline": ("The Harborlight", "Harborlight"),
    "Cinderworks": ("The Steamheart", "Steamheart"),
    "Cinder Caldera": ("The Boiling Crown", "Boiling Crown"),
    "Sunscar Badlands": ("The Starfall Sinkhole", "Starfall Sinkhole"),
    "Frostveil Highlands": ("The Aurora Spire", "Aurora Spire"),
    "Canopy Reach": ("The Tanglefall", "Tanglefall"),
    "Wayfarer Ruins": ("The Written Stair", "Written Stair"),
    "Spireward Range": ("The pass field-healing point", "Pass"),
    "Deepreach": ("The Underthroat", "Underthroat"),
    "Skyreach Spires": ("The Cloudspire", "Cloudspire"),
    "Tideglass Archipelago": ("The Tideglass Deep", "Tideglass Deep"),
}
# (kind, name, sub-area, gym)
EXPECTED_SETTLEMENTS = {
    "Hearthplain": ("town", "Hearthplain starter town", "Starter Town", True),
    "Glimmerwood": ("town", "Hollowheart treehouse town", "Hollowheart", True),
    "Mirewood Basin": ("outpost", "Mirewood stilt hamlet", "Stilt Hamlet", False),
    "Harborline": ("city", "Harborline", "Market/Port", True),
    "Cinderworks": ("town", "Cinderworks industrial town", "Industrial Town", True),
    "Cinder Caldera": ("town", "Cinder Caldera hot-springs town", "Hot-Springs Town", True),
    "Sunscar Badlands": ("town", "Sunscar oasis town", "Oasis Town", True),
    "Frostveil Highlands": ("town", "Frostveil ice-fishing town", "Ice-Fishing Town", True),
    "Canopy Reach": ("outpost", "Canopy Reach terraced camp", "Terraced Camp", False),
    "Wayfarer Ruins": ("outpost", "Wayfarer Ruins dig camp", "Dig Camp", False),
    "Spireward Range": ("league", "The Crown (League complex)", "Crown", False),
    "Deepreach": ("outpost", "Deepreach entrance post", "Entrance Post", False),
    "Skyreach Spires": ("observatory", "Cloudspire Observatory", "Cloudspire Observatory", True),
    "Tideglass Archipelago": ("outpost", "Tideglass fishing hamlet", "Fishing Hamlet", False),
}
EXPECTED_LABS = {
    "The Archivist's archive": ("Hearthplain", "Starter Town", False),
    "Harborline Academy": ("Harborline", "Academy/Library", False),
    "Sunscar Fossil Lab": ("Sunscar Badlands", "Oasis Town", False),
    "The Glasshouse": ("Harborline", "Academy/Library", True),
}
EXPECTED_MAINLAND_EDGES = {
    frozenset(("Hearthplain", "Glimmerwood")),
    frozenset(("Hearthplain", "Mirewood Basin")),
    frozenset(("Hearthplain", "Cinderworks")),
    frozenset(("Glimmerwood", "Frostveil Highlands")),
    frozenset(("Glimmerwood", "Wayfarer Ruins")),
    frozenset(("Mirewood Basin", "Harborline")),
    frozenset(("Mirewood Basin", "Cinderworks")),
    frozenset(("Harborline", "Cinderworks")),
    frozenset(("Harborline", "Canopy Reach")),
    frozenset(("Cinderworks", "Cinder Caldera")),
    frozenset(("Cinderworks", "Sunscar Badlands")),
    frozenset(("Cinder Caldera", "Sunscar Badlands")),
    frozenset(("Cinder Caldera", "Spireward Range")),
    frozenset(("Cinder Caldera", "Wayfarer Ruins")),
    frozenset(("Sunscar Badlands", "Spireward Range")),
    frozenset(("Sunscar Badlands", "Canopy Reach")),
    frozenset(("Frostveil Highlands", "Wayfarer Ruins")),
    frozenset(("Frostveil Highlands", "Spireward Range")),
    frozenset(("Frostveil Highlands", "Skyreach Spires")),
    frozenset(("Wayfarer Ruins", "Spireward Range")),
    frozenset(("Spireward Range", "Skyreach Spires")),
}
# (from zone, from sub-area, to zone, to sub-area)
EXPECTED_ROUTE_ENDPOINTS = {
    "R1": ("Hearthplain", "Old Barrow", "Glimmerwood", "Hollowheart"),
    "R2": ("Hearthplain", "Millrace Run", "Mirewood Basin", "Sunken Lock"),
    "R3": ("Hearthplain", "Millrace Run", "Cinderworks", "Industrial Town"),
    "R4": ("Glimmerwood", "Moss Shrines", "Frostveil Highlands", "Snowbound Ruins"),
    "R5": ("Glimmerwood", "Moss Shrines", "Wayfarer Ruins", "Written Stair"),
    "R6": ("Mirewood Basin", "Stilt Hamlet", "Harborline", "Market/Port"),
    "R7": ("Mirewood Basin", "Bog Sinkhole", "Cinderworks", "Spoil Mines"),
    "R8": ("Harborline", "Sewers/Works", "Cinderworks", "Industrial Town"),
    "R9": ("Harborline", "Market/Port", "Canopy Reach", "Terraced Camp"),
    "R10": ("Cinderworks", "Steamheart", "Cinder Caldera", "Hot-Springs Town"),
    "R11": ("Cinderworks", "Dead Line", "Sunscar Badlands", "Bone Quarry"),
    "R12": ("Cinder Caldera", "Hot-Springs Town", "Sunscar Badlands", "Oasis Town"),
    "R13": ("Cinder Caldera", "Hot-Springs Town", "Spireward Range", "South Foot"),
    "R14": ("Cinder Caldera", "Ash Shrine", "Wayfarer Ruins", "Tombs"),
    "R15": ("Sunscar Badlands", "Bone Quarry", "Spireward Range", "Pass"),
    "R16": ("Sunscar Badlands", "Oasis Town", "Canopy Reach", "Terraced Camp"),
    "R17": ("Frostveil Highlands", "Snowbound Ruins", "Wayfarer Ruins", "Written Stair"),
    "R18": ("Frostveil Highlands", "Snowbound Ruins", "Spireward Range", "Pass"),
    "R19": ("Frostveil Highlands", "Snowbound Ruins", "Skyreach Spires", "Cloudspire Observatory"),
    "R20": ("Wayfarer Ruins", "Written Stair", "Spireward Range", "South Foot"),
    "R21": ("Spireward Range", "Pass", "Skyreach Spires", "Cloudspire Observatory"),
    "R22": ("Harborline", "Market/Port", "Tideglass Archipelago", "Fishing Hamlet"),
    "R23": ("Spireward Range", "South Foot", "Deepreach", "Entrance Post"),
    "R24": ("Deepreach", "Sealed Ruin/Seam Approach", "seam", "entrance"),
}
EXPECTED_ABILITIES = {
    "Bike/dash": ("Hearthplain", "Millrace Run"),
    "Climb": ("Hearthplain", "Quarry Stair"),
    "Swim/Dive": ("Mirewood Basin", "Sunken Lock"),
    "Glide": ("Glimmerwood", "Hollowheart"),
}
EXPECTED_INSTANCED = {
    "The Glasshouse": ("Harborline", "Academy/Library"),
    "The Warp": ("Deepreach", "Sealed Ruin/Seam Approach"),
    "The Rift": ("Deepreach", "Sealed Ruin/Seam Approach"),
    "The Inverse": ("Deepreach", "Sealed Ruin/Seam Approach"),
}

errors: list[str] = []


def fail(msg: str) -> None:
    errors.append(msg)


def check(cond: bool, msg: str) -> None:
    if not cond:
        fail(msg)


def main() -> int:
    zones = DATA["zones"]
    check(len(zones) == 14, f"expected 14 zones, got {len(zones)}")
    zone_by_id = {z["id"]: z for z in zones}
    name_by_id = {z["id"]: z["name"] for z in zones}
    id_by_name = {z["name"]: z["id"] for z in zones}
    check(len(zone_by_id) == 14, "duplicate zone id")
    check(set(name_by_id.values()) == set(EXPECTED_BANDS), "zone roster does not match the fixed 14 zones")
    sub_by_zone = {z["id"]: {s["id"]: s for s in z["sub_areas"]} for z in zones}

    def subname(zid: str, sid: str) -> str | None:
        return sub_by_zone.get(zid, {}).get(sid, {}).get("name")

    total_sub = 0
    all_lair_names: list[str] = []
    all_lairs: list[tuple[str, dict]] = []
    for z in zones:
        zid = z["id"]
        name = z["name"]
        check(z["band"] == EXPECTED_BANDS.get(name), f"{name}: wrong band {z['band']}")
        check(z["signature_landmark"] == EXPECTED_SIGNATURES.get(name),
              f"{name}: wrong signature landmark {z['signature_landmark']}")
        subs = z["sub_areas"]
        total_sub += len(subs)
        check(3 <= len(subs) <= 5, f"{name}: {len(subs)} sub-areas (must be 3-5)")
        check(len(subs) == 5 if name == "Deepreach" else len(subs) == 4,
              f"{name}: expected 5 sub-areas for Deepreach and 4 elsewhere")
        check([s["name"] for s in subs] == EXPECTED_SUB_AREAS.get(name),
              f"{name}: sub-area names/order do not match the accepted list")
        check(sum(1 for s in subs if s["hub"]) == 1, f"{name}: must have exactly one hub")
        ids = [s["id"] for s in subs]
        check(len(ids) == len(set(ids)), f"{name}: duplicate sub-area id")

        # internal links: resolve, symmetric, connected
        for s in subs:
            for other in s["links"]:
                check(other in sub_by_zone[zid], f"{name}: link {s['id']} -> {other} does not resolve")
                if other in sub_by_zone[zid]:
                    check(s["id"] in sub_by_zone[zid][other]["links"],
                          f"{name}: link {s['id']} -> {other} is not symmetric")
        seen = set()
        que = deque([next(s["id"] for s in subs if s["hub"])])
        while que:
            cur = que.popleft()
            if cur in seen:
                continue
            seen.add(cur)
            for other in sub_by_zone[zid][cur]["links"]:
                if other not in seen:
                    que.append(other)
        check(seen == set(ids), f"{name}: internal links do not connect all sub-areas")

        # lairs
        lairs = z["lairs"]
        check(len(lairs) == 3, f"{name}: expected 3 lair slots, got {len(lairs)}")
        slots = Counter(l["slot"] for l in lairs)
        check(slots == Counter({"primary": 1, "secondary": 2}), f"{name}: lair slots must be 1 primary + 2 secondary")
        expected_lairs = EXPECTED_LAIRS.get(name, [])
        check(len(expected_lairs) == 3, f"{name}: expected-lair table missing")
        for (lname, lslot, lsub), lair in zip(expected_lairs, lairs):
            check(lair["name"] == lname, f"{name}: lair name {lair['name']} != {lname}")
            check(lair["slot"] == lslot, f"{name}: lair {lname} slot {lair['slot']} != {lslot}")
            check(lair["sub_area"] in sub_by_zone[zid], f"{name}: lair {lname} sub-area does not resolve")
            check(subname(zid, lair["sub_area"]) == lsub,
                  f"{name}: lair {lname} sub-area {lair['sub_area']} != {lsub}")
            check(lair["gates"] == EXPECTED_LAIR_GATES.get(lname, []),
                  f"{name}: lair {lname} gates {lair['gates']} != {EXPECTED_LAIR_GATES.get(lname, [])}")
            all_lair_names.append(lair["name"])
            all_lairs.append((zid, lair))
    check(total_sub == 57, f"expected 57 overworld sub-areas, got {total_sub}")
    check(len(all_lair_names) == 42, f"expected 42 lairs, got {len(all_lair_names)}")
    check(len(all_lair_names) == len(set(all_lair_names)), "duplicate lair name")
    check(len(EXPECTED_SIGNATURES) == 14 and len(set(EXPECTED_SIGNATURES.values())) == 14,
          "signature landmark table must have 14 unique names")

    # route stones and field-healing points
    lair_name_set = set(all_lair_names)
    route_stones = DATA["route_stones"]
    check(len(route_stones) == 14, f"expected 14 route stones, got {len(route_stones)}")
    check(len({r["zone"] for r in route_stones}) == 14, "route stones must cover 14 zones exactly once")
    for rs in route_stones:
        zid = rs["zone"]
        zname = name_by_id.get(zid)
        exp = EXPECTED_ROUTE_STONES.get(zname)
        got = (rs["site"], subname(zid, rs["sub_area"]))
        check(exp == got, f"route stone {rs['site']}: expected {exp}, got {got}")
        check(rs["site"].removeprefix("The ") in lair_name_set
              or rs["site"] in ("The Hearthmark", "The Sealed Ruin"),
              f"route stone {rs['site']}: not at a lair, the starter town, or the sealed ruin")
    field_healing = DATA["field_healing_points"]
    check(len(field_healing) == 14, f"expected 14 field-healing points, got {len(field_healing)}")
    check(len({f["zone"] for f in field_healing}) == 14, "field-healing points must cover 14 zones exactly once")
    for fh in field_healing:
        zid = fh["zone"]
        zname = name_by_id.get(zid)
        exp = EXPECTED_FIELD_HEALING.get(zname)
        got = (fh["site"], subname(zid, fh["sub_area"]))
        check(exp == got, f"field-healing point {fh['site']}: expected {exp}, got {got}")

    # settlements and labs
    settlements = DATA["settlements"]
    check(len(settlements) == 14, f"expected 14 settlement/facility sites, got {len(settlements)}")
    check(Counter(s["kind"] for s in settlements) ==
          Counter({"town": 6, "outpost": 5, "city": 1, "observatory": 1, "league": 1}),
          "settlement/facility kinds must be 1 city, 6 towns, 5 outposts, 1 observatory, 1 League complex")
    check(len({s["zone"] for s in settlements}) == 14, "settlement/facility sites must cover 14 zones exactly once")
    gym_count = 0
    facility_keys = set()
    for s in settlements:
        zid = s["zone"]
        exp = EXPECTED_SETTLEMENTS.get(name_by_id.get(zid))
        got = (s["kind"], s["name"], subname(zid, s["sub_area"]), s["gym"])
        check(exp == got, f"settlement {s['name']}: expected {exp}, got {got}")
        gym_count += 1 if s["gym"] else 0
        facility_keys.add((zid, s["sub_area"]))
    check(gym_count == 8, f"expected 8 gyms, got {gym_count}")
    labs = DATA["labs"]
    check(len(labs) == 4, f"expected 4 labs, got {len(labs)}")
    for lab in labs:
        exp = EXPECTED_LABS.get(lab["name"])
        got = (name_by_id.get(lab["zone"]), subname(lab["zone"], lab["sub_area"]), lab["instanced"])
        check(exp == got, f"lab {lab['name']}: expected {exp}, got {got}")

    # no lair in a settlement/facility sub-area (the League complex is included)
    for zid, lair in all_lairs:
        check((zid, lair["sub_area"]) not in facility_keys,
              f"lair {lair['name']} sits in a settlement/facility sub-area {name_by_id[zid]}:{lair['sub_area']}")

    # waypoints
    waypoints = DATA["waypoints"]
    check(len(waypoints) == 60, f"expected 60 waypoint sites, got {len(waypoints)}")
    check(len({w["site"] for w in waypoints}) == 60, "duplicate waypoint site name")
    cats = Counter(w["category"] for w in waypoints)
    check(cats == Counter({"settlement/facility": 14, "lair": 42, "route stone": 1,
                           "signature landmark": 2, "seam entrance": 1}),
          f"waypoint category counts wrong: {dict(cats)}")
    expected_wp_sites = {s["name"] for s in settlements} | lair_name_set | {
        "The Sealed Ruin", "The Harborlight", "The Steamheart", "The Seam entrance"}
    check({w["site"] for w in waypoints} == expected_wp_sites,
          "waypoint site set does not match settlements + lairs + Sealed Ruin + Harborlight + Steamheart + Seam entrance")
    for w in waypoints:
        zid = w["zone"]
        check(name_by_id.get(zid) is not None and w["sub_area"] in sub_by_zone.get(zid, {}),
              f"waypoint {w['site']}: unresolved zone/sub-area")

    # routes
    routes = DATA["routes"]
    check(len(routes) == 24, f"expected 24 routes, got {len(routes)}")
    check({r["id"] for r in routes} == {f"R{i}" for i in range(1, 25)}, "route ids must be R1..R24")
    mainland_edges = set()
    for r in routes:
        exp = EXPECTED_ROUTE_ENDPOINTS.get(r["id"])
        to_zone_name = "seam" if r["to_zone"] == "seam" else name_by_id.get(r["to_zone"])
        to_sub_name = "entrance" if r["to_zone"] == "seam" else subname(r["to_zone"], r["to_sub_area"])
        got = (name_by_id.get(r["from_zone"]), subname(r["from_zone"], r["from_sub_area"]),
               to_zone_name, to_sub_name)
        check(exp == got, f"route {r['id']}: expected {exp}, got {got}")
        if r["id"] in {f"R{i}" for i in range(1, 22)}:
            mainland_edges.add(frozenset((name_by_id[r["from_zone"]], name_by_id[r["to_zone"]])))
        if r["id"] == "R22":
            check("Swim/Dive" in r["gates"], "R22 must be Swim/Dive-gated")
        if r["id"] == "R24":
            check("Glide" in r["gates"], "R24 must be Glide-gated")
    check(mainland_edges == EXPECTED_MAINLAND_EDGES, "R1-R21 do not match the 21 accepted mainland-border edges")

    # zone connectivity (mainland + sea + underground)
    adj = defaultdict(set)
    for r in routes:
        if r["to_zone"] == "seam":
            continue
        adj[r["from_zone"]].add(r["to_zone"])
        adj[r["to_zone"]].add(r["from_zone"])
    seen = set()
    que = deque([zones[0]["id"]])
    while que:
        cur = que.popleft()
        if cur in seen:
            continue
        seen.add(cur)
        for other in adj[cur]:
            if other not in seen:
                que.append(other)
    check(seen == set(zone_by_id), "zone graph is not connected across all 14 zones")

    # field abilities
    abilities = DATA["field_abilities"]
    check(len(abilities) == 4, f"expected 4 field abilities, got {len(abilities)}")
    ability_names = {fa["ability"] for fa in abilities}
    for fa in abilities:
        exp = EXPECTED_ABILITIES.get(fa["ability"])
        got = (name_by_id.get(fa["zone"]), subname(fa["zone"], fa["sub_area"]))
        check(exp == got, f"field ability {fa['ability']}: expected {exp}, got {got}")
        if fa["ability"] == "Bike/dash":
            check(fa["gates"] == [], "Bike/dash must not gate anything")
        else:
            check(len(fa["gates"]) > 0, f"{fa['ability']} must list its gated sites")
    for lname, gates in EXPECTED_LAIR_GATES.items():
        for g in gates:
            head = g.split(" (")[0]
            check(head in ability_names or head == "Dive",
                  f"lair {lname} gate {g} names an unknown ability")

    # instanced interiors
    instanced = DATA["instanced_interiors"]
    check(len(instanced) == 4, f"expected 4 instanced interiors, got {len(instanced)}")
    check({i["name"] for i in instanced} == set(EXPECTED_INSTANCED), "instanced interior set mismatch")
    for item in instanced:
        exp = EXPECTED_INSTANCED.get(item["name"])
        got = (name_by_id.get(item["zone"]), subname(item["zone"], item["entrance_sub_area"]))
        check(exp == got, f"instanced interior {item['name']}: expected {exp}, got {got}")

    # Seam
    seam = DATA["seam"]
    check(seam["name"] == "The Seam", "Seam name mismatch")
    check(seam["band"] == "60-70", f"Seam band {seam['band']} != 60-70")
    check(seam["entrance"]["zone"] == "deepreach" and seam["entrance"]["sub_area"] == "sealed-ruin",
          "Seam entrance must be in Deepreach's Sealed Ruin/Seam Approach")
    check("Glide (chasm)" in seam["entrance"]["gates"], "Seam entrance must be Glide-gated")
    check(seam["entrance"]["waypoint"] is True, "Seam entrance must be a waypoint")
    check(seam["layers"] == ["The Warp", "The Rift", "The Inverse"], "Seam layers mismatch")
    check("Seam" not in set(name_by_id.values()), "The Seam must not be a zone")

    # rail
    rail = DATA["rail_corridor"]
    check(rail["player_transit"] is False, "rail must not be a player transit service")
    check(len(rail["line"]) == 4, "rail line must have the 4 accepted stops")

    # meta
    meta = DATA["meta"]
    check(meta.get("title") == "Continent layout, route graph, and point-of-interest list", "meta title mismatch")
    check(meta.get("ticket") == "https://github.com/Kedy1ykh/pokemon_world/issues/28", "meta ticket mismatch")

    if errors:
        print(f"FAIL ({len(errors)} error(s)):")
        for e in errors:
            print("  - " + e)
        return 1
    print("OK: 14 zones, 57 overworld sub-areas, 4 instanced interiors, 14 signature landmarks, "
          "14 route stones, 14 field-healing points, 14 settlement/facility sites, 8 gyms, 4 labs, "
          "42 lairs, 60 waypoints, 24 routes, 4 field abilities, 3 Seam layers.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
