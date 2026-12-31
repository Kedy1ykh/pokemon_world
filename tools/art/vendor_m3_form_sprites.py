#!/usr/bin/env python3
"""Vendor the M3 battle/dex sprite corpus (issue #161, M3-06).

Adds the six battle/dex/variant slots for the 1,057 forms the M1 pack did not
author:

    battle:              art/pokeapi/{stem}.png
    dex:                 art/pokeapi/{stem}.png          (shared static file)
    battle-animated:     art/pokeapi/animated/{stem}.gif
    battle-back:         art/pokeapi/back/{stem}.png
    battle-shiny:        art/pokeapi/shiny/{stem}.png
    battle-back-shiny:   art/pokeapi/back-shiny/{stem}.png

Sources are the pinned PokeAPI/sprites files at ``d7b009d9``.  Most forms use
the crosswalk's ``pokeapi.id`` as the numeric source stem; the one admitted
form without a PokeAPI row, Cherrim Sunshine, uses the repository's existing
``421-sunshine`` sprite stem.  Xerneas has no Gen V animated file at the pin,
so its animated slot is a final static alias to ``battle:xerneas``.

Animated GIFs follow the exact M1 logical-canvas convention: an ImageMagick
``-coalesce -filter Mitchell -resize 96x96> -background none -gravity center
-extent 96x96 -layers Optimize`` pipeline, with the resize step applied only
when a frame canvas is larger than 96x96.  Files whose native canvas is
already 96x96 are copied verbatim, matching the seven M1 entries that needed
no modification.  The manifest records the normalization on every changed
file.

This script is the authoring/verification tool for the vendoring.  It is not
part of any pnpm gate, test, build or runtime path.  Only the authoring run
defaults to network access; ``--verify-only`` is local and deterministic.

Run:

    python3 tools/art/vendor_m3_form_sprites.py
    python3 tools/art/vendor_m3_form_sprites.py --verify-only

A full run needs Python 3.10+, Pillow, and ImageMagick 7 (``magick``) on PATH.
It may be re-run after the vendoring: files, the mapping, and only the six
slot entries of the 1,057 forms this tool owns are rewritten.  The 86 M1
forms and every other manifest entry are left untouched.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
FILES_DIR = ROOT / "content" / "assets" / "files"
FORMS_PATH = ROOT / "content" / "assets" / "manifest" / "forms.json"
CROSSWALK_PATH = ROOT / "content" / "pokemon" / "crosswalk" / "forms.json"
MAPPING_PATH = HERE / "m3-form-battle-dex-mapping.json"
CACHE_DIR = ROOT / ".cache" / "m3-161-pokeapi"

REVISION = "d7b009d97244ac1454f6ef44ed808ad5b9f8edab"
BASE_URL = f"https://raw.githubusercontent.com/PokeAPI/sprites/{REVISION}"
LICENSE_URL = (
    f"https://github.com/PokeAPI/sprites/blob/{REVISION}/LICENCE.txt"
)
LICENSE = "TPC-Copyright (images © The Pokémon Company; repository CC0-1.0)"
COPYRIGHT = (
    "All image contents © The Pokémon Company; "
    "repository distributed under CC0 1.0 Universal"
)
STATIC_AUTHOR = (
    "The Pokémon Company; PokeAPI/sprites contributors "
    "(Smogon community, KingOfThe-X-Roads, DoveKyle, FallenDeity)"
)
ANIMATED_AUTHOR = (
    "The Pokémon Company; PokeAPI/sprites contributors "
    "(Smogon community, Caruban, Lucidious89 and contributors, "
    "KingOfThe-X-Roads, DoveKyle, FallenDeity)"
)
NORMALIZED_NOTE = (
    "normalized to a 96x96 logical canvas; native scale preserved "
    "(downscaled only when larger), frame timing and loop preserved"
)
XERNEAS_NOTE = (
    "Xerneas has no Gen V animated file at the pinned PokeAPI/sprites "
    "revision; this animated slot is a final static alias to the "
    "battle front sprite"
)

# The 86 forms M1 already authored.  They are never re-authored here.
M1_AUTHORED_FORMS = (
    "alcremie", "ampharos", "arboliva", "aromatisse", "audino", "azumarill",
    "azurill", "bibarel", "bidoof", "blissey", "bunnelby", "carbink", "chansey",
    "chatot", "cinccino", "comfey", "corviknight", "corvisquire", "cyclizar",
    "dachsbun", "deerling", "delcatty", "diancie", "diggersby", "dodrio",
    "doduo", "dolliv", "drowzee", "dubwool", "eevee", "eldegoss", "electrike",
    "espeon", "fidough", "flaaffy", "flabebe", "flareon", "fletchinder",
    "fletchling", "floette", "floragato", "florges", "glaceon", "gossifleur",
    "greedent", "happiny", "herdier", "hypno", "igglybuff", "jigglypuff",
    "jolteon", "leafeon", "lillipup", "manectric", "mareep", "marill",
    "meowscarada", "milcery", "minccino", "oricorio", "patrat", "pidgeot",
    "pidgeotto", "pidgey", "pikipek", "raticate", "rattata", "rookidee",
    "sawsbuck", "skitty", "skwovet", "slurpuff", "smoliv", "sprigatito",
    "spritzee", "stoutland", "swirlix", "sylveon", "talonflame", "toucannon",
    "trumbeak", "umbreon", "vaporeon", "watchog", "wigglytuff", "wooloo",
)

# The one admitted alternate with no PokeAPI row.  PokeAPI's sprites tree still
# ships its Gen V family under the base-species id plus the form suffix.
SOURCE_STEM_OVERRIDES = {"cherrim-sunshine": "421-sunshine"}

# The only form whose Gen V animated file is absent at the pin.
STATIC_ANIMATED_ALIASES = {"xerneas"}

SLOT_ORDER = (
    "battle",
    "dex",
    "overworld",
    "battle-animated",
    "battle-back",
    "battle-shiny",
    "battle-back-shiny",
)
OWNED_SLOTS = (
    "battle",
    "dex",
    "battle-animated",
    "battle-back",
    "battle-shiny",
    "battle-back-shiny",
)

# slot -> (format, source template, target template)
FILE_LAYOUT = {
    "battle": ("png", "sprites/pokemon/{stem}.png", "art/pokeapi/{stem}.png"),
    "dex": ("png", "sprites/pokemon/{stem}.png", "art/pokeapi/{stem}.png"),
    "battle-animated": (
        "gif",
        "sprites/pokemon/versions/generation-v/black-white/animated/{stem}.gif",
        "art/pokeapi/animated/{stem}.gif",
    ),
    "battle-back": (
        "png",
        "sprites/pokemon/back/{stem}.png",
        "art/pokeapi/back/{stem}.png",
    ),
    "battle-shiny": (
        "png",
        "sprites/pokemon/shiny/{stem}.png",
        "art/pokeapi/shiny/{stem}.png",
    ),
    "battle-back-shiny": (
        "png",
        "sprites/pokemon/back/shiny/{stem}.png",
        "art/pokeapi/back-shiny/{stem}.png",
    ),
}


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def source_stem(form: str, record: dict) -> str:
    override = SOURCE_STEM_OVERRIDES.get(form)
    if override is not None:
        return override
    pokeapi = record.get("pokeapi")
    if not pokeapi or "id" not in pokeapi:
        raise SystemExit(f"no PokeAPI id or source override for form {form}")
    return str(pokeapi["id"])


def new_forms() -> list[tuple[str, dict, str]]:
    records = json.loads(CROSSWALK_PATH.read_text(encoding="utf-8"))["records"]
    authored = set(M1_AUTHORED_FORMS)
    forms = [
        (form, records[form], source_stem(form, records[form]))
        for form in sorted(records)
        if form not in authored
    ]
    expected = len(records) - len(authored)
    if len(forms) != expected:
        raise SystemExit(f"expected {expected} unauthored forms, found {len(forms)}")
    if len(forms) != 1057:
        raise SystemExit(f"expected 1,057 unauthored forms, found {len(forms)}")
    return forms


def source_url(source: str) -> str:
    return f"{BASE_URL}/{source}"


def download(source: str, cache_dir: Path, jobs: int) -> tuple[str, Path]:
    target = cache_dir / source
    if target.exists() and target.stat().st_size > 0:
        return source, target
    target.parent.mkdir(parents=True, exist_ok=True)
    url = source_url(source)
    request = urllib.request.Request(url, headers={"User-Agent": "pokemon_world-asset-fetch"})
    last_error: Exception | None = None
    for _ in range(5):
        try:
            with urllib.request.urlopen(request, timeout=120) as response:
                data = response.read()
            if not data:
                raise RuntimeError("empty response")
            target.write_bytes(data)
            return source, target
        except Exception as exc:  # noqa: BLE001 - retried below
            last_error = exc
    raise RuntimeError(f"failed to download {url}: {last_error}")


def image_size(path: Path) -> tuple[int, int]:
    with Image.open(path) as image:
        return image.size


def normalize_gif(source_path: Path, target_path: Path) -> bool:
    """Write the M1-normalized 96x96 GIF; return whether it was modified."""
    width, height = image_size(source_path)
    target_path.parent.mkdir(parents=True, exist_ok=True)
    if (width, height) == (96, 96):
        target_path.write_bytes(source_path.read_bytes())
        return False
    with tempfile.TemporaryDirectory() as temp_dir:
        output = Path(temp_dir) / "normalized.gif"
        command = ["magick", str(source_path), "-coalesce"]
        if width > 96 or height > 96:
            command += ["-filter", "Mitchell", "-resize", "96x96>"]
        command += [
            "-background", "none",
            "-gravity", "center",
            "-extent", "96x96",
            "-layers", "Optimize",
            str(output),
        ]
        subprocess.run(command, check=True)
        target_path.write_bytes(output.read_bytes())
    if image_size(target_path) != (96, 96):
        raise RuntimeError(f"normalization did not produce a 96x96 canvas: {target_path}")
    return True


def frame_signature(path: Path) -> tuple[int, list[int], object]:
    durations: list[int] = []
    loop = None
    with Image.open(path) as image:
        loop = image.info.get("loop")
        for index in range(image.n_frames):
            image.seek(index)
            durations.append(int(image.info.get("duration", 0)))
    return len(durations), durations, loop


def build_entries(forms: list[tuple[str, dict, str]], outputs: dict) -> list[dict]:
    entries: list[dict] = []
    for form, _record, stem in forms:
        for slot in OWNED_SLOTS:
            if slot == "battle-animated" and form in STATIC_ANIMATED_ALIASES:
                budget = outputs[(form, "battle")]
                entries.append(
                    {
                        "id": f"{slot}:{form}",
                        "tier": "T1",
                        "placeholder": False,
                        "authorship": "human",
                        "source": (
                            "PokeAPI/sprites default front sprite "
                            "(static fallback; Gen V animated file absent)"
                        ),
                        "author": STATIC_AUTHOR,
                        "license": LICENSE,
                        "licenseUrl": LICENSE_URL,
                        "copyright": COPYRIGHT,
                        "url": source_url(FILE_LAYOUT["battle"][1].format(stem=stem)),
                        "modifications": [XERNEAS_NOTE],
                        "format": "png",
                        "file": FILE_LAYOUT["battle"][2].format(stem=stem),
                        "fallback": [f"battle:{form}", "placeholder:art"],
                    }
                )
                continue
            info = outputs[(form, slot)]
            source = FILE_LAYOUT[slot][1].format(stem=stem)
            target = FILE_LAYOUT[slot][2].format(stem=stem)
            format_name = FILE_LAYOUT[slot][0]
            if slot == "battle-animated":
                modifications = [NORMALIZED_NOTE] if info["normalized"] else []
            else:
                modifications = []
            fallback = (
                [f"battle-back:{form}", f"battle:{form}", "placeholder:art"]
                if slot == "battle-back-shiny"
                else (
                    ["placeholder:art"]
                    if slot in ("battle", "dex")
                    else [f"battle:{form}", "placeholder:art"]
                )
            )
            source_text = {
                "battle": "PokeAPI/sprites default front sprite",
                "dex": "PokeAPI/sprites default front sprite (dex slot)",
                "battle-animated": "PokeAPI/sprites Gen V animated front sprite",
                "battle-back": "PokeAPI/sprites default back sprite",
                "battle-shiny": "PokeAPI/sprites default shiny front sprite",
                "battle-back-shiny": "PokeAPI/sprites default shiny back sprite",
            }[slot]
            entries.append(
                {
                    "id": f"{slot}:{form}",
                    "tier": "T1",
                    "placeholder": False,
                    "authorship": "human",
                    "source": source_text,
                    "author": ANIMATED_AUTHOR if slot == "battle-animated" else STATIC_AUTHOR,
                    "license": LICENSE,
                    "licenseUrl": LICENSE_URL,
                    "copyright": COPYRIGHT,
                    "url": source_url(source),
                    "modifications": modifications,
                    "format": format_name,
                    "file": target,
                    "fallback": fallback,
                }
            )
    return entries


def build_mapping(
    forms: list[tuple[str, dict, str]], outputs: dict, entries_by_id: dict
) -> dict:
    mapped_forms = []
    for form, record, stem in forms:
        files = []
        for slot in OWNED_SLOTS:
            entry = entries_by_id[f"{slot}:{form}"]
            source = (
                FILE_LAYOUT["battle"][1].format(stem=stem)
                if slot == "battle-animated" and form in STATIC_ANIMATED_ALIASES
                else FILE_LAYOUT[slot][1].format(stem=stem)
            )
            info = outputs[(form, "battle" if slot == "battle-animated" and form in STATIC_ANIMATED_ALIASES else slot)]
            files.append(
                {
                    "slot": slot,
                    "id": entry["id"],
                    "file": entry["file"],
                    "format": entry["format"],
                    "source": source,
                    "sourceSha256": info["sourceSha256"],
                    "sha256": info["sha256"],
                    "modifications": entry["modifications"],
                    "staticAlias": slot == "battle-animated" and form in STATIC_ANIMATED_ALIASES,
                    "normalized": info["normalized"],
                }
            )
        mapped_forms.append(
            {
                "form": form,
                "pokeapiId": record.get("pokeapi", {}).get("id"),
                "sourceStem": stem,
                "files": files,
            }
        )
    return {
        "schemaVersion": 1,
        "source": {
            "repository": "PokeAPI/sprites",
            "revision": REVISION,
            "baseUrl": BASE_URL,
            "licenseUrl": LICENSE_URL,
        },
        "forms": mapped_forms,
    }


def update_manifest(entries: list[dict], owned_forms: set[str]) -> None:
    manifest = json.loads(FORMS_PATH.read_text(encoding="utf-8"))
    prefixes = tuple(f"{slot}:" for slot in OWNED_SLOTS)
    preserved = [
        entry
        for entry in manifest["entries"]
        if not (
            entry["id"].split(":", 1)[1] in owned_forms
            and entry["id"].startswith(prefixes)
        )
    ]
    combined = preserved + entries

    def order(entry: dict) -> tuple[str, int]:
        partition, form = entry["id"].split(":", 1)
        return (form, SLOT_ORDER.index(partition))

    manifest["entries"] = sorted(combined, key=order)
    FORMS_PATH.write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )


def verify(
    forms: list[tuple[str, dict, str]], outputs: dict, mapping: dict, entries: list[dict]
) -> bool:
    errors: list[str] = []
    manifest = json.loads(FORMS_PATH.read_text(encoding="utf-8"))
    manifest_ids = {entry["id"] for entry in manifest["entries"]}
    for entry in entries:
        if entry["id"] not in manifest_ids:
            errors.append(f"manifest missing {entry['id']}")
        target = FILES_DIR / entry["file"]
        if not target.exists():
            errors.append(f"missing file: {entry['file']}")
    for form, _record, _stem in forms:
        for slot in OWNED_SLOTS:
            if f"{slot}:{form}" not in manifest_ids:
                errors.append(f"manifest missing {slot}:{form}")
    if not MAPPING_PATH.exists():
        errors.append("mapping file is missing")
    else:
        current = json.loads(MAPPING_PATH.read_text(encoding="utf-8"))
        if current != mapping:
            errors.append("mapping file does not match the asset plan")
    for (form, slot), info in outputs.items():
        target = FILES_DIR / info["file"]
        if target.exists() and sha256_bytes(target.read_bytes()) != info["sha256"]:
            errors.append(f"file hash differs: {form} {slot} {info['file']}")
    for error in errors[:40]:
        print(f"ERROR: {error}", file=sys.stderr)
    if len(errors) > 40:
        print(f"ERROR: ... and {len(errors) - 40} more", file=sys.stderr)
    return not errors


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--verify-only", action="store_true")
    parser.add_argument("--cache-dir", default=str(CACHE_DIR))
    parser.add_argument("--jobs", type=int, default=24)
    args = parser.parse_args()

    forms = new_forms()
    cache_dir = Path(args.cache_dir)

    # 1. Collect every unique source file needed by the six slots.
    required_sources: dict[str, tuple[str, str]] = {}
    for form, _record, stem in forms:
        for slot in OWNED_SLOTS:
            # battle: and dex: share one source/target file; process it once.
            if slot == "dex":
                continue
            if slot == "battle-animated" and form in STATIC_ANIMATED_ALIASES:
                continue
            source = FILE_LAYOUT[slot][1].format(stem=stem)
            required_sources.setdefault(source, (form, slot))
    if not args.verify_only:
        missing: list[str] = []
        with ThreadPoolExecutor(max_workers=args.jobs) as pool:
            futures = {
                pool.submit(download, source, cache_dir, args.jobs): source
                for source in sorted(required_sources)
            }
            done = 0
            for future in as_completed(futures):
                source = futures[future]
                try:
                    future.result()
                except Exception as exc:  # noqa: BLE001
                    missing.append(f"{source}: {exc}")
                done += 1
                if done % 500 == 0:
                    print(f"downloaded {done}/{len(futures)} sources", flush=True)
        if missing:
            for item in missing[:40]:
                print(f"ERROR: {item}", file=sys.stderr)
            print(f"ERROR: {len(missing)} source downloads failed", file=sys.stderr)
            return 1

    # 2. Normalize/copy files, collect hashes and metadata.
    outputs: dict[tuple[str, str], dict] = {}
    jobs = []
    for form, _record, stem in forms:
        for slot in OWNED_SLOTS:
            if slot == "dex":
                continue
            if slot == "battle-animated" and form in STATIC_ANIMATED_ALIASES:
                continue
            source = FILE_LAYOUT[slot][1].format(stem=stem)
            target = FILE_LAYOUT[slot][2].format(stem=stem)
            jobs.append((form, slot, source, target))
    if not args.verify_only:
        def process(job):
            form, slot, source, target = job
            source_path = cache_dir / source
            target_path = FILES_DIR / target
            target_path.parent.mkdir(parents=True, exist_ok=True)
            normalized = False
            if slot == "battle-animated":
                normalized = normalize_gif(source_path, target_path)
                if frame_signature(source_path) != frame_signature(target_path):
                    raise RuntimeError(f"animation metadata changed for {form}")
            else:
                if image_size(source_path) != (96, 96):
                    raise RuntimeError(
                        f"unexpected static canvas {image_size(source_path)} for {form}"
                    )
                target_path.write_bytes(source_path.read_bytes())
            source_bytes = source_path.read_bytes()
            target_bytes = target_path.read_bytes()
            return (form, slot), {
                "file": target,
                "source": source,
                "format": FILE_LAYOUT[slot][0],
                "sourceSha256": sha256_bytes(source_bytes),
                "sha256": sha256_bytes(target_bytes),
                "normalized": normalized,
            }

        with ThreadPoolExecutor(max_workers=min(8, args.jobs)) as pool:
            for result in pool.map(process, jobs):
                outputs[result[0]] = result[1]
    else:
        for form, slot, source, target in jobs:
            target_path = FILES_DIR / target
            if not target_path.exists():
                print(f"ERROR: missing file: {target}", file=sys.stderr)
                return 1
            source_path = cache_dir / source
            info = {
                "file": target,
                "source": source,
                "format": FILE_LAYOUT[slot][0],
                "sourceSha256": "",
                "sha256": sha256_bytes(target_path.read_bytes()),
                "normalized": (
                    slot == "battle-animated"
                    and image_size(target_path) == (96, 96)
                    and image_size(source_path) != (96, 96)
                    if source_path.exists()
                    else False
                ),
            }
            if source_path.exists():
                info["sourceSha256"] = sha256_bytes(source_path.read_bytes())
            outputs[(form, slot)] = info

    for form, _record, _stem in forms:
        outputs[(form, "dex")] = outputs[(form, "battle")]
        for slot in OWNED_SLOTS:
            if slot == "battle-animated" and form in STATIC_ANIMATED_ALIASES:
                continue
            info = outputs[(form, slot)]
            info["file"] = FILE_LAYOUT[slot][2].format(stem=_stem)
            target_path = FILES_DIR / info["file"]
            if not target_path.exists():
                print(f"ERROR: missing file: {info['file']}", file=sys.stderr)
                return 1
            if sha256_bytes(target_path.read_bytes()) != info["sha256"]:
                print(f"ERROR: file hash differs: {info['file']}", file=sys.stderr)
                return 1
    # Xerneas' animated alias reuses the static front file.
    for form, _record, stem in forms:
        if form in STATIC_ANIMATED_ALIASES:
            front = outputs[(form, "battle")]
            outputs[(form, "battle-animated")] = {
                "file": FILE_LAYOUT["battle"][2].format(stem=stem),
                "source": FILE_LAYOUT["battle"][1].format(stem=stem),
                "format": "png",
                "sourceSha256": front["sourceSha256"],
                "sha256": front["sha256"],
                "normalized": False,
            }

    entries = build_entries(forms, outputs)
    if not args.verify_only:
        entries_by_id = {entry["id"]: entry for entry in entries}
        mapping = build_mapping(forms, outputs, entries_by_id)
        MAPPING_PATH.write_text(
            json.dumps(mapping, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
        update_manifest(entries, {form for form, _record, _stem in forms})
        unique_files = len({info["file"] for info in outputs.values()})
        print(f"wrote {unique_files} files, {len(entries)} entries, {len(forms)} forms")
    else:
        if not MAPPING_PATH.exists():
            print("ERROR: mapping file is missing", file=sys.stderr)
            return 1
        mapping = json.loads(MAPPING_PATH.read_text(encoding="utf-8"))
    return 0 if verify(forms, outputs, mapping, entries) else 1


if __name__ == "__main__":
    raise SystemExit(main())
