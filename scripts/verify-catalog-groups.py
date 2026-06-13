#!/usr/bin/env python3
"""Проверка imgKey: файлы групп, семантика, уникальные изображения."""
import hashlib
import json
import re
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA_JS = ROOT / "assets/js/data.js"
GROUPS = ROOT / "assets/img/catalog/groups"

# Должно совпадать с sync-group-images.py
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


def master_for(key: str) -> str:
    return KEY_MASTER.get(key, key.split("-")[0])


def load_products():
    cmd = (
        "const fs=require('fs');"
        f"const s=fs.readFileSync({json.dumps(str(DATA_JS))},'utf8');"
        "const fn=new Function(s+'return PRODUCTS;');"
        "console.log(JSON.stringify(fn()));"
    )
    return json.loads(subprocess.check_output(["node", "-e", cmd], text=True))


def expected_base(name: str, cat: str) -> str:
    m = name.lower()
    if cat == "pesok":
        return "pesok"
    if cat == "arenda":
        if "pumi" in m or "миксер" in m:
            return "arenda-pumi"
        if "бетоновод" in m or "шланг" in m or "труба" in m:
            return "arenda-hose"
        return "arenda-abn"
    if cat == "armatura":
        return "armatura"
    if "пмд" in m or "противомороз" in m:
        return "pmd"
    if "фибр" in m:
        return "fibro"
    if "керамзит" in m:
        return "keramzit"
    if "гранит" in m or "грните" in m:
        return "granite"
    if "гравий" in m:
        return "gravel"
    return cat


def check_semantic(p):
    ik = p["imgKey"]
    m = p["mark"].lower()
    cat = p["cat"]
    if cat == "pesok":
        return ik == "pesok"
    if cat == "arenda":
        return ik.startswith("arenda-")
    if cat == "armatura":
        return ik == "armatura"
    if cat == "rastvor":
        return ik.startswith("rastvor")
    if "пмд" in m or "противомороз" in m:
        return ik.startswith("pmd")
    if "фибр" in m:
        return ik.startswith("fibro")
    if "керамзит" in m:
        return ik.startswith("keramzit")
    if "гидротех" in m:
        return ik.startswith("gidro")
    if "тощ" in m:
        return ik == "toshiy"
    if "пескобетон" in m:
        return ik == "pesobeton"
    if "сухой" in m:
        return ik.startswith("suhoy")
    if "гранит" in m or "грните" in m:
        return ik.startswith("granite")
    if "щебен" in m or "мелком" in m:
        return ik.startswith("gravel-fine")
    if "гравий" in m:
        return ik.startswith("gravel")
    if "схем" in m:
        return ik == "scheme-g"
    if "товарн" in m:
        return ik == "beton-tov"
    if cat == "special":
        return ik in ("special",) or ik.startswith(("pmd", "fibro", "keramzit", "gidro", "suhoy", "toshiy", "pesobeton"))
    return ik.startswith("beton")


def main():
    products = load_products()
    keys = {p["imgKey"] for p in products}
    files = {f.stem for f in GROUPS.glob("*.jpg")}
    errors = []

    missing = sorted(keys - files)
    orphan = sorted(files - keys)
    if missing:
        errors.append(f"Нет JPG для imgKey: {', '.join(missing)}")
    if orphan:
        errors.append(f"Лишние JPG без товаров: {', '.join(orphan)}")

    for p in products:
        if not check_semantic(p):
            errors.append(f"Семантика: {p['imgKey']} ← {p['mark'][:60]}")

    # В одной imgKey — одна категория
    by_key = {}
    for p in products:
        by_key.setdefault(p["imgKey"], set()).add(p["cat"])
    for k, cats in by_key.items():
        if len(cats) > 1:
            errors.append(f"imgKey {k} смешивает категории: {cats}")

    for p in products:
        if re.search(r"-m-(low|mid|high)$", p["imgKey"]):
            errors.append(f"Лишнее дробление по марке: {p['imgKey']}")

    md5_map = defaultdict(list)
    for k in keys:
        path = GROUPS / f"{k}.jpg"
        if path.is_file():
            digest = hashlib.md5(path.read_bytes()).hexdigest()
            md5_map[digest].append(k)
    for digest, dup_keys in md5_map.items():
        if len(dup_keys) > 1:
            errors.append(f"Одинаковый файл JPG: {', '.join(dup_keys)}")

    by_master = defaultdict(list)
    for k in keys:
        by_master[master_for(k)].append(k)
    for master, mk in by_master.items():
        if len(mk) > 3:
            errors.append(f"Слишком много групп с мастером {master}: {mk}")

    print(f"Позиций: {len(products)}, imgKey: {len(keys)}, JPG: {len(files)}")
    print(f"Уникальных MD5: {len(md5_map)}, мастеров: {len(by_master)}")
    if errors:
        print("ОШИБКИ:")
        for e in errors[:30]:
            print(" -", e)
        if len(errors) > 30:
            print(f" ... еще {len(errors) - 30}")
        sys.exit(1)
    print("OK: группировки и файлы согласованы")


if __name__ == "__main__":
    main()
