#!/usr/bin/env python3
"""
Реалистичные фото каталога из исходников: без студийного фона, натуральный кадр 800×600.
"""
import hashlib
import json
import os
from PIL import Image, ImageEnhance, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_MAP = json.load(open(os.path.join(ROOT, "scripts/catalog-sources.json"), encoding="utf-8"))
PROMPTS = json.load(open(os.path.join(ROOT, "scripts/catalog-prompts.json"), encoding="utf-8"))
PHOTOS = os.path.join(ROOT, SRC_MAP["photos"])
OUT = os.path.join(ROOT, "assets/img/catalog")
W, H = 800, 600
TARGET = W / H


def crop_box(img: Image.Image, slug: str, box=None):
    if box:
        l, t, r, b = box
        w, h = img.size
        return img.crop((int(l * w), int(t * h), int(r * w), int(b * h)))
    hsh = int(hashlib.md5(slug.encode()).hexdigest()[:8], 16)
    w, ht = img.size
    cw, ch = int(w * 0.85), int(ht * 0.85)
    ox = (hsh % 1000) * max(0, w - cw) // 1000
    oy = ((hsh // 1000) % 1000) * max(0, ht - ch) // 1000
    return img.crop((ox, oy, ox + cw, oy + ch))


def grade(img: Image.Image) -> Image.Image:
    img = ImageEnhance.Color(img).enhance(1.05)
    img = ImageEnhance.Contrast(img).enhance(1.04)
    img = ImageEnhance.Brightness(img).enhance(1.0)
    img = ImageEnhance.Sharpness(img).enhance(1.08)
    return img


def cover_resize(img: Image.Image) -> Image.Image:
    w, h = img.size
    ar = w / h
    if ar > TARGET:
        nw = int(h * TARGET)
        left = (w - nw) // 2
        img = img.crop((left, 0, left + nw, h))
    else:
        nh = int(w / TARGET)
        top = (h - nh) // 2
        img = img.crop((0, top, w, top + nh))
    return img.resize((W, H), Image.Resampling.LANCZOS)


def build(slug: str, filename: str):
    path = os.path.join(PHOTOS, filename)
    raw = Image.open(path).convert("RGB")
    box = SRC_MAP.get("crop", {}).get(slug)
    raw = crop_box(raw, slug, box)
    raw = grade(raw)
    out = cover_resize(raw)
    dest = os.path.join(OUT, f"{slug}.jpg")
    out.save(dest, "JPEG", quality=91, optimize=True)
    return dest


def main():
    os.makedirs(OUT, exist_ok=True)
    sources = SRC_MAP["sources"]
    slugs = [i["slug"] for i in PROMPTS["items"]]
    ok = 0
    for slug in slugs:
        fn = sources.get(slug)
        if not fn:
            print(f"skip {slug}")
            continue
        try:
            build(slug, fn)
            print(f"ok: {slug}")
            ok += 1
        except Exception as e:
            print(f"FAIL {slug}: {e}")
    print(f"\n{ok}/{len(slugs)} → {OUT}")


if __name__ == "__main__":
    main()
