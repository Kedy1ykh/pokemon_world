#!/usr/bin/env python3
"""Validate the PokéWorld habitat/acquisition completion matrix.

Run from the repo root:
    python3 research/08-habitat-acquisition-validate.py

The script checks the CSV's coverage, counts, zone quotas, habitat membership,
condition support, form channels, per-save alternatives, special routes, and
Glasshouse exhibits. It exits 0 only when every check passes.
"""
from __future__ import annotations

import argparse
import csv
import sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
DEFAULT_MATRIX = HERE / "08-habitat-acquisition.csv"
ROSTER = HERE / "01-roster.csv"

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
LEVEL_MIN = {z: int(BANDS[z].split("-")[0]) for z in ZONES}

NATURAL_HABITATS = {
    "ocean_open_sea", "coast_beach", "coral_reef_seafloor", "lake_pond", "river_waterfall",
    "marsh_swamp", "cave_water_underground_lake", "grassland_prairie_savanna",
    "flower_meadow_orchard_farmland", "forest", "jungle_rainforest_bamboo",
    "mountain_highlands_canyon_badlands", "snowfield_glacier_frozen_lake",
    "desert_dunes_oasis", "volcano_ash_hot_springs", "wasteland_mine_quarry",
    "cave_cavern_crystal_magnetic", "underground_deep", "ruins_ancient_sites",
    "town_city_port_market", "industrial_power_factory_sewer_rail", "sky_peak_cloud_space",
    "cemetery_haunted_site", "sacred_grove_ancient_tree", "dream_psychic_otherworld",
}
ZONE_HABITATS = {
    "Hearthplain": {"grassland_prairie_savanna","flower_meadow_orchard_farmland","forest","river_waterfall","lake_pond","cave_cavern_crystal_magnetic","wasteland_mine_quarry","ruins_ancient_sites","town_city_port_market","industrial_power_factory_sewer_rail","sacred_grove_ancient_tree"},
    "Glimmerwood": {"forest","jungle_rainforest_bamboo","cave_cavern_crystal_magnetic","flower_meadow_orchard_farmland","ruins_ancient_sites","sacred_grove_ancient_tree","cemetery_haunted_site","river_waterfall","town_city_port_market"},
    "Mirewood Basin": {"marsh_swamp","river_waterfall","lake_pond","cave_water_underground_lake","cave_cavern_crystal_magnetic","forest","ruins_ancient_sites","town_city_port_market"},
    "Harborline": {"ocean_open_sea","coast_beach","town_city_port_market","industrial_power_factory_sewer_rail","cemetery_haunted_site","cave_cavern_crystal_magnetic","cave_water_underground_lake","ruins_ancient_sites"},
    "Cinderworks": {"industrial_power_factory_sewer_rail","wasteland_mine_quarry","cave_cavern_crystal_magnetic","town_city_port_market","ruins_ancient_sites"},
    "Sunscar Badlands": {"desert_dunes_oasis","grassland_prairie_savanna","mountain_highlands_canyon_badlands","wasteland_mine_quarry","ruins_ancient_sites","cave_cavern_crystal_magnetic","town_city_port_market","cave_water_underground_lake"},
    "Cinder Caldera": {"volcano_ash_hot_springs","mountain_highlands_canyon_badlands","cave_cavern_crystal_magnetic","lake_pond","ruins_ancient_sites","town_city_port_market","wasteland_mine_quarry"},
    "Canopy Reach": {"jungle_rainforest_bamboo","forest","river_waterfall","flower_meadow_orchard_farmland","cave_cavern_crystal_magnetic","ruins_ancient_sites","town_city_port_market","mountain_highlands_canyon_badlands"},
    "Frostveil Highlands": {"snowfield_glacier_frozen_lake","cave_cavern_crystal_magnetic","lake_pond","forest","coast_beach","mountain_highlands_canyon_badlands","ruins_ancient_sites","town_city_port_market","cave_water_underground_lake"},
    "Wayfarer Ruins": {"ruins_ancient_sites","cemetery_haunted_site","cave_cavern_crystal_magnetic","mountain_highlands_canyon_badlands","grassland_prairie_savanna","dream_psychic_otherworld","sacred_grove_ancient_tree","town_city_port_market"},
    "Tideglass Archipelago": {"ocean_open_sea","coast_beach","coral_reef_seafloor","cave_cavern_crystal_magnetic","cave_water_underground_lake","ruins_ancient_sites","town_city_port_market","sky_peak_cloud_space"},
    "Spireward Range": {"mountain_highlands_canyon_badlands","forest","cave_cavern_crystal_magnetic","snowfield_glacier_frozen_lake","ruins_ancient_sites","sky_peak_cloud_space","grassland_prairie_savanna"},
    "Skyreach Spires": {"sky_peak_cloud_space","mountain_highlands_canyon_badlands","forest","cave_cavern_crystal_magnetic","ruins_ancient_sites","grassland_prairie_savanna","lake_pond","snowfield_glacier_frozen_lake"},
    "Deepreach": {"underground_deep","cave_cavern_crystal_magnetic","cave_water_underground_lake","ruins_ancient_sites","town_city_port_market"},
    "The Seam": {"ultra_space_wormhole_alien_world","time_space_anomalies","distortion_reverse_world"},
}
WEATHER = {
    "Hearthplain": {"dawn":"clear","day":"clear","dusk":"rain","night":"mist"},
    "Glimmerwood": {"dawn":"fog","day":"mist","dusk":"fog","night":"rain"},
    "Mirewood Basin": {"dawn":"rain","day":"rain","dusk":"downpour","night":"bog_mist"},
    "Harborline": {"dawn":"clear","day":"clear","dusk":"salt_fog","night":"storm"},
    "Cinderworks": {"dawn":"steam","day":"clear","dusk":"steam","night":"smog"},
    "Sunscar Badlands": {"dawn":"clear","day":"heat_haze","dusk":"sandstorm","night":"clear"},
    "Cinder Caldera": {"dawn":"ashfall","day":"ashfall","dusk":"steam","night":"clear"},
    "Canopy Reach": {"dawn":"mist","day":"rain","dusk":"rain","night":"monsoon"},
    "Frostveil Highlands": {"dawn":"snow","day":"snow","dusk":"blizzard","night":"aurora"},
    "Wayfarer Ruins": {"dawn":"clear","day":"dry_wind","dusk":"clear","night":"lunar"},
    "Tideglass Archipelago": {"dawn":"clear","day":"rain","dusk":"storm","night":"storm"},
    "Spireward Range": {"dawn":"cloud","day":"cloud","dusk":"snow","night":"clear"},
    "Skyreach Spires": {"dawn":"cloud_sea","day":"wind","dusk":"cloud_sea","night":"clear"},
    "Deepreach": {"dawn":"crystal","day":"crystal","dusk":"crystal","night":"crystal"},
    "The Seam": {"dawn":"anomaly","day":"anomaly","dusk":"anomaly","night":"anomaly"},
}
TIERS = {"common", "uncommon", "rare", "very_rare"}
PSEUDO = {"Dratini","Larvitar","Bagon","Beldum","Gible","Deino","Goomy","Jangmo-o","Dreepy","Frigibax"}

REGIONAL_EVOLUTION_PRE_FORM = {
    "Perrserker":"Galarian","Sirfetch’d":"Galarian","Mr. Rime":"Galarian","Cursola":"Galarian",
    "Obstagoon":"Galarian","Runerigus":"Galarian","Overqwil":"Hisuian","Sneasler":"Hisuian",
    "Clodsire":"Paldean","Basculegion":"White-Striped",
}
PERSISTENT_FORMS = {
    ("Deoxys","Attack"),("Deoxys","Defense"),("Deoxys","Speed"),
    ("Rotom","Heat"),("Rotom","Wash"),("Rotom","Frost"),("Rotom","Fan"),("Rotom","Mow"),
    ("Dialga","Origin"),("Palkia","Origin"),("Giratina","Origin"),("Shaymin","Sky"),
    ("Tornadus","Therian"),("Thundurus","Therian"),("Landorus","Therian"),("Enamorus","Therian"),
    ("Hoopa","Unbound"),("Oricorio","Pom-Pom"),("Oricorio","Pa'u"),("Oricorio","Sensu"),
    ("Zygarde","10%"),("Ogerpon","Wellspring Mask"),("Ogerpon","Hearthflame Mask"),("Ogerpon","Cornerstone Mask"),
    ("Wormadam","Sandy Cloak"),("Wormadam","Trash Cloak"),("Lycanroc","Midnight"),("Lycanroc","Dusk"),
    ("Gourgeist","Small"),("Gourgeist","Large"),("Gourgeist","Super"),("Toxtricity","Low Key"),
    ("Urshifu","Rapid Strike"),("Basculin","Blue-Striped"),("Pumpkaboo","Small"),("Pumpkaboo","Large"),
    ("Pumpkaboo","Super"),("Tatsugiri","Droopy"),("Tatsugiri","Stretchy"),("Gimmighoul","Roaming"),
    ("Ursaluna","Bloodmoon"),
}
BATTLE_FORMS = {
    ("Aegislash","Blade"),("Castform","Sunny"),("Castform","Rainy"),("Castform","Snowy"),
    ("Cherrim","Sunshine"),("Cramorant","Gulping"),("Cramorant","Gorging"),("Darmanitan","Zen"),
    ("Darmanitan","Galarian Zen"),("Eiscue","Noice"),("Meloetta","Pirouette"),("Mimikyu","Busted"),
    ("Minior","Core"),("Morpeko","Hangry"),("Palafin","Hero"),("Wishiwashi","School"),
    ("Zacian","Crowned"),("Zamazenta","Crowned"),("Zygarde","Complete"),
}
PER_SAVE_EXPECTED = {("Articuno","Galarian"),("Zapdos","Galarian"),("Moltres","Galarian"),("Urshifu","Rapid Strike")}
GLASSHOUSE = {
    ("Rhyhorn","savanna",22), ("Tauros","savanna",22),
    ("Lapras","coastal",32), ("Dondozo","coastal",16),
    ("Aerodactyl","canyon",53), ("Klawf","canyon",45),
    ("Eiscue","polar",32), ("Cryogonal","polar",32),
}
SIGNATURE = {
    "Hearthplain": {"grassland_prairie_savanna","forest","river_waterfall","flower_meadow_orchard_farmland","town_city_port_market"},
    "Glimmerwood": {"forest","jungle_rainforest_bamboo","flower_meadow_orchard_farmland","cave_cavern_crystal_magnetic","ruins_ancient_sites","sacred_grove_ancient_tree","cemetery_haunted_site"},
    "Mirewood Basin": {"marsh_swamp","river_waterfall","lake_pond","cave_water_underground_lake","cave_cavern_crystal_magnetic"},
    "Harborline": {"ocean_open_sea","coast_beach","town_city_port_market","industrial_power_factory_sewer_rail","cemetery_haunted_site","cave_water_underground_lake"},
    "Cinderworks": {"industrial_power_factory_sewer_rail","wasteland_mine_quarry","cave_cavern_crystal_magnetic","town_city_port_market"},
    "Sunscar Badlands": {"grassland_prairie_savanna","desert_dunes_oasis","mountain_highlands_canyon_badlands","cave_cavern_crystal_magnetic","ruins_ancient_sites","wasteland_mine_quarry"},
    "Cinder Caldera": {"volcano_ash_hot_springs","mountain_highlands_canyon_badlands","cave_cavern_crystal_magnetic","ruins_ancient_sites","wasteland_mine_quarry"},
    "Canopy Reach": {"jungle_rainforest_bamboo","forest","flower_meadow_orchard_farmland","cave_cavern_crystal_magnetic","ruins_ancient_sites"},
    "Frostveil Highlands": {"snowfield_glacier_frozen_lake","cave_cavern_crystal_magnetic","forest","coast_beach","lake_pond","ruins_ancient_sites"},
    "Wayfarer Ruins": {"ruins_ancient_sites","cemetery_haunted_site","cave_cavern_crystal_magnetic","dream_psychic_otherworld","sacred_grove_ancient_tree","mountain_highlands_canyon_badlands","town_city_port_market"},
    "Tideglass Archipelago": {"ocean_open_sea","coast_beach","coral_reef_seafloor","cave_water_underground_lake","ruins_ancient_sites"},
    "Spireward Range": {"mountain_highlands_canyon_badlands","forest","cave_cavern_crystal_magnetic","ruins_ancient_sites","sky_peak_cloud_space","grassland_prairie_savanna"},
    "Skyreach Spires": {"sky_peak_cloud_space","mountain_highlands_canyon_badlands","snowfield_glacier_frozen_lake","ruins_ancient_sites","forest"},
    "Deepreach": {"underground_deep","cave_cavern_crystal_magnetic","cave_water_underground_lake","ruins_ancient_sites"},
}

HEADER = [
    "entry_id","entry_kind","national_dex","name","form","form_category","classification","generation",
    "completion_required","variant_flag","acquisition_class","route_summary","pre_evolution",
    "pre_evolution_form","form_change_item","item_acquisition","site_zone","site_habitat","special_route",
    "primary_zone","seam_layer","primary_habitat","secondary_zones","secondary_habitats","rarity","level_band",
    "time_condition","weather_condition","glasshouse_biome","glasshouse_level","per_save_alternative",
    "alternative_to","notes",
]

errors: list[str] = []
def check(ok, msg):
    if not ok:
        errors.append(msg)

def condition_ok(zone, time, weather):
    if not time and not weather:
        return True
    if zone in ("Deepreach", "The Seam"):
        return False
    phases = WEATHER[zone]
    if time and time not in phases:
        return False
    if weather and weather not in phases.values():
        return False
    if time and weather and phases[time] != weather:
        return False
    return True

def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("matrix", nargs="?", default=str(DEFAULT_MATRIX))
    args = ap.parse_args()
    matrix_path = Path(args.matrix)
    with open(matrix_path, newline="") as f:
        reader = csv.DictReader(f)
        check(reader.fieldnames == HEADER, f"header mismatch: {reader.fieldnames!r}")
        rows = list(reader)

    with open(ROSTER, newline="") as f:
        roster = list(csv.DictReader(f))
    species_roster = [r for r in roster if not r["form"]]
    regional_roster = [r for r in roster if r["form"]]
    sp_by_name = {r["name"]: r for r in species_roster}
    sp_by_dex = {r["national_dex"]: r for r in species_roster}
    regional_set = {(r["name"], r["form"]) for r in regional_roster}

    check(len(rows) == 1143, f"row count {len(rows)} != 1143")
    ids = [r["entry_id"] for r in rows]
    check(len(set(ids)) == len(ids), "duplicate entry_id")
    check(all(r["entry_id"] for r in rows), "blank entry_id")

    by_kind = Counter(r["entry_kind"] for r in rows)
    check(by_kind == Counter({"species": 1025, "regional_form": 58, "persistent_form": 41, "battle_form": 19}), f"kind counts {by_kind}")

    species_rows = [r for r in rows if r["entry_kind"] == "species"]
    regional_rows = [r for r in rows if r["entry_kind"] == "regional_form"]
    persistent_rows = [r for r in rows if r["entry_kind"] == "persistent_form"]
    battle_rows = [r for r in rows if r["entry_kind"] == "battle_form"]

    check({r["national_dex"] for r in species_rows} == {r["national_dex"] for r in species_roster}, "species dex set mismatch")
    check(len({r["national_dex"] for r in species_rows}) == 1025, "species dex count")
    for r in rows:
        check(r["name"] in sp_by_name, f"unknown species name {r['name']!r}")
        if r["name"] in sp_by_name:
            sp = sp_by_name[r["name"]]
            check(r["national_dex"] == sp["national_dex"], f"dex mismatch for {r['name']}")
            check(r["classification"] == sp["classification"], f"classification mismatch for {r['name']}")
            check(r["generation"] == sp["generation"], f"generation mismatch for {r['name']}")
        check(r["route_summary"].strip() != "", f"blank route_summary for {r['entry_id']}")
        check(r["completion_required"] in {"true", "false"}, f"bad completion_required for {r['entry_id']}")
        check(r["variant_flag"] in {"true", "false"}, f"bad variant_flag for {r['entry_id']}")
        check(r["per_save_alternative"] in {"true", "false"}, f"bad per_save_alternative for {r['entry_id']}")

    for r in species_rows:
        check(r["form"] == "", f"species has a form: {r['entry_id']}")
        check(r["form_category"] == "", f"species has form_category: {r['entry_id']}")
        check(r["completion_required"] == "true", f"species not completion_required: {r['entry_id']}")
        check(r["variant_flag"] == "false", f"species has variant_flag: {r['entry_id']}")
    for r in regional_rows:
        check(r["completion_required"] == "false", f"regional form completion_required: {r['entry_id']}")
        check(r["variant_flag"] == "true", f"regional form missing variant_flag: {r['entry_id']}")
        check(r["form_category"] == "regional", f"regional form category: {r['entry_id']}")
        check((r["name"], r["form"]) in regional_set, f"unexpected regional form {r['name']} {r['form']}")
    check({(r["name"], r["form"]) for r in regional_rows} == regional_set, "regional form set mismatch")
    for r in persistent_rows:
        check(r["completion_required"] == "false", f"persistent form completion_required: {r['entry_id']}")
        check(r["variant_flag"] == "true", f"persistent form missing variant_flag: {r['entry_id']}")
        check(r["form_category"] == "persistent_nonregional", f"persistent form category: {r['entry_id']}")
        check((r["name"], r["form"]) in PERSISTENT_FORMS, f"unexpected persistent form {r['name']} {r['form']}")
    check({(r["name"], r["form"]) for r in persistent_rows} == PERSISTENT_FORMS, "persistent form set mismatch")
    for r in battle_rows:
        check(r["completion_required"] == "false", f"battle form completion_required: {r['entry_id']}")
        check(r["variant_flag"] == "false", f"battle form has variant_flag: {r['entry_id']}")
        check(r["form_category"] == "battle", f"battle form category: {r['entry_id']}")
        check((r["name"], r["form"]) in BATTLE_FORMS, f"unexpected battle form {r['name']} {r['form']}")
        check(r["acquisition_class"] == "battle_automatic", f"battle form class: {r['entry_id']}")
    check({(r["name"], r["form"]) for r in battle_rows} == BATTLE_FORMS, "battle form set mismatch")

    # Species-level acquisition partition
    species_acq = Counter(r["acquisition_class"] for r in species_rows)
    check(species_acq == Counter({"wild_root": 453, "evolution": 478, "legendary_quest": 94}), f"species acquisition partition {species_acq}")
    lm = [r for r in species_rows if r["classification"] in {"legendary", "mythical", "legendary+paradox"}]
    non_lm = [r for r in species_rows if r not in lm]
    check(len(lm) == 94, f"legendary/mythical species count {len(lm)}")
    check(all(r["acquisition_class"] == "legendary_quest" for r in lm), "non-legendary-quest L/M species")
    check(all(r["acquisition_class"] != "legendary_quest" for r in non_lm), "non-L/M species marked legendary_quest")
    check(all(r["acquisition_class"] in {"wild_root", "evolution"} for r in non_lm), "non-L/M species wrong class")
    # non-L/M roots and evolutions
    roots = [r for r in non_lm if r["acquisition_class"] == "wild_root"]
    evos = [r for r in non_lm if r["acquisition_class"] == "evolution"]
    check(len(roots) == 453, f"wild roots {len(roots)}")
    check(len(evos) == 478, f"evolutions {len(evos)}")
    check(all(r["pre_evolution"] == "" for r in roots), "wild root with pre_evolution")
    check(all(r["primary_zone"] for r in roots), "wild root without primary_zone")
    check(all(r["primary_habitat"] for r in roots), "wild root without primary_habitat")
    check(all(r["rarity"] in TIERS for r in roots), "wild root bad rarity")
    check(all(r["level_band"] for r in roots), "wild root without level_band")
    check(all(r["pre_evolution"] for r in evos), "evolution species without pre_evolution")
    check(all(r["primary_zone"] == "" and r["primary_habitat"] == "" for r in evos), "evolution species with wild zone")
    check(all(r["route_summary"].startswith("Evolve from ") for r in evos), "evolution route summary")
    check(all(r["time_condition"] == "" and r["weather_condition"] == "" for r in evos), "evolution species with condition")
    # Regional form channels
    regional_by_acq = Counter(r["acquisition_class"] for r in regional_rows)
    check(regional_by_acq == Counter({"wild_form": 26, "evolution_form": 29, "legendary_form_choice": 3}), f"regional form channels {regional_by_acq}")
    for r in regional_rows:
        if r["acquisition_class"] == "wild_form":
            check(r["primary_zone"] and r["primary_habitat"] and r["rarity"] in TIERS, f"wild regional form missing area: {r['entry_id']}")
            check(r["pre_evolution"] == "", f"wild regional form with pre_evolution: {r['entry_id']}")
        elif r["acquisition_class"] == "evolution_form":
            check(r["pre_evolution"] != "", f"regional evolution form without pre_evolution: {r['entry_id']}")
            check(r["primary_zone"] == "", f"regional evolution form with primary zone: {r['entry_id']}")
        else:
            check(r["primary_zone"] == "", f"quest regional form with primary zone: {r['entry_id']}")
    check({(r["name"], r["form"]) for r in regional_rows if r["acquisition_class"] == "legendary_form_choice"} == {("Articuno","Galarian"),("Zapdos","Galarian"),("Moltres","Galarian")}, "legendary regional form set")
    # Persistent form channels
    persistent_by_acq = Counter(r["acquisition_class"] for r in persistent_rows)
    check(persistent_by_acq == Counter({"form_change": 24, "evolution_form": 9, "wild_form": 8}), f"persistent form channels {persistent_by_acq}")
    for r in persistent_rows:
        if r["acquisition_class"] == "form_change":
            check(bool(r["form_change_item"]), f"form_change missing item: {r['entry_id']}")
            check(bool(r["item_acquisition"]), f"form_change missing item_acquisition: {r['entry_id']}")
            check(not r["primary_zone"], f"form_change has primary_zone: {r['entry_id']}")
            if r["item_acquisition"].startswith("Fixed world item"):
                check(r["site_zone"] in ZONE_HABITATS, f"form_change site_zone invalid: {r['entry_id']}")
                check(r["site_habitat"] in ZONE_HABITATS.get(r["site_zone"], set()), f"form_change site_habitat invalid: {r['entry_id']}")
            else:
                check(r["site_zone"] == "" and r["site_habitat"] == "", f"quest item form_change has site: {r['entry_id']}")
        elif r["acquisition_class"] == "evolution_form":
            check(bool(r["pre_evolution"]), f"evolution form missing pre_evolution: {r['entry_id']}")
            check(not r["primary_zone"], f"evolution form has primary_zone: {r['entry_id']}")
        else:
            check(r["primary_zone"] and r["primary_habitat"] and r["rarity"] in TIERS, f"wild persistent form missing area: {r['entry_id']}")
            check(bool(r["route_summary"].lower().find("fixed") >= 0), f"wild persistent form not marked fixed: {r['entry_id']}")
    check({(r["name"], r["form"]) for r in persistent_rows if r["acquisition_class"] == "wild_form"} == {("Basculin","Blue-Striped"),("Pumpkaboo","Small"),("Pumpkaboo","Large"),("Pumpkaboo","Super"),("Tatsugiri","Droopy"),("Tatsugiri","Stretchy"),("Gimmighoul","Roaming"),("Ursaluna","Bloodmoon")}, "persistent wild form set")
    check({(r["name"], r["form"]) for r in persistent_rows if r["acquisition_class"] == "evolution_form"} == {("Wormadam","Sandy Cloak"),("Wormadam","Trash Cloak"),("Lycanroc","Midnight"),("Lycanroc","Dusk"),("Gourgeist","Small"),("Gourgeist","Large"),("Gourgeist","Super"),("Toxtricity","Low Key"),("Urshifu","Rapid Strike")}, "persistent evolution form set")

    # Per-save alternatives
    per_save = [(r["name"], r["form"]) for r in rows if r["per_save_alternative"] == "true"]
    check(set(per_save) == PER_SAVE_EXPECTED and len(per_save) == 4, f"per-save alternatives {per_save}")
    for r in rows:
        if r["per_save_alternative"] == "true":
            check(bool(r["alternative_to"]), f"per-save alternative without alternative_to: {r['entry_id']}")
        else:
            check(r["alternative_to"] == "", f"non-alternative has alternative_to: {r['entry_id']}")

    # Wild root zone quotas, habitats, conditions, rarity
    ordinary = [r for r in roots if r["primary_zone"] in ZONES]
    seam = [r for r in roots if r["primary_zone"] == "The Seam"]
    check(len(ordinary) == 423, f"ordinary wild roots {len(ordinary)}")
    check(len(seam) == 30, f"Seam wild roots {len(seam)}")
    zone_counts = Counter(r["primary_zone"] for r in ordinary)
    check(set(zone_counts) == set(ZONES), "zone count set")
    for z in ZONES:
        check(25 <= zone_counts[z] <= 35, f"{z} wild root count {zone_counts[z]} outside 25-35")
    check(sum(zone_counts.values()) == 423, "ordinary wild root sum")
    check(Counter(r["classification"] for r in seam) == Counter({"ultra_beast": 10, "paradox": 20}), f"Seam classes {Counter(r['classification'] for r in seam)}")
    for r in seam:
        check(r["seam_layer"] == ("Warp" if r["classification"] == "ultra_beast" else "Rift"), f"Seam layer wrong: {r['entry_id']}")
        check(r["time_condition"] == "" and r["weather_condition"] == "", f"Seam root has condition: {r['entry_id']}")
    check(all(r["seam_layer"] == "" for r in ordinary), "ordinary wild root has seam_layer")
    check(Counter(r["classification"] for r in ordinary) == Counter({"ordinary": 423}), f"ordinary wild roots by class: {Counter(r['classification'] for r in ordinary)}")
    for r in seam:
        expected_habitat = "ultra_space_wormhole_alien_world" if r["classification"] == "ultra_beast" else "time_space_anomalies"
        check(r["primary_habitat"] == expected_habitat, f"Seam habitat wrong for {r['entry_id']}")
    # all wild root/form primary zones/habitats/conditions
    for r in rows:
        if r["primary_zone"]:
            z = r["primary_zone"]
            check(z in ZONE_HABITATS, f"unknown primary_zone {z} for {r['entry_id']}")
            check(r["primary_habitat"] in ZONE_HABITATS.get(z, set()), f"habitat {r['primary_habitat']} not allowed in {z} for {r['entry_id']}")
            check(condition_ok(z, r["time_condition"], r["weather_condition"]), f"condition not supported in {z} for {r['entry_id']}")
        if r["site_zone"]:
            check(r["site_zone"] in ZONE_HABITATS, f"unknown site_zone {r['site_zone']} for {r['entry_id']}")
            check(r["site_habitat"] in ZONE_HABITATS.get(r["site_zone"], set()), f"site_habitat not allowed for {r['entry_id']}")
        if r["site_zone"] and r["site_zone"] != "":
            check(r["site_zone"] not in ("The Seam",), f"site_zone Seam invalid: {r['entry_id']}")
        # level-band checks
        if r["primary_zone"]:
            if r["entry_kind"] == "species" and r["acquisition_class"] == "wild_root":
                check(r["level_band"] == BANDS[r["primary_zone"]], f"wild root level_band mismatch: {r['entry_id']}")
            elif r["acquisition_class"] == "wild_form":
                if r["level_band"] != "40 (special apex)":
                    check(r["level_band"] == BANDS[r["primary_zone"]], f"wild form level_band mismatch: {r['entry_id']}")
        # secondary ranges
        if r["secondary_zones"]:
            zs = r["secondary_zones"].split(";")
            hs = r["secondary_habitats"].split(";")
            check(len(zs) <= 2, f"too many secondary zones: {r['entry_id']}")
            check(len(zs) == len(hs), f"secondary pairs count mismatch: {r['entry_id']}")
            check(r["entry_kind"] == "species" and r["acquisition_class"] == "wild_root", f"secondary zones on non-wild-root: {r['entry_id']}")
            for z, h in zip(zs, hs):
                check(z in ZONE_HABITATS, f"secondary zone invalid {z}: {r['entry_id']}")
                check(z != r["primary_zone"] and z != "The Seam", f"secondary zone invalid/duplicate {z}: {r['entry_id']}")
                check(h == r["primary_habitat"], f"secondary habitat differs: {r['entry_id']}")
                check(h in ZONE_HABITATS.get(z, set()), f"secondary habitat invalid in {z}: {r['entry_id']}")
                check(condition_ok(z, r["time_condition"], r["weather_condition"]), f"secondary condition unsupported in {z}: {r['entry_id']}")
                if z in LEVEL_MIN and r["primary_zone"] in LEVEL_MIN:
                    check(LEVEL_MIN[z] >= LEVEL_MIN[r["primary_zone"]], f"secondary zone lower band than primary: {r['entry_id']} {z}")
        elif r["secondary_habitats"]:
            check(False, f"secondary habitats without zones: {r['entry_id']}")

    # Rarity quotas: every zone has all four tiers and is roughly 50/30/15/5.
    check(all(t in TIERS for t in {r["rarity"] for r in roots}), "unknown rarity tier")
    for z in ZONES + ["The Seam"]:
        items = [r for r in roots if r["primary_zone"] == z]
        c = Counter(r["rarity"] for r in items)
        n = len(items)
        check(all(c[t] >= 1 for t in TIERS), f"{z} rarity missing tier: {dict(c)}")
        check(0.45 <= c["common"]/n <= 0.55, f"{z} common share {c['common']/n:.2f}")
        check(0.24 <= c["uncommon"]/n <= 0.36, f"{z} uncommon share {c['uncommon']/n:.2f}")
        check(0.10 <= c["rare"]/n <= 0.20, f"{z} rare share {c['rare']/n:.2f}")
        check(0.02 <= c["very_rare"]/n <= 0.10, f"{z} very rare share {c['very_rare']/n:.2f}")
    check(all(r["rarity"] in {"rare", "very_rare"} for r in roots if r["name"] in PSEUDO), "pseudo-legendary root not rare/very rare")

    # Habitat coverage and per-zone signature use
    used = {r["primary_habitat"] for r in roots if r["primary_habitat"]}
    missing = NATURAL_HABITATS - used
    check(not missing, f"natural habitats unused by wild roots: {sorted(missing)}")
    for z, needed in SIGNATURE.items():
        got = {r["primary_habitat"] for r in ordinary if r["primary_zone"] == z}
        check(needed <= got, f"{z} missing signature habitats: {sorted(needed - got)}")
    check("distortion_reverse_world" not in used, "Inverse has wild roots; it is reserved for quest encounters in this pass")

    # Regional evolution species (pre-evolution is a regional form)
    for name, form in REGIONAL_EVOLUTION_PRE_FORM.items():
        rows_n = [r for r in species_rows if r["name"] == name]
        check(len(rows_n) == 1 and rows_n[0]["acquisition_class"] == "evolution", f"regional evolution species row problem: {name}")
        if rows_n:
            check(rows_n[0]["pre_evolution_form"] == form, f"pre_evolution_form wrong for {name}")
    found_pf = {(r["name"], r["pre_evolution_form"]) for r in species_rows if r["pre_evolution_form"]}
    check(found_pf == set(REGIONAL_EVOLUTION_PRE_FORM.items()), f"pre_evolution_form set mismatch: {found_pf}")

    # Legendary/Mythical evolution route exception (only the six true evolutionary L/M species)
    lm_with_pre = {r["name"] for r in lm if r["pre_evolution"]}
    check(lm_with_pre == {"Silvally","Cosmoem","Solgaleo","Lunala","Urshifu","Melmetal"}, f"L/M with pre-evolution set: {lm_with_pre}")
    manaphy = next(r for r in lm if r["name"] == "Manaphy")
    check(manaphy["pre_evolution"] == "", "Manaphy still has Phione pre-evolution")

    # Special routes
    rr = next((r for r in species_rows if r["name"] == "Rockruff"), None)
    check(rr is not None, "Rockruff row missing")
    if rr:
        check(rr["primary_zone"] == "Spireward Range", "Rockruff primary zone")
        check(rr["primary_habitat"] == "mountain_highlands_canyon_badlands", "Rockruff habitat")
        check(rr["time_condition"] == "dusk", "Rockruff condition")
        check("Own Tempo" in rr["special_route"], "Rockruff Own Tempo route missing")
    dusk = next((r for r in persistent_rows if (r["name"], r["form"]) == ("Lycanroc","Dusk")), None)
    check(dusk is not None, "Lycanroc Dusk row missing")
    if dusk:
        check("Own Tempo" in dusk["special_route"], "Dusk form Own Tempo route missing")
    blood = next((r for r in persistent_rows if (r["name"], r["form"]) == ("Ursaluna","Bloodmoon")), None)
    check(blood is not None, "Bloodmoon row missing")
    if blood:
        check(blood["primary_zone"] == "Mirewood Basin", "Bloodmoon zone")
        check(blood["primary_habitat"] == "marsh_swamp", "Bloodmoon habitat")
        check(blood["level_band"] == "40 (special apex)", "Bloodmoon level")
        check("apex" in blood["special_route"].lower(), "Bloodmoon special route")
    for form in ["Heat","Wash","Frost","Fan","Mow"]:
        r = next((x for x in persistent_rows if (x["name"], x["form"]) == ("Rotom", form)), None)
        check(r is not None and r["site_zone"] == "Cinderworks" and r["form_change_item"] == "Rotom Catalog", f"Rotom form site/item {form}")
    for form in ["Pom-Pom", "Pa'u", "Sensu"]:
        r = next((x for x in persistent_rows if x["name"] == "Oricorio" and x["form"] == form), None)
        check(r is not None and r["site_zone"] == "Hearthplain" and r["form_change_item"] == "Oricorio Nectar", f"Oricorio form site/item {form}")
    # Gimmighoul Chest default and Roaming form
    gg = next(r for r in species_rows if r["name"] == "Gimmighoul")
    check(gg["primary_zone"] == "Wayfarer Ruins", "Gimmighoul base zone")
    check(any(r["name"] == "Gimmighoul" and r["form"] == "Roaming" for r in persistent_rows), "Gimmighoul Roaming form missing")

    # Glasshouse
    g_rows = [r for r in rows if r["glasshouse_biome"] or r["glasshouse_level"]]
    check(len(g_rows) == 8, f"Glasshouse exhibit count {len(g_rows)}")
    got_g = {(r["name"], r["glasshouse_biome"], int(r["glasshouse_level"])) for r in g_rows}
    check(got_g == GLASSHOUSE, f"Glasshouse exhibit set mismatch: {got_g}")
    for r in g_rows:
        check(r["entry_kind"] == "species" and r["acquisition_class"] == "wild_root", f"Glasshouse exhibit not wild species: {r['entry_id']}")
        check(r["primary_zone"] != "" and r["primary_habitat"] != "", f"Glasshouse exhibit without standard route: {r['entry_id']}")
    check(Counter(r["glasshouse_biome"] for r in g_rows) == Counter({"savanna":2,"coastal":2,"canyon":2,"polar":2}), f"Glasshouse biome spread {Counter(r['glasshouse_biome'] for r in g_rows)}")
    check(all(r["completion_required"] == "true" for r in g_rows), "Glasshouse exhibit completion flag")

    # Check no species is missing a route and all forms have a route.
    for r in rows:
        check(r["route_summary"].strip() != "", f"missing route: {r['entry_id']}")
    # Verify all 1,025 species are accounted for once.
    check(len({r["national_dex"] for r in species_rows}) == 1025, "not all species present")
    # Verify no form has completion_required true.
    check(all(r["completion_required"] == "false" for r in rows if r["entry_kind"] != "species"), "form marked completion_required")

    if errors:
        print(f"FAIL — {len(errors)} error(s):")
        for e in errors[:200]:
            print(" -", e)
        if len(errors) > 200:
            print(f" ... and {len(errors)-200} more")
        return 1

    print("PASS — habitat and acquisition matrix is complete and internally consistent.")
    print(f"  rows: {len(rows)} = 1,025 species + 99 persistent forms + 19 battle forms")
    print(f"  species routes: 453 wild roots + 478 evolutions + 94 Legendary/Mythical quests")
    print(f"  ordinary zones: {dict(sorted(zone_counts.items()))}")
    print(f"  Seam wild roots: 30 (10 Ultra Beasts, 20 Paradox); layers: Warp/Rift")
    print(f"  regional forms: 58 = 26 wild + 29 evolution + 3 quest choices")
    print(f"  persistent forms: 41 = 24 form-change + 9 evolution-outcome + 8 instance-generation")
    print(f"  battle forms: 19 (automatic, no variant flags)")
    print(f"  per-save form alternatives: 4 — Galarian Articuno, Zapdos, Moltres, Urshifu Rapid Strike")
    print(f"  Glasshouse exhibits: 8 (2 per biome); optional alternate routes")
    print(f"  all 25 natural habitats covered; 14 zones use their signature habitats")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
