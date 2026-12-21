#!/usr/bin/env python3
"""Validate the PokéWorld supporting-cast roster pack (issue #41).

Run from the repo root:
    python3 research/18-supporting-cast-validate.py

The script checks the 30-name supporting-cast roster: 14 zone locals (one
per zone), 13 site residents (one per site), and 3 recurring arc roles;
unique names that do not collide with the battle cast, core cast, or
species; fixed home sites; side-quest anchor flags; dialogue-state budgets
and state keys; and the one-sprite / no-battle-sprite presentation columns.
It also checks the role-coverage table in 18-supporting-cast.md against
every role reference in the generation-quest notes (research/11- through
research/16-). The script exits non-zero on any failure.
"""
from __future__ import annotations

import csv
import re
import sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROSTER = HERE / "18-supporting-cast.csv"
NOTE = HERE / "18-supporting-cast.md"
CAST = HERE / "17-cast.csv"
SPECIES = HERE / "01-roster.csv"

# Zone -> the zone's hub site (the site that holds its zone local, and the
# site that carries an additional site resident). Spireward has no settlement
# site; its local sits at the Spireward Pass and it has no site resident.
ZONES = {
    "Hearthplain": "Hearthplain starter town",
    "Glimmerwood": "Hollowheart treehouse town",
    "Mirewood Basin": "Mirewood stilt hamlet",
    "Harborline": "Harborline city",
    "Cinderworks": "Cinderworks industrial town",
    "Cinder Caldera": "Cinder Caldera hot-springs town",
    "Sunscar Badlands": "Sunscar oasis town",
    "Frostveil Highlands": "Frostveil ice-fishing town",
    "Canopy Reach": "Canopy Reach terraced camp",
    "Wayfarer Ruins": "Wayfarer Ruins dig camp",
    "Spireward Range": "Spireward Pass",
    "Deepreach": "Deepreach entrance post",
    "Skyreach Spires": "Cloudspire Observatory",
    "Tideglass Archipelago": "Tideglass fishing hamlet",
}
SITES = [site for zone, site in ZONES.items() if zone != "Spireward Range"]
FIRST_HOUR = {"Hearthplain", "Glimmerwood", "Mirewood Basin"}
ARC_ROLES = {
    "corwin": {"zone": "Harborline", "home_site": "Harborline city"},
    "alaric": {"zone": "Canopy Reach", "home_site": "Canopy Reach terraced camp"},
    "edda": {"zone": "Canopy Reach", "home_site": "Canopy Reach terraced camp"},
}
EXPECTED_HEADER = [
    "cast_id",
    "name",
    "kind",
    "zone",
    "home_site",
    "role_title",
    "persona",
    "side_quest_hub",
    "request_giver",
    "mystery_hub",
    "site_trial_lead",
    "dialogue_states",
    "state_keys",
    "overworld_sprites",
    "trainer_battle_sprites",
]
EXPECTED_STATE_KEYS = {
    "zone_local": "base;request;mystery;world",
    "site_resident": "base;changed",
    "arc_role": "base;arc-early;arc-late;arc-done",
}
EXPECTED_STATES = {"zone_local": 4, "site_resident": 2, "arc_role": 4}
CORE_NAMES = {"Wren"}

errors: list[str] = []


def fail(message: str) -> None:
    errors.append(message)


def norm(value: str) -> str:
    value = re.sub(r"\s+", " ", value.strip())
    value = re.sub(r"^and\s+", "", value, flags=re.IGNORECASE)
    return value.rstrip(".").strip()


def load_csv(path: Path) -> tuple[list[str], list[dict[str, str]]]:
    with path.open(newline="", encoding="utf-8") as handle:
        reader = csv.DictReader(handle)
        return list(reader.fieldnames or []), list(reader)


def check_roster() -> None:
    header, rows = load_csv(ROSTER)
    if header != EXPECTED_HEADER:
        fail(f"roster CSV header mismatch: {header}")
        return

    if len(rows) != 30:
        fail(f"expected 30 roster rows, found {len(rows)}")

    kinds = Counter(row["kind"] for row in rows)
    for kind, expected in {"zone_local": 14, "site_resident": 13, "arc_role": 3}.items():
        if kinds[kind] != expected:
            fail(f"expected {expected} {kind} rows, found {kinds[kind]}")

    ids = Counter(row["cast_id"] for row in rows)
    names = Counter(row["name"] for row in rows)
    for label, counter in (("cast_id", ids), ("name", names)):
        for value, count in counter.items():
            if not value or count != 1:
                fail(f"duplicate or blank {label}: {value!r} ({count} occurrences)")

    _, cast_rows = load_csv(CAST)
    battle_names = {row["name"].casefold() for row in cast_rows if row.get("name")}
    _, species_rows = load_csv(SPECIES)
    species_names = {row["name"].casefold() for row in species_rows if row.get("name")}
    place_names = {value.casefold() for value in list(ZONES) + list(ZONES.values())}
    reserved = battle_names | species_names | place_names | {n.casefold() for n in CORE_NAMES}

    for row in rows:
        cast_id = row["cast_id"]
        label = f"{cast_id}:"
        for field in EXPECTED_HEADER:
            if not row.get(field, "").strip():
                fail(f"{label} blank field {field}")
        if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", cast_id):
            fail(f"{label} cast_id is not a kebab slug")
        if row["name"].casefold() in reserved:
            fail(f"{label} name {row['name']!r} collides with a battle-cast, core-cast, species, or place name")
        kind = row["kind"]
        zone = row["zone"]
        if kind not in EXPECTED_STATES:
            fail(f"{label} unknown kind {kind!r}")
            continue
        if zone not in ZONES:
            fail(f"{label} unknown zone {zone!r}")
            continue
        if kind in ("zone_local", "site_resident"):
            expected_site = ZONES[zone]
            if kind == "site_resident" and zone == "Spireward Range":
                fail(f"{label} site resident is not allowed at Spireward (the local sits at the pass)")
            if row["home_site"] != expected_site:
                fail(f"{label} home_site {row['home_site']!r} != expected {expected_site!r}")
        else:
            expected = ARC_ROLES.get(cast_id)
            if expected is None:
                fail(f"{label} arc role {cast_id!r} is not one of {sorted(ARC_ROLES)}")
            elif (row["zone"], row["home_site"]) != (expected["zone"], expected["home_site"]):
                fail(f"{label} arc role home mismatch")

        is_local = kind == "zone_local"
        for field in ("side_quest_hub", "request_giver", "mystery_hub"):
            expected = "yes" if is_local else "no"
            if row[field] != expected:
                fail(f"{label} {field} should be {expected!r}, found {row[field]!r}")
        if is_local:
            expected_lead = "fixed" if zone in FIRST_HOUR else "eligible"
        else:
            expected_lead = "none"
        if row["site_trial_lead"] != expected_lead:
            fail(f"{label} site_trial_lead should be {expected_lead!r}, found {row['site_trial_lead']!r}")

        if int(row["dialogue_states"]) != EXPECTED_STATES[kind]:
            fail(f"{label} dialogue_states should be {EXPECTED_STATES[kind]}, found {row['dialogue_states']!r}")
        if row["state_keys"] != EXPECTED_STATE_KEYS[kind]:
            fail(f"{label} state_keys should be {EXPECTED_STATE_KEYS[kind]!r}, found {row['state_keys']!r}")
        if row["overworld_sprites"] != "1":
            fail(f"{label} overworld_sprites should be 1")
        if row["trainer_battle_sprites"] != "0":
            fail(f"{label} trainer_battle_sprites should be 0")
        if len(row["persona"].splitlines()) != 1:
            fail(f"{label} persona should be one line")

    local_zones = Counter(row["zone"] for row in rows if row["kind"] == "zone_local")
    for zone in ZONES:
        if local_zones[zone] != 1:
            fail(f"expected exactly one zone local for {zone}, found {local_zones[zone]}")
    resident_sites = Counter(row["home_site"] for row in rows if row["kind"] == "site_resident")
    for site in SITES:
        if resident_sites[site] != 1:
            fail(f"expected exactly one site resident at {site}, found {resident_sites[site]}")
    if resident_sites["Spireward Pass"]:
        fail("Spireward Pass should have no site resident")

    total_states = sum(int(row["dialogue_states"]) for row in rows)
    if total_states != 94:
        fail(f"expected 94 dialogue states, found {total_states}")

    note_text = NOTE.read_text(encoding="utf-8")
    for row in rows:
        if f"**{row['name']}**" not in note_text:
            fail(f"{row['cast_id']}: name {row['name']!r} does not appear in the decision note")


def parse_generation_roles() -> list[str]:
    items: list[str] = []
    for note in sorted(HERE.glob("1[1-6]-generation-*-quests.md")):
        found = False
        for line in note.read_text(encoding="utf-8").splitlines():
            if not line.startswith("- **Supporting cast and NPC roster"):
                continue
            match = re.search(
                r"Roles, not names:\s*(.*?)(?:\.\s*(?:Roles are reused|These need names|No named cast)|$)",
                line,
            )
            if not match:
                fail(f"{note.name}: could not parse the supporting-cast role list")
                continue
            found = True
            items.extend(norm(part) for part in match.group(1).split(";"))
        if not found:
            fail(f"{note.name}: no supporting-cast role list found")
    return items


def check_coverage() -> None:
    note_text = NOTE.read_text(encoding="utf-8")
    section = re.search(
        r"^## 7\. Role-coverage map\s*$(.*?)(?=^## |\Z)", note_text, flags=re.MULTILINE | re.DOTALL
    )
    if not section:
        fail("decision note has no '## 7. Role-coverage map' section")
        return
    roles: list[str] = []
    resolutions: list[str] = []
    for line in section.group(1).splitlines():
        line = line.strip()
        if not line.startswith("|"):
            continue
        cells = [cell.strip() for cell in line.strip("|").split("|")]
        if len(cells) != 3:
            fail(f"coverage table row has {len(cells)} cells: {line[:80]!r}")
            continue
        if cells[0] == "Source note" or set(cells[0]) <= set("-: "):
            continue
        roles.append(norm(cells[1]))
        resolutions.append(cells[2])

    expected = parse_generation_roles()
    expected_keys = {role.casefold() for role in expected}
    table_keys = {role.casefold() for role in roles}
    missing = sorted(expected_keys - table_keys)
    extra = sorted(table_keys - expected_keys)
    for role in missing:
        fail(f"coverage table is missing role reference: {role!r}")
    for role in extra:
        fail(f"coverage table lists an unknown role reference: {role!r}")

    _, roster_rows = load_csv(ROSTER)
    roster_names = {row["name"].casefold() for row in roster_rows}
    _, cast_rows = load_csv(CAST)
    battle_names = {row["name"].casefold() for row in cast_rows if row.get("name")}
    allowed = roster_names | battle_names | {n.casefold() for n in CORE_NAMES}

    for role, resolution in zip(roles, resolutions):
        for part in resolution.split(";"):
            part = part.strip()
            if not part:
                fail(f"empty resolution part for role {role!r}")
                continue
            if "unnamed ambient" in part.casefold():
                continue
            name = re.sub(r"[*_`]", "", part).split("(")[0].strip()
            if name.casefold() not in allowed:
                fail(f"role {role!r} resolves to unknown name {name!r}")
            if "battle cast" in part.casefold() and name.casefold() not in battle_names:
                fail(f"role {role!r} is labelled battle cast but {name!r} is not in 17-cast.csv")
            if "arc role" in part.casefold() and name.casefold() not in {
                "alaric",
                "edda",
                "corwin",
            }:
                fail(f"role {role!r} is labelled arc role but {name!r} is not an arc role")


def main() -> int:
    check_roster()
    check_coverage()
    if errors:
        print(f"{len(errors)} validation failure(s):", file=sys.stderr)
        for error in errors:
            print(f"  - {error}", file=sys.stderr)
        return 1
    _, rows = load_csv(ROSTER)
    kinds = Counter(row["kind"] for row in rows)
    print(
        "OK: "
        f"{len(rows)} named supporting cast "
        f"({kinds['zone_local']} zone locals, {kinds['site_resident']} site residents, "
        f"{kinds['arc_role']} arc roles); "
        f"{sum(int(row['dialogue_states']) for row in rows)} dialogue states; "
        f"{sum(int(row['overworld_sprites']) for row in rows)} overworld sprites."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
