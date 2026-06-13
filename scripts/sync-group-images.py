#!/usr/bin/env python3
"""Кроп с AI-мастеров → groups/*.jpg. Не перезаписывает без --force (сохраняет отдельные AI-генерации)."""
import hashlib
import json
import subprocess
from pathlib import Path

from PIL import Image, ImageEnhance

ROOT = Path(__file__).resolve().parents[1]
MASTERS = ROOT / "assets/img/stock/masters"
GROUPS = ROOT / "assets/img/catalog/groups"
DATA_JS = ROOT / "assets/js/data.js"
W, H = 800, 600
TARGET = W / H

# Каждый imgKey → свой мастер (минимум повторов исходника)
KEY_MASTER = {
    "pesok": "pesok",
    "pmd": "pmd",
    "fibro": "fibro",
    "keramzit": "keramzit",
    "granite": "granite",
    "gravel-fine": "gravel",
    "gravel": "gravel",
    "armatura": "armatura",
    "beton": "beton",
    "beton-tov": "fibro",
    "scheme-g": "granite",
    "gidro": "special",
    "suhoy": "keramzit",
    "toshiy": "gravel",
    "pesobeton": "pmd",
    "special": "special",
    "rastvor": "rastvor",
    "rastvor-cps": "rastvor",
    "rastvor-klad": "rastvor",
    "rastvor-mont": "beton",
    "arenda-abn": "arenda",
    "arenda-hose": "arenda-hose",
    "arenda-pumi": "arenda",
}

# Эталон на каждый masters/*.jpg — остальные imgKey с тем же мастером заменяются отдельным исходником
MASTER_KEEPER = {
    "arenda": "arenda-abn",
    "rastvor": "rastvor-cps",
    "beton": "beton",
    "fibro": "fibro",
    "granite": "granite",
    "keramzit": "keramzit",
    "gravel": "gravel-fine",
    "pmd": "pmd",
}


def load_img_keys():
    cmd = (
        "const fs=require('fs');"
        f"const s=fs.readFileSync({json.dumps(str(DATA_JS))},'utf8');"
        "const fn=new Function(s+'return PRODUCTS;');"
        "const k=new Set(fn().map(p=>p.imgKey));"
        "console.log(JSON.stringify([...k]));"
    )
    return json.loads(subprocess.check_output(["node", "-e", cmd], text=True))


def master_for(key: str) -> str:
    if key in KEY_MASTER:
        return KEY_MASTER[key]
    base = key.split("-")[0]
    if base in KEY_MASTER:
        return KEY_MASTER[base]
    if (MASTERS / f"{base}.jpg").is_file():
        return base
    return "beton"


def key_hash(key: str) -> int:
    return int(hashlib.md5(key.encode()).hexdigest(), 16)


def crop_key(img: Image.Image, key: str) -> Image.Image:
    h = key_hash(key)
    w, ht = img.size
    # Разный масштаб кропа по ключу (0.72–0.88)
    scale = 0.72 + (h % 17) / 100.0
    cw, ch = int(w * scale), int(ht * scale)
    ox = (h % 1000) * max(1, w - cw) // 1000
    oy = ((h // 1000) % 1000) * max(1, ht - ch) // 1000
    img = img.crop((ox, oy, ox + cw, oy + ch))
    if h & 1:
        img = img.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    ar = img.size[0] / img.size[1]
    if ar > TARGET:
        nw = int(img.size[1] * TARGET)
        left = (img.size[0] - nw) // 2
        img = img.crop((left, 0, left + nw, img.size[1]))
    else:
        nh = int(img.size[0] / TARGET)
        top = (img.size[1] - nh) // 2
        img = img.crop((0, top, img.size[0], top + nh))
    return img.resize((W, H), Image.Resampling.LANCZOS)


def grade(img: Image.Image, key: str) -> Image.Image:
    h = key_hash(key)
    return ImageEnhance.Sharpness(
        ImageEnhance.Contrast(
            ImageEnhance.Color(img).enhance(0.94 + (h % 7) * 0.012)
        ).enhance(0.98 + (h % 6) * 0.015)
    ).enhance(1.02 + (h % 5) * 0.02)


def main():
    import sys

    GROUPS.mkdir(parents=True, exist_ok=True)
    keys = sorted(load_img_keys())
    force = "--force" in sys.argv
    ok = 0
    for key in keys:
        dest = GROUPS / f"{key}.jpg"
        if not force and dest.is_file() and dest.stat().st_size > 12_000:
            ok += 1
            continue
        pool = master_for(key)
        src = MASTERS / f"{pool}.jpg"
        if not src.is_file():
            print(f"skip {key}: no master {pool}")
            continue
        out = grade(crop_key(Image.open(src).convert("RGB"), key), key)
        out.save(dest, "JPEG", quality=91, optimize=True)
        ok += 1
    print(f"Wrote {ok}/{len(keys)} group images → {GROUPS}")


if __name__ == "__main__":
    main()
