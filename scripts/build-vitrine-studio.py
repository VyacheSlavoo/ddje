#!/usr/bin/env python3
"""
Витринные фото каталога: единый студийный фон, тень, цветокоррекция, 800×600.
Гиперреалистичные исходники из assets/img/photos + уникальный кроп на позицию.
"""
import hashlib
import json
import os
from PIL import Image, ImageEnhance, ImageFilter, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_MAP = json.load(open(os.path.join(ROOT, "scripts/catalog-sources.json"), encoding="utf-8"))
PROMPTS = json.load(open(os.path.join(ROOT, "scripts/catalog-prompts.json"), encoding="utf-8"))
PHOTOS = os.path.join(ROOT, SRC_MAP["photos"])
OUT = os.path.join(ROOT, "assets/img/catalog")
W, H = 800, 600
BG_TOP = (240, 238, 233)
BG_BOT = (225, 222, 216)


def crop_box(img: Image.Image, slug: str, box=None):
    if box:
        l, t, r, b = box
        w, h = img.size
        return img.crop((int(l * w), int(t * h), int(r * w), int(b * h)))
    # уникальный кроп из slug если нет явного box
    hsh = int(hashlib.md5(slug.encode()).hexdigest()[:8], 16)
    w, ht = img.size
    cw, ch = int(w * 0.78), int(ht * 0.78)
    ox = (hsh % 1000) * max(0, w - cw) // 1000
    oy = ((hsh // 1000) % 1000) * max(0, ht - ch) // 1000
    return img.crop((ox, oy, ox + cw, oy + ch))


def studio_background():
    bg = Image.new("RGB", (W, H), BG_TOP)
    draw = ImageDraw.Draw(bg)
    for y in range(H):
        t = y / H
        r = int(BG_TOP[0] * (1 - t) + BG_BOT[0] * t)
        g = int(BG_TOP[1] * (1 - t) + BG_BOT[1] * t)
        b = int(BG_TOP[2] * (1 - t) + BG_BOT[2] * t)
        draw.line([(0, y), (W, y)], fill=(r, g, b))
    return bg


def grade(img: Image.Image) -> Image.Image:
    img = ImageEnhance.Color(img).enhance(0.88)
    img = ImageEnhance.Contrast(img).enhance(1.08)
    img = ImageEnhance.Brightness(img).enhance(1.02)
    img = ImageEnhance.Sharpness(img).enhance(1.15)
    return img


def fit_product(img: Image.Image, max_w: int, max_h: int) -> Image.Image:
    img = img.copy()
    img.thumbnail((max_w, max_h), Image.Resampling.LANCZOS)
    return img


def composite(bg: Image.Image, prod: Image.Image, x: int, y: int) -> Image.Image:
    bg = bg.copy()
    sw, sh = prod.size
    shadow = Image.new("L", (sw + 60, int(sh * 0.2)), 0)
    sd = ImageDraw.Draw(shadow)
    sd.ellipse((10, 0, sw + 50, int(sh * 0.18)), fill=110)
    shadow = shadow.filter(ImageFilter.GaussianBlur(radius=14))
    shadow_rgb = Image.new("RGB", shadow.size, (190, 187, 180))
    bg.paste(shadow_rgb, (x - 30, y + sh - 8), shadow)
    bg.paste(prod, (x, y))
    return bg


def build(slug: str, filename: str):
    path = os.path.join(PHOTOS, filename)
    if not os.path.isfile(path):
        raise FileNotFoundError(path)
    raw = Image.open(path).convert("RGB")
    box = SRC_MAP.get("crop", {}).get(slug)
    raw = crop_box(raw, slug, box)
    raw = grade(raw)
    prod = fit_product(raw, int(W * 0.82), int(H * 0.72))
    bg = studio_background()
    x = (W - prod.width) // 2
    y = (H - prod.height) // 2 + 15
    out = composite(bg, prod, x, y)
    dest = os.path.join(OUT, f"{slug}.jpg")
    out.save(dest, "JPEG", quality=90, optimize=True)
    return dest


def main():
    os.makedirs(OUT, exist_ok=True)
    sources = SRC_MAP["sources"]
    slugs = [i["slug"] for i in PROMPTS["items"]]
    ok = 0
    for slug in slugs:
        fn = sources.get(slug)
        if not fn:
            print(f"skip {slug}: no source")
            continue
        try:
            build(slug, fn)
            print(f"ok: {slug} ← {fn}")
            ok += 1
        except Exception as e:
            print(f"FAIL {slug}: {e}")
    print(f"\n{ok}/{len(slugs)} vitrine images → {OUT}")


if __name__ == "__main__":
    main()
