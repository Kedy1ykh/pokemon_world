#!/usr/bin/env python3
"""Reproducible author for the M3-07 follower and item-icon corpus (issue #162).

This is an authoring step, not a build/gate step.  It is the only script in the
repository that fetches the pinned third-party art; nothing in ``pnpm
validate``/``test``/``build`` calls it and the runtime never downloads art.

The accepted corpus is:

    followers    1,057 unauthored form overworld slots
                 - 893 missing PMD SpriteCollab species Idle sheets
                 - 46 documented PMD gap placeholders (Trumbeak already exists)
                 - 117 admitted-alternate base-species file aliases
                 - 1 documented placeholder for gimmighoul-roaming
    icons        600 per-item ``ui:item-icon-<itemId>`` entries
                 - 298 real PokeAPI T1 item sprites
                 - 23 balls reusing the existing M1 T0 ball sprites
                 - 279 original T0 AI-generated icons (277 TMs + 2 others)

Every downloaded file is pinned to a commit in the source URLs below.  The
existing 85 real PMD sheets and the Trumbeak placeholder are left untouched.

Run (network required only for the pinned raw downloads):

    python3 tools/art/author_m3_follower_item_corpus.py

The script writes the local asset files and the checked-in mapping records:

    tools/art/m3-follower-corpus-mapping.json
    tools/art/m3-item-icon-mapping.json

It also adds the manifest entries, required slots, and documented fallback ids.
It is intentionally idempotent on an already-authored tree: it refuses to add
duplicate slots instead of silently rewriting them.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
CONTENT = ROOT / "content"
ASSET_FILES = CONTENT / "assets/files"

PMD_COMMIT = "c63b0dba873eb89ac5be0286437e1e7244d7e785"
POKEAPI_COMMIT = "d7b009d97244ac1454f6ef44ed808ad5b9f8edab"
PMD_RAW = f"https://raw.githubusercontent.com/PMDCollab/SpriteCollab/{PMD_COMMIT}"
POKEAPI_RAW = f"https://raw.githubusercontent.com/PokeAPI/sprites/{POKEAPI_COMMIT}"

FOLLOWER_MAPPING_PATH = HERE / "m3-follower-corpus-mapping.json"
ICON_MAPPING_PATH = HERE / "m3-item-icon-mapping.json"

# The 47 species with no top-level Idle-Anim sheet at the pinned PMD commit.
PMD_GAP_SPECIES = (
    "amoonguss",
    "beedrill",
    "blitzle",
    "bouffalant",
    "brambleghast",
    "brute-bonnet",
    "carracosta",
    "cascoon",
    "chien-pao",
    "coalossal",
    "crustle",
    "dragonair",
    "espathra",
    "falinks",
    "flamigo",
    "frillish",
    "gimmighoul",
    "gumshoos",
    "iron-boulder",
    "iron-crown",
    "iron-jugulis",
    "klawf",
    "lileep",
    "mabosstiff",
    "maschiff",
    "miraidon",
    "mothim",
    "mr-rime",
    "okidogi",
    "oranguru",
    "pyroar",
    "rabsca",
    "shelmet",
    "shiinotic",
    "shroodle",
    "silcoon",
    "simipour",
    "simisear",
    "squawkabilly",
    "throh",
    "tirtouga",
    "toedscruel",
    "tranquill",
    "trumbeak",
    "wo-chien",
    "zarude",
    "zebstrika",
)
assert len(PMD_GAP_SPECIES) == 47
assert len(set(PMD_GAP_SPECIES)) == 47

PMD_LICENSE = (
    "CC-BY-NC-4.0 (community contributions; Pokémon characters © The Pokémon Company)"
)
PMD_LICENSE_URL = "https://creativecommons.org/licenses/by-nc/4.0/"
PMD_COPYRIGHT = (
    "Sprite contributions © their credited artists; Pokémon characters © The Pokémon Company"
)
PMD_MODIFICATION = "renamed Idle-Anim.png to idle-anim.png; image bytes unchanged"
PMD_ALIAS_MODIFICATION = (
    "admitted alternate form uses the base-species PMD Idle sheet (no form-specific "
    "art); renamed Idle-Anim.png to idle-anim.png; image bytes unchanged"
)

POKEAPI_AUTHOR = (
    "The Pokémon Company; PokeAPI/sprites contributors (Smogon community, "
    "KingOfThe-X-Roads, DoveKyle, FallenDeity)"
)
POKEAPI_LICENSE = "TPC-Copyright (images © The Pokémon Company; repository CC0-1.0)"
POKEAPI_LICENSE_URL = (
    "https://github.com/PokeAPI/sprites/blob/"
    f"{POKEAPI_COMMIT}/LICENCE.txt"
)
POKEAPI_COPYRIGHT = (
    "All image contents © The Pokémon Company; repository distributed under "
    "CC0 1.0 Universal"
)

AI_AUTHOR = "DeepSeek Harness (deepseek-flash)"
AI_LICENSE = "CC0-1.0"
AI_LICENSE_URL = "https://creativecommons.org/publicdomain/zero/1.0/"
AI_MODIFICATION = "AI-generated original; no third-party art"

PLACEHOLDER_ENTRY = {
    "tier": "T0",
    "placeholder": True,
    "authorship": "placeholder",
    "source": "placeholder",
    "author": "pokemon_world project",
    "license": "CC0-1.0",
    "url": "local:content/assets/files/placeholders/placeholder-art.svg",
    "modifications": ["generated placeholder"],
    "format": "svg",
    "file": "placeholders/placeholder-art.svg",
    "fallback": ["placeholder:art"],
}

TYPE_COLORS = {
    "normal": (168, 167, 122),
    "fighting": (194, 46, 40),
    "flying": (169, 143, 243),
    "poison": (163, 62, 161),
    "ground": (226, 191, 101),
    "rock": (182, 161, 54),
    "bug": (166, 185, 26),
    "ghost": (115, 87, 151),
    "steel": (183, 183, 206),
    "fire": (238, 129, 48),
    "water": (99, 144, 240),
    "grass": (122, 199, 76),
    "electric": (247, 208, 44),
    "psychic": (249, 85, 135),
    "ice": (150, 217, 214),
    "dragon": (111, 53, 252),
    "dark": (112, 87, 70),
    "fairy": (214, 133, 173),
}


def read_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path: Path, value) -> None:
    path.write_text(
        json.dumps(value, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_file(path: Path) -> str:
    return sha256_bytes(path.read_bytes())


def http_get(url: str, attempts: int = 4) -> bytes:
    last_error: Exception | None = None
    for attempt in range(attempts):
        try:
            with urllib.request.urlopen(url, timeout=90) as response:
                return response.read()
        except urllib.error.HTTPError as error:
            if error.code == 404:
                raise
            last_error = error
        except Exception as error:  # noqa: BLE001 - authoring retry loop
            last_error = error
        time.sleep(1.5 * (attempt + 1))
    raise RuntimeError(f"download failed for {url}: {last_error}")


def fetch_text(url: str) -> str:
    return http_get(url).decode("utf-8")


def pmd_credit_names() -> dict[str, str]:
    text = fetch_text(f"{PMD_RAW}/credit_names.txt")
    names: dict[str, str] = {}
    for line in text.splitlines():
        columns = line.split("\t")
        if len(columns) >= 2 and columns[0] != "Name":
            names[columns[1]] = columns[0]
    return names


def pmd_authors(credits: str, names: dict[str, str]) -> str:
    contributors: set[str] = set()
    for line in credits.splitlines():
        columns = line.split("\t")
        if len(columns) < 5:
            continue
        if "Idle" not in columns[-1].split(","):
            continue
        raw = columns[1]
        contributors.add(names.get(raw, raw))
    return "; ".join(sorted(contributors))


def pmd_sprite_sheet(anim_data: str, png: bytes) -> dict[str, int]:
    root = ET.fromstring(anim_data)
    idle = None
    for anim in root.findall("./Anims/Anim"):
        if anim.findtext("Name") == "Idle":
            idle = anim
            break
    if idle is None:
        raise ValueError("no Idle animation in AnimData.xml")
    frame_width = int(idle.findtext("FrameWidth"))
    frame_height = int(idle.findtext("FrameHeight"))
    with Image.open(ImageBytes(png)) as image:
        width, height = image.size
    if width % frame_width != 0 or height % frame_height != 0:
        raise ValueError(
            f"Idle sheet {width}x{height} is not a multiple of "
            f"{frame_width}x{frame_height}"
        )
    return {
        "frameWidth": frame_width,
        "frameHeight": frame_height,
        "columns": width // frame_width,
        "rows": height // frame_height,
    }


def ImageBytes(data: bytes):
    import io

    return io.BytesIO(data)


def pmd_fetch_species(species_id: str, pokedex_id: int, names: dict[str, str]):
    p4 = f"{pokedex_id:04d}"
    png_url = f"{PMD_RAW}/sprite/{p4}/Idle-Anim.png"
    png = http_get(png_url)
    credits = fetch_text(f"{PMD_RAW}/sprite/{p4}/credits.txt")
    anim_data = fetch_text(f"{PMD_RAW}/sprite/{p4}/AnimData.xml")
    author = pmd_authors(credits, names)
    if not author:
        raise ValueError(f"no Idle credit for {species_id} ({p4})")
    return {
        "speciesId": species_id,
        "pokedexId": pokedex_id,
        "png": png,
        "author": author,
        "spriteSheet": pmd_sprite_sheet(anim_data, png),
        "url": png_url,
        "file": f"art/pmd/{p4}/idle-anim.png",
    }


def download_pmd(entries, names) -> dict[str, dict]:
    results: dict[str, dict] = {}
    with ThreadPoolExecutor(max_workers=10) as pool:
        futures = {
            pool.submit(
                pmd_fetch_species, species_id, pokedex_id, names
            ): species_id
            for species_id, pokedex_id in entries
        }
        for future in as_completed(futures):
            species_id = futures[future]
            result = future.result()
            target = ASSET_FILES / result["file"]
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(result["png"])
            result["sha256"] = sha256_bytes(result["png"])
            results[species_id] = result
    return results


def download_item_sprites(jobs, existing_files) -> dict[str, dict]:
    results: dict[str, dict] = {}
    with ThreadPoolExecutor(max_workers=10) as pool:
        futures = {}
        for item_id, identifier in jobs:
            if identifier in existing_files:
                continue
            futures[
                pool.submit(http_get, f"{POKEAPI_RAW}/sprites/items/{identifier}.png")
            ] = (item_id, identifier)
        for future in as_completed(futures):
            item_id, identifier = futures[future]
            data = future.result()
            target = ASSET_FILES / f"art/pokeapi/items/{identifier}.png"
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
            existing_files[identifier] = sha256_bytes(data)
            results[item_id] = {
                "identifier": identifier,
                "file": f"art/pokeapi/items/{identifier}.png",
                "sha256": existing_files[identifier],
            }
    return results


def draw_t0_icon(item_id: str, item: dict, move_type: str) -> Image.Image:
    """Draw one original 64x64 AI-generated item icon from code only."""
    image = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    digest = hashlib.sha256(item_id.encode("utf-8")).digest()
    ink = (31, 26, 23, 255)
    is_tm = "tm" in item.get("roles", [])
    if is_tm:
        color = TYPE_COLORS.get(move_type, TYPE_COLORS["normal"])
        dark = tuple(max(0, channel - 55) for channel in color)
        light = tuple(min(255, channel + 40) for channel in color)
        # The disc case.
        draw.rounded_rectangle((4, 7, 59, 58), radius=10, fill=dark, outline=ink, width=3)
        draw.rounded_rectangle((9, 11, 54, 53), radius=8, fill=color)
        # The type emblem: a polygon whose side count follows the type.
        type_names = list(TYPE_COLORS)
        sides = 3 + (type_names.index(move_type) if move_type in type_names else 0) % 7
        points = []
        import math

        for index in range(sides):
            angle = -math.pi / 2 + (2 * math.pi * index / sides)
            points.append((32 + 13 * math.cos(angle), 32 + 13 * math.sin(angle)))
        draw.polygon(points, fill=light, outline=ink, width=2)
        draw.ellipse((29, 29, 35, 35), fill=dark)
        # A unique 3x3 pixel signature keeps every TM icon distinct.
        for row in range(3):
            for column in range(3):
                bit = digest[row * 3 + column] & 1
                if bit:
                    x = 47 + column * 3
                    y = 13 + row * 3
                    draw.rectangle((x, y, x + 2, y + 2), fill=ink)
    elif item_id == "old-stick":
        draw.line((14, 54, 46, 12), fill=ink, width=7)
        draw.line((16, 52, 44, 14), fill=(152, 105, 59, 255), width=4)
        draw.ellipse((40, 8, 56, 24), fill=(94, 160, 72, 255), outline=ink, width=2)
    else:  # oricorio-nectar
        draw.rounded_rectangle((20, 24, 44, 58), radius=6, fill=(196, 62, 84, 255), outline=ink, width=3)
        draw.rectangle((26, 14, 38, 24), fill=(244, 220, 150, 255), outline=ink, width=2)
        draw.ellipse((12, 12, 32, 32), fill=(250, 204, 72, 255), outline=ink, width=2)
        draw.ellipse((32, 12, 52, 32), fill=(250, 204, 72, 255), outline=ink, width=2)
        draw.ellipse((22, 6, 42, 26), fill=(250, 204, 72, 255), outline=ink, width=2)
    return image


def ensure_t0_icon(item_id: str, item: dict, move_type: str) -> None:
    target = ASSET_FILES / f"art/t0/ui/item-icon-{item_id}.png"
    target.parent.mkdir(parents=True, exist_ok=True)
    image = draw_t0_icon(item_id, item, move_type)
    if target.exists() and target.read_bytes() == _png_bytes(image):
        return
    target.write_bytes(_png_bytes(image))


def _png_bytes(image: Image.Image) -> bytes:
    import io

    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def follower_entry(
    form_id: str,
    *,
    base_species_id: str,
    pokedex_id: int,
    meta: dict | None,
    kind: str,
) -> dict:
    if kind == "placeholder":
        return {"id": f"overworld:{form_id}", **PLACEHOLDER_ENTRY}
    assert meta is not None
    if kind == "alias":
        return {
            "id": f"overworld:{form_id}",
            "tier": "T2",
            "placeholder": False,
            "authorship": "human",
            "source": (
                "PMD SpriteCollab Idle animation (admitted alternate form uses "
                "the base-species sheet)"
            ),
            "author": meta["author"],
            "license": PMD_LICENSE,
            "licenseUrl": PMD_LICENSE_URL,
            "copyright": PMD_COPYRIGHT,
            "url": meta["url"],
            "modifications": [PMD_ALIAS_MODIFICATION],
            "format": "png",
            "file": meta["file"],
            "fallback": [f"overworld:{base_species_id}", "placeholder:art"],
            "spriteSheet": meta["spriteSheet"],
        }
    return {
        "id": f"overworld:{form_id}",
        "tier": "T2",
        "placeholder": False,
        "authorship": "human",
        "source": "PMD SpriteCollab Idle animation",
        "author": meta["author"],
        "license": PMD_LICENSE,
        "licenseUrl": PMD_LICENSE_URL,
        "copyright": PMD_COPYRIGHT,
        "url": meta["url"],
        "modifications": [PMD_MODIFICATION],
        "format": "png",
        "file": meta["file"],
        "fallback": ["placeholder:art"],
        "spriteSheet": meta["spriteSheet"],
    }


def item_icon_entry(
    item_id: str, kind: str, file: str, identifier: str | None
) -> dict:
    if kind == "pokeapi":
        return {
            "id": f"ui:item-icon-{item_id}",
            "tier": "T1",
            "placeholder": False,
            "authorship": "human",
            "source": "PokeAPI/sprites item sprite",
            "author": POKEAPI_AUTHOR,
            "license": POKEAPI_LICENSE,
            "licenseUrl": POKEAPI_LICENSE_URL,
            "copyright": POKEAPI_COPYRIGHT,
            "url": f"{POKEAPI_RAW}/sprites/items/{identifier}.png",
            "modifications": [],
            "format": "png",
            "file": file,
            "fallback": ["ui:item-icons", "placeholder:art"],
        }
    if kind == "ball":
        return {
            "id": f"ui:item-icon-{item_id}",
            "tier": "T0",
            "placeholder": False,
            "authorship": "ai-generated",
            "source": "AI-generated original T0 art for M1 Hearthplain (#85)",
            "author": AI_AUTHOR,
            "license": AI_LICENSE,
            "licenseUrl": AI_LICENSE_URL,
            "url": "https://github.com/Kedy1ykh/pokemon_world/issues/85",
            "modifications": [AI_MODIFICATION],
            "format": "png",
            "file": file,
            "fallback": ["ui:item-icons", "placeholder:art"],
        }
    return {
        "id": f"ui:item-icon-{item_id}",
        "tier": "T0",
        "placeholder": False,
        "authorship": "ai-generated",
        "source": "AI-generated original T0 art for M3-07 item icon corpus (#162)",
        "author": AI_AUTHOR,
        "license": AI_LICENSE,
        "licenseUrl": AI_LICENSE_URL,
        "url": "https://github.com/Kedy1ykh/pokemon_world/issues/162",
        "modifications": [AI_MODIFICATION],
        "format": "png",
        "file": file,
        "fallback": ["ui:item-icons", "placeholder:art"],
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--keep-mapping",
        action="store_true",
        help="do not rewrite the checked-in mapping files",
    )
    args = parser.parse_args()

    forms_path = CONTENT / "assets/manifest/forms.json"
    ui_path = CONTENT / "assets/manifest/ui.json"
    gates_path = CONTENT / "pokemon/design/m3-gate.json"
    forms_manifest = read_json(forms_path)
    ui_manifest = read_json(ui_path)
    forms_design = read_json(CONTENT / "pokemon/design/forms.json")
    items_design = read_json(CONTENT / "pokemon/design/items.json")
    species_crosswalk = read_json(CONTENT / "pokemon/crosswalk/species.json")["records"]
    items_crosswalk = read_json(CONTENT / "pokemon/crosswalk/items.json")["records"]
    moves = read_json(CONTENT / "pokemon/canonical/moves.json")["records"]
    gates = read_json(gates_path)

    all_forms = forms_design["records"]
    existing_overworld = {
        entry["id"]: entry
        for entry in forms_manifest["entries"]
        if entry["id"].startswith("overworld:")
    }
    unauthored = [
        form
        for form in all_forms
        if f"overworld:{form['id']}" not in existing_overworld
    ]
    if len(unauthored) == 0:
        print("corpus already authored; nothing to do")
        return 0
    if len(unauthored) != 1057:
        raise SystemExit(
            f"expected 1,057 unauthored forms, found {len(unauthored)}; "
            "start from the m3-content baseline or re-check the manifest"
        )

    gap_species = set(PMD_GAP_SPECIES)
    by_id = {form["id"]: form for form in all_forms}

    # 1. Fetch PMD metadata/sheets for every unauthored default form with a sheet.
    real_defaults = [
        form
        for form in unauthored
        if form["kind"] == "default" and form["speciesId"] not in gap_species
    ]
    credit_names = pmd_credit_names()
    vm = {form["speciesId"]: form["speciesId"] for form in real_defaults}
    sheet_jobs = [
        (species_id, species_crosswalk[species_id]["pokeapi"]["id"])
        for species_id in sorted(vm)
    ]
    print(f"downloading {len(sheet_jobs)} PMD Idle sheets ...", flush=True)
    downloaded = download_pmd(sheet_jobs, credit_names)
    print(f"  downloaded {len(downloaded)} sheets", flush=True)

    # Metadata for the preserved base species comes from the untouched manifest.
    meta_by_species: dict[str, dict] = {}
    for entry in existing_overworld.values():
        if entry.get("placeholder"):
            continue
        species_id = entry["id"].split(":", 1)[1]
        meta_by_species[species_id] = {
            "author": entry["author"],
            "spriteSheet": entry["spriteSheet"],
            "file": entry["file"],
            "url": entry["url"],
        }
    for species_id, result in downloaded.items():
        meta_by_species[species_id] = {
            "author": result["author"],
            "spriteSheet": result["spriteSheet"],
            "file": result["file"],
            "url": result["url"],
        }

    # 2. Add the 1,057 follower entries.
    new_entries: list[dict] = []
    mapping_entries: list[dict] = []
    for form in unauthored:
        form_id = form["id"]
        base_species_id = form["speciesId"]
        if form["kind"] == "default":
            if base_species_id in gap_species:
                kind = "placeholder"
                meta = None
            else:
                kind = "sheet"
                meta = meta_by_species[base_species_id]
        else:
            if base_species_id in gap_species:
                kind = "placeholder"
                meta = None
            else:
                kind = "alias"
                meta = meta_by_species[base_species_id]
        pokedex_id = species_crosswalk[base_species_id]["pokeapi"]["id"]
        entry = follower_entry(
            form_id,
            base_species_id=base_species_id,
            pokedex_id=pokedex_id,
            meta=meta,
            kind=kind,
        )
        new_entries.append(entry)
        mapping_entry = {
            "id": entry["id"],
            "kind": kind,
            "speciesId": form["speciesId"],
            "baseSpeciesId": base_species_id,
            "pokedexId": pokedex_id,
            "file": entry["file"],
            "placeholder": entry["placeholder"],
        }
        if meta is not None:
            mapping_entry["author"] = meta["author"]
            mapping_entry["spriteSheet"] = meta["spriteSheet"]
            mapping_entry["url"] = meta["url"]
            mapping_entry["sha256"] = sha256_file(ASSET_FILES / entry["file"])
        mapping_entries.append(mapping_entry)

    counts = {
        kind: sum(1 for entry in mapping_entries if entry["kind"] == kind)
        for kind in ("sheet", "alias", "placeholder")
    }
    print(f"followers: {counts}", flush=True)
    if counts != {"sheet": 893, "alias": 117, "placeholder": 47}:
        raise SystemExit(f"unexpected follower kinds: {counts}")
    if len(new_entries) != 1057:
        raise SystemExit("follower count drift")

    forms_manifest["entries"].extend(new_entries)
    write_json(forms_path, forms_manifest)

    # 3. Preserve the baseline mapping record (the untouched 86 entries).
    preserved = []
    for entry_id, entry in sorted(existing_overworld.items()):
        preserved.append(
            {
                "id": entry_id,
                "file": entry["file"],
                "sha256": sha256_file(ASSET_FILES / entry["file"]),
                "placeholder": entry["placeholder"],
            }
        )
    if not args.keep_mapping:
        write_json(
            FOLLOWER_MAPPING_PATH,
            {
                "pin": {
                    "repository": "https://github.com/PMDCollab/SpriteCollab",
                    "commit": PMD_COMMIT,
                },
                "preserved": preserved,
                "entries": mapping_entries,
            },
        )

    # 4. Documented fallback ids: 47 PMD-gap species + gimmighoul-roaming.
    documented = set(gates["assets"]["documentedFallbackIds"])
    documented.update(f"overworld:{species_id}" for species_id in PMD_GAP_SPECIES)
    documented.add("overworld:gimmighoul-roaming")
    gates["assets"]["documentedFallbackIds"] = sorted(documented)
    if len(gates["assets"]["documentedFallbackIds"]) != 48:
        raise SystemExit(
            f"expected 48 documented fallback ids, got "
            f"{len(gates['assets']['documentedFallbackIds'])}"
        )
    write_json(gates_path, gates)

    # 5. Item icon corpus: determine the three source kinds.
    all_items = items_design["records"]
    ball_items = [item for item in all_items if item.get("ball") is not None]
    tm_items = [item for item in all_items if "tm" in item.get("roles", [])]
    assert len(all_items) == 600
    assert len(ball_items) == 23
    assert len(tm_items) == 277

    pokeapi_items = []
    generated_items = []
    for item in all_items:
        item_id = item["id"]
        if item.get("ball") is not None:
            continue
        crosswalk = items_crosswalk.get(item_id) or {}
        pokeapi = crosswalk.get("pokeapi")
        if pokeapi is not None:
            pokeapi_items.append((item, pokeapi["identifier"]))
        else:
            generated_items.append(item)
    assert len(pokeapi_items) == 298
    assert len(generated_items) == 279

    existing_item_files: dict[str, str] = {}
    for item, identifier in pokeapi_items:
        target = ASSET_FILES / f"art/pokeapi/items/{identifier}.png"
        if target.exists():
            existing_item_files[identifier] = sha256_file(target)
    print(f"downloading {len(pokeapi_items) - len(existing_item_files)} item sprites ...", flush=True)
    download_item_sprites(
        [(item["id"], identifier) for item, identifier in pokeapi_items],
        existing_item_files,
    )
    print("generating 279 T0 item icons ...", flush=True)
    for item in generated_items:
        move_type = "normal"
        if "tm" in item.get("roles", []):
            move_id = item["id"][len("tm-") :]
            move_type = moves.get(move_id, {}).get("type", "normal")
        ensure_t0_icon(item["id"], item, move_type)

    # 6. Add the 600 per-item icon entries and required slots.
    icon_entries = []
    icon_mapping = []
    for item in all_items:
        item_id = item["id"]
        if item.get("ball") is not None:
            kind = "ball"
            file = f"art/t0/ui/ball-{item_id}.png"
            identifier = None
        else:
            crosswalk = items_crosswalk.get(item_id) or {}
            pokeapi = crosswalk.get("pokeapi")
            if pokeapi is not None:
                kind = "pokeapi"
                identifier = pokeapi["identifier"]
                file = f"art/pokeapi/items/{identifier}.png"
            else:
                kind = "ai-generated"
                identifier = None
                file = f"art/t0/ui/item-icon-{item_id}.png"
        entry = item_icon_entry(item_id, kind, file, identifier)
        icon_entries.append(entry)
        icon_mapping.append(
            {
                "id": entry["id"],
                "itemId": item_id,
                "kind": kind,
                "file": file,
                "sha256": sha256_file(ASSET_FILES / file),
            }
        )

    if len(icon_entries) != 600:
        raise SystemExit("icon count drift")
    ui_manifest["entries"].extend(icon_entries)
    required = sorted(
        set(ui_manifest["requiredSlots"])
        | {f"ui:item-icon-{item['id']}" for item in all_items}
    )
    ui_manifest["requiredSlots"] = required
    write_json(ui_path, ui_manifest)
    if not args.keep_mapping:
        write_json(
            ICON_MAPPING_PATH,
            {
                "pin": {
                    "repository": "https://github.com/PokeAPI/sprites",
                    "commit": POKEAPI_COMMIT,
                },
                "entries": icon_mapping,
            },
        )

    print("done")
    return 0


if __name__ == "__main__":
    sys.exit(main())
