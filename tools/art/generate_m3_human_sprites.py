#!/usr/bin/env python3
"""Deterministic generator for the M3 human sprite corpus (issue #160).

Draws the accepted original human sprite corpus from code only:

    content/assets/files/art/t0/human/<group>/<subject>.png      128x32
    content/assets/files/art/t0/human/trainer/<subject>.png       96x96
    tools/art/m3-human-sprite-mapping.json

The overworld sheet is one row of four 32 px direction frames in the same
order as the M1 ``sprite:npc-set`` rows (down, left, right, up).  The trainer
battle sprite is a single front-facing 96 px frame.  Every pixel comes from
Pillow primitives and seeded colour/shape choices; there are no downloaded,
sampled or generative-model image inputs and no third-party art.

The corpus covers the accepted scope:

    - 30 supporting-cast overworld sprites (#41)
    - 13 named battle-cast characters x (overworld + trainer) (#40)
    - 12 ordinary trainer classes x (overworld + trainer) (#40)
    - 4 core-cast overworld sprites besides the M1 ``sprite:player``, plus the
      trainer sprites for the rival Wren and the Concord field lead (#11)

The M1 ``sprite:player`` and ``sprite:npc-set`` assets remain the core player
and the shared generic/additional human sheet.

Run:

    python3 tools/art/generate_m3_human_sprites.py
    python3 tools/art/generate_m3_human_sprites.py --verify-only

The generator never edits the manifests.  The manifests, duplicate detection,
credits and coverage report are the content pipeline's job.
"""

from __future__ import annotations

import argparse
import colorsys
import csv
import hashlib
import json
import random
import sys
from pathlib import Path

from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
FILES_DIR = ROOT / "content" / "assets" / "files"
RESEARCH_DIR = ROOT / "research"
MAPPING_PATH = HERE / "m3-human-sprite-mapping.json"

OVERWORLD_WIDTH = 128
OVERWORLD_HEIGHT = 32
OVERWORLD_CELL = 32
OVERWORLD_COLUMNS = 4
TRAINER_WIDTH = 96
TRAINER_HEIGHT = 96

INK = (43, 32, 24, 255)
INK_SOFT = (74, 52, 36, 255)
SHADOW = (0, 0, 0, 72)
WHITE = (255, 250, 235, 255)

CORE_CAST = (
    ("archivist", "The Archivist", "Archive keeper and starter handoff host", False),
    ("director", "The Concord Director", "Concord director", False),
    ("wren", "Wren", "League hopeful and friendly rival", True),
    ("concord-field-lead", "The Concord field lead", "Concord field lead", True),
)

SKINS = (
    (246, 206, 170, 255),
    (232, 184, 143, 255),
    (205, 150, 110, 255),
    (166, 116, 82, 255),
    (124, 86, 61, 255),
)
HAIRS = (
    (50, 35, 28, 255),
    (86, 52, 32, 255),
    (140, 82, 38, 255),
    (196, 150, 76, 255),
    (226, 214, 196, 255),
    (150, 150, 158, 255),
    (120, 48, 44, 255),
)

# A handful of stable palettes keep the core cast recognisable.
CORE_HUES = {
    "archivist": 0.57,
    "director": 0.02,
    "wren": 0.12,
    "concord-field-lead": 0.33,
}


def sha(text: str) -> int:
    return int(hashlib.sha256(text.encode("utf-8")).hexdigest(), 16)


def rgba(value: tuple[int, int, int], alpha: int = 255) -> tuple[int, int, int, int]:
    return (value[0], value[1], value[2], alpha)


def hsv(hue: float, saturation: float, value: float) -> tuple[int, int, int, int]:
    red, green, blue = colorsys.hsv_to_rgb(hue % 1.0, saturation, value)
    return (round(red * 255), round(green * 255), round(blue * 255), 255)


def mix(a, b, t: float):
    return (
        round(a[0] * (1.0 - t) + b[0] * t),
        round(a[1] * (1.0 - t) + b[1] * t),
        round(a[2] * (1.0 - t) + b[2] * t),
        255,
    )


def shade(color, t: float = 0.35):
    return mix(color, INK, t)


def tint(color, t: float = 0.25):
    return mix(color, WHITE, t)


def palette_for(spec: dict) -> dict:
    seed_key = f"{spec['group']}:{spec['subjectId']}"
    seed = sha(seed_key)
    rng = random.Random(seed)
    if spec["subjectId"] in CORE_HUES:
        hue = CORE_HUES[spec["subjectId"]]
    else:
        hue = rng.random()
    primary = hsv(hue, rng.uniform(0.42, 0.68), rng.uniform(0.58, 0.78))
    accent = hsv(hue + rng.uniform(0.42, 0.58), rng.uniform(0.45, 0.72), rng.uniform(0.56, 0.78))
    trim = hsv(hue + rng.uniform(0.06, 0.16), rng.uniform(0.22, 0.42), rng.uniform(0.78, 0.94))
    skin = SKINS[rng.randrange(len(SKINS))]
    hair = HAIRS[rng.randrange(len(HAIRS))]
    return {
        "primary": primary,
        "primary_dark": shade(primary, 0.34),
        "primary_light": tint(primary, 0.28),
        "accent": accent,
        "accent_dark": shade(accent, 0.34),
        "trim": trim,
        "skin": skin,
        "skin_shadow": shade(skin, 0.22),
        "hair": hair,
        "hair_light": tint(hair, 0.22),
        "ink": INK,
        "ink_soft": INK_SOFT,
        "white": WHITE,
    }


def role_text(spec: dict) -> str:
    return " ".join(
        str(spec.get(key, ""))
        for key in ("role", "roleTitle", "kind", "group", "name")
    ).lower()


def trait_for(spec: dict) -> dict:
    """Pick a deterministic role-flavoured silhouette trait."""
    text = role_text(spec)
    rng = random.Random(sha(f"trait:{spec['group']}:{spec['subjectId']}"))
    if any(word in text for word in ("champion", "elite", "keeper of")):
        return {"hat": "crown", "face": "none", "item": "cape"}
    if any(word in text for word in ("forge", "engineer", "guild", "works")):
        return {"hat": "cap", "face": "goggles", "item": "tool"}
    if any(word in text for word in ("librarian", "epigrapher", "scholar", "reader", "archivist", "director")):
        return {"hat": "none", "face": "glasses", "item": "book"}
    if any(word in text for word in ("star", "astronomer", "observatory")):
        return {"hat": "hood", "face": "glasses", "item": "scope"}
    if any(word in text for word in ("fisher", "angler", "fishing", "harbor")):
        return {"hat": "brim", "face": "none", "item": "rod"}
    if any(word in text for word in ("priest", "keeper", "warden", "ranger", "garden")):
        return {"hat": "hood", "face": "none", "item": "lantern"}
    if any(word in text for word in ("bath", "festival", "festival-master", "mask")):
        return {"hat": "ribbon", "face": "none", "item": "token"}
    if any(word in text for word in ("pilot", "carrier", "courier", "duelist", "boxer", "pilgrim")):
        return {"hat": "headband", "face": "none", "item": "satchel"}
    options = [
        {"hat": "cap", "face": "none", "item": "satchel"},
        {"hat": "brim", "face": "none", "item": "satchel"},
        {"hat": "none", "face": "glasses", "item": "bag"},
        {"hat": "headband", "face": "none", "item": "tool"},
        {"hat": "hood", "face": "none", "item": "lantern"},
        {"hat": "ribbon", "face": "none", "item": "token"},
    ]
    return options[rng.randrange(len(options))]


def draw_block(draw: ImageDraw.ImageDraw, x0, y0, x1, y1, fill, outline=None, width=1):
    draw.rectangle((x0, y0, x1, y1), fill=fill)
    if outline is not None:
        draw.rectangle((x0, y0, x1, y1), outline=outline, width=width)


def draw_overworld_direction(image: Image.Image, col: int, direction: str, palette: dict, trait: dict):
    ox = col * OVERWORLD_CELL
    draw = ImageDraw.Draw(image)
    ink = palette["ink"]
    skin = palette["skin"]
    skin_shadow = palette["skin_shadow"]
    hair = palette["hair"]
    primary = palette["primary"]
    primary_dark = palette["primary_dark"]
    primary_light = palette["primary_light"]
    accent = palette["accent"]
    accent_dark = palette["accent_dark"]
    trim = palette["trim"]

    # Ground shadow.
    draw.ellipse((ox + 8, 26, ox + 24, 30), fill=SHADOW)

    if trait["item"] == "cape":
        draw.polygon(
            [(ox + 9, 12), (ox + 23, 12), (ox + 26, 25), (ox + 6, 25)],
            fill=palette["accent_dark"],
            outline=ink,
        )

    # Feet and legs.
    draw.rectangle((ox + 11, 25, ox + 15, 29), fill=ink)
    draw.rectangle((ox + 18, 25, ox + 22, 29), fill=ink)
    draw.rectangle((ox + 11, 20, ox + 15, 26), fill=primary_dark)
    draw.rectangle((ox + 18, 20, ox + 22, 26), fill=primary_dark)

    # Torso.
    draw_block(draw, ox + 10, 12, ox + 22, 21, primary, ink)
    draw.rectangle((ox + 11, 13, ox + 14, 20), fill=primary_light)
    draw.rectangle((ox + 10, 21, ox + 22, 22), fill=accent_dark)
    if trait["item"] == "bag":
        draw.rectangle((ox + 20, 15, ox + 24, 20), fill=accent, outline=ink)
    elif trait["item"] == "satchel":
        draw.line((ox + 10, 13, ox + 19, 20), fill=accent_dark, width=2)
        draw.rectangle((ox + 19, 18, ox + 24, 22), fill=accent, outline=ink)
    elif trait["item"] == "apron":
        draw.rectangle((ox + 12, 14, ox + 20, 22), fill=trim, outline=ink)
    elif trait["item"] == "cape":
        draw.rectangle((ox + 11, 13, ox + 21, 15), fill=accent, outline=ink)

    # Arms.
    draw_block(draw, ox + 7, 13, ox + 9, 19, primary, ink)
    draw_block(draw, ox + 23, 13, ox + 25, 19, primary, ink)
    draw.rectangle((ox + 7, 19, ox + 9, 21), fill=skin)
    draw.rectangle((ox + 23, 19, ox + 25, 21), fill=skin)

    if trait["item"] == "tool":
        draw.line((ox + 26, 10, ox + 26, 22), fill=ink, width=2)
        draw.rectangle((ox + 24, 9, ox + 28, 11), fill=trim, outline=ink)
    elif trait["item"] == "rod":
        draw.line((ox + 5, 26, ox + 6, 5), fill=ink, width=1)
        draw.line((ox + 6, 5, ox + 9, 8), fill=ink, width=1)
    elif trait["item"] == "book":
        draw.rectangle((ox + 24, 16, ox + 28, 21), fill=trim, outline=ink)
    elif trait["item"] == "lantern":
        draw.rectangle((ox + 24, 17, ox + 27, 21), fill=(255, 214, 92, 255), outline=ink)
        draw.rectangle((ox + 25, 21, ox + 26, 23), fill=ink)
    elif trait["item"] == "scope":
        draw.ellipse((ox + 24, 15, ox + 28, 19), fill=trim, outline=ink)
    elif trait["item"] == "token":
        draw.ellipse((ox + 23, 16, ox + 27, 20), fill=trim, outline=ink)

    # Head.
    if direction == "up":
        draw_block(draw, ox + 10, 3, ox + 22, 13, hair, ink)
        draw.rectangle((ox + 12, 5, ox + 15, 9), fill=palette["hair_light"])
    else:
        draw_block(draw, ox + 10, 4, ox + 22, 13, skin, ink)
        draw.rectangle((ox + 11, 11, ox + 16, 13), fill=skin_shadow)
        # Hair fringe and sideburns.
        draw.polygon(
            [(ox + 10, 4), (ox + 22, 4), (ox + 22, 8), (ox + 20, 6), (ox + 12, 6), (ox + 10, 8)],
            fill=palette["hair"],
            outline=ink,
        )
        if direction == "down":
            draw.rectangle((ox + 13, 8, ox + 14, 10), fill=ink)
            draw.rectangle((ox + 18, 8, ox + 19, 10), fill=ink)
            draw.rectangle((ox + 15, 11, ox + 17, 11), fill=skin_shadow)
        elif direction == "left":
            draw.rectangle((ox + 11, 8, ox + 12, 10), fill=ink)
            draw.rectangle((ox + 10, 9, ox + 11, 10), fill=skin_shadow)
        elif direction == "right":
            draw.rectangle((ox + 20, 8, ox + 21, 10), fill=ink)
            draw.rectangle((ox + 21, 9, ox + 22, 10), fill=skin_shadow)

        # Directional hair silhouette.
        if direction == "left":
            draw.rectangle((ox + 19, 5, ox + 22, 12), fill=palette["hair"])
        elif direction == "right":
            draw.rectangle((ox + 10, 5, ox + 13, 12), fill=palette["hair"])

    # Face accessories.
    if trait["face"] == "glasses":
        draw.rectangle((ox + 12, 7, ox + 15, 9), outline=ink)
        draw.rectangle((ox + 17, 7, ox + 20, 9), outline=ink)
    elif trait["face"] == "goggles":
        draw.rectangle((ox + 11, 6, ox + 15, 9), fill=trim, outline=ink)
        draw.rectangle((ox + 17, 6, ox + 21, 9), fill=trim, outline=ink)
        draw.line((ox + 15, 7, ox + 17, 7), fill=ink, width=1)

    # Hats and headbands.
    hat = trait["hat"]
    if hat == "cap":
        draw.rectangle((ox + 10, 2, ox + 22, 5), fill=accent, outline=ink)
        draw.rectangle((ox + 10, 5, ox + 24, 6), fill=accent, outline=ink)
        draw.rectangle((ox + 15, 1, ox + 17, 2), fill=trim)
    elif hat == "brim":
        draw.rectangle((ox + 9, 3, ox + 23, 5), fill=trim, outline=ink)
        draw.rectangle((ox + 11, 1, ox + 21, 4), fill=accent, outline=ink)
    elif hat == "hood":
        if direction == "up":
            draw.polygon(
                [(ox + 9, 13), (ox + 9, 4), (ox + 12, 1), (ox + 20, 1), (ox + 23, 4), (ox + 23, 13)],
                fill=palette["primary_dark"],
                outline=ink,
            )
            draw.rectangle((ox + 12, 4, ox + 20, 10), fill=palette["primary"])
        else:
            # Frame the face; the hood sits behind and beside the head.
            draw.rectangle((ox + 9, 1, ox + 23, 4), fill=palette["primary_dark"], outline=ink)
            draw.rectangle((ox + 9, 4, ox + 10, 13), fill=palette["primary_dark"], outline=ink)
            draw.rectangle((ox + 22, 4, ox + 23, 13), fill=palette["primary_dark"], outline=ink)
    elif hat == "headband":
        draw.rectangle((ox + 10, 5, ox + 22, 6), fill=accent, outline=ink)
        draw.line((ox + 22, 6, ox + 25, 9), fill=accent, width=1)
    elif hat == "ribbon":
        draw.rectangle((ox + 10, 4, ox + 22, 6), fill=trim, outline=ink)
        draw.polygon([(ox + 21, 4), (ox + 25, 2), (ox + 25, 6)], fill=trim, outline=ink)
    elif hat == "crown":
        draw.rectangle((ox + 11, 1, ox + 21, 5), fill=(232, 184, 75, 255), outline=ink)
        for x in (12, 15, 18, 20):
            draw.rectangle((ox + x, 0, ox + x + 1, 2), fill=(248, 216, 122, 255))
        draw.rectangle((ox + 11, 4, ox + 21, 5), fill=accent, outline=ink)


def draw_overworld(palette: dict, trait: dict) -> Image.Image:
    image = Image.new("RGBA", (OVERWORLD_WIDTH, OVERWORLD_HEIGHT), (0, 0, 0, 0))
    for col, direction in enumerate(("down", "left", "right", "up")):
        draw_overworld_direction(image, col, direction, palette, trait)
    return image


def draw_trainer(palette: dict, trait: dict) -> Image.Image:
    image = Image.new("RGBA", (TRAINER_WIDTH, TRAINER_HEIGHT), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    ink = palette["ink"]
    skin = palette["skin"]
    skin_shadow = palette["skin_shadow"]
    primary = palette["primary"]
    primary_dark = palette["primary_dark"]
    primary_light = palette["primary_light"]
    accent = palette["accent"]
    accent_dark = palette["accent_dark"]
    trim = palette["trim"]

    draw.ellipse((22, 82, 74, 92), fill=SHADOW)

    if trait["item"] == "cape":
        draw.polygon(
            [(26, 38), (70, 38), (82, 84), (14, 84)],
            fill=palette["accent_dark"],
            outline=ink,
        )

    # Legs and boots.
    draw_block(draw, 34, 62, 45, 85, primary_dark, ink, 2)
    draw_block(draw, 51, 62, 62, 85, primary_dark, ink, 2)
    draw_block(draw, 30, 82, 45, 91, ink, ink, 2)
    draw_block(draw, 51, 82, 66, 91, ink, ink, 2)
    draw.rectangle((33, 84, 42, 87), fill=primary_light)
    draw.rectangle((54, 84, 63, 87), fill=primary_light)

    # Torso.
    draw_block(draw, 30, 34, 66, 66, primary, ink, 3)
    draw.rectangle((33, 37, 43, 60), fill=primary_light)
    draw.rectangle((30, 63, 66, 68), fill=accent_dark, outline=ink, width=2)
    draw.rectangle((44, 38, 52, 62), fill=trim, outline=ink, width=1)

    if trait["item"] == "apron":
        draw.rectangle((34, 42, 62, 66), fill=trim, outline=ink, width=2)
    elif trait["item"] == "bag":
        draw.rectangle((62, 44, 76, 64), fill=accent, outline=ink, width=2)
        draw.line((34, 38, 62, 58), fill=accent_dark, width=3)
    elif trait["item"] == "satchel":
        draw.line((32, 40, 58, 62), fill=accent_dark, width=3)
        draw_block(draw, 58, 55, 74, 68, accent, ink, 2)
    elif trait["item"] == "cape":
        draw.rectangle((32, 38, 64, 44), fill=accent, outline=ink, width=2)

    # Arms.
    draw_block(draw, 18, 38, 30, 58, primary, ink, 2)
    draw_block(draw, 66, 38, 78, 58, primary, ink, 2)
    draw_block(draw, 17, 57, 29, 63, skin, ink, 2)
    draw_block(draw, 67, 57, 79, 63, skin, ink, 2)

    if trait["item"] == "tool":
        draw.line((82, 28, 82, 62), fill=ink, width=3)
        draw.rectangle((76, 22, 88, 30), fill=trim, outline=ink, width=2)
    elif trait["item"] == "rod":
        draw.arc((66, 8, 102, 34), 200, 340, fill=ink, width=2)
        draw.line((80, 56, 92, 4), fill=ink, width=2)
    elif trait["item"] == "book":
        draw_block(draw, 68, 46, 86, 60, trim, ink, 2)
        draw.line((77, 47, 77, 59), fill=ink, width=1)
    elif trait["item"] == "lantern":
        draw.rectangle((76, 44, 88, 60), fill=(255, 214, 92, 255), outline=ink, width=2)
        draw.rectangle((80, 60, 84, 66), fill=ink)
    elif trait["item"] == "scope":
        draw.ellipse((70, 38, 88, 56), fill=trim, outline=ink, width=2)
        draw.line((79, 47, 90, 58), fill=ink, width=2)
    elif trait["item"] == "token":
        draw.ellipse((70, 44, 86, 60), fill=trim, outline=ink, width=2)
        draw.line((78, 46, 78, 58), fill=ink, width=1)

    # Head and neck.
    draw_block(draw, 40, 24, 56, 38, skin_shadow, ink, 2)
    draw_block(draw, 32, 10, 64, 38, skin, ink, 3)
    draw.rectangle((35, 33, 48, 38), fill=skin_shadow)
    draw.polygon(
        [(32, 10), (64, 10), (64, 20), (58, 16), (38, 16), (32, 20)],
        fill=palette["hair"],
        outline=ink,
    )
    # Face.
    draw.rectangle((40, 22, 45, 27), fill=ink)
    draw.rectangle((51, 22, 56, 27), fill=ink)
    draw.rectangle((45, 22, 51, 24), fill=skin_shadow)
    draw.rectangle((44, 29, 52, 31), fill=skin_shadow)
    draw.rectangle((47, 28, 49, 29), fill=ink)

    if trait["face"] == "glasses":
        draw.rectangle((36, 20, 46, 28), outline=ink, width=2)
        draw.rectangle((50, 20, 60, 28), outline=ink, width=2)
        draw.line((46, 23, 50, 23), fill=ink, width=2)
    elif trait["face"] == "goggles":
        draw.rectangle((35, 18, 46, 28), fill=trim, outline=ink, width=2)
        draw.rectangle((50, 18, 61, 28), fill=trim, outline=ink, width=2)
        draw.line((46, 22, 50, 22), fill=ink, width=3)

    hat = trait["hat"]
    if hat == "cap":
        draw.rectangle((32, 6, 64, 14), fill=accent, outline=ink, width=2)
        draw.rectangle((30, 14, 68, 18), fill=accent, outline=ink, width=2)
    elif hat == "brim":
        draw.rectangle((26, 10, 70, 16), fill=trim, outline=ink, width=2)
        draw.rectangle((32, 2, 64, 10), fill=accent, outline=ink, width=2)
    elif hat == "hood":
        draw.rectangle((28, 2, 68, 12), fill=palette["primary_dark"], outline=ink, width=2)
        draw.rectangle((24, 12, 32, 42), fill=palette["primary_dark"], outline=ink, width=2)
        draw.rectangle((64, 12, 72, 42), fill=palette["primary_dark"], outline=ink, width=2)
    elif hat == "headband":
        draw.rectangle((32, 12, 64, 16), fill=accent, outline=ink, width=2)
        draw.line((64, 16, 76, 26), fill=accent, width=3)
    elif hat == "ribbon":
        draw.rectangle((32, 10, 64, 16), fill=trim, outline=ink, width=2)
        draw.polygon([(62, 10), (74, 4), (74, 18)], fill=trim, outline=ink)
    elif hat == "crown":
        draw.rectangle((30, 2, 66, 14), fill=(232, 184, 75, 255), outline=ink, width=2)
        for x in (32, 40, 48, 56, 62):
            draw.rectangle((x, 0, x + 2, 4), fill=(248, 216, 122, 255))
        draw.rectangle((30, 12, 66, 16), fill=accent, outline=ink, width=2)

    return image


def overworld_file(spec: dict) -> str:
    return f"art/t0/human/{spec['group']}/{spec['subjectId']}.png"


def trainer_file(spec: dict) -> str:
    return f"art/t0/human/trainer/{spec['subjectId']}.png"


def read_csv(name: str) -> list[dict[str, str]]:
    with (RESEARCH_DIR / name).open(encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def build_specs() -> list[dict]:
    specs: list[dict] = []

    for row in read_csv("18-supporting-cast.csv"):
        specs.append(
            {
                "id": f"sprite:human-supporting-{row['cast_id']}",
                "group": "supporting",
                "subjectId": row["cast_id"],
                "kind": "overworld",
                "name": row["name"],
                "role": row["role_title"],
                "roleTitle": row["role_title"],
                "home": row["home_site"],
            }
        )

    for row in read_csv("17-cast.csv"):
        if row["side"] in ("rival", "field_lead"):
            continue
        specs.append(
            {
                "id": f"sprite:human-battle-cast-{row['cast_id']}",
                "group": "battle-cast",
                "subjectId": row["cast_id"],
                "kind": "overworld",
                "name": row["name"],
                "role": row["role_title"],
                "roleTitle": row["role_title"],
                "home": row["venue"],
            }
        )
        specs.append(
            {
                "id": f"sprite:trainer-battle-cast-{row['cast_id']}",
                "group": "battle-cast",
                "subjectId": row["cast_id"],
                "kind": "trainer",
                "name": row["name"],
                "role": row["role_title"],
                "roleTitle": row["role_title"],
                "home": row["venue"],
            }
        )

    for row in read_csv("17-trainer-classes.csv"):
        for kind in ("overworld", "trainer"):
            specs.append(
                {
                    "id": f"sprite:{'human' if kind == 'overworld' else 'trainer'}-class-{row['class_id']}",
                    "group": "class",
                    "subjectId": row["class_id"],
                    "kind": kind,
                    "name": row["class_name"],
                    "role": row["role"],
                    "roleTitle": row["class_name"],
                    "home": "",
                }
            )

    for cast_id, name, role, has_trainer in CORE_CAST:
        specs.append(
            {
                "id": f"sprite:human-core-{cast_id}",
                "group": "core",
                "subjectId": cast_id,
                "kind": "overworld",
                "name": name,
                "role": role,
                "roleTitle": role,
                "home": "",
            }
        )
        if has_trainer:
            specs.append(
                {
                    "id": f"sprite:trainer-core-{cast_id}",
                    "group": "core",
                    "subjectId": cast_id,
                    "kind": "trainer",
                    "name": name,
                    "role": role,
                    "roleTitle": role,
                    "home": "",
                }
            )
    return specs


def render(spec: dict) -> tuple[Image.Image, dict]:
    palette = palette_for(spec)
    trait = trait_for(spec)
    if spec["kind"] == "overworld":
        image = draw_overworld(palette, trait)
        entry = {
            "id": spec["id"],
            "group": spec["group"],
            "subjectId": spec["subjectId"],
            "name": spec["name"],
            "role": spec["role"],
            "kind": spec["kind"],
            "file": overworld_file(spec),
            "format": "png",
            "width": OVERWORLD_WIDTH,
            "height": OVERWORLD_HEIGHT,
            "spriteSheet": {
                "frameWidth": OVERWORLD_CELL,
                "frameHeight": OVERWORLD_CELL,
                "columns": OVERWORLD_COLUMNS,
                "rows": 1,
            },
        }
    else:
        image = draw_trainer(palette, trait)
        entry = {
            "id": spec["id"],
            "group": spec["group"],
            "subjectId": spec["subjectId"],
            "name": spec["name"],
            "role": spec["role"],
            "kind": spec["kind"],
            "file": trainer_file(spec),
            "format": "png",
            "width": TRAINER_WIDTH,
            "height": TRAINER_HEIGHT,
        }
    return image, entry


def mapping_document(entries: list[dict]) -> dict:
    ordered = sorted(entries, key=lambda entry: entry["id"])
    return {"entries": ordered}


def build_all() -> tuple[dict[str, Image.Image], dict]:
    images: dict[str, Image.Image] = {}
    entries: list[dict] = []
    for spec in build_specs():
        image, entry = render(spec)
        images[entry["file"]] = image
        entries.append(entry)
    return images, mapping_document(entries)


def write_outputs(images: dict[str, Image.Image], mapping: dict) -> None:
    for relative, image in sorted(images.items()):
        target = FILES_DIR / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        image.save(target, format="PNG", optimize=True)
    MAPPING_PATH.write_text(
        json.dumps(mapping, indent=2, sort_keys=False) + "\n", encoding="utf-8"
    )


def verify_outputs(images: dict[str, Image.Image], mapping: dict) -> bool:
    errors: list[str] = []
    for relative, image in sorted(images.items()):
        target = FILES_DIR / relative
        if not target.exists():
            errors.append(f"missing file: {relative}")
            continue
        if target.read_bytes() != _png_bytes(image):
            errors.append(f"file differs: {relative}")
    if not MAPPING_PATH.exists():
        errors.append("mapping file is missing")
    elif json.loads(MAPPING_PATH.read_text(encoding="utf-8")) != mapping:
        errors.append("mapping file does not match the asset plan")
    for error in errors:
        print(f"ERROR: {error}", file=sys.stderr)
    return not errors


def _png_bytes(image: Image.Image) -> bytes:
    from io import BytesIO

    buffer = BytesIO()
    image.save(buffer, format="PNG", optimize=True)
    return buffer.getvalue()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--verify-only", action="store_true")
    args = parser.parse_args()
    images, mapping = build_all()
    if args.verify_only:
        return 0 if verify_outputs(images, mapping) else 1
    write_outputs(images, mapping)
    print(f"wrote {len(images)} human sprites and {MAPPING_PATH.name}")
    return 0 if verify_outputs(images, mapping) else 1


if __name__ == "__main__":
    raise SystemExit(main())
