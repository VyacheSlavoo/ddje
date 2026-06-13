#!/usr/bin/env python3
"""
Фото каталога 800×600: пул реалистичных снимков (Wikimedia Commons) + уникальный кроп на каждый slug.
"""
import hashlib
import json
import os
import subprocess
import time
import urllib.parse
import urllib.request
from pathlib import Path

from PIL import Image, ImageEnhance

ROOT = Path(__file__).resolve().parents[1]
STOCK = ROOT / "assets/img/stock"
MASTERS = STOCK / "masters"
OUT = ROOT / "assets/img/catalog"
DATA_JS = ROOT / "assets/js/data.js"
W, H = 800, 600
TARGET = W / H
UA = "BetoPlusCatalog/1.0 (educational; contact: site owner)"

POOLS = {
    "beton": "ready mix concrete batching plant",
    "granite": "granite aggregate concrete construction",
    "gravel": "gravel concrete aggregate sample",
    "pmd": "concrete winter construction frost",
    "fibro": "fiber reinforced concrete",
    "keramzit": "lightweight concrete block",
    "special": "concrete construction materials yard",
    "rastvor": "masonry mortar construction",
    "armatura": "rebar steel reinforcement construction",
    "arenda": "concrete pump truck construction",
    "pesok": "construction sand pile",
}


def load_products():
    cmd = (
        "const fs=require('fs');"
        f"const s=fs.readFileSync({json.dumps(str(DATA_JS))},'utf8');"
        "const fn=new Function(s+'return PRODUCTS;');"
        "console.log(JSON.stringify(fn()));"
    )
    out = subprocess.check_output(["node", "-e", cmd], text=True)
    return json.loads(out)


def pool_key(p: dict) -> str:
    m = p["mark"].lower()
    c = p["cat"]
    if c == "pesok":
        return "pesok"
    if c == "arenda":
        return "arenda"
    if c == "armatura":
        return "armatura"
    if c == "rastvor":
        return "rastvor"
    if "пмд" in m or "противомороз" in m:
        return "pmd"
    if "фибр" in m:
        return "fibro"
    if "керамзит" in m:
        return "keramzit"
    if c == "special":
        return "special"
    if "гранит" in m or "грните" in m:
        return "granite"
    if "щебен" in m or "гравий" in m:
        return "gravel"
    return "beton"


def wiki_urls(query: str, limit: int = 8):
    url = (
        "https://commons.wikimedia.org/w/api.php?"
        + urllib.parse.urlencode(
            {
                "action": "query",
                "generator": "search",
                "gsrsearch": query,
                "gsrnamespace": 6,
                "gsrlimit": limit,
                "prop": "imageinfo",
                "iiprop": "url|size|mime",
                "iiurlwidth": 1800,
                "format": "json",
            }
        )
    )
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    data = json.loads(urllib.request.urlopen(req, timeout=45).read())
    urls = []
    for page in data.get("query", {}).get("pages", {}).values():
        ii = (page.get("imageinfo") or [{}])[0]
        mime = ii.get("mime", "")
        if mime and not mime.startswith("image/"):
            continue
        u = ii.get("thumburl") or ii.get("url")
        w = ii.get("width") or 0
        if u and w >= 500:
            urls.append(u)
    return urls


def download(url: str, dest: Path) -> bool:
    if dest.is_file() and dest.stat().st_size > 20_000:
        return True
    try:
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=90) as resp:
            data = resp.read()
        if len(data) < 20_000:
            return False
        dest.write_bytes(data)
        return True
    except OSError as e:
        print(f"    download fail: {e}")
        return False


def ensure_pool(pool: str) -> list[Path]:
    STOCK.mkdir(parents=True, exist_ok=True)
    MASTERS.mkdir(parents=True, exist_ok=True)
    master = MASTERS / f"{pool}.jpg"
    if master.is_file() and master.stat().st_size > 20_000:
        return [master]
    paths = sorted(STOCK.glob(f"{pool}-*.jpg"))
    if len(paths) >= 1:
        return paths
    print(f"  fetch pool «{pool}»: {POOLS[pool]}")
    urls = wiki_urls(POOLS[pool], limit=10)
    paths = []
    for i, url in enumerate(urls[:6]):
        dest = STOCK / f"{pool}-{i}.jpg"
        if download(url, dest):
            try:
                Image.open(dest).convert("RGB").save(dest, "JPEG", quality=92)
                paths.append(dest)
                print(f"    ok {dest.name}")
            except OSError:
                dest.unlink(missing_ok=True)
        time.sleep(0.4)
    return paths


def crop_unique(img: Image.Image, slug: str) -> Image.Image:
    h = int(hashlib.md5(slug.encode()).hexdigest()[:8], 16)
    w, ht = img.size
    cw, ch = int(w * 0.78), int(ht * 0.78)
    ox = (h % 1000) * max(1, w - cw) // 1000
    oy = ((h // 1000) % 1000) * max(1, ht - ch) // 1000
    img = img.crop((ox, oy, ox + cw, oy + ch))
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


def grade(img: Image.Image, slug: str) -> Image.Image:
    h = int(hashlib.md5(slug.encode()).hexdigest()[:6], 16)
    img = ImageEnhance.Color(img).enhance(0.98 + (h % 7) * 0.01)
    img = ImageEnhance.Contrast(img).enhance(1.03 + (h % 5) * 0.01)
    img = ImageEnhance.Brightness(img).enhance(0.98 + (h % 4) * 0.01)
    img = ImageEnhance.Sharpness(img).enhance(1.06)
    return img


def build_one(p: dict, masters: dict[str, list[Path]]) -> bool:
    pool = pool_key(p)
    files = masters.get(pool) or masters.get("beton") or []
    if not files:
        return False
    h = int(hashlib.md5(p["slug"].encode()).hexdigest()[:8], 16)
    src = files[h % len(files)]
    try:
        raw = Image.open(src).convert("RGB")
        out = grade(crop_unique(raw, p["slug"]), p["slug"])
        dest = OUT / f"{p['slug']}.jpg"
        out.save(dest, "JPEG", quality=91, optimize=True)
        return True
    except OSError as e:
        print(f"  FAIL {p['slug']}: {e}")
        return False


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    products = load_products()
    pools_needed = {pool_key(p) for p in products} | {"beton"}
    masters = {}
    for pool in sorted(pools_needed):
        masters[pool] = ensure_pool(pool)
        if not masters[pool]:
            print(f"  WARN: empty pool {pool}, fallback beton")
    if not masters.get("beton"):
        masters["beton"] = ensure_pool("beton")

    ok = skip = 0
    for i, p in enumerate(products):
        dest = OUT / f"{p['slug']}.jpg"
        if dest.is_file() and dest.stat().st_size > 25_000:
            skip += 1
            continue
        if build_one(p, masters):
            ok += 1
            if (ok + skip) % 25 == 0:
                print(f"  … {ok + skip}/{len(products)}")
        else:
            print(f"  skip build: {p['slug']}")
    print(f"\nDone: new={ok}, skipped={skip}, total jpg={len(list(OUT.glob('*.jpg')))} → {OUT}")


if __name__ == "__main__":
    main()
