#!/usr/bin/env python3
"""Сверка assets/js/data.js с scripts/yandex-products-raw.json (дамп прайса Яндекс.Карт)."""
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "assets/js/data.js"
RAW = Path(__file__).parent / "yandex-products-raw.json"


def norm_unit(u: str) -> str:
    u = (u or "м³").strip().lower()
    u = u.replace("1 m³", "м³").replace("1 t", "тн").replace("t", "тн")
    u = u.replace("1 h", "ч").replace("h", "ч")
    u = u.replace("1 m", "м").replace("1 pcs.", "шт").replace("pcs.", "шт")
    if u in ("м³", "м3"):
        return "м³"
    if u in ("тн", "t"):
        return "тн"
    if u in ("ч", "h"):
        return "ч"
    if u in ("м", "m"):
        return "м"
    if u in ("шт", "pcs"):
        return "шт"
    return u or "м³"


def load_site_products():
    js = DATA.read_text(encoding="utf-8")
    cmd = (
        "const fs=require('fs');"
        f"const s=fs.readFileSync({json.dumps(str(DATA))},'utf8');"
        "const fn=new Function(s+'return PRODUCTS;');"
        "console.log(JSON.stringify(fn()));"
    )
    out = subprocess.check_output(["node", "-e", cmd], text=True)
    return json.loads(out)


def main():
    raw_rows = json.load(open(RAW, encoding="utf-8"))
    yandex = {}
    for row in raw_rows:
        name = row["name"].strip()
        price = int(row["price"])
        unit = norm_unit(row.get("unit", "м³"))
        key = f"{name}|{price}|{unit}"
        yandex[key] = row

    site_rows = load_site_products()
    site = {}
    for row in site_rows:
        name = row["mark"].strip()
        key = f"{name}|{row['price']}|{norm_unit(row['unit'])}"
        site[key] = row

    errors = []
    for key in yandex:
        if key not in site:
            errors.append(f"MISSING ON SITE: {key[:120]}")
    for key in site:
        if key not in yandex:
            errors.append(f"EXTRA ON SITE: {key[:120]}")

    if errors:
        print("FAILED:", len(errors), "issues")
        for e in errors[:40]:
            print(" ", e)
        if len(errors) > 40:
            print(f"  … and {len(errors) - 40} more")
        sys.exit(1)

    print(f"OK: {len(yandex)} позиций 1:1 с Яндекс.Картами (Коммунарка / Красногорск)")


if __name__ == "__main__":
    main()
