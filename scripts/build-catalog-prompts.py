#!/usr/bin/env python3
"""Генерация catalog-prompts.json для всех позиций из assets/js/data.js."""
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA_JS = ROOT / "assets/js/data.js"
OUT = Path(__file__).parent / "catalog-prompts.json"

STYLE = (
    "Ultra-realistic photograph from a real Russian concrete plant or builder materials yard. "
    "Natural daylight, asphalt or worn concrete ground, authentic industrial atmosphere. "
    "The product is the clear main subject in a real environment — not studio cyclorama, not CGI, "
    "not a marketplace product card. No text, no letters, no logos, no labels, no watermarks, no people. "
    "4:3 horizontal, photorealistic"
)


def load_products():
    cmd = (
        "const fs=require('fs');"
        f"const s=fs.readFileSync({json.dumps(str(DATA_JS))},'utf8');"
        "const fn=new Function(s+'return PRODUCTS;');"
        "console.log(JSON.stringify(fn()));"
    )
    out = subprocess.check_output(["node", "-e", cmd], text=True)
    return json.loads(out)


def subject_for(p: dict) -> str:
    mark = p["mark"]
    m = mark.lower()
    cat = p["cat"]

    if cat == "pesok":
        return "Large pile of yellow construction sand on asphalt at materials yard with shovel"
    if cat == "arenda":
        if "бетоновод" in m or "шланг" in m or "труба" in m:
            return "Heavy rubber concrete delivery hose coiled on ground at batching plant"
        if "pumi" in m or "миксер" in m:
            return "PUMI truck concrete mixer with pump unit parked at Russian batching plant"
        if "16-18" in m or "16" in m:
            return "Concrete pump truck with folded 18m boom at plant apron, documentary photo"
        if "20-24" in m or "22" in m or "24" in m:
            return "Truck-mounted concrete pump with folded 22m boom at industrial yard"
        if "26-32" in m or "28" in m or "30" in m:
            return "Large concrete pump truck 30m folded boom at batching plant parking"
        if "34-38" in m or "36" in m or "52" in m or "58" in m:
            return "Tall truck concrete pump with long folded boom at construction materials yard"
        return "Concrete pump truck and delivery equipment at Russian batching plant"
    if cat == "armatura":
        dia = re.search(r"ø\s*(\d+)|\b(\d{2})\s*мм", m, re.I)
        d = dia.group(1) or dia.group(2) if dia else "12"
        if "катанк" in m or "катан" in m:
            return f"Coiled smooth steel rebar coil {d}mm on wooden pallets at metal depot"
        if "немер" in m:
            return "Mixed bundle of various diameter ribbed steel rebar at warehouse yard"
        return f"Bundle of ribbed {d}mm steel rebar rods A500 tied with wire on asphalt"
    if cat == "rastvor":
        if "цпс" in m or "цементно" in m:
            return "Wet cement-sand screed leveled on wooden board at outdoor construction yard"
        if "кладоч" in m:
            return "Wet gray masonry mortar on metal trowel and plastic tub at batching plant"
        if "монтаж" in m:
            return "Smooth wet mounting mortar on wooden pallet at concrete plant yard"
        return "Fresh gray building mortar in metal tub at materials yard"
    if "пмд" in m or "противомороз" in m:
        return "Wet winter antifreeze concrete in open tub outdoors, cold industrial yard atmosphere"
    if "фибр" in m:
        return "Cut fiber-reinforced concrete sample showing synthetic fibers in cross-section on plant floor"
    if "керамзит" in m:
        return "Lightweight porous concrete block cut open showing expanded clay granules on rough floor"
    if "гидротех" in m or "гидро" in m:
        return "Dense waterproof concrete block with water droplets on outdoor industrial ground"
    if "тощ" in m:
        return "Dry lean concrete mix pile and thin slab sample on gravel yard"
    if "пескобетон" in m:
        return "Sandy concrete cube cut in half showing aggregate on dusty plant floor"
    if "сухой" in m:
        return "Loose pile of dry ready-mix concrete powder and aggregate scattered on asphalt at batching plant yard"
    if cat == "beton" or cat == "special":
        if "гранит" in m:
            base = "concrete cube cut showing dark granite aggregate"
        elif "щебен" in m or "гравий" in m:
            base = "fresh concrete sample with visible gravel aggregate on plant floor"
        elif "товарн" in m:
            base = "fresh wet gray ready-mix concrete in metal wheelbarrow at batching plant"
        elif "схем" in m:
            base = "labeled concrete strength test cubes on pallet at testing area"
        else:
            base = "fresh gray concrete cube sample on rough industrial floor"
        grade = re.search(r"\bм(\d{2,3})\b", m, re.I)
        g = f" grade M{grade.group(1)}" if grade else ""
        return f"{base}{g}, documentary commercial photo"
    return f"Construction material sample related to {mark[:60]}, at Russian concrete plant yard"


def main():
    products = load_products()
    items = [{"slug": p["slug"], "subject": subject_for(p)} for p in products]
    data = {"style": STYLE, "items": items}
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Wrote {len(items)} prompts → {OUT}")


if __name__ == "__main__":
    main()
