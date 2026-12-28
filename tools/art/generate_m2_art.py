#!/usr/bin/env python3
"""Deterministic generator for the M2 art pack (issue #125).

Draws, from code only, the seven remaining #29 battle backdrops and the
twenty-seven T0 UI screen backdrops.  Every pixel comes from Pillow vector
primitives with hard-edged masks; there are no downloaded, sampled or
generative-model image inputs, no third-party art and no baked text.  Outputs:

    content/assets/files/art/t0/env/backdrop-<archetype>.png  (7 PNGs)
    content/assets/files/art/t0/ui/screen-<screen>.png         (27 PNGs)
    tools/art/m2-art-mapping.json

Run:

    python3 tools/art/generate_m2_art.py
    python3 tools/art/generate_m2_art.py --verify-only

The generator never edits the manifests.  The manifests, duplicate
detection, credits and coverage report are the content pipeline's job.
"""

from __future__ import annotations

import argparse
import json
import math
import random
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
FILES_DIR = ROOT / "content" / "assets" / "files"
MAPPING_PATH = HERE / "m2-art-mapping.json"

# ---------------------------------------------------------------------------
# Palette and hard-pixel helpers
# ---------------------------------------------------------------------------


def rgb(value, alpha: int = 255) -> tuple[int, int, int, int]:
    if isinstance(value, tuple):
        return value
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


INK = rgb("#2b2018")
INK_SOFT = rgb("#4a3424")
CREAM = rgb("#f6e7c1")
CREAM_HI = rgb("#fff6d8")
CREAM_LO = rgb("#dbc79a")
GOLD = rgb("#e8b84b")
GOLD_HI = rgb("#f8d87a")
GOLD_LO = rgb("#b0822f")
BRASS = rgb("#c69a4a")
WOOD = rgb("#a5673f")
WOOD_HI = rgb("#c98a52")
WOOD_LO = rgb("#7a4a2a")
WOOD_DK = rgb("#5a3520")
TERRA = rgb("#c4593a")
TERRA_HI = rgb("#e37a4d")
TERRA_LO = rgb("#95402c")
LEAF_DK = rgb("#3f6b3a")
LEAF = rgb("#5f8f47")
LEAF_LT = rgb("#86b34f")
LEAF_PALE = rgb("#b9d36b")
MEADOW = rgb("#6fae5a")
MEADOW_HI = rgb("#8bc468")
STONE = rgb("#9a9485")
STONE_HI = rgb("#c2bca9")
STONE_LO = rgb("#6e6a5e")
STONE_DK = rgb("#4e4a42")
WATER = rgb("#3f7fb0")
WATER_HI = rgb("#5fa8cf")
WATER_LT = rgb("#a9dce8")
WATER_DK = rgb("#2c5b85")
SNOW = rgb("#eef6f6")
SNOW_LO = rgb("#b8d2de")
SNOW_DK = rgb("#7c9fb2")
ICE = rgb("#8fd6e4")
ICE_HI = rgb("#d8f6ff")
PLUM = rgb("#7a4a7a")
PLUM_HI = rgb("#a86b9a")
ROSE = rgb("#d66a7a")
ROSE_HI = rgb("#f09aa2")
NIGHT = rgb("#28304f")
SLATE = rgb("#4f6277")
LAVA = rgb("#e8502a")
LAVA_HI = rgb("#ffb03a")
ASH = rgb("#6b5b58")
ASH_HI = rgb("#99847c")

BG0 = rgb("#17110d")
BG1 = rgb("#201812")
BG2 = rgb("#2a2019")
BG3 = rgb("#35261d")
FRAME_INK = rgb("#0d0906")
FRAME_WOOD = rgb("#7a4a2a")
FRAME_WOOD_HI = rgb("#b07a4a")
FRAME_BRASS = rgb("#c69a4a")
FRAME_BRASS_HI = rgb("#f0c96a")


def canvas(w: int, h: int, bg=None) -> Image.Image:
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    if bg is not None:
        im.paste(bg, (0, 0, w, h))
    return im


def _mask(size, fn) -> Image.Image:
    m = Image.new("L", size, 0)
    fn(ImageDraw.Draw(m))
    return m


def mask_rect(size, box, radius: int = 0) -> Image.Image:
    box = (
        min(box[0], box[2]),
        min(box[1], box[3]),
        max(box[0], box[2]),
        max(box[1], box[3]),
    )

    def fn(d: ImageDraw.ImageDraw) -> None:
        if radius:
            d.rounded_rectangle(box, radius=radius, fill=255)
        else:
            d.rectangle(box, fill=255)

    return _mask(size, fn)


def mask_ellipse(size, box) -> Image.Image:
    return _mask(size, lambda d: d.ellipse(box, fill=255))


def mask_poly(size, pts) -> Image.Image:
    return _mask(size, lambda d: d.polygon(pts, fill=255))


def mask_line(size, pts, width: int = 1) -> Image.Image:
    if width > 1:
        return _mask(size, lambda d: d.line(pts, fill=255, width=width, joint="curve"))
    return _mask(size, lambda d: d.line(pts, fill=255, width=width))


def mask_lines(size, segments, width: int = 1) -> Image.Image:
    out = Image.new("L", size, 0)
    for pts in segments:
        out = ImageChops.lighter(out, mask_line(size, pts, width))
    return out


def m_and(a: Image.Image, b: Image.Image) -> Image.Image:
    return ImageChops.multiply(a, b)


def m_or(a: Image.Image, b: Image.Image) -> Image.Image:
    return ImageChops.lighter(a, b)


def m_sub(a: Image.Image, b: Image.Image) -> Image.Image:
    return ImageChops.subtract(a, b)


def erode(m: Image.Image) -> Image.Image:
    from PIL import ImageFilter

    return m.filter(ImageFilter.MinFilter(3))


def put(dst: Image.Image, mask: Image.Image, color, xy=(0, 0)) -> None:
    layer = Image.new("RGBA", mask.size, color)
    dst.paste(layer, xy, mask)


def put_outlined(dst, mask, fill, outline=INK, xy=(0, 0)) -> None:
    put(dst, mask, outline, xy)
    put(dst, erode(mask), fill, xy)


# ---------------------------------------------------------------------------
# Shared battle-backdrop helpers (480x270 logical, scaled x2)
# ---------------------------------------------------------------------------


def bd_sky(im: Image.Image, bands) -> None:
    W, H = im.size
    for y0, y1, color in bands:
        y0 = max(0, min(y0, H - 1))
        y1 = max(y0, min(y1, H - 1))
        put(im, mask_rect((W, H), (0, y0, W - 1, min(y1, H - 1))), rgb(color))
    for i in range(len(bands) - 1):
        y = bands[i][1] + 1
        if y + 1 >= H:
            continue
        ca, cb = rgb(bands[i][2]), rgb(bands[i + 1][2])
        for x in range(W):
            if (x + y) % 2 == 0:
                im.putpixel((x, y), cb)
                im.putpixel((x, y + 1), ca)
            else:
                im.putpixel((x, y), ca)
                im.putpixel((x, y + 1), cb)


def bd_sun(im: Image.Image, cx: int, cy: int, core=GOLD_HI, halo=CREAM_HI) -> None:
    W, H = im.size
    sky = im.copy()
    for r, t in [(29, 0.20), (25, 0.35), (21, 0.5), (17, 0.68), (13, 0.82), (9, 0.92), (6, 1.0)]:
        put(im, mask_ellipse((W, H), (cx - r, cy - r, cx + r, cy + r)), mix(halo, core, t))
    for y in range(max(0, cy - 30), min(H, cy + 31)):
        for x in range(max(0, cx - 30), min(W, cx + 31)):
            d = (x - cx) * (x - cx) + (y - cy) * (y - cy)
            if 23 * 23 <= d <= 30 * 30 and (x + y) % 2 == 0:
                im.putpixel((x, y), sky.getpixel((x, y)))


def bd_cloud(im: Image.Image, puffs, base=CREAM, shade=None, hi=CREAM_HI) -> None:
    W, H = im.size
    if shade is None:
        shade = mix(base, SLATE, 0.25)
    m = Image.new("L", (W, H), 0)
    for box in puffs:
        m = m_or(m, mask_ellipse((W, H), box))
    put(im, m, base)
    ymax = max(b[3] for b in puffs)
    put(im, m_and(m, mask_rect((W, H), (0, ymax - 4, W - 1, ymax))), shade)
    for box in puffs[:2]:
        w, h = box[2] - box[0], box[3] - box[1]
        hl = mask_ellipse(
            (W, H),
            (box[0] + 3, box[1] + 2, box[0] + 3 + w // 2, box[1] + 2 + max(2, h // 4)),
        )
        put(im, m_and(hl, m), hi)


def bd_hill(im, base_y, a1, w1, p1, a2, w2, p2, fill, hi) -> Image.Image:
    W, H = im.size
    ys = [
        int(round(base_y + a1 * math.sin(x / w1 + p1) + a2 * math.sin(x / w2 + p2)))
        for x in range(W)
    ]
    pts = [(x, ys[x]) for x in range(0, W, 2)] + [(W - 1, ys[-1])]
    poly = [(-6, H + 2)] + pts + [(W + 6, H + 2)]
    m = mask_poly((W, H), poly)
    put(im, m, fill)
    for x in range(W):
        y = ys[x]
        for k in (1, 2, 3):
            if (x + k) % 2 == 0 and y + k < H:
                im.putpixel((x, y + k), hi)
    return m


def bd_tree(im, cx, base_y, r, fill, hi, dark, outline, trunk, trunk_dark) -> None:
    W, H = im.size
    tw = max(1, r // 5)
    yc = base_y - int(r * 1.25)
    put(im, mask_rect((W, H), (cx - tw, base_y - int(r * 0.9), cx + tw, base_y + 1)), trunk)
    put(
        im,
        mask_rect((W, H), (cx + max(1, tw // 2), base_y - int(r * 0.9), cx + tw, base_y)),
        trunk_dark,
    )
    boxes = [
        (cx - r, yc - r * 3 // 4, cx + r, yc + r * 3 // 4),
        (cx - r - r // 2, yc - r // 4, cx + r // 4, yc + r * 3 // 4),
        (cx - r // 4, yc - r * 3 // 4, cx + r + r // 3, yc + r // 3),
    ]
    m = Image.new("L", (W, H), 0)
    for box in boxes:
        m = m_or(m, mask_ellipse((W, H), box))
    put_outlined(im, m, fill, outline=outline)
    inner = erode(m)
    put(im, m_and(inner, mask_ellipse((W, H), (cx, yc - r // 2, cx + r, yc + r // 4))), hi)
    put(
        im,
        m_and(inner, mask_ellipse((W, H), (cx - r, yc + r // 8, cx + r // 2, yc + r * 3 // 4))),
        dark,
    )


def bd_oak(im, cx, base_y, trunk_top, circles, light, dark, pale, seed, tw=20, leaf=LEAF) -> None:
    W, H = im.size
    pts = [
        (cx - tw // 2, base_y),
        (cx - tw // 2 + 4, trunk_top),
        (cx + tw // 2 - 4, trunk_top),
        (cx + tw // 2, base_y),
        (cx + tw, base_y + 6),
        (cx - tw, base_y + 6),
    ]
    trunk = mask_poly((W, H), pts)
    put_outlined(im, trunk, WOOD_LO, outline=rgb("#39291c"))
    ti = erode(trunk)
    put(
        im,
        m_and(
            ti,
            mask_rect((W, H), (cx - tw // 2 + 4, trunk_top + 6, cx - tw // 2 + 4, base_y - 6)),
        ),
        WOOD,
    )
    put(im, m_and(ti, mask_rect((W, H), (cx + 3, trunk_top + 8, cx + 3, base_y - 2))), WOOD_DK)
    m = Image.new("L", (W, H), 0)
    for box in circles:
        m = m_or(m, mask_ellipse((W, H), box))
    put_outlined(im, m, leaf, outline=rgb("#243c27"))
    inner = erode(m)
    for box in dark:
        put(im, m_and(inner, mask_ellipse((W, H), box)), rgb("#3c6b3d"))
    for box in light:
        put(im, m_and(inner, mask_ellipse((W, H), box)), rgb("#78ab50"))
    for box in pale:
        put(im, m_and(inner, mask_ellipse((W, H), box)), rgb("#a6c96a"))
    xs = [b[0] for b in circles] + [b[2] for b in circles]
    ys = [b[1] for b in circles] + [b[3] for b in circles]
    rng = random.Random(seed)
    x_lo, x_hi = max(0, min(xs)), min(W - 3, max(xs))
    y_lo, y_hi = max(0, min(ys)), min(H - 3, max(ys))
    for _ in range(46):
        x, y = rng.randrange(x_lo, x_hi + 1), rng.randrange(y_lo, y_hi + 1)
        if inner.getpixel((x, y)):
            col = rgb("#3c6b3d") if rng.random() < 0.45 else rgb("#a6c96a")
            im.putpixel((x, y), col)
            im.putpixel((x + 1, y), col)
            if rng.random() < 0.5:
                im.putpixel((x, y + 1), col)


def bd_bloom(im, cx, cy, petals, radius, petal, petal_col, center_col=GOLD_HI) -> None:
    W, H = im.size
    m = Image.new("L", (W, H), 0)
    for i in range(petals):
        ang = -math.pi / 2 + i * 2 * math.pi / petals
        px, py = cx + radius * math.cos(ang), cy + radius * math.sin(ang)
        m = m_or(
            m,
            mask_ellipse(
                (W, H),
                (round(px - petal), round(py - petal), round(px + petal), round(py + petal)),
            ),
        )
    put_outlined(im, m, petal_col, outline=rgb("#3e6b3a"))
    put(im, mask_ellipse((W, H), (cx - 1, cy - 1, cx + 1, cy + 1)), center_col)
    put(im, mask_rect((W, H), (cx - 1, cy - 1, cx - 1, cy - 1)), CREAM_HI)


def bd_bush(im, cx, base_y, r, seed, blossoms=True, leaf=LEAF) -> None:
    W, H = im.size
    boxes = [
        (cx - r, base_y - r, cx + r // 2 + 4, base_y + 8),
        (cx - r // 2 - 4, base_y - r - r // 3, cx + r // 2, base_y + 4),
        (cx - 2, base_y - r - r // 4, cx + r, base_y + 6),
    ]
    m = Image.new("L", (W, H), 0)
    for box in boxes:
        m = m_or(m, mask_ellipse((W, H), box))
    put_outlined(im, m, leaf, outline=rgb("#243c27"))
    inner = erode(m)
    put(
        im,
        m_and(inner, mask_ellipse((W, H), (cx - r, base_y - r // 3, cx + r // 3, base_y + 8))),
        rgb("#3c6b3d"),
    )
    put(
        im,
        m_and(
            inner,
            mask_ellipse((W, H), (cx - r // 4, base_y - r - r // 4, cx + r, base_y - r // 6)),
        ),
        rgb("#78ab50"),
    )
    put(
        im,
        m_and(
            inner,
            mask_ellipse((W, H), (cx, base_y - r - r // 5, cx + r // 2, base_y - r // 3)),
        ),
        rgb("#a6c96a"),
    )
    if blossoms:
        rng = random.Random(seed)
        for _ in range(5):
            bx = cx + rng.randrange(-r // 2, r // 2 + 1)
            by = base_y - rng.randrange(r // 3, r + r // 3)
            bd_bloom(
                im,
                bx,
                by,
                5,
                2.0,
                1.1,
                rng.choice((CREAM_HI, ROSE_HI, GOLD_HI)),
            )


def bd_boulder(im, cx, base_y, w, h, body=STONE, hi=STONE_HI, lo=STONE_LO) -> None:
    W, H = im.size
    pts = [
        (cx - w, base_y),
        (cx - w + 2, base_y - h + 2),
        (cx - w // 3, base_y - h),
        (cx + w // 3, base_y - h + 1),
        (cx + w - 2, base_y - h + 3),
        (cx + w, base_y),
    ]
    m = mask_poly((W, H), pts)
    put_outlined(im, m, body, outline=rgb("#4e4a42"))
    inner = erode(m)
    put(
        im,
        m_and(
            inner,
            mask_poly(
                (W, H),
                [
                    (cx - w + 3, base_y - 2),
                    (cx - w + 4, base_y - h + 4),
                    (cx - w // 3, base_y - h + 1),
                    (cx - 2, base_y - h + 3),
                    (cx - 2, base_y - 2),
                ],
            ),
        ),
        hi,
    )
    put(
        im,
        m_and(
            inner,
            mask_poly(
                (W, H),
                [
                    (cx + w // 4, base_y - h + 2),
                    (cx + w - 3, base_y - h + 4),
                    (cx + w - 1, base_y - 1),
                    (cx + 2, base_y - 1),
                ],
            ),
        ),
        lo,
    )


def grass_blades(im, rng, regions, colors, base_y=270) -> None:
    W, H = im.size
    d = ImageDraw.Draw(im)
    for x0, x1, base, count, hmin, hmax in regions:
        for _ in range(count):
            bx = rng.randrange(x0, x1)
            hh = rng.randrange(hmin, hmax)
            lean = rng.randrange(-hh // 2, hh // 2 + 1)
            col = colors[rng.randrange(len(colors))]
            d.line([(bx, base), (bx + lean // 2, base - hh // 2), (bx + lean, base - hh)], fill=col, width=1)
            if hh > 20 and rng.random() < 0.35:
                d.line([(bx + 1, base - hh + 2), (bx + 1, base - hh - 2)], fill=rgb("#b7cf7a"), width=1)


def finish(im: Image.Image) -> Image.Image:
    return im.resize((960, 540), Image.Resampling.NEAREST)


def starfield(im, rng, count, y0, y1, colors) -> None:
    W, H = im.size
    for _ in range(count):
        x = rng.randrange(2, W - 2)
        y = rng.randrange(y0, y1)
        col = colors[rng.randrange(len(colors))]
        im.putpixel((x, y), col)
        if rng.random() < 0.18:
            im.putpixel((x - 1, y), col)
            im.putpixel((x + 1, y), col)
            im.putpixel((x, y - 1), col)
            im.putpixel((x, y + 1), col)


# ---------------------------------------------------------------------------
# The seven remaining #29 environment backdrops
# ---------------------------------------------------------------------------


def backdrop_forest() -> Image.Image:
    W, H = 480, 270
    im = canvas(W, H)
    rng = random.Random(2211)
    bd_sky(
        im,
        [
            (0, 17, "#5e98a8"),
            (18, 34, "#6ea9b1"),
            (35, 51, "#84b9b4"),
            (52, 68, "#9fc8b4"),
            (69, 85, "#bdd8b2"),
            (86, 102, "#d8e4b2"),
            (103, H - 1, "#e7e6bc"),
        ],
    )
    bd_sun(im, 372, 44, GOLD_HI, CREAM_HI)
    bd_cloud(im, [(28, 24, 66, 38), (46, 16, 84, 36), (66, 22, 94, 40), (52, 32, 92, 46)])
    bd_cloud(im, [(180, 20, 210, 32), (194, 12, 230, 32), (214, 18, 246, 34)])
    bd_hill(im, 96, 4, 58, 0.4, 2, 22, 1.2, rgb("#65928c"), rgb("#7aa69a"))
    # distant tree line
    far = (rgb("#3f6a5e"), rgb("#568170"), rgb("#305148"), rgb("#264239"), rgb("#4a4034"), rgb("#332c24"))
    for x in range(6, 480, 22):
        bd_tree(im, x, 104 + rng.randrange(-3, 4), rng.randrange(5, 8), *far)
    # mid forest with a winding light clearing
    mid = (rgb("#3f7445"), rgb("#5b9653"), rgb("#2d5837"), rgb("#213f2c"), rgb("#4a3424"), rgb("#312217"))
    bd_hill(im, 118, 6, 46, 1.0, 2, 18, 0.4, rgb("#4d8349"), rgb("#659b55"))
    for x in range(-4, 490, 24):
        bd_tree(im, x + rng.randrange(-4, 5), 128 + rng.randrange(-4, 5), rng.randrange(9, 14), *mid)
    bd_hill(im, 162, 6, 52, 2.2, 2, 20, 0.7, rgb("#5f9a4d"), rgb("#78b05c"))
    # forest path
    path = mask_poly(
        (W, H),
        [
            (256, 120),
            (270, 138),
            (264, 154),
            (236, 170),
            (220, 190),
            (218, 212),
            (240, 236),
            (268, 256),
            (300, 272),
            (170, 272),
            (178, 252),
            (198, 232),
            (204, 210),
            (212, 188),
            (232, 170),
            (252, 152),
            (248, 136),
            (242, 122),
        ],
    )
    put(im, path, rgb("#8a6a45"))
    inner_path = mask_poly(
        (W, H),
        [
            (252, 124),
            (262, 139),
            (256, 153),
            (232, 170),
            (216, 190),
            (214, 210),
            (234, 234),
            (264, 256),
            (290, 270),
            (188, 270),
            (194, 252),
            (208, 232),
            (210, 212),
            (220, 190),
            (238, 170),
            (254, 151),
            (256, 137),
            (250, 124),
        ],
    )
    put(im, inner_path, rgb("#b08a5b"))
    for _ in range(90):
        px, py = rng.randrange(196, 286), rng.randrange(140, 270)
        if inner_path.getpixel((px, py)):
            im.putpixel((px, py), rng.choice((rgb("#c59e6c"), rgb("#987346"), rgb("#d2b07d"))))
    # near trees and undergrowth
    near = (rgb("#356a3f"), rgb("#4e8b4a"), rgb("#234a30"), rgb("#193423"), rgb("#4b3424"), rgb("#302016"))
    for x, base, r in [(40, 182, 18), (118, 196, 15), (356, 190, 17), (430, 180, 20), (470, 214, 16)]:
        bd_tree(im, x, base, r, *near)
    bd_oak(
        im,
        34,
        250,
        150,
        [(-10, 66, 58, 126), (12, 52, 76, 118), (34, 68, 94, 128), (8, 96, 62, 152)],
        [(38, 60, 68, 96)], [(0, 108, 42, 150)], [(44, 66, 58, 82)], 931, tw=22,
    )
    bd_oak(
        im,
        462,
        238,
        142,
        [(426, 70, 490, 126), (442, 54, 500, 114), (458, 74, 512, 130), (430, 100, 486, 148)],
        [(458, 62, 488, 90)], [(424, 110, 468, 146)], [(470, 70, 484, 84)], 932, tw=20,
    )
    bd_bush(im, 180, 258, 30, 933)
    bd_bush(im, 320, 262, 26, 934, blossoms=False)
    for fx, fy, petal in [
        (96, 240, CREAM_HI),
        (152, 252, ROSE_HI),
        (354, 246, GOLD_HI),
        (402, 253, CREAM_HI),
        (274, 258, ROSE_HI),
    ]:
        for k in range(2, 8):
            if fy + k < H:
                im.putpixel((fx, fy + k), rgb("#2f5a33"))
        bd_bloom(im, fx, fy, 5, 2.2, 1.2, petal, GOLD_HI)
    # mushrooms and light specks
    for mx, my, cap in [(206, 214, TERRA), (292, 232, GOLD), (244, 248, TERRA_HI)]:
        put(im, mask_rect((W, H), (mx - 1, my, mx + 1, my + 5)), CREAM_LO)
        put_outlined(im, mask_ellipse((W, H), (mx - 5, my - 4, mx + 5, my + 1)), cap)
        put(im, mask_rect((W, H), (mx - 2, my - 3, mx - 2, my - 3)), CREAM_HI)
    for _ in range(80):
        x, y = rng.randrange(20, 460), rng.randrange(120, 262)
        if rng.random() < 0.5:
            im.putpixel((x, y), rgb("#e8f2a6"))
    grass_blades(
        im,
        rng,
        [(0, 480, 272, 120, 8, 30), (0, 120, 258, 40, 6, 20), (400, 480, 250, 30, 6, 20)],
        [rgb("#1f4630"), rgb("#2f6238"), rgb("#468744"), rgb("#69a457")],
    )
    return finish(im)


def backdrop_cave() -> Image.Image:
    W, H = 480, 270
    im = canvas(W, H)
    rng = random.Random(2212)
    band_cols = ["#10161f", "#141d27", "#19242e", "#1f2c36", "#26363e", "#2d4046", "#33474b"]
    bd_sky(im, [(i * 40, (i + 1) * 40 - 1, c) for i, c in enumerate(band_cols)])
    # light shaft from the cave mouth
    shaft = mask_poly((W, H), [(176, 0), (238, 0), (330, 190), (244, 190)])
    put(im, m_and(shaft, mask_poly((W, H), [(176, 0), (238, 0), (324, 162), (248, 162)])), rgb("#4f6465"))
    shaft2 = mask_poly((W, H), [(192, 0), (222, 0), (292, 150), (250, 150)])
    put(im, shaft2, rgb("#6b807a"))
    # rock ceiling stalactites
    for x in range(-10, 500, rng.randrange(16, 26)):
        w = rng.randrange(10, 24)
        h = rng.randrange(22, 70)
        pts = [(x, 0), (x + w, 0), (x + w // 2 + rng.randrange(-4, 5), h)]
        m = mask_poly((W, H), pts)
        put_outlined(im, m, rgb("#2a333c"), outline=rgb("#0c1117"))
        put(im, m_and(erode(m), mask_poly((W, H), [(x + 2, 0), (x + w // 2, h - 4), (x + 2, 0)])), rgb("#3d4a53"))
    # far rocky walls
    for side in (-1, 1):
        xs = [0, 70, 110, 128] if side == -1 else [W - 1, W - 70, W - 110, W - 128]
        pts = [(xs[0], 120), (xs[0], H), (xs[3], H), (xs[2], 146), (xs[1], 112)]
        m = mask_poly((W, H), pts)
        put(im, m, rgb("#222d35"))
        put(im, m_and(erode(m), mask_poly((W, H), [(xs[0], 150), (xs[1], 120), (xs[2], 150), (xs[0], H)])), rgb("#2c3942"))
    # floor
    floor = mask_poly((W, H), [(0, 176), (48, 160), (108, 172), (162, 160), (236, 174), (300, 162), (372, 174), (432, 158), (W, 172), (W, H), (0, H)])
    put(im, floor, rgb("#1b252a"))
    put(im, m_and(floor, mask_poly((W, H), [(0, 206), (120, 188), (240, 208), (360, 188), (W, 204), (W, H), (0, H)])), rgb("#232f34"))
    # underground pool
    pool = mask_ellipse((W, H), (286, 200, 454, 264))
    put(im, pool, rgb("#173a52"))
    put(im, m_and(pool, mask_ellipse((W, H), (300, 206, 440, 246))), rgb("#215a76"))
    for y in range(210, 262, 8):
        for x in range(292, 448, 9):
            if pool.getpixel((x, y)):
                im.putpixel((x + (y // 8) % 3, y), rgb("#4a8fa6"))
    # crystal clusters
    def crystal(cx, cy, scale, color, hi):
        for dx, hh, ww in [(-10, 34, 9), (0, 48, 12), (11, 30, 8), (20, 22, 7)]:
            x = cx + dx * scale
            pts = [(x - ww, cy), (x, cy - hh), (x + ww, cy)]
            m = mask_poly((W, H), pts)
            put_outlined(im, m, color, outline=rgb("#0e1a22"))
            put(im, m_and(erode(m), mask_poly((W, H), [(x - 1, cy - hh + 4), (x + 1, cy - 4), (x - ww + 2, cy)])), hi)

    crystal(128, 218, 1.0, rgb("#2f8ba0"), ICE_HI)
    crystal(64, 206, 0.8, rgb("#5d5fb0"), rgb("#9a9be8"))
    crystal(392, 220, 0.7, rgb("#3b8f7a"), rgb("#8fd6b4"))
    # glowing dots
    for _ in range(34):
        x, y = rng.randrange(8, 472), rng.randrange(70, 250)
        im.putpixel((x, y), rng.choice((ICE, rgb("#7fc0c8"), rgb("#b9a6dd"))))
    # boulders
    for cx, by, w, h in [(194, 230, 16, 12), (246, 224, 12, 9), (48, 246, 20, 14), (452, 242, 18, 12)]:
        bd_boulder(im, cx, by, w, h, rgb("#3a454c"), rgb("#56656d"), rgb("#222b30"))
    # foreground rim
    rim = mask_poly((W, H), [(0, H), (0, 250), (60, 244), (130, 258), (214, 246), (284, 262), (360, 250), (444, 260), (W, 246), (W, H)])
    put(im, rim, rgb("#131b20"))
    return finish(im)


def backdrop_water() -> Image.Image:
    W, H = 480, 270
    im = canvas(W, H)
    rng = random.Random(2213)
    bd_sky(
        im,
        [
            (0, 17, "#4f8fc4"),
            (18, 34, "#62a2d0"),
            (35, 51, "#78b5da"),
            (52, 68, "#90c7e0"),
            (69, 85, "#acd7e3"),
            (86, 102, "#c9e4dd"),
            (103, H - 1, "#e7e9cc"),
        ],
    )
    bd_sun(im, 96, 48, GOLD_HI, CREAM_HI)
    bd_cloud(im, [(128, 26, 168, 42), (148, 18, 190, 40), (170, 26, 206, 44), (158, 36, 200, 50)])
    bd_cloud(im, [(286, 22, 318, 34), (300, 14, 340, 34), (322, 20, 360, 36)])
    bd_cloud(im, [(396, 40, 426, 52), (410, 32, 446, 50), (428, 38, 462, 52)])
    # distant islands
    bd_hill(im, 116, 4, 60, 0.4, 1.5, 18, 1.6, rgb("#6a9a8c"), rgb("#84b3a1"))
    # sea
    sea = mask_rect((W, H), (0, 122, W - 1, 206))
    put(im, sea, rgb("#2f7eae"))
    put(im, m_and(sea, mask_rect((W, H), (0, 122, W - 1, 142))), rgb("#3c8fbd"))
    put(im, m_and(sea, mask_rect((W, H), (0, 164, W - 1, 188))), rgb("#28719c"))
    for y in range(126, 204, 5):
        start = (y * 7) % 17
        for x in range(start, W, 17):
            if rng.random() < 0.8:
                put(im, mask_rect((W, H), (x, y, x + rng.randrange(4, 12), y)), rgb("#7fc0da"))
        if rng.random() < 0.5:
            put(im, mask_rect((W, H), (0, y + 2, W - 1, y + 2)), rgb("#3b90ba"))
    # far whitecaps
    for _ in range(40):
        x, y = rng.randrange(4, 470), rng.randrange(128, 196)
        put(im, mask_rect((W, H), (x, y, x + 2, y)), CREAM_HI)
    # beach and rocky headland
    beach = mask_poly((W, H), [(0, 198), (80, 190), (160, 200), (246, 188), (330, 198), (410, 190), (W, 202), (W, H), (0, H)])
    put(im, beach, rgb("#d8b77a"))
    put(im, m_and(beach, mask_poly((W, H), [(0, 222), (120, 210), (240, 226), (360, 210), (W, 224), (W, H), (0, H)])), rgb("#c29a5c"))
    sea_edge = mask_lines(
        (W, H),
        [[(0, 199), (80, 191), (160, 201), (246, 189), (330, 199), (410, 191), (W, 203)]],
        width=3,
    )
    put(im, sea_edge, rgb("#dff2e8"))
    # pier on the left
    for i in range(7):
        x = 18 + i * 26
        put_outlined(im, mask_rect((W, H), (x, 148, x + 5, 162)), WOOD_LO)
    put_outlined(im, mask_rect((W, H), (8, 144, 190, 150)), WOOD)
    put(im, mask_rect((W, H), (8, 144, 190, 146)), WOOD_HI)
    # palm tree right
    put_outlined(im, mask_poly((W, H), [(402, 216), (410, 150), (418, 150), (426, 216)]), WOOD)
    put(im, mask_poly((W, H), [(412, 156), (406, 151), (412, 150), (416, 154), (422, 150), (428, 152), (420, 158)]), LEAF)
    for ang, length in [(-2.6, 38), (-2.1, 44), (-1.5, 46), (-1.0, 42), (-0.5, 36), (2.8, 30)]:
        ex, ey = round(416 + math.cos(ang) * length), round(154 + math.sin(ang) * length)
        mx, my = round(416 + math.cos(ang) * length * 0.55), round(154 + math.sin(ang) * length * 0.55 - 8)
        m = mask_lines((W, H), [[(416, 154), (mx, my), (ex, ey)]], width=5)
        put_outlined(im, m, LEAF, outline=rgb("#244a32"))
        put(im, mask_lines((W, H), [[(416, 154), (mx, my - 3), (ex, ey - 2)]], width=1), LEAF_LT)
    # rocks and shells
    bd_boulder(im, 90, 224, 16, 12, rgb("#777a76"), rgb("#a2a59c"), rgb("#4e514e"))
    bd_boulder(im, 140, 240, 10, 8, rgb("#777a76"), rgb("#a2a59c"), rgb("#4e514e"))
    bd_boulder(im, 344, 244, 20, 14, rgb("#777a76"), rgb("#a2a59c"), rgb("#4e514e"))
    for sx, sy in [(232, 238), (300, 228), (384, 254), (58, 252), (430, 236)]:
        put_outlined(im, mask_ellipse((W, H), (sx - 4, sy - 3, sx + 4, sy + 2)), CREAM, outline=rgb("#a17e52"))
        put(im, mask_rect((W, H), (sx - 1, sy - 2, sx, sy - 1)), ROSE_HI)
    # dune tufts
    grass_blades(
        im,
        rng,
        [(0, 480, 272, 80, 8, 24), (0, 140, 258, 20, 6, 16)],
        [rgb("#7f9c57"), rgb("#93894c"), rgb("#5f7f45")],
    )
    return finish(im)


def backdrop_snow() -> Image.Image:
    W, H = 480, 270
    im = canvas(W, H)
    rng = random.Random(2214)
    bd_sky(
        im,
        [
            (0, 19, "#6d86b0"),
            (20, 39, "#8199c0"),
            (40, 59, "#9cb0d0"),
            (60, 79, "#b9c8dd"),
            (80, 99, "#d4dce6"),
            (100, 119, "#e8edf1"),
            (120, H - 1, "#f2f6f5"),
        ],
    )
    # aurora ribbons
    for i, (y0, col) in enumerate([(18, rgb("#9fe3c0")), (30, rgb("#b9c6ff")), (42, rgb("#9fe3d6"))]):
        for x in range(0, W, 2):
            y = y0 + int(8 * math.sin(x / 50 + i * 1.4)) + (x // 26) % 5
            if 0 <= y < H - 2:
                im.putpixel((x, y), col)
                im.putpixel((x + 1, y + 1), mix(col, rgb("#dbe8f4"), 0.35))
    # distant mountains
    far = [(0, 132), (34, 96), (74, 114), (112, 78), (150, 108), (196, 88), (232, 120), (286, 82), (324, 110), (366, 90), (410, 114), (448, 88), (W, 124), (W, H), (0, H)]
    m = mask_poly((W, H), far)
    put_outlined(im, m, rgb("#7d93ad"), outline=rgb("#5d7188"))
    caps = mask_poly(
        (W, H),
        [
            (34, 96), (50, 106), (40, 110), (26, 104),
            (112, 78), (132, 96), (118, 102), (102, 94),
            (196, 88), (216, 104), (200, 108), (184, 98),
            (286, 82), (308, 100), (292, 106), (274, 94),
            (366, 90), (386, 106), (368, 110), (352, 98),
            (448, 88), (468, 104), (450, 108), (434, 96),
        ],
    )
    put(im, m_and(caps, m), SNOW)
    # mid snow hills
    bd_hill(im, 148, 5, 52, 0.3, 2, 20, 0.7, rgb("#d8e3e8"), rgb("#f2f6f6"))
    # frozen lake
    lake = mask_ellipse((W, H), (250, 168, 440, 226))
    put(im, lake, rgb("#9fc4d4"))
    put(im, m_and(lake, mask_ellipse((W, H), (270, 174, 420, 208))), rgb("#b9dbe6"))
    for y in range(178, 226, 9):
        for x in range(252, 440, 13):
            if lake.getpixel((x, y)):
                im.putpixel((x + (y // 9) % 3, y), rgb("#d8f3fa"))
                im.putpixel((x + 3, y + 3), rgb("#86afc3"))
    # snow pines
    def pine(cx, base_y, h, w):
        for layer, (yoff, scale) in enumerate([(0, 1.0), (h * 0.22, 0.84), (h * 0.44, 0.66)]):
            top = base_y - h + yoff
            bottom = base_y - h * 0.18 + yoff
            half = (w * scale) / 2
            pts = [(cx, top), (cx - half, bottom), (cx + half, bottom)]
            m = mask_poly((W, H), pts)
            put_outlined(im, m, rgb("#2f5a52"), outline=rgb("#1e3a36"))
            put(im, m_and(erode(m), mask_poly((W, H), [(cx, top + 4), (cx - half + 4, bottom - 2), (cx, bottom - 4), (cx + half - 4, bottom - 2)])), rgb("#e9f3f4"))
        put(im, mask_rect((W, H), (cx - 2, base_y - h * 0.2, cx + 2, base_y)), rgb("#4a3a2a"))

    for cx, by, h, w in [(44, 232, 94, 56), (92, 244, 74, 44), (150, 238, 84, 50), (330, 222, 62, 38), (460, 238, 88, 54), (410, 246, 66, 40)]:
        pine(cx, by, h, w)
    # snowdrifts and sparkles
    for cx, cy, rx, ry in [(180, 250, 90, 16), (380, 248, 110, 18), (260, 266, 180, 14)]:
        put(im, mask_ellipse((W, H), (cx - rx, cy - ry, cx + rx, cy + ry)), rgb("#f7fbfb"))
    for _ in range(90):
        x, y = rng.randrange(8, 472), rng.randrange(150, 262)
        if rng.random() < 0.5:
            im.putpixel((x, y), CREAM_HI)
        else:
            im.putpixel((x, y), rgb("#c9dde8"))
    # boulders under snow
    bd_boulder(im, 210, 240, 15, 11, rgb("#7d858d"), rgb("#b7c0c7"), rgb("#5a646c"))
    bd_boulder(im, 270, 252, 10, 8, rgb("#7d858d"), rgb("#b7c0c7"), rgb("#5a646c"))
    grass_blades(
        im,
        rng,
        [(0, 480, 272, 50, 6, 18)],
        [rgb("#f0f7f7"), rgb("#d2e2e8"), rgb("#a9c2cf")],
    )
    return finish(im)


def backdrop_volcanic() -> Image.Image:
    W, H = 480, 270
    im = canvas(W, H)
    rng = random.Random(2215)
    bd_sky(
        im,
        [
            (0, 20, "#4a3038"),
            (21, 41, "#633a3a"),
            (42, 62, "#80463c"),
            (63, 83, "#a2563d"),
            (84, 104, "#c26a41"),
            (105, 125, "#db8447"),
            (126, H - 1, "#e8a052"),
        ],
    )
    # ash clouds
    bd_cloud(im, [(24, 22, 78, 44), (52, 14, 104, 40), (82, 24, 128, 46), (62, 38, 120, 54)], base=rgb("#8a6660"), shade=rgb("#5b4040"), hi=rgb("#c9a090"))
    bd_cloud(im, [(300, 30, 350, 48), (330, 20, 384, 46), (362, 28, 406, 50)], base=rgb("#7d5a56"), shade=rgb("#4d3436"), hi=rgb("#b89082"))
    # volcano
    volcano = mask_poly((W, H), [(132, 178), (206, 72), (218, 86), (232, 70), (262, 90), (336, 180)])
    put_outlined(im, volcano, rgb("#52362f"), outline=rgb("#2c1c19"))
    put(im, m_and(erode(volcano), mask_poly((W, H), [(206, 74), (218, 88), (230, 74), (246, 96), (214, 122), (184, 104)])), rgb("#6b4638"))
    put(im, m_and(erode(volcano), mask_poly((W, H), [(232, 78), (252, 100), (250, 128), (228, 110), (218, 94)])), rgb("#8a5540"))
    # crater glow and lava flows
    put(im, mask_ellipse((W, H), (206, 66, 238, 78)), LAVA)
    put(im, mask_ellipse((W, H), (212, 68, 232, 76)), LAVA_HI)
    for pts in [
        [(218, 78), (210, 104), (222, 122), (216, 150), (232, 176)],
        [(228, 78), (240, 100), (236, 126), (252, 154), (258, 178)],
        [(212, 82), (196, 110), (200, 134)],
    ]:
        m = mask_lines((W, H), [pts], width=5)
        put(im, m, rgb("#b5371e"))
        put(im, mask_lines((W, H), [pts], width=2), LAVA_HI)
    # smoke plume
    for i in range(8):
        x, y = 218 + i * 3, 66 - i * 8
        r = 12 + i * 3
        put(im, mask_ellipse((W, H), (x - r, y - r, x + r, y + r)), mix(rgb("#6f5652"), rgb("#c2a79b"), i / 9))
    # ground
    ground = mask_poly((W, H), [(0, 178), (110, 166), (200, 180), (290, 164), (380, 180), (W, 166), (W, H), (0, H)])
    put(im, ground, rgb("#3a2a26"))
    put(im, m_and(ground, mask_poly((W, H), [(0, 212), (150, 198), (280, 218), (400, 198), (W, 214), (W, H), (0, H)])), rgb("#4a3229"))
    # lava pools
    for cx, cy, rx, ry in [(92, 238, 54, 14), (360, 252, 78, 18), (250, 226, 22, 8)]:
        put(im, mask_ellipse((W, H), (cx - rx - 3, cy - ry - 2, cx + rx + 3, cy + ry + 2)), rgb("#2a1d1a"))
        put(im, mask_ellipse((W, H), (cx - rx, cy - ry, cx + rx, cy + ry)), LAVA)
        put(im, mask_ellipse((W, H), (cx - rx + 8, cy - ry + 3, cx + rx - 12, cy - 1)), LAVA_HI)
        for x in range(cx - rx + 4, cx + rx - 4, 7):
            im.putpixel((x, cy + (x % 3) - 1), rgb("#ffe07a"))
    # cracked earth
    cracks = [
        [(20, 206), (52, 212), (70, 224)],
        [(116, 196), (140, 204), (156, 216)],
        [(210, 204), (232, 216), (252, 212)],
        [(300, 196), (320, 208), (346, 202)],
        [(404, 212), (430, 224), (468, 220)],
    ]
    put(im, mask_lines((W, H), cracks, width=2), rgb("#1e1412"))
    # jagged rocks
    for cx, by, w, h in [(30, 226, 18, 26), (168, 220, 14, 22), (300, 236, 20, 18), (448, 230, 16, 24)]:
        pts = [(cx - w, by), (cx - w + 4, by - h + 8), (cx - w // 3, by - h), (cx + w // 4, by - h + 4), (cx + w, by)]
        m = mask_poly((W, H), pts)
        put_outlined(im, m, rgb("#3d2f2b"), outline=rgb("#1f1614"))
        put(im, m_and(erode(m), mask_poly((W, H), [(cx - w + 4, by - 2), (cx - w // 3, by - h + 4), (cx - 1, by - h + 8), (cx - 2, by - 2)])), rgb("#5a423a"))
    # embers
    for _ in range(30):
        x, y = rng.randrange(8, 472), rng.randrange(80, 200)
        im.putpixel((x, y), rng.choice((LAVA_HI, rgb("#ff7a3a"), rgb("#ffd27a"))))
    return finish(im)


def backdrop_ruins() -> Image.Image:
    W, H = 480, 270
    im = canvas(W, H)
    rng = random.Random(2216)
    bd_sky(
        im,
        [
            (0, 18, "#3e3c66"),
            (19, 36, "#55507f"),
            (37, 54, "#706695"),
            (55, 72, "#8e7fa8"),
            (73, 90, "#b095b2"),
            (91, 108, "#d0aeb4"),
            (109, H - 1, "#e8c9b4"),
        ],
    )
    bd_sun(im, 366, 100, rgb("#fff0c6"), rgb("#f2c9a0"))
    bd_cloud(im, [(40, 34, 86, 50), (64, 26, 112, 48), (92, 34, 132, 52)], base=rgb("#c9b6c9"), shade=rgb("#9b86a6"), hi=rgb("#f2e6e8"))
    bd_cloud(im, [(230, 42, 274, 58), (250, 34, 298, 56)], base=rgb("#c9b6c9"), shade=rgb("#9b86a6"), hi=rgb("#f2e6e8"))
    # distant hills
    bd_hill(im, 132, 4, 58, 0.6, 2, 18, 1.2, rgb("#5e5b78"), rgb("#747090"))
    # stone plaza
    plaza = mask_poly((W, H), [(0, 186), (90, 172), (180, 186), (270, 170), (360, 184), (450, 170), (W, 184), (W, H), (0, H)])
    put(im, plaza, rgb("#7c7466"))
    put(im, m_and(plaza, mask_rect((W, H), (0, 214, W - 1, H - 1))), rgb("#6a6358"))
    # plaza stones
    for y in range(188, 270, 16):
        for x in range((y // 16) % 2 * 18, W, 44):
            put(im, mask_rect((W, H), (x, y, x + 1, min(269, y + 14))), rgb("#8e8577"))
    # main arch
    arch_outer = mask_poly(
        (W, H),
        [(198, 184), (198, 96), (210, 72), (240, 60), (270, 72), (282, 96), (282, 184), (256, 184), (256, 108), (244, 86), (226, 86), (214, 108), (214, 184)],
    )
    put_outlined(im, arch_outer, rgb("#9a8f7c"), outline=rgb("#4c463c"))
    put(im, m_and(erode(arch_outer), mask_poly((W, H), [(214, 180), (214, 108), (226, 88), (236, 88), (222, 112), (222, 180)])), rgb("#b8ac95"))
    put(im, m_and(erode(arch_outer), mask_lines((W, H), [[(210, 120), (210, 170)], [(268, 110), (268, 176)]])), rgb("#6f6758"))
    # broken pillars
    def pillar(cx, top, bottom, w):
        body = mask_rect((W, H), (cx - w, top, cx + w, bottom))
        put_outlined(im, body, rgb("#a29682"), outline=rgb("#4c463c"))
        inner = erode(body)
        put(im, m_and(inner, mask_rect((W, H), (cx - w + 2, top + 4, cx - w + 4, bottom - 4))), rgb("#c2b69e"))
        put(im, m_and(inner, mask_rect((W, H), (cx + w - 4, top + 4, cx + w - 2, bottom - 4))), rgb("#7d7462"))
        for y in range(top + 8, bottom - 4, 18):
            put(im, m_and(inner, mask_rect((W, H), (cx - w + 1, y, cx + w - 1, y + 1))), rgb("#8a806c"))
        put(im, mask_rect((W, H), (cx - w - 4, top - 5, cx + w + 4, top + 1)), rgb("#b8ac95"))
        put(im, mask_rect((W, H), (cx - w - 2, top - 2, cx + w + 2, top)), rgb("#d2c6aa"))

    pillar(112, 114, 224, 13)
    pillar(368, 96, 220, 14)
    pillar(432, 138, 226, 11)
    # fallen blocks and rubble
    for cx, cy, w, h in [(66, 242, 22, 12), (160, 250, 18, 10), (310, 246, 26, 12), (396, 250, 18, 10), (190, 238, 12, 8)]:
        m = mask_rect((W, H), (cx - w, cy - h, cx + w, cy), radius=3)
        put_outlined(im, m, rgb("#8c8371"), outline=rgb("#4c463c"))
        put(im, m_and(erode(m), mask_rect((W, H), (cx - w + 3, cy - h + 2, cx + w - 3, cy - h + 3))), rgb("#b2a68f"))
    # vines and moss
    for ox, top in [(112, 114), (368, 96), (282, 100), (198, 110)]:
        for k in range(4):
            x = ox + (k - 2) * 7
            seg = [(x, top), (x + 4, top + 28), (x - 2, top + 54), (x + 3, top + 80)]
            put(im, mask_lines((W, H), [seg], width=2), rgb("#4f7f43"))
            for px, py in [(x + 4, top + 28), (x - 2, top + 54), (x + 3, top + 80)]:
                put(im, mask_ellipse((W, H), (px - 3, py - 2, px + 3, py + 2)), LEAF)
    for cx, cy, rx, ry in [(112, 224, 26, 6), (368, 220, 30, 6), (432, 226, 20, 5), (60, 244, 40, 8)]:
        put(im, mask_ellipse((W, H), (cx - rx, cy - ry, cx + rx, cy + ry)), rgb("#4f7f43"))
    # grass and flowers
    for fx, fy, petal in [(176, 244, ROSE_HI), (300, 236, GOLD_HI), (278, 254, CREAM_HI), (458, 246, ROSE_HI), (28, 236, GOLD_HI)]:
        for k in range(2, 8):
            if fy + k < H:
                im.putpixel((fx, fy + k), rgb("#3a6339"))
        bd_bloom(im, fx, fy, 5, 2.2, 1.2, petal, GOLD_HI)
    grass_blades(
        im,
        rng,
        [(0, 480, 272, 90, 6, 22), (0, 120, 248, 30, 5, 15), (360, 480, 250, 24, 5, 15)],
        [rgb("#3d6a3e"), rgb("#4f7f43"), rgb("#6a974f")],
    )
    # fireflies
    for _ in range(26):
        x, y = rng.randrange(10, 470), rng.randrange(110, 240)
        im.putpixel((x, y), rgb("#f2e3a0"))
    return finish(im)


def backdrop_anomaly() -> Image.Image:
    W, H = 480, 270
    im = canvas(W, H)
    rng = random.Random(2217)
    bd_sky(
        im,
        [
            (0, 18, "#12102e"),
            (19, 36, "#191540"),
            (37, 54, "#241b58"),
            (55, 72, "#33246e"),
            (73, 90, "#493181"),
            (91, 108, "#65408e"),
            (109, H - 1, "#84528f"),
        ],
    )
    starfield(im, rng, 150, 2, 150, [CREAM_HI, rgb("#9fd8ff"), rgb("#e3b8ff"), rgb("#ffe58a")])
    # rift rings
    for r, col in [(96, rgb("#2b2268")), (88, rgb("#3d2d8f")), (80, rgb("#5840b0")), (72, rgb("#7c5bd1")), (64, rgb("#b18cf0")), (56, rgb("#e2c6ff"))]:
        ring = m_sub(mask_ellipse((W, H), (240 - r, 120 - r, 240 + r, 120 + r)), mask_ellipse((W, H), (240 - r + 5, 120 - r + 5, 240 + r - 5, 120 + r - 5)))
        put(im, ring, col)
    # rift core and shards
    for i in range(12):
        ang = i * math.pi / 6 + 0.3
        r1, r2 = 18, 50
        x1, y1 = round(240 + math.cos(ang) * r1), round(120 + math.sin(ang) * r1)
        x2, y2 = round(240 + math.cos(ang) * r2), round(120 + math.sin(ang) * r2)
        put(im, mask_lines((W, H), [[(x1, y1), (x2, y2)]], width=2), rgb("#f0dcff"))
    put(im, mask_ellipse((W, H), (228, 108, 252, 132)), rgb("#fff2ff"))
    put(im, mask_ellipse((W, H), (234, 114, 246, 126)), rgb("#d0a8ff"))
    # floating islands
    def island(cx, cy, rx, ry, seed):
        body = mask_ellipse((W, H), (cx - rx, cy - ry, cx + rx, cy + ry))
        put_outlined(im, body, rgb("#4a3b62"), outline=rgb("#1d1430"))
        put(im, m_and(erode(body), mask_ellipse((W, H), (cx - rx + 4, cy - ry + 2, cx + rx - 6, cy - 1))), rgb("#6f5890"))
        spike = mask_poly((W, H), [(cx - rx // 2, cy + ry - 2), (cx, cy + ry + 22), (cx + rx // 2, cy + ry - 2)])
        put_outlined(im, spike, rgb("#3a2d50"), outline=rgb("#1d1430"))
        prng = random.Random(seed)
        for _ in range(10):
            px, py = cx + prng.randrange(-rx + 6, rx - 5), cy - ry + prng.randrange(2, max(4, ry * 2 - 4))
            if 0 <= px < W and 0 <= py < H:
                im.putpixel((px, py), rgb("#9fe3c0"))

    island(92, 88, 34, 12, 31)
    island(386, 74, 40, 14, 32)
    island(404, 170, 28, 10, 33)
    # portal pillars/crystals
    for cx, base, h in [(60, 190, 52), (420, 204, 64), (300, 208, 40)]:
        pts = [(cx - 8, base), (cx - 4, base - h), (cx, base - h - 12), (cx + 4, base - h), (cx + 8, base)]
        m = mask_poly((W, H), pts)
        put_outlined(im, m, rgb("#5a3f95"), outline=rgb("#1d1430"))
        put(im, m_and(erode(m), mask_lines((W, H), [[(cx, base - h), (cx, base - 4)]], width=1)), rgb("#c9a6ff"))
    # ground platform
    ground = mask_poly((W, H), [(0, 196), (60, 182), (150, 194), (240, 180), (330, 194), (420, 182), (W, 196), (W, H), (0, H)])
    put(im, ground, rgb("#2a2044"))
    put(im, m_and(ground, mask_poly((W, H), [(0, 226), (140, 212), (280, 232), (420, 214), (W, 228), (W, H), (0, H)])), rgb("#3a2c5c"))
    # glowing cracks
    cracks = [
        [(24, 236), (68, 226), (88, 240)],
        [(150, 220), (184, 232), (206, 224)],
        [(280, 246), (318, 236), (344, 248)],
        [(396, 224), (432, 236), (470, 228)],
        [(220, 256), (252, 248), (278, 260)],
    ]
    put(im, mask_lines((W, H), cracks, width=2), rgb("#b18cf0"))
    put(im, mask_lines((W, H), cracks, width=1), rgb("#f0dcff"))
    # floating debris
    for _ in range(32):
        x, y = rng.randrange(20, 460), rng.randrange(90, 230)
        size = rng.randrange(2, 6)
        pts = [(x, y - size), (x + size, y), (x, y + size), (x - size, y)]
        put(im, mask_poly((W, H), pts), rng.choice((rgb("#5b47a0"), rgb("#8a6ad6"), rgb("#c9a6ff"))))
    return finish(im)


# ---------------------------------------------------------------------------
# T0 UI screen art (27 screens, 640x360)
# ---------------------------------------------------------------------------

SCREEN_W, SCREEN_H = 640, 360

SCREEN_ART = [
    ("title", "#e8b84b", "crest"),
    ("save-list", "#dbc79a", "scroll"),
    ("name-entry", "#d66a7a", "quill"),
    ("starter-select", "#6fae5a", "orbs"),
    ("intro", "#86c5e0", "crest"),
    ("pause", "#8aa9b8", "bars"),
    ("party", "#c4593a", "orbs"),
    ("pokedex", "#d15980", "book"),
    ("bag", "#c98a52", "satchel"),
    ("storage", "#b0822f", "crate"),
    ("map", "#5fa8cf", "compass"),
    ("journal", "#a86b9a", "ledger"),
    ("shop", "#f8d87a", "coin"),
    ("healing", "#f09aa2", "heart"),
    ("battle", "#e37a4d", "swords"),
    ("dialogue", "#a9dce8", "bubble"),
    ("message-log", "#dbc79a", "scroll"),
    ("save-menu", "#e8b84b", "disc"),
    ("settings", "#a4b6ca", "gear"),
    ("download-all-content", "#6ba6de", "cloud"),
    ("credits", "#f8d87a", "medal"),
    ("certificate", "#86b34f", "certificate"),
    ("recovery", "#e37a4d", "shield"),
    ("tutorial", "#f0c548", "bulb"),
    ("evolution-confirm", "#bfe3ee", "twin"),
    ("move-learning", "#f088a6", "cards"),
    ("evolution", "#a86b9a", "swirl"),
]


def screen_backdrop(accent: Image.Image, motif: str) -> Image.Image:
    S = (SCREEN_W, SCREEN_H)
    im = canvas(*S, BG0)
    # Dithered dark gradient inside the screen.
    bands = [
        (0, 44, "#17110d"),
        (45, 89, "#1c150f"),
        (90, 133, "#211811"),
        (134, 178, "#251b14"),
        (179, 222, "#281d16"),
        (223, 267, "#241a14"),
        (268, 311, "#201711"),
        (312, 359, "#18120d"),
    ]
    for y0, y1, col in bands:
        put(im, mask_rect(S, (0, y0, SCREEN_W - 1, y1)), rgb(col))
    for i in range(len(bands) - 1):
        y = bands[i][1] + 1
        ca, cb = rgb(bands[i][2]), rgb(bands[i + 1][2])
        for x in range(SCREEN_W):
            if (x + y) % 2 == 0:
                im.putpixel((x, y), cb)
            else:
                im.putpixel((x, y + 1), cb)
    # Subtle diagonal weave in the centre.
    for y in range(20, SCREEN_H - 20, 8):
        for x in range(20 + (y % 16), SCREEN_W - 20, 16):
            im.putpixel((x, y), mix(rgb("#281d16"), accent, 0.16))
    # Outer frame: ink, wood, brass, accent line.
    outer = mask_rect(S, (0, 0, SCREEN_W - 1, SCREEN_H - 1))
    put(im, outer, FRAME_INK)
    put(im, m_sub(mask_rect(S, (3, 3, SCREEN_W - 4, SCREEN_H - 4)), mask_rect(S, (11, 11, SCREEN_W - 12, SCREEN_H - 12))), FRAME_WOOD)
    put(im, m_sub(mask_rect(S, (6, 6, SCREEN_W - 7, SCREEN_H - 7)), mask_rect(S, (8, 8, SCREEN_W - 9, SCREEN_H - 9))), FRAME_BRASS_HI)
    put(im, m_sub(mask_rect(S, (9, 9, SCREEN_W - 10, SCREEN_H - 10)), mask_rect(S, (12, 12, SCREEN_W - 13, SCREEN_H - 13))), mix(FRAME_BRASS, accent, 0.45))
    # Corner ornaments.
    for cx, cy, sx, sy in [(20, 20, 1, 1), (SCREEN_W - 21, 20, -1, 1), (20, SCREEN_H - 21, 1, -1), (SCREEN_W - 21, SCREEN_H - 21, -1, -1)]:
        leaf = mask_poly(
            S,
            [(cx, cy), (cx + 16 * sx, cy + 3 * sy), (cx + 12 * sx, cy + 12 * sy), (cx + 3 * sx, cy + 16 * sy)],
        )
        put_outlined(im, leaf, mix(FRAME_BRASS, accent, 0.55), outline=FRAME_INK)
        put(im, mask_rect(S, (cx - 2, cy - 2, cx + 2, cy + 2)), accent)
        put(im, mask_rect(S, (cx - 1, cy - 1, cx, cy)), CREAM_HI)
        # small studs along the rails
        for k in range(1, 5):
            if sx > 0:
                px = cx + 26 + k * 18
            else:
                px = cx - 26 - k * 18
            if sy > 0:
                py = 13
            else:
                py = SCREEN_H - 14
            put(im, mask_rect(S, (px, py, px + 2, py + 2)), mix(FRAME_BRASS_HI, accent, 0.3))
            put(im, mask_rect(S, (px, py, px + 1, py + 1)), CREAM_HI)
    # Top and bottom centre crests.
    for cy in (13, SCREEN_H - 14):
        diamond = mask_poly(S, [(SCREEN_W // 2, cy - 9), (SCREEN_W // 2 + 13, cy), (SCREEN_W // 2, cy + 9), (SCREEN_W // 2 - 13, cy)])
        put_outlined(im, diamond, mix(FRAME_BRASS, accent, 0.55), outline=FRAME_INK)
        put(im, mask_rect(S, (SCREEN_W // 2 - 1, cy - 1, SCREEN_W // 2 + 1, cy + 1)), accent)
        put(im, mask_rect(S, (SCREEN_W // 2 - 1, cy - 1, SCREEN_W // 2, cy)), CREAM_HI)
    # Central medallion and per-screen motif, kept low-contrast.
    ring = m_sub(mask_ellipse(S, (SCREEN_W // 2 - 116, 74, SCREEN_W // 2 + 116, 306)), mask_ellipse(S, (SCREEN_W // 2 - 112, 78, SCREEN_W // 2 + 112, 302)))
    put(im, ring, mix(BG2, accent, 0.35))
    ring2 = m_sub(mask_ellipse(S, (SCREEN_W // 2 - 104, 86, SCREEN_W // 2 + 104, 294)), mask_ellipse(S, (SCREEN_W // 2 - 101, 89, SCREEN_W // 2 + 101, 291)))
    put(im, ring2, mix(BG1, accent, 0.22))
    motif_color = mix(BG2, accent, 0.52)
    motif_dark = mix(BG0, accent, 0.25)
    draw_motif(im, motif, SCREEN_W // 2, 190, motif_color, motif_dark, accent)
    # Small sparkles around the motif.
    rng = random.Random(12500 + sum(ord(c) for c in motif))
    for _ in range(42):
        x, y = rng.randrange(42, SCREEN_W - 42), rng.randrange(46, SCREEN_H - 46)
        if rng.random() < 0.7:
            im.putpixel((x, y), mix(BG1, accent, 0.55))
    return im


def draw_motif(im, motif, cx, cy, fill, dark, accent) -> None:
    S = (SCREEN_W, SCREEN_H)
    outline = BG0
    if motif == "crest":
        put_outlined(im, mask_ellipse(S, (cx - 46, cy - 58, cx + 46, cy + 34)), fill, outline)
        put(im, mask_ellipse(S, (cx - 34, cy - 46, cx + 20, cy + 6)), mix(fill, CREAM, 0.25))
        put_outlined(im, mask_poly(S, [(cx - 62, cy + 2), (cx - 18, cy - 24), (cx + 16, cy + 2), (cx + 56, cy - 28), (cx + 70, cy + 34), (cx - 70, cy + 34)]), dark, outline)
        put(im, mask_poly(S, [(cx - 62, cy + 18), (cx - 14, cy - 8), (cx + 16, cy + 18), (cx + 50, cy - 6), (cx + 66, cy + 34), (cx - 68, cy + 34)]), fill)
        put(im, mask_lines(S, [[(cx - 40, cy + 26), (cx - 12, cy + 14), (cx + 8, cy + 26)], [(cx + 16, cy + 26), (cx + 40, cy + 14), (cx + 58, cy + 26)]], width=2), dark)
    elif motif == "scroll":
        put_outlined(im, mask_rect(S, (cx - 60, cy - 46, cx + 60, cy + 46), radius=4), fill, outline)
        put(im, mask_rect(S, (cx - 68, cy - 54, cx + 68, cy - 40), radius=5), mix(fill, CREAM, 0.25))
        put(im, mask_rect(S, (cx - 68, cy + 40, cx + 68, cy + 54), radius=5), mix(fill, dark, 0.35))
        for k in range(4):
            put(im, mask_rect(S, (cx - 44, cy - 26 + k * 14, cx + 40 - (k % 2) * 18, cy - 24 + k * 14)), dark)
        put(im, mask_ellipse(S, (cx + 32, cy + 22, cx + 48, cy + 38)), mix(fill, accent, 0.35))
    elif motif == "quill":
        put_outlined(im, mask_rect(S, (cx - 34, cy + 28, cx + 24, cy + 50), radius=6), fill, outline)
        put(im, mask_rect(S, (cx - 26, cy + 34, cx + 16, cy + 38), radius=2), dark)
        feather = mask_poly(S, [(cx + 12, cy + 30), (cx + 42, cy - 44), (cx + 58, cy - 48), (cx + 44, cy - 18), (cx + 22, cy + 18)])
        put_outlined(im, feather, mix(fill, CREAM, 0.2), outline)
        put(im, mask_lines(S, [[(cx + 20, cy + 20), (cx + 48, cy - 40)]], width=2), dark)
        for k in range(4):
            put(im, mask_lines(S, [[(cx + 26 + k * 4, cy - 4 - k * 10), (cx + 38 + k * 3, cy - 2 - k * 10)]], width=1), dark)
    elif motif == "orbs":
        for i in range(3):
            ox = cx - 62 + i * 62
            put_outlined(im, mask_ellipse(S, (ox - 26, cy - 26, ox + 26, cy + 26)), fill, outline)
            put(im, mask_ellipse(S, (ox - 20, cy - 20, ox + 6, cy + 2)), mix(fill, CREAM, 0.3))
            put(im, mask_ellipse(S, (ox - 10, cy - 10, ox + 10, cy + 10)), dark)
            put(im, mask_rect(S, (ox - 2, cy - 2, ox + 2, cy + 2)), accent)
    elif motif == "bars":
        for ox in (cx - 34, cx + 12):
            put_outlined(im, mask_rect(S, (ox, cy - 52, ox + 22, cy + 52), radius=6), fill, outline)
            put(im, mask_rect(S, (ox + 4, cy - 46, ox + 7, cy + 46)), mix(fill, CREAM, 0.25))
    elif motif == "book":
        left = mask_poly(S, [(cx - 70, cy - 38), (cx - 2, cy - 26), (cx - 2, cy + 42), (cx - 58, cy + 30), (cx - 70, cy + 34)])
        right = mask_poly(S, [(cx + 70, cy - 38), (cx + 2, cy - 26), (cx + 2, cy + 42), (cx + 58, cy + 30), (cx + 70, cy + 34)])
        put_outlined(im, left, fill, outline)
        put_outlined(im, right, fill, outline)
        put(im, mask_rect(S, (cx - 4, cy - 26, cx + 4, cy + 42)), dark)
        for k in range(4):
            put(im, mask_rect(S, (cx - 56, cy - 18 + k * 14, cx - 14, cy - 16 + k * 14)), dark)
            put(im, mask_rect(S, (cx + 14, cy - 18 + k * 14, cx + 56, cy - 16 + k * 14)), dark)
    elif motif == "satchel":
        put_outlined(im, mask_rect(S, (cx - 52, cy - 12, cx + 52, cy + 48), radius=10), fill, outline)
        put(im, mask_poly(S, [(cx - 34, cy - 12), (cx - 20, cy - 52), (cx + 20, cy - 52), (cx + 34, cy - 12)]), dark)
        put(im, mask_rect(S, (cx - 30, cy + 14, cx + 30, cy + 22), radius=3), mix(fill, CREAM, 0.2))
        put_outlined(im, mask_rect(S, (cx - 10, cy + 6, cx + 10, cy + 28), radius=3), accent, outline)
    elif motif == "crate":
        put_outlined(im, mask_rect(S, (cx - 54, cy - 44, cx + 54, cy + 44), radius=4), fill, outline)
        for x in (cx - 38, cx, cx + 38):
            put(im, mask_rect(S, (x - 2, cy - 42, x + 2, cy + 42)), dark)
        put(im, mask_rect(S, (cx - 52, cy - 4, cx + 52, cy + 2)), dark)
        put(im, mask_rect(S, (cx - 52, cy - 42, cx + 52, cy - 36)), dark)
        put(im, mask_rect(S, (cx - 52, cy + 36, cx + 52, cy + 42)), dark)
        put(im, mask_rect(S, (cx - 8, cy - 14, cx + 8, cy + 2), radius=3), accent)
    elif motif == "compass":
        put_outlined(im, mask_ellipse(S, (cx - 62, cy - 62, cx + 62, cy + 62)), fill, outline)
        put(im, mask_ellipse(S, (cx - 48, cy - 48, cx + 48, cy + 48)), dark)
        put(im, mask_poly(S, [(cx, cy - 42), (cx + 12, cy), (cx, cy + 42), (cx - 12, cy)]), accent)
        put(im, mask_poly(S, [(cx - 42, cy), (cx, cy - 12), (cx + 42, cy), (cx, cy + 12)]), mix(fill, CREAM, 0.25))
        put(im, mask_ellipse(S, (cx - 7, cy - 7, cx + 7, cy + 7)), outline)
    elif motif == "ledger":
        put_outlined(im, mask_rect(S, (cx - 48, cy - 56, cx + 48, cy + 56), radius=4), fill, outline)
        put(im, mask_rect(S, (cx - 48, cy - 56, cx - 34, cy + 56)), dark)
        for k in range(5):
            put(im, mask_rect(S, (cx - 24, cy - 38 + k * 18, cx + 36 - (k % 3) * 10, cy - 34 + k * 18)), dark)
        put(im, mask_rect(S, (cx + 28, cy - 52, cx + 38, cy - 34)), accent)
    elif motif == "coin":
        put_outlined(im, mask_ellipse(S, (cx - 54, cy - 54, cx + 54, cy + 54)), fill, outline)
        put(im, mask_ellipse(S, (cx - 42, cy - 42, cx + 42, cy + 42)), dark)
        put_outlined(im, mask_ellipse(S, (cx - 26, cy - 26, cx + 26, cy + 26)), accent, outline)
        put(im, mask_rect(S, (cx - 5, cy - 18, cx + 5, cy + 18)), dark)
        put(im, mask_rect(S, (cx - 16, cy - 6, cx + 16, cy + 5)), dark)
    elif motif == "heart":
        heart = mask_poly(S, [
            (cx, cy + 50), (cx - 58, cy - 2), (cx - 52, cy - 34), (cx - 28, cy - 50), (cx, cy - 28),
            (cx + 28, cy - 50), (cx + 52, cy - 34), (cx + 58, cy - 2),
        ])
        put_outlined(im, heart, fill, outline)
        put(im, mask_ellipse(S, (cx - 26, cy - 30, cx - 4, cy - 12)), mix(fill, CREAM, 0.3))
        put_outlined(im, mask_rect(S, (cx - 7, cy - 14, cx + 7, cy + 30), radius=2), accent, outline)
        put_outlined(im, mask_rect(S, (cx - 24, cy - 2, cx + 24, cy + 12), radius=2), accent, outline)
    elif motif == "swords":
        for sx in (-1, 1):
            blade = mask_poly(S, [(cx + sx * 8, cy - 62), (cx + sx * 20, cy - 56), (cx + sx * 44, cy + 30), (cx + sx * 28, cy + 44)])
            put_outlined(im, blade, mix(fill, CREAM, 0.2), outline)
            put(im, mask_lines(S, [[(cx + sx * 16, cy - 48), (cx + sx * 34, cy + 28)]], width=2), dark)
            put_outlined(im, mask_rect(S, (cx + sx * 22, cy + 34, cx + sx * 48, cy + 44), radius=2), dark, outline)
            put(im, mask_rect(S, (cx + sx * 32, cy + 44, cx + sx * 38, cy + 62)), accent)
    elif motif == "bubble":
        put_outlined(im, mask_rect(S, (cx - 66, cy - 48, cx + 66, cy + 26), radius=16), fill, outline)
        put(im, mask_poly(S, [(cx - 26, cy + 24), (cx - 10, cy + 24), (cx - 26, cy + 50)]), fill)
        put(im, mask_rect(S, (cx - 44, cy - 26, cx + 44, cy - 20)), dark)
        put(im, mask_rect(S, (cx - 44, cy - 8, cx + 26, cy - 2)), dark)
        put(im, mask_rect(S, (cx - 44, cy + 10, cx + 8, cy + 16)), dark)
    elif motif == "disc":
        put_outlined(im, mask_rect(S, (cx - 58, cy - 58, cx + 58, cy + 58), radius=8), fill, outline)
        put(im, mask_rect(S, (cx - 42, cy - 58, cx + 42, cy - 34), radius=4), dark)
        put(im, mask_rect(S, (cx - 36, cy - 22, cx + 36, cy + 42), radius=4), dark)
        put(im, mask_rect(S, (cx - 22, cy - 8, cx + 22, cy - 4)), mix(fill, CREAM, 0.25))
        put(im, mask_rect(S, (cx - 22, cy + 8, cx + 22, cy + 12)), mix(fill, CREAM, 0.25))
        put(im, mask_rect(S, (cx + 28, cy + 44, cx + 42, cy + 54)), accent)
    elif motif == "gear":
        put_outlined(im, mask_ellipse(S, (cx - 46, cy - 46, cx + 46, cy + 46)), fill, outline)
        for k in range(8):
            ang = k * math.pi / 4
            x = round(cx + math.cos(ang) * 58)
            y = round(cy + math.sin(ang) * 58)
            put_outlined(im, mask_rect(S, (x - 10, y - 10, x + 10, y + 10), radius=3), fill, outline)
        put_outlined(im, mask_ellipse(S, (cx - 22, cy - 22, cx + 22, cy + 22)), dark, outline)
        put(im, mask_ellipse(S, (cx - 10, cy - 10, cx + 10, cy + 10)), accent)
    elif motif == "cloud":
        cloud = m_or(
            m_or(mask_ellipse(S, (cx - 66, cy - 30, cx - 8, cy + 26)), mask_ellipse(S, (cx - 34, cy - 54, cx + 30, cy + 22))),
            m_or(mask_ellipse(S, (cx + 2, cy - 38, cx + 64, cy + 26)), mask_rect(S, (cx - 34, cy + 2, cx + 40, cy + 30), radius=10)),
        )
        put_outlined(im, cloud, fill, outline)
        put(im, mask_lines(S, [[(cx, cy - 20), (cx, cy + 42)]], width=7), accent)
        put(im, mask_poly(S, [(cx - 20, cy + 28), (cx, cy + 48), (cx + 20, cy + 28)]), accent)
        put(im, mask_lines(S, [[(cx, cy - 16), (cx, cy + 34)]], width=2), mix(fill, CREAM, 0.35))
    elif motif == "medal":
        put_outlined(im, mask_poly(S, [(cx - 24, cy - 58), (cx + 24, cy - 58), (cx + 8, cy - 20), (cx - 8, cy - 20)]), dark, outline)
        put_outlined(im, mask_ellipse(S, (cx - 42, cy - 28, cx + 42, cy + 54)), fill, outline)
        put(im, mask_ellipse(S, (cx - 30, cy - 16, cx + 30, cy + 42)), dark)
        star = []
        for i in range(10):
            ang = -math.pi / 2 + i * math.pi / 5
            rr = 22 if i % 2 == 0 else 9
            star.append((round(cx + math.cos(ang) * rr), round(cy + 13 + math.sin(ang) * rr)))
        put(im, mask_poly(S, star), accent)
    elif motif == "certificate":
        put_outlined(im, mask_rect(S, (cx - 64, cy - 48, cx + 64, cy + 34), radius=3), fill, outline)
        put(im, mask_rect(S, (cx - 52, cy - 36, cx + 52, cy - 32)), dark)
        put(im, mask_rect(S, (cx - 4, cy - 42, cx + 8, cy - 34)), dark)
        for k in range(3):
            put(im, mask_rect(S, (cx - 42, cy - 14 + k * 12, cx + 26 - k * 8, cy - 10 + k * 12)), dark)
        put_outlined(im, mask_ellipse(S, (cx + 18, cy + 8, cx + 50, cy + 40)), accent, outline)
        put(im, mask_ellipse(S, (cx + 26, cy + 16, cx + 42, cy + 32)), dark)
    elif motif == "shield":
        shield = mask_poly(S, [(cx, cy - 58), (cx + 48, cy - 34), (cx + 40, cy + 22), (cx, cy + 58), (cx - 40, cy + 22), (cx - 48, cy - 34)])
        put_outlined(im, shield, fill, outline)
        put(im, mask_ellipse(S, (cx - 28, cy - 20, cx + 4, cy + 12)), mix(fill, CREAM, 0.25))
        put_outlined(im, mask_lines(S, [[(cx - 20, cy + 2), (cx - 2, cy + 20), (cx + 26, cy - 10)]], width=7), accent, outline)
    elif motif == "bulb":
        put_outlined(im, mask_ellipse(S, (cx - 38, cy - 58, cx + 38, cy + 18)), fill, outline)
        put(im, mask_ellipse(S, (cx - 26, cy - 46, cx - 4, cy - 24)), mix(fill, CREAM, 0.3))
        put_outlined(im, mask_rect(S, (cx - 18, cy + 20, cx + 18, cy + 38), radius=4), dark, outline)
        put(im, mask_rect(S, (cx - 14, cy + 44, cx + 14, cy + 50), radius=2), dark)
        put(im, mask_rect(S, (cx - 14, cy + 54, cx + 14, cy + 58), radius=2), dark)
        put(im, mask_rect(S, (cx - 4, cy - 26, cx + 4, cy + 2)), accent)
        put(im, mask_rect(S, (cx - 16, cy - 14, cx + 16, cy - 6)), accent)
    elif motif == "twin":
        for sx in (-1, 1):
            ox = cx + sx * 58
            put_outlined(im, mask_rect(S, (ox - 26, cy - 42, ox + 26, cy + 10), radius=10), fill, outline)
            put(im, mask_ellipse(S, (ox - 20, cy + 4, ox + 20, cy + 44)), fill)
            put(im, mask_ellipse(S, (ox - 12, cy - 34, ox + 12, cy - 10)), dark)
        put(im, mask_lines(S, [[(cx - 22, cy), (cx + 22, cy)]], width=6), accent)
        put(im, mask_poly(S, [(cx + 28, cy), (cx + 10, cy - 12), (cx + 10, cy + 12)]), accent)
    elif motif == "cards":
        for k, (dx, dy, rot) in enumerate([(-34, 12, -1), (0, -6, 0), (34, 12, 1)]):
            ox, oy = cx + dx, cy + dy
            card = mask_poly(S, [(ox - 22, oy - 38), (ox + 22, oy - 38), (ox + 22 + rot * 8, oy + 38), (ox - 22 + rot * 8, oy + 38)])
            put_outlined(im, card, fill, outline)
            put(im, mask_rect(S, (ox - 12, oy - 26, ox + 12, oy - 22)), dark)
            put(im, mask_rect(S, (ox - 12, oy - 10, ox + 6, oy - 6)), dark)
            put(im, mask_ellipse(S, (ox - 8, oy + 6, ox + 8, oy + 22)), accent)
    elif motif == "swirl":
        for k in range(4):
            r = 26 + k * 18
            arc = m_sub(mask_ellipse(S, (cx - r, cy - r, cx + r, cy + r)), mask_ellipse(S, (cx - r + 7, cy - r + 7, cx + r - 7, cy + r - 7)))
            half = mask_rect(S, (cx - r - 2, cy - r - 2, cx + r + 2, cy))
            put(im, m_and(arc, half), mix(fill, accent, k * 0.15))
        put_outlined(im, mask_ellipse(S, (cx - 16, cy - 16, cx + 16, cy + 16)), accent, outline)
        put(im, mask_ellipse(S, (cx - 7, cy - 7, cx + 7, cy + 7)), CREAM_HI)


# ---------------------------------------------------------------------------
# Plan, mapping, generation and verification
# ---------------------------------------------------------------------------


def asset_plan():
    plan = []
    backdrops = [
        ("env:backdrop-forest", "art/t0/env/backdrop-forest.png", backdrop_forest),
        ("env:backdrop-cave", "art/t0/env/backdrop-cave.png", backdrop_cave),
        ("env:backdrop-water", "art/t0/env/backdrop-water.png", backdrop_water),
        ("env:backdrop-snow", "art/t0/env/backdrop-snow.png", backdrop_snow),
        ("env:backdrop-volcanic", "art/t0/env/backdrop-volcanic.png", backdrop_volcanic),
        ("env:backdrop-ruins", "art/t0/env/backdrop-ruins.png", backdrop_ruins),
        ("env:backdrop-anomaly", "art/t0/env/backdrop-anomaly.png", backdrop_anomaly),
    ]
    for asset_id, file, factory in backdrops:
        plan.append({"id": asset_id, "file": file, "width": 960, "height": 540, "factory": factory})
    for name, accent_hex, motif in SCREEN_ART:
        accent = rgb(accent_hex)
        plan.append(
            {
                "id": f"ui:screen-{name}",
                "file": f"art/t0/ui/screen-{name}.png",
                "width": SCREEN_W,
                "height": SCREEN_H,
                "factory": lambda accent=accent, motif=motif: screen_backdrop(accent, motif),
            }
        )
    return plan


def mapping_document(plan):
    return {
        "entries": [
            {
                "id": item["id"],
                "file": item["file"],
                "format": "png",
                "width": item["width"],
                "height": item["height"],
            }
            for item in plan
        ]
    }


def write_outputs(plan, files_root: Path, mapping_path: Path) -> None:
    for item in plan:
        path = files_root / item["file"]
        path.parent.mkdir(parents=True, exist_ok=True)
        image = item["factory"]()
        if image.mode != "RGBA":
            image = image.convert("RGBA")
        if image.size != (item["width"], item["height"]):
            raise SystemExit(
                f"{item['id']}: generated {image.size}, expected {(item['width'], item['height'])}"
            )
        image.save(path, format="PNG", optimize=True)
    mapping_path.parent.mkdir(parents=True, exist_ok=True)
    mapping_path.write_text(
        json.dumps(mapping_document(plan), indent=2) + "\n", encoding="utf-8"
    )


def verify_outputs(plan, files_root: Path, mapping_path: Path) -> bool:
    errors = []
    ids = [item["id"] for item in plan]
    if len(ids) != len(set(ids)):
        errors.append("asset plan contains duplicate ids")
    if id_count := len(ids):
        if id_count != 34:
            errors.append(f"asset plan has {id_count} entries, expected 34")
    for item in plan:
        path = files_root / item["file"]
        if not path.exists():
            errors.append(f"missing {path.relative_to(ROOT)}")
            continue
        with Image.open(path) as image:
            if image.size != (item["width"], item["height"]):
                errors.append(
                    f"{item['id']}: {image.size}, expected {(item['width'], item['height'])}"
                )
            if image.format != "PNG":
                errors.append(f"{item['id']}: format {image.format}, expected PNG")
    if mapping_path.exists():
        actual = json.loads(mapping_path.read_text(encoding="utf-8"))
        expected = mapping_document(plan)
        if actual != expected:
            errors.append("mapping.json does not match the asset plan")
    else:
        errors.append("mapping.json is missing")
    for error in errors:
        print(f"ERROR: {error}", file=sys.stderr)
    if errors:
        return False
    total = sum((files_root / item["file"]).stat().st_size for item in plan)
    print(f"verified {len(plan)} mapped PNGs, {total} bytes total")
    return True


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--files-root", type=Path, default=FILES_DIR)
    parser.add_argument("--mapping", type=Path, default=MAPPING_PATH)
    parser.add_argument("--verify-only", action="store_true")
    args = parser.parse_args()
    plan = asset_plan()
    if not args.verify_only:
        write_outputs(plan, args.files_root, args.mapping)
        print(f"wrote {len(plan)} PNGs")
    ok = verify_outputs(plan, args.files_root, args.mapping)
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
