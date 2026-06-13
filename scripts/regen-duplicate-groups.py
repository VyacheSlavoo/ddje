#!/usr/bin/env python3
"""
Эталонные группы — кроп с masters/ (как было).
Дубли с тем же masters/*.jpg — другой файл + тот же crop/grade.
"""
import importlib.util
import json
import subprocess
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
GROUPS = ROOT / "assets/img/catalog/groups"
STOCK = ROOT / "assets/img/stock"
MASTERS = STOCK / "masters"

spec = importlib.util.spec_from_file_location("sg", ROOT / "scripts/sync-group-images.py")
sg = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sg)

MASTER_KEEPER = sg.MASTER_KEEPER

# Альтернативный исходник (не тот же masters/{pool}.jpg)
ALT_SOURCE = {
    "arenda-pumi": STOCK / "arenda-1.jpg",
    "beton-tov": MASTERS / "pmd.jpg",
    "scheme-g": MASTERS / "gravel.jpg",
    "suhoy": MASTERS / "special.jpg",
    "toshiy": MASTERS / "granite.jpg",
    "pesobeton": MASTERS / "gravel.jpg",
    "rastvor-klad": MASTERS / "special.jpg",
    "rastvor-mont": MASTERS / "pmd.jpg",
}


def load_img_keys():
    cmd = (
        "const fs=require('fs');"
        f"const s=fs.readFileSync({json.dumps(str(ROOT / 'assets/js/data.js'))},'utf8');"
        "const fn=new Function(s+'return PRODUCTS;');"
        "const k=new Set(fn().map(p=>p.imgKey));"
        "console.log(JSON.stringify([...k].sort()));"
    )
    return json.loads(subprocess.check_output(["node", "-e", cmd], text=True))


def regen_keys():
    keys = load_img_keys()
    by_master = {}
    for k in keys:
        m = sg.master_for(k)
        by_master.setdefault(m, []).append(k)
    regen = []
    for m, group in by_master.items():
        keeper = MASTER_KEEPER.get(m, sorted(group)[0])
        for k in group:
            if k != keeper:
                regen.append(k)
    return sorted(regen)


def write_from_path(key: str, src: Path) -> bool:
    if not src.is_file():
        return False
    out = sg.grade(sg.crop_key(Image.open(src).convert("RGB"), key), key)
    dest = GROUPS / f"{key}.jpg"
    out.save(dest, "JPEG", quality=91, optimize=True)
    return dest.stat().st_size > 10_000


def main():
    for key in regen_keys():
        if key in sys.argv[1:] and sys.argv[1].startswith("-"):
            continue
        only = [a for a in sys.argv[1:] if not a.startswith("-")]
        if only and key not in only:
            continue
        alt = ALT_SOURCE.get(key)
        if not alt:
            print(f"{key}: no alt source")
            continue
        print(f"{key} ← {alt.name}", end=" ")
        if write_from_path(key, alt):
            print("ok")
        else:
            print("FAIL")
    return 0


if __name__ == "__main__":
    sys.exit(main())
