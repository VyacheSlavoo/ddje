#!/usr/bin/env python3
"""Запас: уникальное фото с Wikimedia для указанных imgKey."""
import hashlib
import json
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

from PIL import Image, ImageEnhance

ROOT = Path(__file__).resolve().parents[1]
DATA_JS = ROOT / "assets/js/data.js"
GROUPS = ROOT / "assets/img/catalog/groups"
W, H = 800, 600
TARGET = W / H
UA = "BetoPlusCatalog/1.0 (catalog)"

WIKI_QUERY = {
    "arenda-hose": "rubber hose industrial",
    "arenda-pumi": "concrete mixer truck",
    "beton-tov": "concrete test cubes",
    "scheme-g": "concrete laboratory",
    "suhoy": "cement bags pallet",
    "toshiy": "concrete construction",
    "pesobeton": "sand construction",
    "rastvor-klad": "mortar construction",
    "rastvor-mont": "mortar bucket",
}


def wiki_urls(query: str, limit: int = 15):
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
                "iiurlwidth": 1600,
                "format": "json",
            }
        )
    )
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            data = json.loads(urllib.request.urlopen(req, timeout=60).read())
            if "error" in data:
                raise OSError(data["error"].get("info", "wiki"))
            break
        except OSError:
            if attempt + 1 >= 4:
                return []
            time.sleep(2.5 * (attempt + 1))
    urls = []
    for page in data.get("query", {}).get("pages", {}).values():
        ii = (page.get("imageinfo") or [{}])[0]
        u = ii.get("thumburl") or ii.get("url")
        if u and (ii.get("width") or 0) >= 480:
            urls.append(u)
    return urls


def fit_cover(img):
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


def fetch(key: str):
    q = WIKI_QUERY.get(key)
    if not q:
        return False
    urls = wiki_urls(q)
    if not urls:
        return False
    h = int(hashlib.md5(key.encode()).hexdigest()[:8], 16)
    dest = GROUPS / f"{key}.jpg"
    tmp = GROUPS / f".tmp-{key}.jpg"
    for i, url in enumerate(urls[h % len(urls) :] + urls[: h % len(urls)]):
        if i >= 6:
            break
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            tmp.write_bytes(urllib.request.urlopen(req, timeout=90).read())
            img = fit_cover(Image.open(tmp).convert("RGB"))
            img.save(dest, "JPEG", quality=91)
            tmp.unlink(missing_ok=True)
            return dest.stat().st_size > 12_000
        except OSError:
            tmp.unlink(missing_ok=True)
        time.sleep(0.4)
    return False


def main():
    keys = [a for a in sys.argv[1:] if not a.startswith("-")]
    if not keys:
        print("Usage: fetch-group-images-wiki.py key1 key2 …")
        return 1
    ok = 0
    for key in keys:
        print(key, end=" ")
        if fetch(key):
            print("ok")
            ok += 1
        else:
            print("fail")
        time.sleep(2)
    return 0 if ok == len(keys) else 1


if __name__ == "__main__":
    sys.exit(main())
