#!/usr/bin/env python3
"""Validate the PokéWorld progression, catching, and battle-economy artifacts.

Run from the repo root:
    python3 research/09-progression-economy-validate.py

The script checks the 522 evolution outcomes, the 487 wild entries and 833 zone
appearances, the 778-move/277-TM coverage, the 23-ball roster, the 600-row
item/price/shop table, the admitted 5 moves and 29 Past items, and the explicit
exclusions. It exits 0 only when every check passes.
"""
from __future__ import annotations

import csv
import math
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
EVO = HERE / "09-evolution-methods.csv"
WILD = HERE / "09-wild-levels.csv"
MOVES = HERE / "09-moves.csv"
TMS = HERE / "09-tms.csv"
BALLS = HERE / "09-balls.csv"
ITEMS = HERE / "09-items.csv"
ROSTER = HERE / "01-roster.csv"
HABITAT = HERE / "08-habitat-acquisition.csv"

ZONES = [
    "Hearthplain", "Glimmerwood", "Mirewood Basin", "Harborline", "Cinderworks",
    "Sunscar Badlands", "Cinder Caldera", "Canopy Reach", "Frostveil Highlands",
    "Wayfarer Ruins", "Tideglass Archipelago", "Spireward Range", "Skyreach Spires", "Deepreach",
]
BANDS = {
    "Hearthplain": "5-10", "Glimmerwood": "8-14", "Mirewood Basin": "8-14",
    "Harborline": "12-18", "Cinderworks": "15-22", "Sunscar Badlands": "18-26",
    "Cinder Caldera": "20-28", "Canopy Reach": "24-32", "Frostveil Highlands": "28-36",
    "Wayfarer Ruins": "34-44", "Tideglass Archipelago": "36-46", "Spireward Range": "40-50",
    "Skyreach Spires": "48-58", "Deepreach": "52-64", "The Seam": "60-70",
}
TIER_SHARE = {"common": 50, "uncommon": 30, "rare": 15, "very_rare": 5}

REGION_ZONE = {
    ("Raichu", "Alolan"): "Tideglass Archipelago",
    ("Exeggutor", "Alolan"): "Tideglass Archipelago",
    ("Marowak", "Alolan"): "Tideglass Archipelago",
    ("Weezing", "Galarian"): "Cinderworks",
    ("Mr. Mime", "Galarian"): "Frostveil Highlands",
    ("Typhlosion", "Hisuian"): "Cinder Caldera",
    ("Samurott", "Hisuian"): "Mirewood Basin",
    ("Lilligant", "Hisuian"): "Sunscar Badlands",
    ("Braviary", "Hisuian"): "Spireward Range",
    ("Sliggoo", "Hisuian"): "Mirewood Basin",
    ("Decidueye", "Hisuian"): "Glimmerwood",
    ("Avalugg", "Hisuian"): "Frostveil Highlands",
}
PERSISTENT_EVO = {
    ("Wormadam", "Sandy Cloak"), ("Wormadam", "Trash Cloak"),
    ("Lycanroc", "Midnight"), ("Lycanroc", "Dusk"),
    ("Gourgeist", "Small"), ("Gourgeist", "Large"), ("Gourgeist", "Super"),
    ("Toxtricity", "Low Key"), ("Urshifu", "Rapid Strike"),
}
LEGEND_EVO = {"Silvally", "Cosmoem", "Solgaleo", "Lunala", "Urshifu", "Melmetal"}
ADMITTED_MOVES = {
    "behemoth-blade", "behemoth-bash", "blood-moon", "mirror-shot", "surging-strikes",
}
MACHINE_ONLY = {
    "alluring-voice", "blast-burn", "chilling-water", "frenzy-plant", "hard-press",
    "hydro-cannon", "pounce", "psychic-noise", "supercell-slam", "temper-flare",
    "trailblaze", "upper-hand",
}
V_ONLY = {
    "bone-club", "bubble", "constrict", "flash", "karate-chop", "meditate",
    "psywave", "razor-wind", "spike-cannon", "twineedle",
}
EXTRA_MACHINE = {
    "captivate", "clear-smog", "dragon-hammer", "embargo", "flash", "frost-breath",
    "leech-seed", "natural-gift", "quash", "recover", "recycle", "rock-polish",
    "rock-smash", "secret-power", "shock-wave", "sky-drop", "stockpile", "strength",
}
EXTRA_UNIMPLEMENTED = {"embargo", "secret-power", "sky-drop"}
POWER = {"power-anklet", "power-band", "power-belt", "power-bracer", "power-lens", "power-weight"}
EV_BERRIES = {"grepa-berry", "hondew-berry", "kelpsy-berry", "pomeg-berry", "qualot-berry", "tamato-berry"}
HOOKLESS = {
    "binding-band", "blunder-policy", "damp-rock", "grip-claw", "heat-rock",
    "heavy-duty-boots", "icy-rock", "light-clay", "protective-pads", "smooth-rock",
    "terrain-extender",
}
MEMORY_NAMES = {
    "Bug Memory", "Dark Memory", "Dragon Memory", "Electric Memory", "Fairy Memory",
    "Fighting Memory", "Fire Memory", "Flying Memory", "Ghost Memory", "Grass Memory",
    "Ground Memory", "Ice Memory", "Poison Memory", "Psychic Memory", "Rock Memory",
    "Steel Memory", "Water Memory",
}
DRIVE_NAMES = {"Burn Drive", "Chill Drive", "Douse Drive", "Shock Drive"}
SPECIES_PAST = {"Thick Club", "Metal Powder", "Quick Powder", "Lucky Punch", "Stick", "Leek", "Deep Sea Tooth", "Deep Sea Scale"}
T4_NAMED = {"ability-shield", "clear-amulet", "mirror-herb", "covert-cloak", "loaded-dice", "punching-glove", "booster-energy"}
EXCLUDED_IDS = {
    "chipped-pot", "masterpiece-teacup", "love-sweet", "berry-sweet", "clover-sweet",
    "flower-sweet", "star-sweet", "ribbon-sweet", "bottle-cap", "gold-bottle-cap",
    "exp-share", "soothe-bell", "amulet-coin", "lucky-egg", "cleanse-tag", "pp-up",
    "pp-max", "exp-candy-s", "exp-candy-m", "exp-candy-l", "exp-candy-xl", "sacred-ash",
    "moomoo-milk", "sweet-heart", "lava-cookie", "old-gateau", "casteliacone",
    "repel", "super-repel", "max-repel", "escape-rope", "dig",
}
BALL_SET = {
    "poke-ball", "great-ball", "ultra-ball", "master-ball", "net-ball", "dive-ball",
    "nest-ball", "repeat-ball", "timer-ball", "luxury-ball", "premier-ball", "dusk-ball",
    "heal-ball", "quick-ball", "fast-ball", "friend-ball", "heavy-ball", "level-ball",
    "love-ball", "lure-ball", "moon-ball", "dream-ball", "beast-ball",
}
MINT_NAMES = {
    "lonely-mint", "adamant-mint", "naughty-mint", "brave-mint", "bold-mint", "impish-mint",
    "lax-mint", "relaxed-mint", "modest-mint", "mild-mint", "rash-mint", "quiet-mint",
    "calm-mint", "gentle-mint", "careful-mint", "sassy-mint", "timid-mint", "hasty-mint",
    "jolly-mint", "naive-mint", "serious-mint",
}
NEUTRAL_MINTS = {"hardy-mint", "docile-mint", "bashful-mint", "quirky-mint"}

def rows(path):
    with open(path, newline="", encoding="utf-8") as fh:
        return list(csv.DictReader(fh))

def norm(s):
    return re.sub(r"[^a-z0-9]", "", str(s).lower())

def level_for(lo, hi, rarity):
    return {"common": lo, "uncommon": lo + 2, "rare": hi - 1, "very_rare": hi}[rarity]

def main():
    errors = []
    def check(cond, msg):
        if not cond:
            errors.append(msg)

    evo = rows(EVO)
    wild = rows(WILD)
    moves = rows(MOVES)
    tms = rows(TMS)
    balls = rows(BALLS)
    items = rows(ITEMS)
    roster = rows(ROSTER)
    habitat = rows(HABITAT)

    # ---------- Evolution ----------
    hab_evo = [r for r in habitat if r["acquisition_class"] in ("evolution", "evolution_form")]
    hab_leg = [r for r in habitat if r["acquisition_class"] == "legendary_quest" and r["pre_evolution"].strip()]
    expected = {(r["entry_kind"], r["national_dex"], r["name"], r["form"]) for r in hab_evo + hab_leg}
    actual = {(r["entry_kind"], r["national_dex"], r["outcome_name"], r["outcome_form"]) for r in evo}
    check(len(evo) == 522, f"evolution rows {len(evo)} != 522")
    check(len(actual) == 522 and actual == expected, "evolution outcome set mismatch")
    kc = Counter(r["entry_kind"] for r in evo)
    check(kc == Counter({"species": 484, "regional_form": 29, "persistent_form": 9}), f"evolution kind counts {kc}")
    check(len(hab_leg) == 6 and {r["name"] for r in hab_leg} == LEGEND_EVO, "legendary evolution route set")
    check({(r["outcome_name"], r["outcome_form"]) for r in evo if r["entry_kind"] == "persistent_form"} == PERSISTENT_EVO, "persistent evolution-outcome set")
    check({(r["outcome_name"], r["outcome_form"]) for r in evo if r["entry_kind"] == "regional_form"} == {(r["name"], r["form"]) for r in habitat if r["acquisition_class"] == "evolution_form" and r["entry_kind"] == "regional_form"}, "evolved regional-form set")
    # No excluded trade/region/beauty/Dragon Cheer conditions survive offline.
    for r in evo:
        check(r["pre_evolution"].strip() != "", f"missing pre-evolution: {r['outcome_name']} {r['outcome_form']}")
        check(r["offline_method"] in {"level-up", "use-item", "friendship", "level-up-move", "special", "choice"}, f"bad offline method: {r['outcome_name']} {r['offline_method']}")
        check(r["offline_condition"].strip() != "", f"missing offline condition: {r['outcome_name']} {r['outcome_form']}")
        c = r["offline_condition"].lower()
        check("trade" not in c, f"trade in offline condition: {r['outcome_name']}")
        check("region:" not in c and "beauty:" not in c and "upside" not in c, f"non-portable condition: {r['outcome_name']}")
        check("dragon cheer" not in c and "dragon-cheer" not in c, f"Dragon Cheer in offline condition: {r['outcome_name']}")
    # 12 regional forms and their Troth zones.
    zone_rows = {(r["outcome_name"], r["outcome_form"]): r["offline_zone"] for r in evo if r["entry_kind"] == "regional_form"}
    check({k for k, v in zone_rows.items() if v} == set(REGION_ZONE), "regional Troth-zone set")
    for k, z in REGION_ZONE.items():
        check(zone_rows.get(k) == z, f"regional zone mismatch {k}: {zone_rows.get(k)} != {z}")
    for r in evo:
        if r["entry_kind"] == "regional_form" and (r["outcome_name"], r["outcome_form"]) not in REGION_ZONE:
            check(r["offline_zone"] == "", f"unexpected zone on regional form {r['outcome_name']} {r['outcome_form']}")
    # Special replacements are present and the excluded move is gone.
    by_out = {(r["outcome_name"], r["outcome_form"]): r for r in evo}
    checks = [
        ("Hydrapple", "", "Dragon Pulse"), ("Malamar", "", "Topsy-Turvy"),
        ("Annihilape", "", "Rage Fist"), ("Wyrdeer", "", "Psyshield Bash"),
        ("Overqwil", "", "Barb Barrage"), ("Basculegion", "", "294 recoil"),
        ("Milotic", "", "Prism Scale"), ("Alcremie", "", "Strawberry Sweet"),
        ("Runerigus", "", "Written Stair"), ("Ursaluna", "", "Lunar/Solar Observatory"),
        ("Gholdengo", "", "999 Gimmighoul Coins"), ("Escavalier", "", "Shelmet"),
        ("Accelgor", "", "Karrablast"), ("Shedinja", "", "Shedinja"),
        ("Sirfetch’d", "", "3 critical hits"),
    ]
    for name, form, text in checks:
        r = by_out.get((name, form))
        check(r is not None and text.lower() in r["offline_condition"].lower(), f"missing special condition {name} {text}")
    # 6 legendary evolution route conditions.
    legend_cond = {
        "Silvally": "friendship", "Cosmoem": "level 43", "Solgaleo": "chooses Solgaleo or Lunala",
        "Lunala": "chooses Solgaleo or Lunala", "Urshifu": "Scroll of Darkness", "Melmetal": "Meltan Candy",
    }
    for name, text in legend_cond.items():
        check(text.lower() in by_out[(name, "")]["offline_condition"].lower(), f"legendary evolution condition {name}: {text}")
    # Offline items exist in the item table.
    item_by_norm = {norm(r["name"]): r for r in items}
    offline = {r["offline_item"] for r in evo if r["offline_item"]}
    for nm in offline:
        it = item_by_norm.get(norm(nm))
        check(it is not None, f"evolution item missing from 09-items.csv: {nm}")
        if it:
            roles = set(it["roles"].split(","))
            check(bool(roles & {"evolution", "held", "ball", "form_change"}), f"evolution item has no item role: {nm} {roles}")
    check(sum(1 for r in items if "evolution" in r["roles"].split(",")) == 46, "evolution-role item count != 46")
    check(any(r["item_id"] == "everstone" for r in items), "Everstone missing")
    check({r["outcome_name"] for r in evo if r["entry_kind"] == "persistent_form"} == {"Wormadam", "Lycanroc", "Gourgeist", "Toxtricity", "Urshifu"}, "persistent form species set")
    for r in evo:
        if r["outcome_name"] == "Gourgeist" and r["outcome_form"] in ("Small", "Large", "Super"):
            check(r["pre_evolution_form"] == r["outcome_form"], f"Gourgeist pre-form {r['outcome_form']}")

    # ---------- Wild levels ----------
    wild_src = [r for r in habitat if r["primary_zone"] and r["rarity"]]
    check(len(wild_src) == 487, f"wild source entries {len(wild_src)} != 487")
    check(len(wild) == 833, f"wild rows {len(wild)} != 833")
    prim = [r for r in wild if r["appearance_type"] == "primary"]
    sec = [r for r in wild if r["appearance_type"] == "secondary"]
    check(len(prim) == 487 and len(sec) == 346, f"wild primary/secondary {len(prim)}/{len(sec)}")
    check(len({r["appearance_id"] for r in wild}) == 833, "duplicate wild appearance")
    check({r["entry_id"] for r in prim} == {r["entry_id"] for r in wild_src}, "wild primary entry-id set")
    check(Counter(r["entry_kind"] for r in prim) == Counter({"species": 453, "regional_form": 26, "persistent_form": 8}), f"wild primary kinds {Counter(r['entry_kind'] for r in prim)}")
    src_by_id = {r["entry_id"]: r for r in wild_src}
    for r in prim:
        s = src_by_id[r["entry_id"]]
        check(r["primary_zone"] == s["primary_zone"], f"primary zone mismatch: {r['appearance_id']}")
        check(r["zone"] == s["primary_zone"], f"primary zone field mismatch: {r['appearance_id']}")
        check(r["rarity"] == s["rarity"], f"rarity mismatch: {r['appearance_id']}")
        check(r["habitat"] == s["primary_habitat"], f"habitat mismatch: {r['appearance_id']}")
        check(r["time_condition"] == s["time_condition"] and r["weather_condition"] == s["weather_condition"], f"condition mismatch: {r['appearance_id']}")
        check(r["zone_band"] == BANDS[r["zone"]], f"band mismatch: {r['appearance_id']}")
    for r in sec:
        s = src_by_id[r["entry_id"]]
        zs = [x.strip() for x in s["secondary_zones"].split(";") if x.strip()]
        hs = [x.strip() for x in s["secondary_habitats"].split(";")]
        check(r["zone"] in zs, f"secondary zone not listed: {r['appearance_id']}")
        if r["zone"] in zs:
            idx = zs.index(r["zone"])
            check(r["habitat"] == (hs[idx] if idx < len(hs) else ""), f"secondary habitat mismatch: {r['appearance_id']}")
        check(r["primary_zone"] == s["primary_zone"], f"secondary primary mismatch: {r['appearance_id']}")
        check(r["rarity"] == s["rarity"], f"secondary rarity mismatch: {r['appearance_id']}")
        check(r["time_condition"] == s["time_condition"] and r["weather_condition"] == s["weather_condition"], f"secondary condition mismatch: {r['appearance_id']}")
        check(r["zone_band"] == BANDS[r["zone"]], f"secondary band mismatch: {r['appearance_id']}")
        # never lower than the species' primary band
        prow = next(x for x in prim if x["entry_id"] == r["entry_id"])
        check(int(r["zone_band_low"]) >= int(prow["zone_band_low"]), f"secondary lower band: {r['appearance_id']}")
    # Secondary appearance set per entry.
    for s in wild_src:
        zs = [x.strip() for x in s["secondary_zones"].split(";") if x.strip()]
        got = [r["zone"] for r in sec if r["entry_id"] == s["entry_id"]]
        check(Counter(got) == Counter(zs), f"secondary appearance set: {s['entry_id']} {got} vs {zs}")
    # Levels, bands, weights.
    for r in wild:
        lo, hi = [int(x) for x in r["zone_band"].split("-")]
        if r["name"] == "Ursaluna" and r["form"] == "Bloodmoon":
            check(int(r["level"]) == 40, f"Bloodmoon level {r['level']}")
            check(r["zone"] == "Mirewood Basin", "Bloodmoon zone")
            continue
        check(lo <= int(r["level"]) <= hi, f"level outside band: {r['appearance_id']} {r['level']} not in {lo}-{hi}")
        check(int(r["level"]) == level_for(lo, hi, r["rarity"]), f"level formula: {r['appearance_id']} {r['rarity']} {r['level']} vs {level_for(lo,hi,r['rarity'])}")
        check(r["tier_share_percent"] == str(TIER_SHARE[r["rarity"]]), f"tier share: {r['appearance_id']}")
    # Per-zone tier weights sum to the tier share; counts match.
    zone_tier = defaultdict(list)
    for r in wild:
        zone_tier[(r["zone"], r["rarity"])].append(r)
    for (z, t), rs in zone_tier.items():
        check(all(int(x["zone_tier_count"]) == len(rs) for x in rs), f"zone_tier_count {z} {t}")
        total = sum(float(x["spawn_weight"]) for x in rs)
        check(math.isclose(total, TIER_SHARE[t], abs_tol=0.05), f"tier weight sum {z} {t}: {total}")
        for x in rs:
            expected_w = TIER_SHARE[t] / len(rs)
            check(math.isclose(float(x["spawn_weight"]), expected_w, abs_tol=0.001), f"spawn weight {x['appearance_id']}")
    check({r["zone"] for r in wild} == set(BANDS), "wild zone set")
    # Wild entries are not Legendary/Mythical.
    roster_by_name = {}
    for r in roster:
        roster_by_name.setdefault(r["name"], r)
    for r in prim:
        rr = roster_by_name.get(r["name"])
        check(rr is not None and rr["is_legendary"] == "0" and rr["is_mythical"] == "0", f"Legendary/Mythical in wild table: {r['name']} {r['form']}")
    # Glasshouse exhibits are not in the wild table and keep #19's fixed levels.
    glass = [r for r in habitat if r["glasshouse_level"].strip()]
    check(len(glass) == 8, f"Glasshouse rows {len(glass)}")
    check(Counter(int(r["glasshouse_level"]) for r in glass) == Counter({22: 2, 32: 3, 16: 1, 53: 1, 45: 1}), "Glasshouse fixed levels")

    # ---------- Moves ----------
    check(len(moves) == 778, f"move rows {len(moves)} != 778")
    check(len({r["move_identifier"] for r in moves}) == 778, "duplicate move identifier")
    check(len({r["move_id"] for r in moves}) == 778, "duplicate move id")
    m_by = {r["move_identifier"]: r for r in moves}
    tm_set = {r["move_identifier"] for r in tms}
    check(len(tms) == 277 and len(tm_set) == 277, f"TM rows {len(tms)}")
    check({m for m, r in m_by.items() if r["tm"] == "true"} == tm_set, "TM CSV does not match move TM flags")
    check(sum(1 for r in moves if r["tm"] == "true") == 277, "move TM count")
    check(sum(1 for r in moves if r["reminder"] == "true") == 766, "move reminder count")
    check(sum(1 for r in moves if r["machine_only"] == "true") == 12, "machine-only count")
    check({m for m, r in m_by.items() if r["machine_only"] == "true"} == MACHINE_ONLY, "machine-only set")
    check({m for m, r in m_by.items() if r["methods"] == "V"} == V_ONLY, "V-only set")
    for r in moves:
        ms = set(r["methods"])
        check(bool(ms), f"empty methods: {r['move_identifier']}")
        check(ms <= set("LMETRVS"), f"bad method letter: {r['move_identifier']} {r['methods']}")
        check(r["tm"] == ("true" if "M" in ms else "false"), f"tm flag: {r['move_identifier']}")
        check(r["reminder"] == ("true" if (ms & set("LETRV")) else "false"), f"reminder flag: {r['move_identifier']}")
        check(r["machine_only"] == ("true" if ms == {"M"} else "false"), f"machine-only flag: {r['move_identifier']}")
        check(r["tm"] == "true" or r["reminder"] == "true", f"move with no acquisition route: {r['move_identifier']}")
    check(ADMITTED_MOVES <= set(m_by), "admitted form moves missing")
    check(all(m_by[m]["tm"] == "false" for m in ADMITTED_MOVES), "admitted form move is a TM")
    check(EXTRA_UNIMPLEMENTED.isdisjoint(m_by), "unimplemented extra machine move present")
    check(len((EXTRA_MACHINE & set(m_by))) == 15, "extra machine moves implemented count")
    check((ADMITTED_MOVES | V_ONLY | MACHINE_ONLY) <= set(m_by), "special move set missing")
    for r in tms:
        check(r["price"] == "3000" and r["reusable"] == "true" and r["shop_tier"] == "T2+", f"TM row fields: {r['tm_item_id']}")

    # ---------- Items / prices ----------
    check(len(items) == 600, f"item rows {len(items)} != 600")
    check(len({r["item_id"] for r in items}) == 600, "duplicate item_id")
    item_by_id = {r["item_id"]: r for r in items}
    item_by_name = {r["name"]: r for r in items}
    check(all(r["name"].strip() and r["roles"].strip() and r["group"].strip() and r["source"].strip() for r in items), "empty item fields")
    check(Counter(r["group"] for r in items) == Counter({"tm": 277, "held": 204, "evolution": 40, "ball": 23, "nature": 21, "medicine": 18, "battle_use": 8, "form_change": 7, "ability": 2}), f"item group counts {Counter(r['group'] for r in items)}")
    role_counts = Counter()
    for r in items:
        for role in r["roles"].split(","):
            role_counts[role] += 1
    check(role_counts["tm"] == 277, "TM role count")
    check(role_counts["held"] == 204, "held role count")
    check(role_counts["ball"] == 23, "ball role count")
    check(role_counts["nature"] == 21, "nature role count")
    check(role_counts["ability"] == 2, "ability role count")
    check(role_counts["medicine"] == 18, "medicine role count")
    check(role_counts["battle_use"] == 8, "battle-use role count")
    check(role_counts["evolution"] == 46, "evolution role count")
    check(role_counts["form_change"] == 13, "form-change role count")
    # Sold / not sold consistency.
    for r in items:
        check(r["sold"] in {"true", "false"}, f"sold flag: {r['item_id']}")
        check(r["obtainable"] in {"true", "false"} and r["implemented"] == "true", f"obtainable/implemented: {r['item_id']}")
        if r["sold"] == "true":
            check(r["buy_price"].isdigit() and int(r["buy_price"]) > 0, f"sold item without positive price: {r['item_id']}")
            check(r["sell_price"] == str(int(r["buy_price"]) // 2), f"sell price: {r['item_id']}")
            check(r["shop_tier"] in {"T1", "T2", "T3", "T4", "T2+"}, f"shop tier: {r['item_id']} {r['shop_tier']}")
            check(r["vendor"] not in {"", "—"}, f"sold item vendor: {r['item_id']}")
        else:
            check(r["buy_price"] == "" and r["sell_price"] == "", f"not-sold item has price: {r['item_id']}")
            check(r["shop_tier"] == "—", f"not-sold item tier: {r['item_id']}")
    # Obtainable false only the six Power items.
    check({r["item_id"] for r in items if r["obtainable"] == "false"} == POWER, "non-obtainable item set")
    check(POWER <= {r["item_id"] for r in items if "held" in r["roles"].split(",")}, "Power items not held")
    check(sum(1 for r in items if "held" in r["roles"].split(",") and r["obtainable"] == "true") == 198, "obtainable held count")
    # Ball roster.
    check(len(balls) == 23 and {r["item_identifier"] for r in balls} == BALL_SET, "ball roster set")
    check({r["item_id"] for r in items if "ball" in r["roles"].split(",")} == BALL_SET, "ball item set")
    b_by = {r["item_identifier"]: r for r in balls}
    check(b_by["master-ball"]["price"] == "" and b_by["master-ball"]["shop_tier"] == "—", "Master Ball sold")
    check(b_by["beast-ball"]["price"] == "5000" and b_by["beast-ball"]["shop_tier"] == "T4", "Beast Ball")
    check(all(r["ultra_beast_modifier"] == "0.1×" for r in balls if r["item_identifier"] not in {"master-ball", "beast-ball"}), "Ultra Beast 0.1× rule")
    check(all(r["base_multiplier"] and r["condition"] for r in balls), "ball modifier/condition")
    check(b_by["dream-ball"]["price"] == "3000" and b_by["beast-ball"]["price"] == "5000", "Dream/Beast price")
    check(all(b_by[b]["price"] == "1000" for b in ("fast-ball", "friend-ball", "heavy-ball", "level-ball", "love-ball", "lure-ball", "moon-ball")), "Apricorn price")
    # TMs in item table.
    checked_tms = [r for r in items if "tm" in r["roles"].split(",")]
    check(len(checked_tms) == 277 and {r["item_id"] for r in checked_tms} == {r["tm_item_id"] for r in tms}, "TM item rows")
    check(all(r["buy_price"] == "3000" and r["shop_tier"] == "T2+" and r["reusable"] == "true" for r in checked_tms), "TM item fields")
    # Mints.
    mints = {r["item_id"] for r in items if "nature" in r["roles"].split(",")}
    check(mints == MINT_NAMES, f"mint set: {mints ^ MINT_NAMES}")
    check(NEUTRAL_MINTS.isdisjoint(mints), "neutral mint present")
    check(all(item_by_id[m]["buy_price"] == "20000" and item_by_id[m]["shop_tier"] == "T4" for m in mints), "mint price/tier")
    check("ability-capsule" in item_by_id and item_by_id["ability-capsule"]["buy_price"] == "10000", "Ability Capsule")
    check("ability-patch" in item_by_id and item_by_id["ability-patch"]["buy_price"] == "30000", "Ability Patch")
    check(item_by_id["ability-capsule"]["shop_tier"] == "T4" and item_by_id["ability-patch"]["shop_tier"] == "T4", "Ability shop tier")
    # Anchors.
    for iid, price in {"linking-cord": "8000", "black-augurite": "3000", "peat-block": "3000", "metal-alloy": "3000", "everstone": "3000"}.items():
        check(item_by_id[iid]["buy_price"] == price, f"anchor price {iid}")
    check(item_by_id["rare-candy"]["sold"] == "false", "Rare Candy sold")
    check(item_by_id["master-ball"]["sold"] == "false" and "Tombs" in item_by_id["master-ball"]["source"], "Master Ball source")
    check(item_by_id["booster-energy"]["buy_price"] == "10000" and item_by_id["booster-energy"]["shop_tier"] == "T4", "Booster Energy")
    for iid in T4_NAMED:
        check(item_by_id[iid]["shop_tier"] == "T4", f"T4 named item {iid}")
    # Type-override group.
    tenk_t3 = [r for r in items if r["obtainable"] == "true" and r["buy_price"] == "10000" and r["shop_tier"] == "T3"]
    check(len(tenk_t3) == 42, f"type-override group {len(tenk_t3)}")
    check(sum(1 for r in tenk_t3 if r["name"].endswith(" Plate")) == 17, "plate count")
    check(sum(1 for r in tenk_t3 if r["name"].endswith(" Memory")) == 17, "memory count")
    check(sum(1 for r in tenk_t3 if r["name"].endswith(" Drive")) == 4, "drive count")
    check({"adamant-orb", "lustrous-orb", "griseous-orb", "soul-dew"} <= {r["item_id"] for r in tenk_t3}, "species orbs")
    # Admitted Past held items.
    held_ids = {r["item_id"] for r in items if "held" in r["roles"].split(",")}
    for name in sorted(MEMORY_NAMES | DRIVE_NAMES | SPECIES_PAST):
        it = item_by_name.get(name)
        check(it is not None and it["item_id"] in held_ids, f"admitted Past item missing: {name}")
    for iid in HOOKLESS:
        check(iid in held_ids, f"engine-handled held item missing: {iid}")
    check(EV_BERRIES.isdisjoint(item_by_id), "EV berry present")
    # Form-change items.
    form_change = {r["item_id"] for r in items if "form_change" in r["roles"].split(",")}
    check(form_change == {"rotom-catalog", "oricorio-nectar", "reveal-glass", "meteorite", "adamant-crystal", "lustrous-globe", "griseous-core", "gracidea", "prison-bottle", "zygarde-cube", "cornerstone-mask", "hearthflame-mask", "wellspring-mask"}, f"form-change set {form_change}")
    check(all(item_by_id[i]["sold"] == "false" for i in form_change), "form-change item sold")
    # Excluded items absent.
    for iid in sorted(EXCLUDED_IDS):
        check(iid not in item_by_id, f"excluded item present: {iid}")
    # Balls are the 23; master not sold.
    check(all(item_by_id[b]["sold"] == "true" for b in BALL_SET - {"master-ball"}), "ball not sold")
    check(len(checked_tms) + len(balls) + len([r for r in items if "held" in r["roles"].split(",")]) + len(form_change) > 0, "empty groups")

    if errors:
        print(f"FAIL — {len(errors)} error(s):")
        for e in errors[:200]:
            print(" -", e)
        if len(errors) > 200:
            print(f" ... and {len(errors)-200} more")
        return 1

    print("PASS — progression, catching, and battle-economy artifacts are complete and internally consistent.")
    print(f"  evolution: {len(evo)} outcomes = 484 species + 29 regional forms + 9 persistent forms")
    print(f"  wild: {len(wild)} zone appearances = 487 primary + 346 secondary; 487 wild entries")
    print(f"  moves: {len(moves)} implemented; 277 TM moves; 766 reminder-covered (265 both); 12 machine-only")
    print(f"  items: {len(items)} rows; 23 balls; 277 TMs; 204 held (198 obtainable); 21 mints")
    print(f"  evolution items: 46; form-change items: 13; admitted Past extras: 29")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
