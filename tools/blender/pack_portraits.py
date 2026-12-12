"""
Composite Blender renders into `src/assets/ui/brawl_portraits.webp`
(720x840, 3x2 hero cells at 240px followed by 4x2 enemy cells at 180px)
with a crisp dark Brawl-Stars-style comic sticker outline and vibrant color polish.
"""

import argparse
import os
from pathlib import Path
from PIL import Image, ImageEnhance, ImageFilter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
RAW_DIR = os.path.join(ROOT, "docs", "blender_assets", "portraits_raw")
OUT_WEBP = os.path.join(ROOT, "src", "assets", "ui", "brawl_portraits.webp")
OUT_PREVIEW = os.path.join(ROOT, "docs", "blender_assets", "brawl_portraits_preview.png")

ORDER = [
    ("snowball",   0, 0),
    ("squeaky",    1, 0),
    ("mallard",    2, 0),
    ("chonker",    0, 1),
    ("white_boss", 1, 1),
    ("lion_king",  2, 1),
]

CELL = 240
ENEMY_CELL = 180
ENEMIES = [
    "goose_enemy_0", "goose_enemy_1", "goose_enemy_2", "goose_enemy_3",
    "goose_boss_red", "goose_boss_slate", "goose_boss_pharaoh", "goose_boss_emperor",
]


def style_portrait(img: Image.Image) -> Image.Image:
    rgba = img.convert("RGBA")
    # Crop tightly around non-transparent content
    alpha = rgba.split()[3]
    bbox = alpha.getbbox()
    if bbox:
        rgba = rgba.crop(bbox)

    # Fit into 214x214 inside 240x240 cell so dark sticker outline has generous breathing room
    max_inner = 212
    w, h = rgba.size
    sc = min(max_inner / max(1, w), max_inner / max(1, h))
    nw, nh = max(1, int(round(w * sc))), max(1, int(round(h * sc)))
    rgba = rgba.resize((nw, nh), Image.Resampling.LANCZOS)

    # Crisp color & contrast pop matching Supercell UI brightness
    rgb = rgba.convert("RGB")
    rgb = ImageEnhance.Contrast(rgb).enhance(1.10)
    rgb = ImageEnhance.Color(rgb).enhance(1.14)
    rgb = ImageEnhance.Brightness(rgb).enhance(1.04)
    a_ch = rgba.split()[3]
    rgba = Image.merge("RGBA", (*rgb.split(), a_ch))

    canvas = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
    ox = (CELL - nw) // 2
    oy = CELL - nh - 8  # sit cleanly near bottom of avatar card
    canvas.paste(rgba, (ox, oy), rgba)

    # Thick crisp dark sticker outline via circular MaxFilter dilation on alpha
    a_full = canvas.split()[3]
    # Hard alpha threshold for clean sticker silhouette
    a_hard = a_full.point(lambda p: 255 if p > 96 else 0)
    outline_mask = a_hard.filter(ImageFilter.MaxFilter(11)).filter(ImageFilter.GaussianBlur(0.8))
    outline_mask = outline_mask.point(lambda p: min(255, int(p * 1.4)))

    outline_layer = Image.new("RGBA", (CELL, CELL), (24, 18, 28, 0))
    outline_layer.putalpha(outline_mask)

    final_cell = Image.alpha_composite(outline_layer, canvas)
    return final_cell


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--staged", type=Path, help="Use rebuild_cast.py's external --out directory, without a preview")
    args = parser.parse_args()
    raw_dir = RAW_DIR
    webp = OUT_WEBP
    if args.staged:
        staged = args.staged.resolve()
        target = staged / "brawl_portraits.webp"
        if staged.is_relative_to(Path(ROOT).resolve()) or target.exists() or target.is_symlink():
            parser.error("--staged requires a new atlas path outside the checkout")
        raw_dir = staged / "portraits_raw"
        webp = target

    atlas = Image.new("RGBA", (CELL * 3, CELL * 2 + ENEMY_CELL * 2), (0, 0, 0, 0))
    for hero_id, col, row in ORDER:
        p = os.path.join(raw_dir, f"{hero_id}.png")
        with Image.open(p) as im:
            styled = style_portrait(im)
        atlas.paste(styled, (col * CELL, row * CELL), styled)
    for i, name in enumerate(ENEMIES):
        row, col = divmod(i, 4)
        with Image.open(os.path.join(raw_dir, f"{name}.png")) as im:
            styled = style_portrait(im).resize((ENEMY_CELL, ENEMY_CELL), Image.Resampling.LANCZOS)
        atlas.paste(styled, (col * ENEMY_CELL, CELL * 2 + row * ENEMY_CELL), styled)

    atlas.save(webp, format="WEBP", quality=92, method=6)
    if not args.staged:
        atlas.save(OUT_PREVIEW, format="PNG")
    print(f"[Portraits] Packed {len(ORDER)+len(ENEMIES)} Blender portraits -> {webp} ({os.path.getsize(webp) / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
