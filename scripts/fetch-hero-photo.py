#!/usr/bin/env python3
"""Реальное фото hero с Wikimedia — crop 16:9 без растягивания."""
import json
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from io import BytesIO
from pathlib import Path
from typing import Optional

from PIL import Image, ImageEnhance

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "assets/img/photos/hero.jpg"
W, H = 1920, 1080
TARGET_AR = W / H
UA = "BetoPlusCatalog/1.0 (hero; contact: site)"

SEARCHES = [
    "concrete batching plant silos",
    "ready mix concrete plant",
    "concrete mixer truck plant",
    "betonwerk silos",
]


def wiki_images(query: str, limit: int = 20):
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
                "iiprop": "url|size|mime|extmetadata",
                "iiurlwidth": 2400,
                "format": "json",
            }
        )
    )
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            data = json.loads(urllib.request.urlopen(req, timeout=60).read())
            break
        except OSError:
            if attempt >= 3:
                return []
            time.sleep(2 * (attempt + 1))
    out = []
    for page in data.get("query", {}).get("pages", {}).values():
        ii = (page.get("imageinfo") or [{}])[0]
        w, h = ii.get("width") or 0, ii.get("height") or 0
        if w < 1200 or h < 600:
            continue
        if h == 0:
            continue
        ar = w / h
        if ar < 1.35:
            continue
        mime = (ii.get("mime") or "").lower()
        if mime and not mime.startswith("image/"):
            continue
        u = ii.get("thumburl") or ii.get("url")
        if u:
            out.append({"url": u, "w": w, "h": h, "ar": ar, "title": page.get("title", "")})
    out.sort(key=lambda x: (-x["w"], -abs(x["ar"] - TARGET_AR)))
    return out


def download(url: str) -> Optional[Image.Image]:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        data = urllib.request.urlopen(req, timeout=90).read()
        if len(data) < 30_000:
            return None
        return Image.open(BytesIO(data)).convert("RGB")
    except OSError:
        return None


def cover_crop(img: Image.Image, tw: int, th: int) -> Image.Image:
    ar = img.size[0] / img.size[1]
    target = tw / th
    if ar > target:
        nw = int(img.size[1] * target)
        left = (img.size[0] - nw) // 2
        box = (left, 0, left + nw, img.size[1])
    else:
        nh = int(img.size[0] / target)
        top = (img.size[1] - nh) // 2
        box = (0, top, img.size[0], top + nh)
    img = img.crop(box)
    return img.resize((tw, th), Image.Resampling.LANCZOS)


def polish(img: Image.Image) -> Image.Image:
    img = ImageEnhance.Contrast(img).enhance(1.06)
    img = ImageEnhance.Color(img).enhance(0.92)
    return img


def main():
    OUT.parent.mkdir(parents=True, exist_ok=True)
    seen = set()
    for q in SEARCHES:
        print(f"Search: {q}")
        for meta in wiki_images(q):
            if meta["url"] in seen:
                continue
            seen.add(meta["url"])
            print(f"  try {meta['w']}×{meta['h']} {meta['title'][:50]}…", flush=True)
            img = download(meta["url"])
            if not img:
                continue
            out = polish(cover_crop(img, W, H))
            out.save(OUT, "JPEG", quality=90, optimize=True)
            print(f"OK → {OUT} ({OUT.stat().st_size // 1024} KB)")
            return 0
        time.sleep(1)
    print("No suitable image found")
    return 1


if __name__ == "__main__":
    sys.exit(main())
