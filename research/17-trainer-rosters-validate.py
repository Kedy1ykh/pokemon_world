#!/usr/bin/env python3
"""Validate the PokéWorld trainer and boss roster pack (issue #40).

Run from the repo root:
    python3 research/17-trainer-rosters-validate.py

The script checks the authored cast, the eight gym teams, the Elite Four and
Champion, the required field-lead team, the five rival milestones, and the
twelve ordinary trainer classes with their T1–T4 base/rematch rosters.

Move, ability and nature legality are checked against the pinned Showdown
snapshot used by the map:
    research/_sources/data-sources/showdown_dump.json
That snapshot is gitignored; the rest of the check uses the committed research
CSVs. The script exits non-zero on any failure.
"""
from __future__ import annotations

import csv
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROSTER = HERE / "01-roster.csv"
EVO = HERE / "09-evolution-methods.csv"
WILD = HERE / "09-wild-levels.csv"
MOVES = HERE / "09-moves.csv"
ITEMS = HERE / "09-items.csv"
SHOWDOWN = HERE / "_sources" / "data-sources" / "showdown_dump.json"

CAST = HERE / "17-cast.csv"
GYM = HERE / "17-gym-teams.csv"
LEAGUE = HERE / "17-league-teams.csv"
FIELD = HERE / "17-field-lead-team.csv"
RIVAL = HERE / "17-rival-teams.csv"
CLASSES = HERE / "17-trainer-classes.csv"
ROSTERS = HERE / "17-trainer-rosters.csv"

GYM_TOP = {
    "Hearthplain": 10,
    "Glimmerwood": 14,
    "Harborline": 18,
    "Cinderworks": 22,
    "Sunscar Badlands": 26,
    "Cinder Caldera": 28,
    "Frostveil Highlands": 36,
    "Skyreach Spires": 58,
}
GYM_SIZE = {
    "Hearthplain": 3,
    "Glimmerwood": 3,
    "Harborline": 4,
    "Cinderworks": 4,
    "Sunscar Badlands": 4,
    "Cinder Caldera": 4,
    "Frostveil Highlands": 5,
    "Skyreach Spires": 5,
}
GYM_SITE = {
    "Hearthplain": "Hearthplain starter town",
    "Glimmerwood": "Hollowheart treehouse town",
    "Harborline": "Harborline city",
    "Cinderworks": "Cinderworks industrial town",
    "Sunscar Badlands": "Sunscar oasis town",
    "Cinder Caldera": "Cinder Caldera hot-springs town",
    "Frostveil Highlands": "Frostveil ice-fishing town",
    "Skyreach Spires": "Cloudspire Observatory",
}
GYM_TYPE = {
    "Hearthplain": "normal",
    "Glimmerwood": "bug",
    "Harborline": "water",
    "Cinderworks": "electric",
    "Sunscar Badlands": "ground",
    "Cinder Caldera": "fire",
    "Frostveil Highlands": "ice",
    "Skyreach Spires": "psychic",
}
E4_TYPES = ["ghost", "steel", "dragon", "fairy"]
E4_LEVELS = [55, 59, 63, 67]
TIERS = {
    "T1": ["Hearthplain", "Glimmerwood", "Mirewood Basin"],
    "T2": ["Harborline", "Cinderworks", "Sunscar Badlands", "Cinder Caldera"],
    "T3": ["Canopy Reach", "Frostveil Highlands", "Wayfarer Ruins", "Tideglass Archipelago"],
    "T4": ["Spireward Range", "Skyreach Spires", "Deepreach", "The Seam"],
}
TIER_BASE_MIN = {"T1": 8, "T2": 16, "T3": 30, "T4": 48}
TIER_REM_MIN = {"T1": 10, "T2": 18, "T3": 32, "T4": 50}
TIER_BASE_SIZE = {"T1": 2, "T2": 2, "T3": 3, "T4": 3}
TIER_REM_SIZE = {"T1": 3, "T2": 3, "T3": 4, "T4": 4}
TYPE_ITEM = {
    "normal": "Silk Scarf", "fire": "Charcoal", "water": "Mystic Water", "electric": "Magnet",
    "grass": "Miracle Seed", "ice": "Never-Melt Ice", "fighting": "Black Belt", "poison": "Poison Barb",
    "ground": "Soft Sand", "flying": "Sharp Beak", "psychic": "Twisted Spoon",
    "bug": "Silver Powder", "rock": "Hard Stone", "ghost": "Spell Tag", "dragon": "Dragon Fang",
    "dark": "Black Glasses", "steel": "Metal Coat", "fairy": "Fairy Feather",
}
RIVAL_BADGES = {1: 0, 2: 2, 3: 4, 4: 6, 5: 8}
RIVAL_LEVELS = {1: 5, 2: 16, 3: 27, 4: 39, 5: 55}
RIVAL_SIZES = {1: 2, 2: 3, 3: 4, 4: 5, 5: 6}

def norm(s):
    return re.sub(r"[^a-z0-9]", "", str(s).lower())

def rows(path):
    with open(path, newline="") as f:
        return list(csv.DictReader(f))

def types_of(row):
    return [t.strip().lower() for t in row["types"].split("/") if t.strip()]

# ---------- canonical data ----------
ROSTER_ROWS = rows(ROSTER)
ROSTER_BY = {}
for r in ROSTER_ROWS:
    ROSTER_BY[(r["name"], r["form"])] = r
    if r["form"] == "":
        ROSTER_BY.setdefault((r["name"], ""), r)

def is_ordinary(row):
    return row is not None and row["classification"] == "ordinary"

EVO_ROWS = rows(EVO)
EVOLVES_TO = defaultdict(list)
EVOLVES_FROM = {}
for e in EVO_ROWS:
    pre = (e["pre_evolution"], e["pre_evolution_form"])
    out = (e["outcome_name"], e["outcome_form"])
    EVOLVES_TO[pre].append(e)
    EVOLVES_FROM[out] = e

def legal_at_level(name, form, level, seen=None):
    if seen is None:
        seen = set()
    key = (name, form)
    if key in seen:
        return True
    seen = seen | {key}
    edges = [e for e in EVO_ROWS if (e["outcome_name"], e["outcome_form"]) == key]
    if not edges:
        return True
    for e in edges:
        if e["offline_method"] == "level-up" and e["offline_level"].isdigit():
            if int(e["offline_level"]) > level:
                continue
        pre = (e["pre_evolution"], e["pre_evolution_form"])
        if legal_at_level(pre[0], pre[1], level, seen):
            return True
    return False

WILD_ROWS = rows(WILD)
WILD_BY_ZONE = defaultdict(list)
for w in WILD_ROWS:
    WILD_BY_ZONE[w["zone"]].append(w)

def wild_ordinary(w):
    r = ROSTER_BY.get((w["name"], w["form"]), ROSTER_BY.get((w["name"], "")))
    return is_ordinary(r)

def local_entries(zone):
    out = set()
    for w in WILD_BY_ZONE.get(zone, []):
        if not wild_ordinary(w):
            continue
        start = (w["name"], w["form"])
        out.add(start)
        stack = [start]
        while stack:
            cur = stack.pop()
            for e in EVOLVES_TO.get(cur, []):
                nxt = (e["outcome_name"], e["outcome_form"])
                if nxt in out:
                    continue
                if e["offline_zone"] and e["offline_zone"] != zone:
                    continue
                r = ROSTER_BY.get(nxt, ROSTER_BY.get((nxt[0], "")))
                if not is_ordinary(r):
                    continue
                out.add(nxt)
                stack.append(nxt)
    return out

ITEM_ROWS = {r["name"]: r for r in rows(ITEMS)}
IMPLEMENTED_MOVES = {norm(r["move_identifier"]) for r in rows(MOVES)}

# ---------- Showdown snapshot ----------
if not SHOWDOWN.exists():
    print(f"error: required pinned Showdown snapshot is missing: {SHOWDOWN}", file=sys.stderr)
    print("Fetch the snapshot pinned by the map's data-source note, or see research/02-data-sources.md.", file=sys.stderr)
    raise SystemExit(2)

SD = json.load(open(SHOWDOWN))
PX = SD["pokedex"]
SL = SD["learnsets"]
SDM = SD["moves"]
NATURES = {v["name"] for v in SD["natures"].values()}
EXCLUDED = {
    "celebrate", "happyhour", "helpinghand", "coaching", "dragoncheer", "aromaticmist",
    "hiddenpower", "return", "frustration", "hail", "terablast",
}

# name/form -> Showdown key
SD_BY_NAME = {}
for k, v in PX.items():
    if not isinstance(v, dict):
        continue
    base = v.get("baseSpecies")
    forme = v.get("forme")
    if base is None:
        SD_BY_NAME[(norm(v.get("name", k)), "")] = k
    else:
        SD_BY_NAME[(norm(v.get("name", "")), "")] = k
        SD_BY_NAME[(norm(base), norm(forme))] = k

def sd_key(name, form=""):
    k = SD_BY_NAME.get((norm(name), norm(form)))
    if k:
        return k
    # forms known to the roster use Alolan/Galarian/Hisuian; Showdown uses Alola/Galar/Hisui
    aliases = {"Alolan": "Alola", "Galarian": "Galar", "Hisuian": "Hisui", "Paldean": "Paldea"}
    if form in aliases:
        k = SD_BY_NAME.get((norm(name), norm(aliases[form])))
        if k:
            return k
    return None

def latest_codes(key):
    l = SL.get(key, {}) or {}
    gens = [int(c[0]) for codes in l.values() for c in codes if c and c[0].isdigit()]
    if not gens:
        return {}
    g = max(gens)
    out = {}
    for mv, codes in l.items():
        items = []
        for c in codes:
            if not c or not c[0].isdigit() or int(c[0]) != g:
                continue
            if c.startswith(str(g) + "S"):
                continue
            if len(c) > 1:
                meth = c[1]
                lvl = int(c[2:]) if meth == "L" and c[2:].isdigit() else None
                items.append((meth, lvl))
        if items:
            out[mv] = items
    return out

def legal_moves(key):
    out = set()
    for mv in latest_codes(key):
        if mv in EXCLUDED:
            continue
        # the committed move table is hyphenated; Showdown keys are not
        if mv not in IMPLEMENTED_MOVES and mv not in {"vicegrip"}:
            continue
        out.add(mv)
    return out

def moves_ok(ms, key):
    legal = {norm(m) for m in legal_moves(key)}
    return all(m and norm(m) in legal for m in ms)

def abilities_of(name, form=""):
    k = sd_key(name, form)
    if not k:
        return []
    return list((PX[k].get("abilities") or {}).values())

# ---------- artifact data ----------
cast = rows(CAST)
gym = rows(GYM)
league = rows(LEAGUE)
field = rows(FIELD)
rival = rows(RIVAL)
classes = rows(CLASSES)
rosters = rows(ROSTERS)

errors = []
def check(cond, msg):
    if not cond:
        errors.append(msg)

# ---------- cast ----------
check(len(cast) == 15, f"cast rows: expected 15, got {len(cast)}")
sides = Counter(r["side"] for r in cast)
check(sides == Counter({"gym": 8, "elite_four": 4, "champion": 1, "rival": 1, "field_lead": 1}),
      f"cast side counts: {dict(sides)}")
check(len({r["cast_id"] for r in cast}) == len(cast), "cast ids are not unique")
check(len({r["name"] for r in cast}) == len(cast), "cast names are not unique")
cast_by_id = {r["cast_id"]: r for r in cast}
gym_cast = [r for r in cast if r["side"] == "gym"]
check({r["gym_type"] for r in gym_cast} == set(GYM_TYPE.values()),
      "gym cast types do not match the eight gym types")
check(len({r["venue"] for r in gym_cast}) == 8, "gym cast venues are not unique")
for r in cast:
    if r["side"] in {"gym", "elite_four", "champion"}:
        check("unique original overworld sprite" in r["presentation"] and "unique original trainer battle sprite" in r["presentation"],
              f"{r['cast_id']}: missing unique sprite presentation")
        check(r["ai_tier"] == "Boss", f"{r['cast_id']}: gym/League cast must use Boss AI")
        check(bool(r["battle_plan"]), f"{r['cast_id']}: missing authored Boss battle plan")
        check(bool(r["pre_battle_line"]) and bool(r["post_battle_line"]),
              f"{r['cast_id']}: missing pre/post battle line")
    if r["side"] == "rival":
        check(r["ai_tier"] == "Trainer", "rival cast must use Trainer AI")
        check(r["battle_plan"] == "", "rival cast should not carry a Boss battle plan")
    if r["side"] == "field_lead":
        check(r["ai_tier"] == "Boss", "field lead must use Boss AI")
        check(bool(r["battle_plan"]), "field lead: missing authored Boss battle plan")
        check(r["pre_battle_line"] == "" and r["post_battle_line"] == "",
              "field lead: battle dialogue must stay with main-quest content")
check([r["name"] for r in cast if r["side"] == "elite_four"] == ["Hale", "Rook", "Oriel", "Linnet"],
      "Elite Four cast order/names moved")
check({r["gym_type"] for r in cast if r["side"] == "elite_four"} == set(E4_TYPES),
      "Elite Four types do not match")
check([r["name"] for r in cast if r["side"] == "champion"] == ["Tarn"], "Champion cast row moved")
check([r["name"] for r in cast if r["side"] == "rival"] == ["Wren"], "Rival cast row moved")

# ---------- gym teams ----------
check(len(gym) == 32, f"gym rows: expected 32, got {len(gym)}")
check(set(r["venue_zone"] for r in gym) == set(GYM_TOP), "gym venue set is wrong")
gym_by_team = defaultdict(list)
for r in gym:
    gym_by_team[r["team_id"]].append(r)
check(len(gym_by_team) == 8, f"gym teams: expected 8, got {len(gym_by_team)}")
gym_species = []
for team_id, members in gym_by_team.items():
    members.sort(key=lambda r: int(r["slot"]))
    zone = members[0]["venue_zone"]
    check(zone in GYM_TOP, f"{team_id}: unknown venue zone {zone}")
    check(len(members) == GYM_SIZE[zone], f"{team_id}: expected {GYM_SIZE[zone]} members, got {len(members)}")
    check(len({r["slot"] for r in members}) == len(members) and [int(r["slot"]) for r in members] == list(range(1, len(members) + 1)),
          f"{team_id}: slots must be 1..n")
    check(members[0]["venue_site"] == GYM_SITE[zone], f"{team_id}: venue site mismatch")
    check(members[0]["gym_type"] == GYM_TYPE[zone], f"{team_id}: gym type mismatch")
    check(all(r["venue_zone"] == zone and r["gym_type"] == GYM_TYPE[zone] for r in members),
          f"{team_id}: mixed venue/type on team")
    check(all(int(r["team_level"]) == GYM_TOP[zone] and int(r["level"]) == GYM_TOP[zone] for r in members),
          f"{team_id}: members must sit at the venue top level {GYM_TOP[zone]}")
    check(all(r["cast_id"] == cast_by_id[members[0]["cast_id"]]["cast_id"] for r in members),
          f"{team_id}: mixed cast id")
    check(members[0]["cast_id"] in cast_by_id and cast_by_id[members[0]["cast_id"]]["side"] == "gym",
          f"{team_id}: cast id is not a gym leader")
    check(cast_by_id[members[0]["cast_id"]]["venue"] == members[0]["venue_site"],
          f"{team_id}: cast venue does not match team site")
    aces = [r for r in members if r["ace"] == "yes"]
    check(len(aces) == 1 and aces[0]["slot"] == members[-1]["slot"], f"{team_id}: one ace, last slot")
    local = local_entries(zone)
    for r in members:
        row = ROSTER_BY.get((r["species"], r["form"]), ROSTER_BY.get((r["species"], "")))
        check(is_ordinary(row), f"{team_id}: {r['species']} is not an ordinary species")
        check((r["species"], r["form"]) in local, f"{team_id}: {r['species']} ({r['form']}) is not local to {zone}")
        check(legal_at_level(r["species"], r["form"], int(r["level"])), f"{team_id}: {r['species']} illegal at level {r['level']}")
        check(GYM_TYPE[zone] in (types_of(row) if row else []), f"{team_id}: {r['species']} lacks gym type {GYM_TYPE[zone]}")
        item = ITEM_ROWS.get(r["item"])
        check(item is not None and item["obtainable"] == "true", f"{team_id}: bad held item {r['item']}")
        check(r["ability"] in abilities_of(r["species"], r["form"]), f"{team_id}: bad ability {r['ability']} on {r['species']}")
        check(r["nature"] in NATURES, f"{team_id}: bad nature {r['nature']}")
        key = sd_key(r["species"], r["form"])
        check(key is not None, f"{team_id}: no Showdown key for {r['species']} ({r['form']})")
        ms = [r[f"move_{i}"] for i in range(1, 5)]
        check(moves_ok(ms, key), f"{team_id}: illegal/missing move on {r['species']}: {ms}")
        check(len(set(ms)) == 4, f"{team_id}: duplicate/blank moves on {r['species']}")
    gym_species.extend((r["species"], zone) for r in members)
counts = Counter(s for s, z in gym_species)
dupes = [s for s, c in counts.items() if c > 1]
check(not dupes, f"species repeated between gym teams: {sorted(dupes)}")
for r in cast:
    if r["side"] == "gym":
        check(any(tr["cast_id"] == r["cast_id"] for tr in gym), f"{r['cast_id']}: no gym team")
        check(any(tr["venue_zone"] == zone and tr["cast_id"] == r["cast_id"] for zone, tr in [(t[0]["venue_zone"], t[-1]) for t in gym_by_team.values()]),
              f"{r['cast_id']}: cast venue/team mismatch")
# E4 / Champion
check(len(league) == 26, f"league rows: expected 26, got {len(league)}")
league_by_team = defaultdict(list)
for r in league:
    league_by_team[r["team_id"]].append(r)
check(len(league_by_team) == 5, f"league teams: expected 5, got {len(league_by_team)}")
check({r["league_order"] for r in league} == {str(i) for i in range(1, 6)}, "league orders must be 1..5")
for team_id, members in league_by_team.items():
    members.sort(key=lambda r: int(r["slot"]))
    cat = members[0]["category"]
    check(all(r["category"] == cat for r in members), f"{team_id}: mixed category")
    check(all(r["type"] == members[0]["type"] for r in members), f"{team_id}: mixed type")
    check(all(r["cast_id"] == members[0]["cast_id"] for r in members), f"{team_id}: mixed cast")
    check(len({r["slot"] for r in members}) == len(members) and [int(r["slot"]) for r in members] == list(range(1, len(members) + 1)),
          f"{team_id}: slots must be 1..n")
    aces = [r for r in members if r["ace"] == "yes"]
    check(len(aces) == 1 and aces[0]["slot"] == members[-1]["slot"], f"{team_id}: one ace, last slot")
    cast_row = cast_by_id.get(members[0]["cast_id"])
    check(cast_row is not None, f"{team_id}: unknown cast id")
    if cat == "elite_four":
        check(len(members) == 5, f"{team_id}: Elite Four must have five Pokémon")
        check(all(int(r["level"]) == E4_LEVELS[int(members[0]["league_order"]) - 1] for r in members),
              f"{team_id}: Elite Four level anchor mismatch")
        check(cast_row and cast_row["side"] == "elite_four" and cast_row["gym_type"] == members[0]["type"],
              f"{team_id}: type/cast mismatch")
    else:
        check(team_id == "champion" and cat == "champion", f"{team_id}: unexpected non-Elite team")
        check(len(members) == 6, "Champion must have six Pokémon")
        check(all(68 <= int(r["level"]) <= 70 for r in members), "Champion levels must be 68-70")
        check(members[0]["type"] == "mixed", "Champion must be mixed-type")
        check(cast_row and cast_row["side"] == "champion", f"{team_id}: cast mismatch")
    for r in members:
        row = ROSTER_BY.get((r["species"], r["form"]), ROSTER_BY.get((r["species"], "")))
        check(is_ordinary(row), f"{team_id}: {r['species']} is not ordinary")
        check(legal_at_level(r["species"], r["form"], int(r["level"])), f"{team_id}: {r['species']} illegal at {r['level']}")
        item = ITEM_ROWS.get(r["item"])
        check(item is not None and item["obtainable"] == "true", f"{team_id}: bad item {r['item']}")
        check(r["ability"] in abilities_of(r["species"], r["form"]), f"{team_id}: bad ability {r['ability']} on {r['species']}")
        check(r["nature"] in NATURES, f"{team_id}: bad nature {r['nature']}")
        key = sd_key(r["species"], r["form"])
        check(key is not None, f"{team_id}: no Showdown key for {r['species']}")
        ms = [r[f"move_{i}"] for i in range(1, 5)]
        check(moves_ok(ms, key), f"{team_id}: illegal/missing move on {r['species']}: {ms}")
        check(len(set(ms)) == 4, f"{team_id}: duplicate/blank moves on {r['species']}")
    check(len({r["species"] for r in members}) == len(members), f"{team_id}: duplicate species in team")

# Champion cast/order checks
check([league_by_team[t][0]["league_order"] for t in ["e4-ghost", "e4-steel", "e4-dragon", "e4-fairy", "champion"]] == ["1", "2", "3", "4", "5"],
      "League order must be Ghost, Steel, Dragon, Fairy, Champion")

# field lead
check(len(field) == 6, f"field-lead rows: expected 6, got {len(field)}")
check({r["team_id"] for r in field} == {"field-lead"}, "field-lead team id mismatch")
check({r["category"] for r in field} == {"field_lead"}, "field-lead category mismatch")
check(all(int(r["level"]) in (46, 47, 48) for r in field), "field-lead levels must be 46-48")
check([int(r["slot"]) for r in sorted(field, key=lambda r: int(r["slot"]))] == [1, 2, 3, 4, 5, 6], "field-lead slots 1..6")
check([r for r in field if r["ace"] == "yes"][0]["slot"] == "6", "field-lead ace must be last")
for r in field:
    row = ROSTER_BY.get((r["species"], r["form"]), ROSTER_BY.get((r["species"], "")))
    check(is_ordinary(row), f"field lead: {r['species']} is not ordinary")
    check(legal_at_level(r["species"], r["form"], int(r["level"])), f"field lead: {r['species']} illegal at {r['level']}")
    item = ITEM_ROWS.get(r["item"])
    check(item is not None and item["obtainable"] == "true", f"field lead: bad item {r['item']}")
    check(r["ability"] in abilities_of(r["species"], r["form"]), f"field lead: bad ability {r['ability']} on {r['species']}")
    check(r["nature"] in NATURES, f"field lead: bad nature {r['nature']}")
    key = sd_key(r["species"], r["form"])
    check(key is not None, f"field lead: no Showdown key for {r['species']}")
    ms = [r[f"move_{i}"] for i in range(1, 5)]
    check(moves_ok(ms, key), f"field lead: illegal/missing move on {r['species']}: {ms}")
    check(len(set(ms)) == 4, f"field lead: duplicate/blank moves on {r['species']}")

# rival
check(len(rival) == 20, f"rival rows: expected 20, got {len(rival)}")
rival_by_battle = defaultdict(list)
for r in rival:
    rival_by_battle[int(r["battle_id"])].append(r)
check(set(rival_by_battle) == {1, 2, 3, 4, 5}, "rival battles must be 1..5")
for b, members in rival_by_battle.items():
    members.sort(key=lambda r: int(r["slot"]))
    check(len(members) == RIVAL_SIZES[b], f"rival battle {b}: team size mismatch")
    check([int(r["slot"]) for r in members] == list(range(1, len(members) + 1)), f"rival battle {b}: slots 1..n")
    check({int(r["badge_count"]) for r in members} == {RIVAL_BADGES[b]}, f"rival battle {b}: badge count mismatch")
    check({int(r["level"]) for r in members} == {RIVAL_LEVELS[b]}, f"rival battle {b}: level mismatch")
    check({int(r["team_size"]) for r in members} == {RIVAL_SIZES[b]}, f"rival battle {b}: declared size mismatch")
    starters = [r for r in members if r["starter_slot"] == "yes"]
    check(len(starters) == 1 and starters[0]["slot"] == str(len(members)), f"rival battle {b}: one starter, last slot")
    st = starters[0]
    check(st["role"] == "starter_variable" and st["species"] == "RIVAL_STARTER" and st["ability"] == "rolled" and st["nature"] == "rolled" and st["move_1"] == "derived" and st["item"] == "",
          f"rival battle {b}: starter placeholder fields are wrong")
    for r in members:
        if r["starter_slot"] == "yes":
            continue
        check(r["role"] == "fixed_partner", f"rival battle {b}: fixed partner role mismatch")
        row = ROSTER_BY.get((r["species"], r["form"]), ROSTER_BY.get((r["species"], "")))
        check(is_ordinary(row), f"rival battle {b}: {r['species']} is not ordinary")
        check(legal_at_level(r["species"], r["form"], RIVAL_LEVELS[b]), f"rival battle {b}: {r['species']} illegal at {RIVAL_LEVELS[b]}")
        if r["item"]:
            item = ITEM_ROWS.get(r["item"])
            check(item is not None and item["obtainable"] == "true", f"rival battle {b}: bad item {r['item']}")
        check(r["ability"] in abilities_of(r["species"], r["form"]), f"rival battle {b}: bad ability {r['ability']} on {r['species']}")
        check(r["nature"] in NATURES, f"rival battle {b}: bad nature {r['nature']}")
        key = sd_key(r["species"], r["form"])
        check(key is not None, f"rival battle {b}: no Showdown key for {r['species']}")
        ms = [r[f"move_{i}"] for i in range(1, 5) if r[f"move_{i}"]]
        check(len(ms) >= 1 and moves_ok(ms, key), f"rival battle {b}: illegal/missing moves on {r['species']}: {ms}")
        check(len(set(ms)) == len(ms), f"rival battle {b}: duplicate moves on {r['species']}")

# trainer classes
check(len(classes) == 12, f"trainer classes: expected 12, got {len(classes)}")
check(len({r["class_id"] for r in classes}) == 12, "class ids not unique")
class_by_id = {r["class_id"]: r for r in classes}
for r in classes:
    check("overworld sprite" in r["presentation"] and "trainer battle sprite" in r["presentation"],
          f"{r['class_id']}: missing shared sprite presentation")
    check(r["roster_model"], f"{r['class_id']}: missing roster model")
# trainer rosters
check(len(rosters) == 288, f"trainer roster rows: expected 288, got {len(rosters)}")
rosters_by_key = defaultdict(list)
for r in rosters:
    rosters_by_key[(r["class_id"], r["tier"], r["variant"])].append(r)
check(len(rosters_by_key) == 96, f"trainer rosters: expected 96, got {len(rosters_by_key)}")
for cid in class_by_id:
    for tier in TIERS:
        for variant in ("base", "rematch"):
            key = (cid, tier, variant)
            members = rosters_by_key.get(key, [])
            members.sort(key=lambda r: int(r["slot"]))
            expected_size = TIER_BASE_SIZE[tier] if variant == "base" else TIER_REM_SIZE[tier]
            check(len(members) == expected_size, f"{cid} {tier} {variant}: expected {expected_size} members, got {len(members)}")
            check([int(r["slot"]) for r in members] == list(range(1, expected_size + 1)), f"{cid} {tier} {variant}: slots 1..n")
            check(all(r["class_name"] == class_by_id[cid]["class_name"] for r in members), f"{cid} {tier} {variant}: class name mismatch")
            min_level = TIER_BASE_MIN[tier] if variant == "base" else TIER_REM_MIN[tier]
            local = set()
            for z in TIERS[tier]:
                local |= local_entries(z)
            for r in members:
                row = ROSTER_BY.get((r["species"], r["form"]), ROSTER_BY.get((r["species"], "")))
                check(is_ordinary(row), f"{cid} {tier} {variant}: {r['species']} is not ordinary")
                check(r["form"] == "", f"{cid} {tier} {variant}: {r['species']} must use the default form")
                check((r["species"], r["form"]) in local, f"{cid} {tier} {variant}: {r['species']} is not local to {tier}")
                check(legal_at_level(r["species"], r["form"], min_level), f"{cid} {tier} {variant}: {r['species']} illegal at {min_level}")
                expected_rule = "zone band high - 2" if variant == "base" else "zone band high"
                check(r["level_rule"] == expected_rule, f"{cid} {tier} {variant}: level rule mismatch")
                if variant == "base" or tier == "T1":
                    check(r["item"] == "", f"{cid} {tier} {variant}: unexpected held item {r['item']}")
            if variant == "rematch" and tier != "T1":
                check(all(r["item"] == "" for r in members[:-1]) and members[-1]["item"] != "",
                      f"{cid} {tier} rematch: held item must be on the ace only")
                ace = members[-1]
                expected_item = TYPE_ITEM[types_of(ROSTER_BY[(ace["species"], "")])[0]]
                check(ace["item"] == expected_item, f"{cid} {tier} rematch: ace item {ace['item']} should be {expected_item}")
                item = ITEM_ROWS.get(ace["item"])
                check(item is not None and item["obtainable"] == "true" and "held" in item["roles"],
                      f"{cid} {tier} rematch: bad ace item {ace['item']}")
                check(item is not None and item["shop_tier"] in ("T2", "T3", "T4") and int(item["shop_tier"][1:]) <= int(tier[1:]),
                      f"{cid} {tier} rematch: ace item is above the tier's shops")
            check(len({r["species"] for r in members}) == len(members), f"{cid} {tier} {variant}: duplicate species")
check(set(r["tier"] for r in rosters) == {"T1", "T2", "T3", "T4"}, "trainer roster tiers")
check(set(r["variant"] for r in rosters) == {"base", "rematch"}, "trainer roster variants")

# ---------- summary / result ----------
if errors:
    print(f"FAILED with {len(errors)} error(s):")
    for e in errors:
        print("  -", e)
    raise SystemExit(1)
print("OK")
print(f"  cast: 8 gym leaders + 4 Elite Four + 1 Champion + 1 rival + 1 field lead = {len(cast)}")
print(f"  gym teams: {len(gym)} Pokémon across 8 teams")
print(f"  League: {len(league)} Pokémon (4 x 5 Elite Four + 6 Champion)")
print(f"  field lead: {len(field)} Pokémon at levels 46-48")
print(f"  rival: {len(rival)} rows across 5 battles (15 fixed partners + 5 variable starter slots)")
print(f"  trainer classes: {len(classes)}; rosters: {len(rosters_by_key)} ({len(rosters)} rows)")
print(f"  fixed boss/trainer Pokémon authored: {len(gym)+len(league)+len(field)+sum(1 for r in rival if r['starter_slot']=='no')}")
