#!/usr/bin/env python3
"""Сборка assets/js/data.js из scripts/yandex-products-raw.json (дамп Яндекс.Карт)."""
import json
import re
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW = Path(__file__).parent / "yandex-products-raw.json"
OUT = ROOT / "assets/js/data.js"

# Разделы прайса Яндекс.Карт → id категории на сайте
CATEGORY_RULES = [
    (r"аренда.*абн|аренда автобетононасоса", "arenda", "Аренда автобетононасоса (АБН)"),
    (r"аренда.*pumi|миксер.*pumi", "arenda", "Аренда миксера (PUMI)"),
    (r"аренда.*бетоновод|шланг|труба \d", "arenda", "Аренда доп. бетоноводов"),
    (r"^арматура", "armatura", "Арматура"),
    (r"^цпс", "rastvor", "ЦПС (цементно-песчаная смесь)"),
    (r"кладочный|монтажный раствор|^кладочный$", "rastvor", "Раствор (кладочный, штукатурный)"),
    (r"^песок", "pesok", "Песок"),
    (r"^сухой бетон", "special", "Сухой бетон"),
    (r"керамзит", "special", "Керамзитобетон"),
    (r"фибробетон", "special", "Фибробетон"),
    (r"гидротехн", "special", "Гидротехнический бетон"),
    (r"тощий бетон", "special", "Тощий бетон"),
    (r"пескобетон", "special", "Пескобетон"),
    (r"пмд", "special", "Бетон с противоморозными добавками (ПМД)"),
    (r"бетон товарный", "beton", "Бетон (доставка бетона)"),
    (r"бетон на гравии", "beton", "Бетон на гравии"),
    (r"бетон на граните|бетон на грните", "beton", "Бетон на граните"),
    (r"бетон на мелком щебне", "beton", "Бетон на мелком щебне"),
    (r"бетон по схеме", "beton", "Бетон по схеме Г"),
    (r"^бетон", "beton", "Бетон (доставка бетона)"),
]

CATEGORIES_META = {
    "beton": ("Товарный и специальный бетон", "м³", "Бетон на гравии, граните, мелком щебне, товарный, по схеме Г."),
    "special": ("Бетон с ПМД, фибра, керамзит, гидро", "м³", "ПМД, фибробетон, керамзитобетон, сухой, тощий, пескобетон."),
    "rastvor": ("Растворы и ЦПС", "м³", "Кладочный, монтажный раствор, цементно-песчаная смесь."),
    "armatura": ("Арматура", "тн", "А240, А500, А500С, 25Г2С, немерная — по прайсу Яндекс.Карт."),
    "pesok": ("Песок", "м³", "Песок строительный."),
    "arenda": ("Аренда техники", "ч", "АБН, PUMI, бетоноводы, трубы."),
}


CYR = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "ё": "e",
    "ж": "zh", "з": "z", "и": "i", "й": "y", "к": "k", "л": "l", "м": "m",
    "н": "n", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u",
    "ф": "f", "х": "h", "ц": "ts", "ч": "ch", "ш": "sh", "щ": "sch",
    "ъ": "", "ы": "y", "ь": "", "э": "e", "ю": "yu", "я": "ya",
}


def _translit_chunk(s: str) -> str:
    out = []
    for ch in s.lower().replace("ё", "е"):
        out.append(CYR.get(ch, ch))
    return "".join(out)


def slugify(name: str) -> str:
    s = _translit_chunk(name)
    s = re.sub(r"[^a-z0-9\s-]", "", s)
    s = re.sub(r"\s+", "-", s.strip())
    s = re.sub(r"-+", "-", s)
    return s[:80] or "item"


def classify(name: str):
    n = name.lower()
    for pat, cat_id, yandex_name in CATEGORY_RULES:
        if re.search(pat, n, re.I):
            return cat_id, yandex_name
    return "beton", "Бетон"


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


def img_key(name: str, cat_id: str, yandex_section: str) -> str:
    m = name.lower()
    if cat_id == "pesok":
        return "pesok"
    if cat_id == "arenda":
        if "pumi" in m or "миксер" in m:
            return "arenda-pumi"
        if "бетоновод" in m or "шланг" in m or "труба" in m:
            return "arenda-hose"
        return "arenda-abn"
    if cat_id == "armatura":
        return "armatura"
    if cat_id == "rastvor":
        if "цпс" in m:
            return "rastvor-cps"
        if "кладоч" in m:
            return "rastvor-klad"
        if "монтаж" in m:
            return "rastvor-mont"
        return "rastvor"
    if "пмд" in m or "противомороз" in m:
        base = "pmd"
    elif "фибр" in m:
        base = "fibro"
    elif "керамзит" in m:
        base = "keramzit"
    elif "гидротех" in m:
        base = "gidro"
    elif "тощ" in m:
        base = "toshiy"
    elif "пескобетон" in m:
        base = "pesobeton"
    elif "сухой" in m:
        base = "suhoy"
    elif "гранит" in m or "грните" in m:
        base = "granite"
    elif "щебен" in m or "мелком" in m:
        base = "gravel-fine"
    elif "гравий" in m:
        base = "gravel"
    elif "схем" in m:
        base = "scheme-g"
    elif "товарн" in m:
        base = "beton-tov"
    elif cat_id == "special":
        base = "special"
    else:
        base = "beton"
    return base


def parse_specs(name: str):
    specs = []
    for token in re.findall(r"[Пп]\d+|F\d+|W\d+|B[\d,.]+|М\d+|B\d+", name):
        if token not in specs:
            specs.append(token)
    if not specs and re.search(r"м\d{3}", name, re.I):
        m = re.search(r"м(\d{3})", name, re.I)
        if m:
            specs.append(f"М{m.group(1)}")
    return specs[:6] if specs else ["—"]


def main():
    items = json.load(open(RAW, encoding="utf-8"))
    seen = {}
    products = []
    cat_ids = set()

    for row in items:
        name = row["name"].strip()
        price = int(row["price"])
        unit = norm_unit(row.get("unit", "м³"))
        key = f"{name}|{price}|{unit}"
        if key in seen:
            continue
        seen[key] = True

        cat_id, yandex_section = classify(name)
        cat_ids.add(cat_id)
        base_slug = slugify(name)
        slug = base_slug
        n = 2
        while slug in {p["slug"] for p in products}:
            slug = f"{base_slug}-{n}"
            n += 1

        ik = img_key(name, cat_id, yandex_section)
        products.append(
            {
                "slug": slug,
                "imgKey": ik,
                "cat": cat_id,
                "yandexSection": yandex_section,
                "mark": name,
                "cls": "—",
                "specs": parse_specs(name),
                "price": price,
                "unit": unit,
                "use": "",
                "popular": name.startswith("Бетон Товарный B22,5 М300")
                or name == "Бетон Товарный B20 М250",
            }
        )

    categories = []
    order = ["beton", "special", "rastvor", "armatura", "pesok", "arenda"]
    for cid in order:
        if cid not in cat_ids:
            continue
        title, unit, desc = CATEGORIES_META[cid]
        categories.append({"id": cid, "name": title, "unit": unit, "desc": desc})

    lines = [
        "/* ==========================================================================",
        "   Бето+ — полный каталог 1:1 с Яндекс.Карт (Коммунарка + Красногорск).",
        "   Источник: https://yandex.ru/maps/org/beto_/44242454130/prices/",
        "             https://yandex.ru/maps/org/beto_/211798568924/prices/",
        "   Сгенерировано: scripts/build-full-catalog.py",
        "   Сырой дамп: scripts/yandex-products-raw.json",
        "   ========================================================================== */",
        "",
        "const CATALOG_GROUPS = 'assets/img/catalog/groups/';",
        "",
        "function productImage(p) {",
        "  if (!p) return null;",
        "  if (p.img) return p.img.startsWith('assets/') ? p.img : CATALOG_GROUPS + p.img;",
        "  if (p.imgKey) return CATALOG_GROUPS + p.imgKey + '.jpg';",
        "  return null;",
        "}",
        "",
        "const CATEGORIES = " + json.dumps(categories, ensure_ascii=False, indent=2) + ";",
        "",
        "const PRODUCTS = [",
    ]

    for p in products:
        pop = ", popular:true" if p.get("popular") else ""
        specs = json.dumps(p["specs"], ensure_ascii=False)
        lines.append(
            f"  {{slug:{json.dumps(p['slug'])},imgKey:{json.dumps(p['imgKey'])},cat:{json.dumps(p['cat'])},"
            f"yandexSection:{json.dumps(p['yandexSection'])},"
            f"mark:{json.dumps(p['mark'])},cls:{json.dumps(p['cls'])},"
            f"specs:{specs},price:{p['price']},unit:{json.dumps(p['unit'])},"
            f"use:{json.dumps(p['use'])}{pop}}},"
        )

    lines.append("];")
    lines.append("")

    OUT.write_text("\n".join(lines), encoding="utf-8")
    print(f"Wrote {len(products)} products, {len(categories)} categories → {OUT}")
    print("Затем: python3 scripts/build-product-descriptions.py  # описания в поле use")


if __name__ == "__main__":
    main()
