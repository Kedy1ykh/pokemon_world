#!/usr/bin/env python3
"""Deterministic generator for the M3 zone environment art (issue #159).

Draws the 13 zone environment sets (Glimmerwood, Mirewood Basin and the 11
wave-2 zones) from code only.  Each set mirrors the M1 Hearthplain sheet
layout so the overworld's authored frame vocabulary works unchanged:

    env:<zone>-tileset.png    256x256, 8x8 cells of 32 px (opaque terrain)
    env:<zone>-props.png      256x128, 8x4 cells of 32 px (transparent props)
    env:<zone>-buildings.png  512x256, 2x2 cells of 256x128 (transparent)

Every pixel comes from Pillow vector primitives, seeded randomness and the
shared Silkscreen label font.  There are no downloaded, sampled or
generative-model image inputs and no third-party art.  Outputs:

    content/assets/files/art/t0/env/<zone>-{tileset,props,buildings}.png
    tools/art/m3-zone-art-mapping.json

Run:

    python3 tools/art/generate_m3_zone_env_art.py
    python3 tools/art/generate_m3_zone_env_art.py --verify-only

The generator never edits the manifests.  The manifests, duplicate detection,
credits and coverage report are the content pipeline's job.
"""

from __future__ import annotations

import argparse
import json
import random
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
FILES_DIR = ROOT / "content" / "assets" / "files"
MAPPING_PATH = HERE / "m3-zone-art-mapping.json"
FONT_PATH = FILES_DIR / "fonts" / "silkscreen" / "silkscreen-regular.ttf"

INK = (42, 33, 25, 255)
TRANSPARENT = (0, 0, 0, 0)
WHITE = (255, 253, 242, 255)


def rgb(value: str, alpha: int = 255) -> tuple[int, int, int, int]:
    value = value.lstrip("#")
    return (
        int(value[0:2], 16),
        int(value[2:4], 16),
        int(value[4:6], 16),
        alpha,
    )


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


def theme(zone_id: str, name: str, motif: str, **colors) -> dict:
    palette = {key: rgb(value) for key, value in colors.items()}
    palette["ink"] = INK
    palette["white"] = WHITE
    return {"id": zone_id, "name": name, "motif": motif, "colors": palette}


# ---------------------------------------------------------------------------
# The 13 accepted M3 zone palettes (issue #28 layout, #7/#14 biome reference)
# ---------------------------------------------------------------------------

THEMES = {
    "canopy": theme(
        "canopy",
        "Canopy Reach",
        "jungle",
        ground="#4f8a3f",
        ground_hi="#6fae52",
        ground_lo="#37662e",
        ground_dot="#b9d86a",
        dirt="#7a5a36",
        dirt_hi="#9a7448",
        dirt_lo="#573f26",
        path="#b08a56",
        path_hi="#cca66c",
        path_lo="#88673c",
        sand="#c0a870",
        stone="#7f8a70",
        stone_hi="#a8b090",
        stone_lo="#5a6450",
        stone_dk="#3c4636",
        water="#2f8a8a",
        water_hi="#5cb8b0",
        water_lo="#1f6060",
        leaf="#2f7a3f",
        leaf_hi="#55a850",
        leaf_lo="#1f522b",
        trunk="#5a3e28",
        trunk_hi="#7d5a3a",
        timber="#9a6a3e",
        timber_hi="#bd8c58",
        timber_lo="#6e4a2c",
        roof="#8a5a2e",
        roof_hi="#b07a44",
        roof_lo="#603c1e",
        wall="#d8c69a",
        wall_lo="#ab9a72",
        accent="#e06a9a",
        accent_hi="#ff9ac0",
        flower_a="#f4e8b0",
        flower_b="#f0c04a",
        flower_c="#e06a9a",
        glass="#7fb0c0",
        glass_hi="#b4dce4",
    ),
    "cinder-caldera": theme(
        "cinder-caldera",
        "Cinder Caldera",
        "lava",
        ground="#3d3336",
        ground_hi="#584a4a",
        ground_lo="#282022",
        ground_dot="#8a5a44",
        dirt="#4a3a34",
        dirt_hi="#675048",
        dirt_lo="#322622",
        path="#6a5a52",
        path_hi="#88746a",
        path_lo="#4a3e38",
        sand="#7a6458",
        stone="#5e5558",
        stone_hi="#827676",
        stone_lo="#403a3c",
        stone_dk="#2a2526",
        water="#2f7a7a",
        water_hi="#55a8a0",
        water_lo="#1e5050",
        leaf="#5a4a3a",
        leaf_hi="#7a6450",
        leaf_lo="#3a2e24",
        trunk="#3e2c22",
        trunk_hi="#5c4232",
        timber="#5a4030",
        timber_hi="#7a5a44",
        timber_lo="#3a281e",
        roof="#7a2e22",
        roof_hi="#a8422c",
        roof_lo="#521a14",
        wall="#8a7466",
        wall_lo="#625046",
        accent="#f08a2a",
        accent_hi="#ffc24a",
        flower_a="#e8d0a0",
        flower_b="#ffb040",
        flower_c="#e85a2a",
        glass="#e89a5a",
        glass_hi="#ffd08a",
    ),
    "cinderworks": theme(
        "cinderworks",
        "Cinderworks",
        "industrial",
        ground="#4a4a46",
        ground_hi="#64635c",
        ground_lo="#333330",
        ground_dot="#8a877c",
        dirt="#5a4a3a",
        dirt_hi="#78624a",
        dirt_lo="#3e3126",
        path="#6e6a62",
        path_hi="#8c877c",
        path_lo="#4e4b44",
        sand="#7a6e58",
        stone="#777a7a",
        stone_hi="#9fa2a0",
        stone_lo="#545757",
        stone_dk="#383a3a",
        water="#3a5a66",
        water_hi="#5c828c",
        water_lo="#253d46",
        leaf="#4a5a3a",
        leaf_hi="#6a7a50",
        leaf_lo="#303c26",
        trunk="#4a3324",
        trunk_hi="#6a4a33",
        timber="#7a5638",
        timber_hi="#9c7250",
        timber_lo="#533822",
        roof="#6a3f2e",
        roof_hi="#8f5a3c",
        roof_lo="#47281c",
        wall="#9a8a72",
        wall_lo="#726450",
        accent="#d0803a",
        accent_hi="#f0a85a",
        flower_a="#c8c0a0",
        flower_b="#d0a050",
        flower_c="#c07a50",
        glass="#7a9aa0",
        glass_hi="#acccd0",
    ),
    "deepreach": theme(
        "deepreach",
        "Deepreach",
        "crystal",
        ground="#3c3a50",
        ground_hi="#55526e",
        ground_lo="#28263a",
        ground_dot="#7a76a0",
        dirt="#4a4458",
        dirt_hi="#666080",
        dirt_lo="#322e40",
        path="#5a5670",
        path_hi="#76728c",
        path_lo="#403c52",
        sand="#5a5668",
        stone="#5e5c72",
        stone_hi="#807e98",
        stone_lo="#403e52",
        stone_dk="#2a2838",
        water="#2f5a7a",
        water_hi="#4f86a8",
        water_lo="#1e3c54",
        leaf="#3a5a5a",
        leaf_hi="#567a7a",
        leaf_lo="#253c3c",
        trunk="#403050",
        trunk_hi="#5c4870",
        timber="#5a4a3e",
        timber_hi="#7a6654",
        timber_lo="#3c3028",
        roof="#3a4a6a",
        roof_hi="#566a94",
        roof_lo="#263248",
        wall="#8a86a0",
        wall_lo="#605c76",
        accent="#6fe0ff",
        accent_hi="#c8f6ff",
        flower_a="#c8d8ff",
        flower_b="#a0f0ff",
        flower_c="#d0a0ff",
        glass="#8fb8e0",
        glass_hi="#cfe6ff",
    ),
    "frostveil": theme(
        "frostveil",
        "Frostveil Highlands",
        "snow",
        ground="#dfe9ee",
        ground_hi="#f4fbff",
        ground_lo="#b6ccd8",
        ground_dot="#8fb2c8",
        dirt="#8a8f98",
        dirt_hi="#a5aab2",
        dirt_lo="#6a6f78",
        path="#bcc6cc",
        path_hi="#d8e0e4",
        path_lo="#96a2aa",
        sand="#d0d8dc",
        stone="#8a94a0",
        stone_hi="#b4c0ca",
        stone_lo="#646e7a",
        stone_dk="#464e58",
        water="#4a7fa5",
        water_hi="#76abd0",
        water_lo="#2f5a7a",
        leaf="#3f6352",
        leaf_hi="#5a846a",
        leaf_lo="#2b4739",
        trunk="#5a4a3c",
        trunk_hi="#7a6652",
        timber="#8a6a4a",
        timber_hi="#ad8a64",
        timber_lo="#604832",
        roof="#4b5f7a",
        roof_hi="#6f88a8",
        roof_lo="#324158",
        wall="#c9d2d6",
        wall_lo="#9fabb2",
        accent="#9fe0f0",
        accent_hi="#d6f6ff",
        flower_a="#ffffff",
        flower_b="#d8e8f0",
        flower_c="#9fd0e8",
        glass="#8fb8d8",
        glass_hi="#cfe8f8",
    ),
    "glimmerwood": theme(
        "glimmerwood",
        "Glimmerwood",
        "moss",
        ground="#3f7d4a",
        ground_hi="#5c9f5c",
        ground_lo="#2e5f3a",
        ground_dot="#8fd6a0",
        dirt="#6d5438",
        dirt_hi="#8a6c48",
        dirt_lo="#4e3b28",
        path="#b58a5a",
        path_hi="#d0a674",
        path_lo="#8c6840",
        sand="#c8b07a",
        stone="#7f8a7a",
        stone_hi="#a9b39e",
        stone_lo="#5a6558",
        stone_dk="#3e4a40",
        water="#3c7f99",
        water_hi="#68b4c4",
        water_lo="#295a70",
        leaf="#367240",
        leaf_hi="#5fa75a",
        leaf_lo="#245232",
        trunk="#5c3f2a",
        trunk_hi="#7d5a3c",
        timber="#8a5a38",
        timber_hi="#b07a4e",
        timber_lo="#5e3a22",
        roof="#2f6b57",
        roof_hi="#478a70",
        roof_lo="#1e4638",
        wall="#d5c6a0",
        wall_lo="#a89470",
        accent="#8fe0b8",
        accent_hi="#c8f5df",
        flower_a="#f2ecc6",
        flower_b="#f3c95a",
        flower_c="#7fe0c0",
        glass="#7fb2d6",
        glass_hi="#b8daf0",
    ),
    "harborline": theme(
        "harborline",
        "Harborline",
        "harbor",
        ground="#6b9a5f",
        ground_hi="#85b574",
        ground_lo="#4d7848",
        ground_dot="#c6e0b0",
        dirt="#8a7350",
        dirt_hi="#a89068",
        dirt_lo="#665338",
        path="#b9b09a",
        path_hi="#d5cdb8",
        path_lo="#8f8772",
        sand="#d8c890",
        stone="#8a8f96",
        stone_hi="#b4b9c0",
        stone_lo="#626870",
        stone_dk="#454b53",
        water="#2f6fa3",
        water_hi="#5a9fc8",
        water_lo="#1f4d76",
        leaf="#407a4a",
        leaf_hi="#65a060",
        leaf_lo="#2b5636",
        trunk="#5e432c",
        trunk_hi="#80603f",
        timber="#a5673f",
        timber_hi="#c98a52",
        timber_lo="#7a4a2a",
        roof="#2f5f7f",
        roof_hi="#4a84a8",
        roof_lo="#1f4058",
        wall="#e0d6bc",
        wall_lo="#b6aa8c",
        accent="#e0b24a",
        accent_hi="#f6d88a",
        flower_a="#f4e8c2",
        flower_b="#e8c457",
        flower_c="#e07a6a",
        glass="#7fb6da",
        glass_hi="#bfe0f2",
    ),
    "mirewood": theme(
        "mirewood",
        "Mirewood Basin",
        "bog",
        ground="#5c6b3f",
        ground_hi="#788a52",
        ground_lo="#424f2e",
        ground_dot="#a9b97a",
        dirt="#6b5a3c",
        dirt_hi="#8a7650",
        dirt_lo="#4b3e2a",
        path="#8f7a52",
        path_hi="#ab9466",
        path_lo="#6b5a3c",
        sand="#a89b6d",
        stone="#7a7d6a",
        stone_hi="#a0a28c",
        stone_lo="#565a4c",
        stone_dk="#3c4036",
        water="#3a6670",
        water_hi="#5c9499",
        water_lo="#264750",
        leaf="#3f6a3f",
        leaf_hi="#5f8c50",
        leaf_lo="#2b4b2d",
        trunk="#4f3a28",
        trunk_hi="#6f543a",
        timber="#6f5034",
        timber_hi="#94704a",
        timber_lo="#4a3320",
        roof="#5b6340",
        roof_hi="#7a8455",
        roof_lo="#3e4429",
        wall="#b9ae8c",
        wall_lo="#8e8468",
        accent="#d0a05a",
        accent_hi="#ecc88a",
        flower_a="#e8e0b8",
        flower_b="#d6b45a",
        flower_c="#c08a54",
        glass="#6f9a8c",
        glass_hi="#a3c4b8",
    ),
    "skyreach": theme(
        "skyreach",
        "Skyreach Spires",
        "sky",
        ground="#9ab8c8",
        ground_hi="#b8d4e0",
        ground_lo="#7898ac",
        ground_dot="#e0f0f8",
        dirt="#9a9484",
        dirt_hi="#b8b2a0",
        dirt_lo="#787262",
        path="#c8ccd0",
        path_hi="#e2e6e8",
        path_lo="#a0a6aa",
        sand="#cfd4d6",
        stone="#8a98a8",
        stone_hi="#aebccc",
        stone_lo="#667482",
        stone_dk="#485460",
        water="#4a86b8",
        water_hi="#74aad8",
        water_lo="#30608a",
        leaf="#4a7a6a",
        leaf_hi="#6aa08a",
        leaf_lo="#305a4c",
        trunk="#5a5048",
        trunk_hi="#7c7064",
        timber="#7a6a58",
        timber_hi="#9c8a74",
        timber_lo="#564a3c",
        roof="#5a6f9a",
        roof_hi="#7c92c0",
        roof_lo="#3c4c6e",
        wall="#d4dce4",
        wall_lo="#a6b2be",
        accent="#e0c060",
        accent_hi="#fff0a0",
        flower_a="#ffffff",
        flower_b="#f0e8a0",
        flower_c="#a8c8f0",
        glass="#9cc2e0",
        glass_hi="#d4ecff",
    ),
    "spireward": theme(
        "spireward",
        "Spireward Range",
        "mountain",
        ground="#6b7a62",
        ground_hi="#889a7c",
        ground_lo="#4e5b48",
        ground_dot="#b0c09a",
        dirt="#7a6a50",
        dirt_hi="#98866a",
        dirt_lo="#584c38",
        path="#a8a08a",
        path_hi="#c4bca6",
        path_lo="#827c6a",
        sand="#b8b096",
        stone="#7a8088",
        stone_hi="#a0a8b0",
        stone_lo="#565c64",
        stone_dk="#3c4248",
        water="#3f6f96",
        water_hi="#6698ba",
        water_lo="#2a4d6c",
        leaf="#3f5a4a",
        leaf_hi="#5a7a64",
        leaf_lo="#2b3f34",
        trunk="#564536",
        trunk_hi="#76604c",
        timber="#7c6040",
        timber_hi="#9e7e58",
        timber_lo="#584428",
        roof="#4a5a6e",
        roof_hi="#6a7f98",
        roof_lo="#313d4c",
        wall="#c2c4bc",
        wall_lo="#959a90",
        accent="#e8c05a",
        accent_hi="#ffe08a",
        flower_a="#eef0e0",
        flower_b="#e8d06a",
        flower_c="#9ab8d8",
        glass="#86a9c6",
        glass_hi="#bcd6ea",
    ),
    "sunscar": theme(
        "sunscar",
        "Sunscar Badlands",
        "desert",
        ground="#c9a25a",
        ground_hi="#dcb974",
        ground_lo="#a8823f",
        ground_dot="#f0d89a",
        dirt="#b0803f",
        dirt_hi="#c99a55",
        dirt_lo="#8a602a",
        path="#d9b877",
        path_hi="#eccf92",
        path_lo="#b09050",
        sand="#e0c27a",
        stone="#b98a55",
        stone_hi="#d9ad78",
        stone_lo="#8f6638",
        stone_dk="#6a4a28",
        water="#3f8f8a",
        water_hi="#6bb8b0",
        water_lo="#2a6360",
        leaf="#6b8a3f",
        leaf_hi="#8fae55",
        leaf_lo="#4c662b",
        trunk="#7a5a32",
        trunk_hi="#9c7a48",
        timber="#a87844",
        timber_hi="#c99a5e",
        timber_lo="#7c5630",
        roof="#b0703a",
        roof_hi="#d48e50",
        roof_lo="#855028",
        wall="#e0c690",
        wall_lo="#b89e6c",
        accent="#e8b02a",
        accent_hi="#ffd85a",
        flower_a="#fff0b8",
        flower_b="#ffd04a",
        flower_c="#e07a4a",
        glass="#7fb8c8",
        glass_hi="#b4dce8",
    ),
    "tideglass": theme(
        "tideglass",
        "Tideglass Archipelago",
        "coral",
        ground="#c8b47a",
        ground_hi="#e0cc94",
        ground_lo="#a08c58",
        ground_dot="#f0e0b0",
        dirt="#b09058",
        dirt_hi="#ccaa6c",
        dirt_lo="#8a6e40",
        path="#d8c28a",
        path_hi="#eed8a4",
        path_lo="#b09a68",
        sand="#e6d29a",
        stone="#9a9488",
        stone_hi="#c0b8a8",
        stone_lo="#746e64",
        stone_dk="#504c44",
        water="#2f8aa8",
        water_hi="#5ab4cc",
        water_lo="#1f627c",
        leaf="#3f8a5a",
        leaf_hi="#5fb878",
        leaf_lo="#2b6240",
        trunk="#7a5a3a",
        trunk_hi="#9c7a54",
        timber="#a87a50",
        timber_hi="#cca070",
        timber_lo="#7c5634",
        roof="#3a80a0",
        roof_hi="#5aa8c8",
        roof_lo="#265c74",
        wall="#e0d2b0",
        wall_lo="#b5a886",
        accent="#e07a8a",
        accent_hi="#ff9fb0",
        flower_a="#fff0d8",
        flower_b="#ffc86a",
        flower_c="#ff8fa0",
        glass="#7fb8d0",
        glass_hi="#bce4f2",
    ),
    "wayfarer": theme(
        "wayfarer",
        "Wayfarer Ruins",
        "ruins",
        ground="#b09a6a",
        ground_hi="#c8b47f",
        ground_lo="#8c7850",
        ground_dot="#e0cf9a",
        dirt="#9a7a4a",
        dirt_hi="#b49462",
        dirt_lo="#765a34",
        path="#c9b07a",
        path_hi="#e0cc98",
        path_lo="#a08a5a",
        sand="#d0b882",
        stone="#a09070",
        stone_hi="#c4b48e",
        stone_lo="#7a6c50",
        stone_dk="#564a36",
        water="#3f7f86",
        water_hi="#67a8ac",
        water_lo="#2a5c62",
        leaf="#6a7a40",
        leaf_hi="#8c9c58",
        leaf_lo="#4a582c",
        trunk="#6a5030",
        trunk_hi="#8c6e46",
        timber="#8a6a42",
        timber_hi="#ad8c5e",
        timber_lo="#604830",
        roof="#7a6a4a",
        roof_hi="#9c8a64",
        roof_lo="#564a30",
        wall="#d6c59a",
        wall_lo="#a99870",
        accent="#8a6ab0",
        accent_hi="#b89ad8",
        flower_a="#f0e6c0",
        flower_b="#e0c46a",
        flower_c="#b08ad0",
        glass="#8aa6c0",
        glass_hi="#c0d4e8",
    ),
}

ZONE_ORDER = [
    "canopy",
    "cinder-caldera",
    "cinderworks",
    "deepreach",
    "frostveil",
    "glimmerwood",
    "harborline",
    "mirewood",
    "skyreach",
    "spireward",
    "sunscar",
    "tideglass",
    "wayfarer",
]


# ---------------------------------------------------------------------------
# Hard-pixel drawing helpers
# ---------------------------------------------------------------------------


def canvas(width: int, height: int, background=None) -> Image.Image:
    image = Image.new("RGBA", (width, height), TRANSPARENT)
    if background is not None:
        image.paste(background, (0, 0, width, height))
    return image


def solid(width: int, height: int, color) -> Image.Image:
    return Image.new("RGBA", (width, height), color)


def rect(draw: ImageDraw.ImageDraw, x0, y0, x1, y1, color=None, outline=None) -> None:
    if outline is not None:
        draw.rectangle([x0 - 1, y0 - 1, x1 + 1, y1 + 1], fill=outline)
    if color is not None:
        draw.rectangle([x0, y0, x1, y1], fill=color)


def ellipse(draw: ImageDraw.ImageDraw, x0, y0, x1, y1, color=None, outline=None) -> None:
    if outline is not None:
        draw.ellipse([x0 - 1, y0 - 1, x1 + 1, y1 + 1], fill=outline)
    if color is not None:
        draw.ellipse([x0, y0, x1, y1], fill=color)


def polygon(draw: ImageDraw.ImageDraw, points, color) -> None:
    draw.polygon(points, fill=color)


def line(draw: ImageDraw.ImageDraw, points, color, width: int = 1) -> None:
    draw.line(points, fill=color, width=width)


def speckle(draw, rng, colors, count, x0=0, y0=0, x1=31, y1=31) -> None:
    for _ in range(count):
        x = rng.randint(x0, max(x0, x1 - 1))
        y = rng.randint(y0, max(y0, y1 - 1))
        color = colors[rng.randrange(len(colors))]
        w = 1 + (rng.random() < 0.35)
        h = 1 + (rng.random() < 0.25)
        rect(draw, x, y, min(x1, x + w), min(y1, y + h), color)


def outline_rect(draw, x0, y0, x1, y1, color, border=INK) -> None:
    rect(draw, x0, y0, x1, y1, border)
    rect(draw, x0 + 1, y0 + 1, x1 - 1, y1 - 1, color)


def blobs(draw, centers, fill, hi, lo) -> None:
    for cx, cy, radius, color in centers:
        ellipse(draw, cx - radius, cy - radius, cx + radius, cy + radius, color)
    for cx, cy, radius, _ in centers:
        ellipse(
            draw,
            cx - radius + 1,
            cy - radius + 1,
            cx - radius + max(2, radius // 2),
            cy - radius + max(2, radius // 2),
            hi,
        )
        ellipse(
            draw,
            cx + radius // 3,
            cy + radius // 2,
            cx + radius - 1,
            cy + radius - 1,
            lo,
        )


def motif_cap(t, draw, x0, x1, y) -> None:
    motif = t["motif"]
    if motif in ("snow", "mountain"):
        rect(draw, x0, y, x1, y + 2, t["colors"]["white"])
        rect(draw, x0 + 2, y + 2, x1 - 2, y + 3, t["colors"]["ground_hi"])
    elif motif == "lava":
        for x in range(x0, x1, 5):
            rect(draw, x, y, x + 2, y + 1, t["colors"]["accent"])
    elif motif == "crystal":
        for x in range(x0, x1, 6):
            rect(draw, x + 2, y - 1, x + 3, y + 1, t["colors"]["accent_hi"])
    elif motif == "coral":
        for x in range(x0, x1, 6):
            rect(draw, x + 1, y, x + 3, y + 1, t["colors"]["accent"])
    elif motif in ("moss", "bog", "jungle"):
        for x in range(x0, x1, 7):
            rect(draw, x, y + 1, x + 2, y + 3, t["colors"]["accent"])
    elif motif == "industrial":
        for x in range(x0 + 2, x1, 6):
            rect(draw, x, y + 1, x + 1, y + 2, t["colors"]["stone_hi"])
    elif motif == "harbor":
        for x in range(x0, x1, 8):
            rect(draw, x, y + 1, x + 3, y + 2, t["colors"]["white"])
    elif motif in ("ruins", "desert"):
        for x in range(x0 + 2, x1, 7):
            rect(draw, x, y, x + 1, y + 1, t["colors"]["stone_hi"])
    elif motif == "sky":
        for x in range(x0, x1, 8):
            ellipse(draw, x, y - 1, x + 4, y + 1, t["colors"]["white"])


# ---------------------------------------------------------------------------
# Tileset (8x8 cells of 32 px; semantics match the M1 Hearthplain sheet)
# ---------------------------------------------------------------------------


def grass_tile(t, seed: int, variant: int = 0) -> Image.Image:
    c = t["colors"]
    image = solid(32, 32, c["ground"])
    draw = ImageDraw.Draw(image)
    rng = random.Random(seed)
    speckle(draw, rng, [c["ground_hi"], c["ground_lo"], c["ground_dot"]], 22)
    if variant == 0:
        for _ in range(4):
            x = rng.randint(2, 28)
            y = rng.randint(4, 26)
            rect(draw, x, y, x + 1, y + 2, c["ground_lo"])
    elif variant == 1:
        for _ in range(3):
            x = rng.randint(2, 28)
            y = rng.randint(4, 26)
            rect(draw, x, y, x + 4, y + 1, c["ground_hi"])
    else:
        polygon(
            draw,
            [(2, 26), (10, 20), (18, 22), (28, 12), (30, 18), (20, 28), (8, 30)],
            c["ground_lo"],
        )
        for _ in range(6):
            x = rng.randint(3, 28)
            y = rng.randint(3, 28)
            rect(draw, x, y, x + 1, y + 1, c["ground_hi"])
    return image


def grass_flower_tile(t, seed: int, petal, center) -> Image.Image:
    c = t["colors"]
    image = grass_tile(t, seed, 0)
    draw = ImageDraw.Draw(image)
    rng = random.Random(seed)
    for _ in range(4):
        x = rng.randint(3, 26)
        y = rng.randint(4, 26)
        rect(draw, x, y, x + 2, y + 2, petal)
        rect(draw, x + 1, y + 1, x + 1, y + 1, center)
    return image


def tall_grass_tile(t) -> Image.Image:
    c = t["colors"]
    image = grass_tile(t, 31, 0)
    draw = ImageDraw.Draw(image)
    for x in range(2, 30, 3):
        line(draw, [(x, 29), (x - 1, 19)], c["leaf"], 2)
        line(draw, [(x + 1, 28), (x + 2, 21)], c["leaf_hi"], 1)
    return image


def grass_shade_tile(t) -> Image.Image:
    image = grass_tile(t, 37, 2)
    overlay = Image.new("RGBA", (32, 32), (0, 0, 0, 58))
    return Image.alpha_composite(image, overlay)


def dirt_tile(t, seed: int, pebbles: int = 4) -> Image.Image:
    c = t["colors"]
    image = solid(32, 32, c["dirt"])
    draw = ImageDraw.Draw(image)
    rng = random.Random(seed)
    speckle(draw, rng, [c["dirt_hi"], c["dirt_lo"]], 26)
    for _ in range(pebbles):
        x = rng.randint(2, 27)
        y = rng.randint(2, 27)
        rect(draw, x, y, x + 2, y + 1, c["stone"])
        rect(draw, x, y, x + 1, y, c["stone_hi"])
    return image


def dirt_edge_tile(t, top: bool) -> Image.Image:
    c = t["colors"]
    image = solid(32, 32, c["dirt"])
    draw = ImageDraw.Draw(image)
    rng = random.Random(51 if top else 52)
    speckle(draw, rng, [c["dirt_hi"], c["dirt_lo"]], 16)
    if top:
        rect(draw, 0, 0, 31, 13, c["ground"])
        for x in range(0, 32, 4):
            rect(draw, x, 12, x + 2, 14, c["ground"])
        rect(draw, 0, 10, 31, 11, c["ground_lo"])
    else:
        rect(draw, 0, 18, 31, 31, c["ground"])
        for x in range(0, 32, 4):
            rect(draw, x, 17, x + 2, 19, c["ground"])
        rect(draw, 0, 20, 31, 21, c["ground_hi"])
    return image


def path_tile(t) -> Image.Image:
    c = t["colors"]
    image = solid(32, 32, c["path"])
    draw = ImageDraw.Draw(image)
    rng = random.Random(61)
    speckle(draw, rng, [c["path_hi"], c["path_lo"]], 24)
    for y in (8, 21):
        line(draw, [(1, y), (10, y - 1), (20, y + 1), (30, y)], c["path_lo"])
    return image


def path_stone_tile(t) -> Image.Image:
    c = t["colors"]
    image = solid(32, 32, c["path_lo"])
    draw = ImageDraw.Draw(image)
    rng = random.Random(63)
    for _ in range(5):
        x = rng.randint(1, 22)
        y = rng.randint(1, 22)
        w = rng.randint(5, 9)
        h = rng.randint(4, 7)
        outline_rect(draw, x, y, x + w, y + h, c["stone"], shade(c["stone"], 0.4))
        rect(draw, x + 1, y + 1, x + w - 2, y + 1, c["stone_hi"])
    return image


def mud_tile(t) -> Image.Image:
    c = t["colors"]
    image = solid(32, 32, mix(c["dirt"], c["water"], 0.35))
    draw = ImageDraw.Draw(image)
    rng = random.Random(65)
    speckle(draw, rng, [c["dirt_hi"], c["dirt_lo"]], 20)
    ellipse(draw, 6, 8, 18, 14, c["water_lo"])
    ellipse(draw, 18, 20, 28, 26, c["water_lo"])
    ellipse(draw, 8, 9, 15, 12, c["water_hi"])
    return image


def sand_tile(t) -> Image.Image:
    c = t["colors"]
    image = solid(32, 32, c["sand"])
    draw = ImageDraw.Draw(image)
    rng = random.Random(67)
    speckle(draw, rng, [tint(c["sand"]), shade(c["sand"], 0.2)], 25)
    for y in (6, 16, 26):
        line(draw, [(2, y), (10, y - 1), (20, y + 1), (29, y)], shade(c["sand"], 0.2))
    return image


def water_tile(t, variant: int) -> Image.Image:
    c = t["colors"]
    image = solid(32, 32, c["water"])
    draw = ImageDraw.Draw(image)
    rng = random.Random(71 + variant)
    for row in range(3):
        y = 5 + row * 10 + variant
        points = []
        for x in range(0, 33, 4):
            points.append((x, y + (1 if (x // 4 + row + variant) % 2 else 0)))
        line(draw, points, c["water_hi"])
    speckle(draw, rng, [c["water_lo"], c["water_hi"]], 10)
    return image


def water_bank_tile(t, side: str) -> Image.Image:
    c = t["colors"]
    image = water_tile(t, 0)
    draw = ImageDraw.Draw(image)
    if side == "n":
        rect(draw, 0, 0, 31, 9, c["ground"])
        rect(draw, 0, 9, 31, 10, c["ground_lo"])
        rect(draw, 0, 11, 31, 12, c["water_hi"])
    elif side == "s":
        rect(draw, 0, 22, 31, 31, c["ground"])
        rect(draw, 0, 21, 31, 22, c["ground_hi"])
        rect(draw, 0, 20, 31, 21, c["water_hi"])
    elif side == "e":
        rect(draw, 22, 0, 31, 31, c["ground"])
        rect(draw, 21, 0, 22, 31, c["ground_lo"])
        rect(draw, 20, 0, 21, 31, c["water_hi"])
    else:
        rect(draw, 0, 0, 9, 31, c["ground"])
        rect(draw, 9, 0, 10, 31, c["ground_lo"])
        rect(draw, 11, 0, 12, 31, c["water_hi"])
    return image


def water_lily_tile(t) -> Image.Image:
    c = t["colors"]
    image = water_tile(t, 1)
    draw = ImageDraw.Draw(image)
    ellipse(draw, 6, 12, 18, 18, c["leaf"])
    ellipse(draw, 8, 13, 14, 16, c["leaf_hi"])
    rect(draw, 12, 10, 14, 13, c["flower_a"])
    rect(draw, 13, 9, 13, 9, c["flower_b"])
    return image


def cobble_tile(t) -> Image.Image:
    c = t["colors"]
    image = solid(32, 32, c["stone_lo"])
    draw = ImageDraw.Draw(image)
    rng = random.Random(81)
    for row in range(4):
        for column in range(4):
            x = column * 8 + (1 if row % 2 else 0)
            y = row * 8
            color = [c["stone"], c["stone_hi"], shade(c["stone"], 0.12)][
                rng.randrange(3)
            ]
            point = 1 if color is not c["stone"] else 0
            rect(draw, x + 1, y + 1, x + 6, y + 6, color)
            rect(draw, x + 1 + point, y + 1, x + 2 + point, y + 2, c["stone_hi"])
    return image


def flagstone_tile(t) -> Image.Image:
    c = t["colors"]
    image = solid(32, 32, c["stone_lo"])
    draw = ImageDraw.Draw(image)
    rng = random.Random(83)
    for _ in range(7):
        x = rng.randint(0, 22)
        y = rng.randint(0, 22)
        w = rng.randint(7, 12)
        h = rng.randint(5, 9)
        rect(draw, x, y, x + w, y + h, c["stone"])
        rect(draw, x + 1, y + 1, x + w - 1, y + 1, c["stone_hi"])
    return image


def stone_wall_tile(t) -> Image.Image:
    c = t["colors"]
    image = solid(32, 32, c["stone_lo"])
    draw = ImageDraw.Draw(image)
    rng = random.Random(85)
    for row in range(4):
        offset = 0 if row % 2 == 0 else 8
        for column in range(-1, 4):
            x = column * 16 + offset
            y = row * 8
            color = c["stone"] if rng.random() < 0.6 else c["stone_hi"]
            rect(draw, x + 1, y + 1, x + 14, y + 6, color)
            rect(draw, x + 2, y + 2, x + 12, y + 2, tint(color))
    return image


def gravel_tile(t) -> Image.Image:
    c = t["colors"]
    image = solid(32, 32, c["stone_lo"])
    draw = ImageDraw.Draw(image)
    rng = random.Random(87)
    speckle(draw, rng, [c["stone"], c["stone_hi"], c["stone_dk"]], 40)
    return image


def flower_bed_tile(t) -> Image.Image:
    c = t["colors"]
    image = solid(32, 32, mix(c["dirt"], c["ground_lo"], 0.35))
    draw = ImageDraw.Draw(image)
    rng = random.Random(89)
    for y in (7, 16, 25):
        for x in range(4, 30, 6):
            color = [c["flower_a"], c["flower_b"], c["flower_c"]][rng.randrange(3)]
            rect(draw, x, y - 2, x + 2, y, color)
            rect(draw, x + 1, y + 1, x + 1, y + 3, c["leaf"])
    return image


def crop_tile(t, stage: str) -> Image.Image:
    c = t["colors"]
    image = solid(32, 32, c["dirt"])
    draw = ImageDraw.Draw(image)
    for y in (8, 18, 28):
        line(draw, [(0, y), (31, y)], c["dirt_lo"])
    for x in range(4, 30, 7):
        if stage == "sprout":
            rect(draw, x, 20, x + 1, 24, c["leaf"])
            rect(draw, x - 2, 19, x, 20, c["leaf_hi"])
            rect(draw, x + 1, 19, x + 3, 20, c["leaf_hi"])
        elif stage == "grown":
            rect(draw, x, 14, x + 1, 24, c["leaf"])
            rect(draw, x - 2, 16, x, 18, c["leaf_hi"])
            rect(draw, x + 1, 15, x + 3, 17, c["leaf_hi"])
            rect(draw, x, 12, x + 1, 13, c["accent"])
        else:
            rect(draw, x, 20, x + 1, 24, c["leaf_lo"])
            rect(draw, x - 1, 21, x, 22, c["leaf"])
            rect(draw, x + 1, 19, x + 3, 21, c["accent_hi"])
    return image


def canopy_layers(draw, t, centers) -> None:
    c = t["colors"]
    blobs(draw, centers, c["leaf"], c["leaf_hi"], c["leaf_lo"])
    for cx, cy, radius, _ in centers:
        if t["motif"] in ("snow", "mountain"):
            rect(draw, cx - radius + 1, cy - radius, cx + radius - 2, cy - radius + 1, c["white"])
        elif t["motif"] == "crystal":
            rect(draw, cx - 1, cy - radius + 1, cx, cy - radius + 3, c["accent_hi"])
            rect(draw, cx - 3, cy - radius + 3, cx + 2, cy - radius + 4, c["accent"])
        elif t["motif"] in ("lava", "desert"):
            rect(draw, cx - 2, cy - radius + 2, cx + 1, cy - radius + 3, c["accent"])
        elif t["motif"] == "coral":
            rect(draw, cx, cy - radius + 1, cx + 2, cy - radius + 2, c["accent"])


def tree_top_tile(t) -> Image.Image:
    image = canvas(32, 32)
    draw = ImageDraw.Draw(image)
    c = t["colors"]
    canopy_layers(draw, t, [(16, 17, 12, 0), (9, 21, 7, 0), (23, 21, 7, 0)])
    rect(draw, 14, 26, 17, 31, c["trunk"])
    return image


def tree_canopy_tile(t, variant: int) -> Image.Image:
    image = canvas(32, 32)
    draw = ImageDraw.Draw(image)
    c = t["colors"]
    if variant == 0:
        canopy_layers(draw, t, [(16, 16, 13, 0), (8, 12, 8, 0), (24, 13, 8, 0)])
    else:
        canopy_layers(draw, t, [(16, 17, 12, 0), (10, 23, 7, 0), (23, 22, 8, 0)])
    rect(draw, 6, 28, 25, 30, c["leaf_lo"])
    return image


def tree_trunk_tile(t) -> Image.Image:
    image = canvas(32, 32)
    draw = ImageDraw.Draw(image)
    c = t["colors"]
    rect(draw, 12, 4, 19, 31, outline=INK)
    rect(draw, 13, 5, 18, 30, c["trunk"])
    rect(draw, 13, 6, 14, 29, c["trunk_hi"])
    for y in range(10, 28, 6):
        rect(draw, 15, y, 19, y, c["trunk_hi"] if y % 12 else shade(c["trunk"], 0.2))
    rect(draw, 9, 29, 22, 31, c["trunk"])
    return image


def bush_tile(t, flower: bool) -> Image.Image:
    image = canvas(32, 32)
    draw = ImageDraw.Draw(image)
    c = t["colors"]
    canopy_layers(draw, t, [(16, 20, 10, 0), (7, 24, 6, 0), (25, 24, 6, 0)])
    if flower:
        for x, y in [(10, 16), (18, 13), (23, 20), (13, 24)]:
            rect(draw, x, y, x + 2, y + 2, c["flower_a"])
            rect(draw, x + 1, y + 1, x + 1, y + 1, c["flower_b"])
    return image


def stump_tile(t) -> Image.Image:
    image = canvas(32, 32)
    draw = ImageDraw.Draw(image)
    c = t["colors"]
    rect(draw, 9, 16, 22, 29, outline=INK)
    rect(draw, 10, 17, 21, 28, c["trunk"])
    rect(draw, 10, 17, 13, 28, c["trunk_hi"])
    ellipse(draw, 10, 11, 21, 19, c["path"])
    ellipse(draw, 13, 13, 18, 17, c["path_lo"])
    rect(draw, 7, 28, 24, 30, c["trunk_lo"] if "trunk_lo" in c else shade(c["trunk"], 0.3))
    return image


def log_tile(t) -> Image.Image:
    image = canvas(32, 32)
    draw = ImageDraw.Draw(image)
    c = t["colors"]
    rect(draw, 3, 13, 29, 24, outline=INK)
    rect(draw, 4, 14, 28, 23, c["trunk"])
    rect(draw, 5, 15, 27, 16, c["trunk_hi"])
    for x in range(8, 26, 5):
        rect(draw, x, 16, x + 1, 22, shade(c["trunk"], 0.25))
    ellipse(draw, 25, 14, 30, 23, c["path"])
    ellipse(draw, 27, 17, 29, 20, c["path_lo"])
    return image


def fence_tile(t, kind: str) -> Image.Image:
    image = canvas(32, 32)
    draw = ImageDraw.Draw(image)
    c = t["colors"]
    wood = c["timber"]
    wood_hi = c["timber_hi"]
    if kind == "h":
        rect(draw, 0, 14, 31, 17, outline=INK)
        rect(draw, 0, 15, 31, 16, wood)
        rect(draw, 0, 15, 31, 15, wood_hi)
        rect(draw, 0, 21, 31, 24, outline=INK)
        rect(draw, 0, 22, 31, 23, wood)
        for x in (5, 21):
            rect(draw, x, 10, x + 4, 29, outline=INK)
            rect(draw, x + 1, 11, x + 3, 28, wood_hi)
    elif kind == "post":
        rect(draw, 12, 9, 19, 30, outline=INK)
        rect(draw, 13, 10, 18, 29, wood_hi)
        rect(draw, 13, 10, 14, 29, wood)
        rect(draw, 10, 9, 21, 12, outline=INK)
        rect(draw, 11, 10, 20, 11, c["timber_lo"])
    elif kind in ("corner-left", "corner-right"):
        rect(draw, 0, 14, 20, 17, outline=INK)
        rect(draw, 0, 15, 20, 16, wood)
        x = 2 if kind == "corner-left" else 24
        rect(draw, x, 10, x + 5, 29, outline=INK)
        rect(draw, x + 1, 11, x + 4, 28, wood_hi)
        if kind == "corner-left":
            rect(draw, 13, 20, 20, 23, outline=INK)
            rect(draw, 14, 21, 19, 22, wood)
        else:
            rect(draw, 12, 20, 19, 23, outline=INK)
            rect(draw, 13, 21, 18, 22, wood)
    return image


def gate_tile(t) -> Image.Image:
    image = canvas(32, 32)
    draw = ImageDraw.Draw(image)
    c = t["colors"]
    for x in (4, 26):
        rect(draw, x, 8, x + 5, 30, outline=INK)
        rect(draw, x + 1, 9, x + 4, 29, c["timber_hi"])
    rect(draw, 4, 8, 31, 12, outline=INK)
    rect(draw, 5, 9, 30, 11, c["timber"])
    for x in range(10, 26, 4):
        rect(draw, x, 13, x + 2, 29, c["timber"])
    rect(draw, 4, 24, 31, 27, outline=INK)
    rect(draw, 5, 25, 30, 26, c["timber"])
    return image


def bridge_tile(t, orientation: str) -> Image.Image:
    image = canvas(32, 32)
    draw = ImageDraw.Draw(image)
    c = t["colors"]
    if orientation == "h":
        rect(draw, 0, 6, 31, 26, outline=INK)
        rect(draw, 0, 7, 31, 25, c["timber"])
        for x in range(2, 31, 5):
            rect(draw, x, 8, x + 1, 24, c["timber_lo"])
            rect(draw, x + 2, 8, x + 3, 24, c["timber_hi"])
        rect(draw, 0, 4, 31, 6, c["timber_hi"])
        rect(draw, 0, 26, 31, 28, c["timber_lo"])
    else:
        rect(draw, 6, 0, 26, 31, outline=INK)
        rect(draw, 7, 0, 25, 31, c["timber"])
        for y in range(2, 31, 5):
            rect(draw, 8, y, 24, y + 1, c["timber_lo"])
            rect(draw, 8, y + 2, 24, y + 3, c["timber_hi"])
        rect(draw, 4, 0, 6, 31, c["timber_hi"])
        rect(draw, 26, 0, 28, 31, c["timber_lo"])
    return image


def bridge_rail_tile(t) -> Image.Image:
    image = canvas(32, 32)
    draw = ImageDraw.Draw(image)
    c = t["colors"]
    rect(draw, 0, 10, 31, 13, outline=INK)
    rect(draw, 0, 11, 31, 12, c["timber_hi"])
    for x in range(2, 31, 8):
        rect(draw, x, 8, x + 4, 17, outline=INK)
        rect(draw, x + 1, 9, x + 3, 16, c["timber"])
    return image


def roof_tile(t, variant: int) -> Image.Image:
    c = t["colors"]
    image = solid(32, 32, c["roof"])
    draw = ImageDraw.Draw(image)
    for row in range(0, 32, 6):
        rect(draw, 0, row + 4, 31, row + 5, c["roof_lo"])
        rect(draw, 0, row, 31, row + 1, c["roof_hi"])
        offset = 0 if (row // 6) % 2 == 0 else 4
        for x in range(-4 + offset, 32, 8):
            rect(draw, x, row, x + 1, row + 4, c["roof_lo"])
            rect(draw, x + 2, row + 1, x + 5, row + 3, c["roof_hi"])
    if variant == 1:
        motif = t["motif"]
        if motif in ("snow", "mountain"):
            rect(draw, 0, 0, 31, 3, c["white"])
        elif motif == "lava":
            for x in (4, 14, 24):
                rect(draw, x, 6, x + 2, 20, c["accent"])
        elif motif == "industrial":
            for x in (6, 18):
                rect(draw, x, 8, x + 1, 9, c["stone_hi"])
        elif motif in ("moss", "bog", "jungle"):
            for x in (2, 16):
                rect(draw, x, 10, x + 3, 14, c["leaf"])
    return image


def roof_ridge_tile(t) -> Image.Image:
    c = t["colors"]
    image = canvas(32, 32)
    draw = ImageDraw.Draw(image)
    rect(draw, 0, 10, 31, 20, outline=INK)
    rect(draw, 0, 11, 31, 19, c["roof_hi"])
    rect(draw, 0, 12, 31, 13, c["white"])
    for x in range(2, 31, 8):
        rect(draw, x, 12, x + 1, 19, c["roof_lo"])
    return image


def wall_tile(t, kind: str) -> Image.Image:
    c = t["colors"]
    if kind == "plaster":
        image = solid(32, 32, c["wall"])
        draw = ImageDraw.Draw(image)
        speckle(draw, random.Random(91), [c["wall_lo"], tint(c["wall"])], 20)
        return image
    if kind == "wood":
        image = solid(32, 32, c["timber"])
        draw = ImageDraw.Draw(image)
        for x in range(0, 32, 6):
            rect(draw, x, 0, x + 1, 31, c["timber_lo"])
            rect(draw, x + 2, 0, x + 2, 31, c["timber_hi"])
        for y in (8, 24):
            rect(draw, 0, y, 31, y + 1, c["timber_lo"])
        return image
    image = solid(32, 32, c["stone_lo"])
    draw = ImageDraw.Draw(image)
    for row in range(4):
        offset = 0 if row % 2 == 0 else 8
        for column in range(-1, 4):
            x = column * 16 + offset
            y = row * 8
            rect(draw, x + 1, y + 1, x + 14, y + 6, c["stone"])
            rect(draw, x + 2, y + 2, x + 12, y + 2, c["stone_hi"])
    return image


def window_tile(t) -> Image.Image:
    c = t["colors"]
    image = canvas(32, 32)
    draw = ImageDraw.Draw(image)
    outline_rect(draw, 5, 4, 26, 28, c["timber"])
    rect(draw, 8, 7, 23, 23, c["glass"])
    rect(draw, 9, 8, 13, 9, c["glass_hi"])
    rect(draw, 9, 8, 10, 13, c["glass_hi"])
    rect(draw, 15, 7, 16, 23, c["timber"])
    rect(draw, 8, 14, 23, 15, c["timber"])
    outline_rect(draw, 4, 24, 27, 29, c["timber_hi"])
    return image


def door_tile(t) -> Image.Image:
    c = t["colors"]
    image = canvas(32, 32)
    draw = ImageDraw.Draw(image)
    rect(draw, 5, 27, 27, 31, c["stone"])
    rect(draw, 7, 28, 25, 28, c["stone_hi"])
    outline_rect(draw, 8, 5, 24, 31, c["timber"])
    rect(draw, 10, 7, 22, 30, c["timber_hi"])
    for x in (13, 17, 21):
        rect(draw, x, 8, x, 29, c["timber_lo"])
    rect(draw, 19, 18, 21, 20, c["accent_hi"])
    return image


def chimney_tile(t) -> Image.Image:
    c = t["colors"]
    image = canvas(32, 32)
    draw = ImageDraw.Draw(image)
    smoke = mix(c["wall"], c["stone"], 0.5)
    for cx, cy, radius in [(15, 7, 3), (19, 4, 4), (13, 2, 2)]:
        ellipse(draw, cx - radius, cy - radius, cx + radius, cy + radius, smoke)
    outline_rect(draw, 11, 14, 21, 30, c["stone"])
    rect(draw, 12, 16, 13, 29, c["stone_hi"])
    for y in (19, 23, 27):
        rect(draw, 12, y, 20, y, c["stone_lo"])
    rect(draw, 8, 10, 24, 15, outline=INK)
    rect(draw, 9, 11, 23, 14, c["stone_hi"])
    return image


def sign_tile(t) -> Image.Image:
    c = t["colors"]
    image = canvas(32, 32)
    draw = ImageDraw.Draw(image)
    rect(draw, 14, 14, 17, 31, outline=INK)
    rect(draw, 15, 15, 16, 30, c["timber"])
    outline_rect(draw, 4, 4, 27, 16, c["timber_hi"])
    polygon(draw, [(7, 10), (10, 7), (13, 10)], c["accent"])
    rect(draw, 15, 9, 23, 10, c["timber_lo"])
    rect(draw, 15, 11, 21, 12, c["timber_lo"])
    return image


def lantern_tile(t) -> Image.Image:
    c = t["colors"]
    image = canvas(32, 32)
    draw = ImageDraw.Draw(image)
    rect(draw, 15, 14, 18, 31, outline=INK)
    rect(draw, 16, 15, 17, 30, c["timber"])
    outline_rect(draw, 11, 5, 23, 17, c["timber_lo"])
    rect(draw, 13, 7, 21, 15, c["accent_hi"])
    rect(draw, 15, 9, 19, 13, c["white"])
    rect(draw, 13, 16, 21, 16, c["timber"])
    return image


def rock_tile(t) -> Image.Image:
    image = canvas(32, 32)
    draw = ImageDraw.Draw(image)
    c = t["colors"]
    polygon(draw, [(5, 27), (8, 15), (16, 9), (25, 14), (28, 27)], c["stone"])
    polygon(draw, [(8, 15), (16, 9), (18, 15), (13, 19)], c["stone_hi"])
    polygon(draw, [(18, 15), (25, 14), (28, 27), (20, 27)], c["stone_lo"])
    ellipse(draw, 10, 21, 14, 24, c["stone_dk"])
    if t["motif"] == "crystal":
        polygon(draw, [(14, 8), (17, 13), (14, 17), (11, 13)], c["accent"])
    return image


def make_tileset(t: dict) -> Image.Image:
    c = t["colors"]
    cells = [
        lambda: grass_tile(t, 11, 0),
        lambda: grass_tile(t, 12, 1),
        lambda: grass_tile(t, 13, 2),
        lambda: grass_flower_tile(t, 14, c["flower_a"], c["flower_b"]),
        lambda: grass_flower_tile(t, 15, c["flower_b"], c["accent"]),
        lambda: grass_flower_tile(t, 16, c["flower_c"], c["flower_b"]),
        lambda: tall_grass_tile(t),
        lambda: grass_shade_tile(t),
        lambda: dirt_tile(t, 111),
        lambda: dirt_tile(t, 114, pebbles=8),
        lambda: dirt_edge_tile(t, True),
        lambda: dirt_edge_tile(t, False),
        lambda: path_tile(t),
        lambda: path_stone_tile(t),
        lambda: mud_tile(t),
        lambda: sand_tile(t),
        lambda: water_tile(t, 0),
        lambda: water_tile(t, 1),
        lambda: water_tile(t, 2),
        lambda: water_bank_tile(t, "n"),
        lambda: water_bank_tile(t, "e"),
        lambda: water_bank_tile(t, "s"),
        lambda: water_bank_tile(t, "w"),
        lambda: water_lily_tile(t),
        lambda: cobble_tile(t),
        lambda: flagstone_tile(t),
        lambda: stone_wall_tile(t),
        lambda: gravel_tile(t),
        lambda: flower_bed_tile(t),
        lambda: crop_tile(t, "sprout"),
        lambda: crop_tile(t, "grown"),
        lambda: crop_tile(t, "harvest"),
        lambda: tree_top_tile(t),
        lambda: tree_canopy_tile(t, 0),
        lambda: tree_canopy_tile(t, 1),
        lambda: tree_trunk_tile(t),
        lambda: bush_tile(t, False),
        lambda: bush_tile(t, True),
        lambda: stump_tile(t),
        lambda: log_tile(t),
        lambda: fence_tile(t, "h"),
        lambda: fence_tile(t, "post"),
        lambda: fence_tile(t, "corner-left"),
        lambda: fence_tile(t, "corner-right"),
        lambda: gate_tile(t),
        lambda: bridge_tile(t, "h"),
        lambda: bridge_tile(t, "v"),
        lambda: bridge_rail_tile(t),
        lambda: roof_tile(t, 0),
        lambda: roof_tile(t, 1),
        lambda: roof_tile(t, 0),
        lambda: roof_tile(t, 1),
        lambda: mix_roof_tile(t, "leaf"),
        lambda: mix_roof_tile(t, "path"),
        lambda: roof_ridge_tile(t),
        lambda: wall_tile(t, "plaster"),
        lambda: wall_tile(t, "wood"),
        lambda: wall_tile(t, "stone"),
        lambda: window_tile(t),
        lambda: door_tile(t),
        lambda: chimney_tile(t),
        lambda: sign_tile(t),
        lambda: lantern_tile(t),
        lambda: rock_tile(t),
    ]
    assert len(cells) == 64, len(cells)
    image = canvas(256, 256)
    for index, factory in enumerate(cells):
        cell = factory()
        assert cell.size == (32, 32), (index, cell.size)
        image.paste(cell, ((index % 8) * 32, (index // 8) * 32), cell)
    return image


def mix_roof_tile(t: dict, source: str) -> Image.Image:
    c = t["colors"]
    base = roof_tile(t, 0)
    overlay = Image.new("RGBA", (32, 32), c[source])
    return Image.blend(base, Image.alpha_composite(base, overlay), 0.35)


# ---------------------------------------------------------------------------
# Props sheet (8x4 cells of 32 px, transparent; semantics match M1)
# ---------------------------------------------------------------------------


def prop_tree(t: dict, big: bool) -> Image.Image:
    image = canvas(32, 32)
    draw = ImageDraw.Draw(image)
    c = t["colors"]
    if big:
        rect(draw, 14, 19, 18, 31, outline=INK)
        rect(draw, 15, 20, 17, 30, c["trunk"])
        rect(draw, 15, 20, 15, 30, c["trunk_hi"])
        rect(draw, 11, 29, 21, 31, c["trunk"])
        canopy_layers(draw, t, [(16, 12, 11, 0), (8, 17, 7, 0), (24, 17, 7, 0)])
    else:
        rect(draw, 15, 22, 17, 31, outline=INK)
        rect(draw, 15, 23, 16, 30, c["trunk"])
        canopy_layers(draw, t, [(16, 15, 8, 0), (10, 19, 6, 0), (22, 19, 6, 0)])
    return image


def prop_bush(t: dict, flower: bool) -> Image.Image:
    return bush_tile(t, flower)


def prop_rock(t: dict, pair: bool) -> Image.Image:
    image = canvas(32, 32)
    draw = ImageDraw.Draw(image)
    c = t["colors"]
    polygon(draw, [(3, 29), (5, 20), (12, 15), (17, 21), (16, 29)], c["stone"])
    polygon(draw, [(5, 20), (12, 15), (13, 20), (9, 23)], c["stone_hi"])
    if pair:
        polygon(draw, [(17, 29), (19, 21), (25, 17), (30, 23), (29, 29)], c["stone"])
        polygon(draw, [(19, 21), (25, 17), (26, 22), (22, 25)], c["stone_hi"])
    return image


def prop_signpost(t: dict) -> Image.Image:
    return sign_tile(t)


def prop_lantern(t: dict) -> Image.Image:
    return lantern_tile(t)


def prop_flower_clump(t: dict, petal, center) -> Image.Image:
    c = t["colors"]
    image = canvas(32, 32)
    draw = ImageDraw.Draw(image)
    rng = random.Random(f"{t['id']}:{petal[0]}")
    for x in range(5, 29, 6):
        rect(draw, x, 18, x + 1, 30, c["leaf"])
        rect(draw, x - 2, 23, x + 3, 24, c["leaf_hi"])
        rect(draw, x - 2, 13, x + 2, 18, petal)
        rect(draw, x, 15, x, 15, center)
        if rng.random() < 0.5:
            rect(draw, x - 3, 11, x - 1, 13, petal)
    return image


def prop_tall_grass(t: dict) -> Image.Image:
    c = t["colors"]
    image = canvas(32, 32)
    draw = ImageDraw.Draw(image)
    for x in range(4, 30, 4):
        line(draw, [(x, 31), (x - 2, 16)], c["leaf"], 2)
        line(draw, [(x + 1, 30), (x + 2, 19)], c["leaf_hi"], 1)
    return image


def prop_crop(t: dict, stage: str) -> Image.Image:
    c = t["colors"]
    image = canvas(32, 32)
    draw = ImageDraw.Draw(image)
    for x in range(6, 28, 7):
        if stage == "sprout":
            rect(draw, x, 22, x + 1, 31, c["leaf"])
            rect(draw, x - 2, 21, x, 22, c["leaf_hi"])
            rect(draw, x + 1, 21, x + 3, 22, c["leaf_hi"])
        else:
            rect(draw, x, 15, x + 1, 31, c["leaf"])
            rect(draw, x - 2, 18, x, 20, c["leaf_hi"])
            rect(draw, x + 1, 17, x + 3, 19, c["leaf_hi"])
            rect(draw, x - 1, 10, x + 2, 14, c["accent"])
            rect(draw, x, 9, x + 1, 10, c["accent_hi"])
    return image


def prop_scarecrow(t: dict) -> Image.Image:
    c = t["colors"]
    image = canvas(32, 32)
    draw = ImageDraw.Draw(image)
    rect(draw, 15, 12, 16, 31, c["trunk"])
    rect(draw, 5, 15, 26, 17, c["trunk"], )
    rect(draw, 12, 13, 20, 23, c["accent"])
    rect(draw, 13, 14, 19, 18, c["accent_hi"])
    ellipse(draw, 12, 6, 20, 14, c["wall"])
    rect(draw, 10, 10, 22, 11, c["wall_lo"])
    polygon(draw, [(12, 6), (16, 1), (20, 6)], c["timber"])
    rect(draw, 8, 12, 24, 14, c["timber"])
    return image


def prop_haystack(t: dict) -> Image.Image:
    c = t["colors"]
    image = canvas(32, 32)
    draw = ImageDraw.Draw(image)
    ellipse(draw, 4, 12, 28, 31, c["path"])
    ellipse(draw, 7, 8, 25, 26, c["path_hi"])
    for y in (14, 19, 24):
        line(draw, [(7, y), (24, y + 1)], c["path_lo"])
    rect(draw, 15, 7, 17, 12, c["path_lo"])
    return image


def prop_fence(t: dict, kind: str) -> Image.Image:
    return fence_tile(t, kind)


def prop_gate(t: dict) -> Image.Image:
    return gate_tile(t)


def prop_stump(t: dict) -> Image.Image:
    return stump_tile(t)


def prop_log(t: dict) -> Image.Image:
    return log_tile(t)


def prop_stone_wall(t: dict) -> Image.Image:
    return stone_wall_tile(t)


def prop_mushrooms(t: dict) -> Image.Image:
    c = t["colors"]
    image = canvas(32, 32)
    draw = ImageDraw.Draw(image)
    for x, h in [(7, 16), (15, 12), (23, 18)]:
        rect(draw, x, h, x + 2, 30, c["wall"])
        ellipse(draw, x - 4, h - 5, x + 6, h + 2, c["accent"])
        rect(draw, x - 2, h - 4, x, h - 2, c["accent_hi"])
    return image


def prop_well(t: dict) -> Image.Image:
    c = t["colors"]
    image = canvas(32, 32)
    draw = ImageDraw.Draw(image)
    ellipse(draw, 5, 18, 27, 29, c["stone_lo"])
    ellipse(draw, 8, 20, 24, 26, c["water"])
    ellipse(draw, 10, 21, 16, 23, c["water_hi"])
    rect(draw, 7, 7, 25, 9, c["timber"])
    rect(draw, 8, 8, 10, 20, c["timber"])
    rect(draw, 22, 8, 24, 20, c["timber"])
    polygon(draw, [(5, 8), (16, 1), (27, 8)], c["roof"])
    return image


def prop_barrel(t: dict) -> Image.Image:
    c = t["colors"]
    image = canvas(32, 32)
    draw = ImageDraw.Draw(image)
    outline_rect(draw, 9, 8, 23, 30, c["timber"])
    for y in (12, 18, 24):
        rect(draw, 10, y, 22, y + 1, c["stone_lo"])
    rect(draw, 11, 9, 13, 29, c["timber_hi"])
    ellipse(draw, 10, 6, 22, 11, c["timber_hi"])
    return image


def prop_crate(t: dict) -> Image.Image:
    c = t["colors"]
    image = canvas(32, 32)
    draw = ImageDraw.Draw(image)
    outline_rect(draw, 7, 9, 25, 29, c["timber"])
    rect(draw, 9, 11, 23, 27, c["timber_hi"])
    line(draw, [(9, 11), (23, 27)], c["timber_lo"], 2)
    line(draw, [(23, 11), (9, 27)], c["timber_lo"], 2)
    rect(draw, 15, 9, 17, 29, c["timber_lo"])
    return image


def prop_bench(t: dict) -> Image.Image:
    c = t["colors"]
    image = canvas(32, 32)
    draw = ImageDraw.Draw(image)
    rect(draw, 4, 14, 28, 17, outline=INK)
    rect(draw, 5, 15, 27, 16, c["timber_hi"])
    rect(draw, 5, 18, 27, 19, c["timber"])
    for x in (6, 24):
        rect(draw, x, 17, x + 3, 29, outline=INK)
        rect(draw, x + 1, 18, x + 2, 28, c["timber"])
    rect(draw, 4, 29, 28, 30, c["timber_lo"])
    return image


def prop_basket(t: dict) -> Image.Image:
    c = t["colors"]
    image = canvas(32, 32)
    draw = ImageDraw.Draw(image)
    ellipse(draw, 10, 5, 22, 17, c["timber"])
    ellipse(draw, 12, 7, 20, 15, c["path"])
    polygon(draw, [(7, 16), (25, 16), (22, 29), (10, 29)], c["path"])
    for y in (19, 23, 27):
        rect(draw, 9, y, 23, y, c["path_lo"])
    rect(draw, 10, 16, 22, 17, c["timber_hi"])
    return image


def prop_trail_marker(t: dict) -> Image.Image:
    c = t["colors"]
    image = canvas(32, 32)
    draw = ImageDraw.Draw(image)
    rect(draw, 14, 8, 17, 31, outline=INK)
    rect(draw, 15, 9, 16, 30, c["timber"])
    polygon(draw, [(20, 10), (29, 16), (20, 22)], c["accent"])
    polygon(draw, [(20, 13), (26, 16), (20, 19)], c["accent_hi"])
    return image


def prop_beehive(t: dict) -> Image.Image:
    c = t["colors"]
    image = canvas(32, 32)
    draw = ImageDraw.Draw(image)
    for index, (y0, y1, width) in enumerate([(8, 13, 18), (13, 19, 22), (19, 25, 24), (25, 30, 20)]):
        color = c["accent"] if index % 2 == 0 else c["accent_hi"]
        rect(draw, 16 - width // 2, y0, 16 + width // 2, y1, color)
    outline_rect(draw, 13, 27, 19, 31, c["ink"])
    rect(draw, 14, 28, 18, 30, c["ink"])
    return image


def prop_planter(t: dict) -> Image.Image:
    c = t["colors"]
    image = canvas(32, 32)
    draw = ImageDraw.Draw(image)
    outline_rect(draw, 6, 20, 26, 30, c["timber"])
    rect(draw, 8, 22, 24, 28, c["timber_hi"])
    for x, color in [(9, c["flower_a"]), (15, c["flower_b"]), (21, c["flower_c"])]:
        rect(draw, x, 13, x + 2, 20, c["leaf"])
        rect(draw, x - 2, 10, x + 4, 14, color)
        rect(draw, x, 11, x + 1, 12, c["accent_hi"])
    return image


def make_props(t: dict) -> Image.Image:
    c = t["colors"]
    factories = [
        lambda: prop_tree(t, True),
        lambda: prop_tree(t, False),
        lambda: prop_bush(t, False),
        lambda: prop_bush(t, True),
        lambda: prop_rock(t, False),
        lambda: prop_rock(t, True),
        lambda: prop_signpost(t),
        lambda: prop_lantern(t),
        lambda: prop_flower_clump(t, c["flower_a"], c["flower_b"]),
        lambda: prop_flower_clump(t, c["flower_b"], c["accent"]),
        lambda: prop_flower_clump(t, c["flower_c"], c["flower_b"]),
        lambda: prop_tall_grass(t),
        lambda: prop_crop(t, "sprout"),
        lambda: prop_crop(t, "grown"),
        lambda: prop_scarecrow(t),
        lambda: prop_haystack(t),
        lambda: prop_fence(t, "h"),
        lambda: prop_fence(t, "post"),
        lambda: prop_fence(t, "corner-left"),
        lambda: prop_gate(t),
        lambda: prop_stump(t),
        lambda: prop_log(t),
        lambda: prop_stone_wall(t),
        lambda: prop_mushrooms(t),
        lambda: prop_well(t),
        lambda: prop_barrel(t),
        lambda: prop_crate(t),
        lambda: prop_bench(t),
        lambda: prop_basket(t),
        lambda: prop_trail_marker(t),
        lambda: prop_beehive(t),
        lambda: prop_planter(t),
    ]
    assert len(factories) == 32, len(factories)
    image = canvas(256, 128)
    for index, factory in enumerate(factories):
        cell = factory()
        assert cell.size == (32, 32), (index, cell.size)
        image.paste(cell, ((index % 8) * 32, (index // 8) * 32), cell)
    return image


# ---------------------------------------------------------------------------
# Buildings (2x2 cells of 256x128, transparent; archive/gym/healing-shop/cottage)
# ---------------------------------------------------------------------------


def label(draw, x, y, text, color, size=8) -> None:
    font = ImageFont.truetype(str(FONT_PATH), size)
    draw.text((x, y), text, font=font, fill=color, anchor="mm")


def plaque(draw, t, box, text, fill, text_color=None, icon: str | None = None) -> None:
    c = t["colors"]
    x0, y0, x1, y1 = box
    outline_rect(draw, x0, y0, x1, y1, fill)
    rect(draw, x0 + 2, y0 + 2, x1 - 2, y0 + 2, tint(fill))
    cursor = (x0 + x1) // 2
    if icon == "cross":
        rect(draw, x0 + 5, y0 + 4, x0 + 7, y0 + 10, WHITE)
        rect(draw, x0 + 3, y0 + 6, x0 + 9, y0 + 8, WHITE)
        cursor = x0 + 18
    elif icon == "coin":
        ellipse(draw, x0 + 4, y0 + 4, x0 + 11, y0 + 11, c["accent_hi"])
        rect(draw, x0 + 7, y0 + 6, x0 + 8, y0 + 9, c["accent"])
        cursor = x0 + 18
    label(draw, (cursor + x1 - 3) // 2, (y0 + y1) // 2, text, text_color or c["white"])


def building_shell(t: dict, roof_color, wall_color, eave_y=58, roof_top=20) -> tuple[Image.Image, ImageDraw.ImageDraw]:
    image = canvas(256, 128)
    draw = ImageDraw.Draw(image)
    c = t["colors"]
    # Wall block with foundation and corner trim.
    rect(draw, 46, eave_y, 210, 122, outline=INK)
    rect(draw, 48, eave_y + 1, 208, 120, wall_color)
    rect(draw, 48, eave_y + 1, 208, eave_y + 5, shade(wall_color, 0.25))
    rect(draw, 48, 112, 208, 120, c["stone_lo"])
    for x in range(52, 208, 12):
        rect(draw, x, 114, x + 9, 118, c["stone"])
    # Roof with overhang.
    polygon(
        draw,
        [(26, eave_y + 2), (58, roof_top), (198, roof_top), (230, eave_y + 2)],
        roof_color,
    )
    polygon(
        draw,
        [(58, roof_top), (198, roof_top), (202, roof_top + 5), (54, roof_top + 5)],
        tint(roof_color),
    )
    for y in range(roof_top + 8, eave_y, 8):
        line(draw, [(34, y), (222, y)], shade(roof_color, 0.3), 2)
        for x in range(42 + (y // 8 % 2) * 8, 220, 16):
            rect(draw, x, y - 3, x + 1, y, tint(roof_color))
    line(draw, [(26, eave_y + 2), (58, roof_top), (198, roof_top), (230, eave_y + 2)], INK, 2)
    line(draw, [(46, eave_y), (210, eave_y)], INK, 2)
    # Corner posts.
    rect(draw, 48, eave_y + 1, 54, 120, c["timber"])
    rect(draw, 202, eave_y + 1, 208, 120, c["timber"])
    motif_cap(t, draw, 60, 196, roof_top - 2)
    return image, draw


def building_archive(t: dict) -> Image.Image:
    c = t["colors"]
    image, draw = building_shell(t, mix(c["roof"], c["stone"], 0.25), c["wall"])
    # Cupola and clock.
    rect(draw, 112, 6, 144, 22, outline=INK)
    rect(draw, 114, 8, 142, 20, c["stone"])
    polygon(draw, [(106, 8), (128, 0), (150, 8)], c["roof_hi"])
    line(draw, [(106, 8), (128, 0), (150, 8)], INK, 2)
    ellipse(draw, 121, 9, 135, 21, c["accent_hi"])
    ellipse(draw, 124, 12, 132, 18, c["white"])
    rect(draw, 127, 12, 128, 16, c["ink"])
    rect(draw, 124, 15, 129, 16, c["ink"])
    plaque(draw, t, (90, 62, 166, 78), "ARCHIVE", c["accent"])
    # Arched door and two windows.
    rect(draw, 108, 84, 148, 120, outline=INK)
    rect(draw, 110, 86, 146, 119, c["timber"])
    ellipse(draw, 108, 78, 148, 104, outline=INK)
    ellipse(draw, 110, 81, 146, 101, c["timber"])
    rect(draw, 128, 82, 129, 119, c["timber_lo"])
    rect(draw, 139, 102, 141, 105, c["accent_hi"])
    for x in (62, 172):
        outline_rect(draw, x, 82, x + 22, 104, c["timber"])
        rect(draw, x + 3, 85, x + 19, 101, c["glass"])
        rect(draw, x + 4, 86, x + 9, 88, c["glass_hi"])
        rect(draw, x + 10, 85, x + 11, 101, c["timber"])
        rect(draw, x + 3, 92, x + 19, 93, c["timber"])
    return image


def building_gym(t: dict) -> Image.Image:
    c = t["colors"]
    image, draw = building_shell(t, c["roof_hi"], c["wall"])
    # Pediment and columns.
    polygon(draw, [(84, 60), (128, 36), (172, 60)], c["wall"])
    line(draw, [(84, 60), (128, 36), (172, 60)], INK, 2)
    plaque(draw, t, (108, 46, 148, 62), "GYM", c["accent"])
    for x in (90, 106, 144, 160):
        rect(draw, x, 66, x + 10, 120, outline=INK)
        rect(draw, x + 2, 68, x + 8, 118, c["stone_hi"])
        rect(draw, x + 2, 68, x + 3, 118, c["white"])
        rect(draw, x - 2, 64, x + 12, 68, c["stone"])
    # Double doors.
    rect(draw, 112, 82, 144, 120, outline=INK)
    rect(draw, 114, 84, 142, 119, c["timber"])
    rect(draw, 128, 84, 128, 119, c["timber_lo"])
    rect(draw, 122, 100, 124, 102, c["accent_hi"])
    rect(draw, 132, 100, 134, 102, c["accent_hi"])
    # Banners.
    for x in (58, 186):
        polygon(draw, [(x, 70), (x + 12, 70), (x + 12, 98), (x + 6, 92), (x, 98)], c["accent"])
        rect(draw, x + 4, 78, x + 8, 86, c["accent_hi"])
    return image


def building_heal_shop(t: dict) -> Image.Image:
    c = t["colors"]
    heal = mix(c["leaf_hi"], c["accent"], 0.35)
    image, draw = building_shell(t, mix(c["roof"], c["leaf"], 0.35), c["wall"])
    # Two plaques and doors.
    plaque(draw, t, (52, 62, 122, 78), "HEAL", heal, icon="cross")
    plaque(draw, t, (134, 62, 204, 78), "SHOP", c["accent"], icon="coin")
    rect(draw, 66, 86, 100, 120, outline=INK)
    rect(draw, 68, 88, 98, 119, c["timber"])
    rect(draw, 82, 88, 83, 119, c["timber_lo"])
    rect(draw, 92, 104, 94, 106, c["accent_hi"])
    rect(draw, 152, 86, 188, 120, outline=INK)
    rect(draw, 154, 88, 186, 119, c["timber_hi"])
    # Striped market awning over the shop door.
    for x in range(144, 192, 8):
        color = c["flower_a"] if (x // 8) % 2 == 0 else c["accent"]
        polygon(draw, [(x, 80), (x + 8, 80), (x + 6, 88), (x + 2, 88)], color)
    # Warm window and potted herb.
    outline_rect(draw, 112, 84, 136, 104, c["timber"])
    rect(draw, 114, 86, 134, 102, c["accent_hi"])
    rect(draw, 116, 88, 126, 91, c["white"])
    rect(draw, 50, 104, 60, 120, c["timber"])
    rect(draw, 52, 96, 58, 106, c["leaf"])
    rect(draw, 50, 94, 60, 97, c["flower_b"])
    return image


def building_cottage(t: dict) -> Image.Image:
    c = t["colors"]
    thatch = mix(c["path_hi"], c["accent"], 0.2)
    image, draw = building_shell(t, thatch, c["wall"])
    # Chimney and a round attic window.
    rect(draw, 178, 4, 196, 42, outline=INK)
    rect(draw, 180, 6, 194, 40, c["stone"])
    rect(draw, 180, 6, 184, 40, c["stone_hi"])
    rect(draw, 176, 2, 198, 8, c["stone_hi"])
    ellipse(draw, 120, 30, 138, 48, outline=INK)
    ellipse(draw, 122, 32, 136, 46, c["glass"])
    rect(draw, 128, 33, 129, 45, c["timber"])
    rect(draw, 122, 38, 136, 39, c["timber"])
    # Door with a wreath, plus flower boxes under the windows.
    rect(draw, 114, 84, 142, 120, outline=INK)
    rect(draw, 116, 86, 140, 119, c["timber_hi"])
    ellipse(draw, 122, 94, 134, 106, c["leaf_hi"])
    ellipse(draw, 125, 97, 131, 103, c["timber"])
    rect(draw, 132, 104, 134, 106, c["accent_hi"])
    for x in (62, 172):
        outline_rect(draw, x, 84, x + 24, 106, c["timber"])
        rect(draw, x + 3, 87, x + 21, 103, c["glass"])
        rect(draw, x + 4, 88, x + 10, 90, c["glass_hi"])
        rect(draw, x + 11, 87, x + 12, 103, c["timber"])
        rect(draw, x, 106, x + 24, 112, c["timber"])
        for fx in range(x + 3, x + 22, 6):
            rect(draw, fx, 104, fx + 2, 108, c["flower_c"])
    return image


def make_buildings(t: dict) -> Image.Image:
    image = canvas(512, 256)
    builders = [building_archive, building_gym, building_heal_shop, building_cottage]
    for index, builder in enumerate(builders):
        cell = builder(t)
        assert cell.size == (256, 128), (index, cell.size)
        image.paste(cell, ((index % 2) * 256, (index // 2) * 128), cell)
    return image


# ---------------------------------------------------------------------------
# Asset plan and verification
# ---------------------------------------------------------------------------


def asset_plan():
    plan = []
    for zone in ZONE_ORDER:
        t = THEMES[zone]
        plan.extend(
            [
                {
                    "id": f"env:{zone}-tileset",
                    "zoneId": zone,
                    "kind": "tileset",
                    "file": f"art/t0/env/{zone}-tileset.png",
                    "format": "png",
                    "width": 256,
                    "height": 256,
                    "spriteSheet": {
                        "frameWidth": 32,
                        "frameHeight": 32,
                        "columns": 8,
                        "rows": 8,
                    },
                    "factory": lambda t=t: make_tileset(t),
                },
                {
                    "id": f"env:{zone}-props",
                    "zoneId": zone,
                    "kind": "props",
                    "file": f"art/t0/env/{zone}-props.png",
                    "format": "png",
                    "width": 256,
                    "height": 128,
                    "spriteSheet": {
                        "frameWidth": 32,
                        "frameHeight": 32,
                        "columns": 8,
                        "rows": 4,
                    },
                    "factory": lambda t=t: make_props(t),
                },
                {
                    "id": f"env:{zone}-buildings",
                    "zoneId": zone,
                    "kind": "buildings",
                    "file": f"art/t0/env/{zone}-buildings.png",
                    "format": "png",
                    "width": 512,
                    "height": 256,
                    "spriteSheet": {
                        "frameWidth": 256,
                        "frameHeight": 128,
                        "columns": 2,
                        "rows": 2,
                    },
                    "factory": lambda t=t: make_buildings(t),
                },
            ]
        )
    return plan


def mapping_document(plan):
    return {
        "entries": [
            {
                "id": entry["id"],
                "zoneId": entry["zoneId"],
                "file": entry["file"],
                "format": entry["format"],
                "width": entry["width"],
                "height": entry["height"],
                "spriteSheet": entry["spriteSheet"],
            }
            for entry in plan
        ]
    }


def write_outputs(plan, files_root: Path, mapping_path: Path) -> None:
    files_root.mkdir(parents=True, exist_ok=True)
    for entry in plan:
        image = entry["factory"]()
        assert image.size == (entry["width"], entry["height"]), entry["id"]
        destination = files_root / entry["file"]
        destination.parent.mkdir(parents=True, exist_ok=True)
        image.save(destination, format="PNG", optimize=False)
    mapping_path.write_text(
        json.dumps(mapping_document(plan), indent=2, sort_keys=False) + "\n",
        encoding="utf-8",
    )


def verify_outputs(plan, files_root: Path, mapping_path: Path) -> bool:
    errors = []
    for entry in plan:
        destination = files_root / entry["file"]
        if not destination.exists():
            errors.append(f"missing {entry['file']}")
            continue
        expected = entry["factory"]()
        actual = Image.open(destination).convert("RGBA")
        if expected.size != actual.size or expected.tobytes() != actual.tobytes():
            errors.append(f"drift in {entry['file']}")
    if not mapping_path.exists():
        errors.append("mapping file is missing")
    elif json.loads(mapping_path.read_text(encoding="utf-8")) != mapping_document(plan):
        errors.append("mapping file does not match the asset plan")
    for error in errors:
        print(error, file=sys.stderr)
    return not errors


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--verify-only", action="store_true")
    args = parser.parse_args()
    plan = asset_plan()
    if args.verify_only:
        return 0 if verify_outputs(plan, FILES_DIR, MAPPING_PATH) else 1
    write_outputs(plan, FILES_DIR, MAPPING_PATH)
    print(f"wrote {len(plan)} zone environment sheets")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
