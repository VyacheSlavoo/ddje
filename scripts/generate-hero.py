#!/usr/bin/env python3
"""Генерация фона hero (Pollinations). Композиция: сюжет справа, слева — под затемнение под текст."""
import hashlib
import shutil
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "assets/img/photos/hero.jpg"
W, H = 1920, 1080
UA = "Mozilla/5.0 (compatible; BetoPlusCatalog/1.0)"

PROMPT = (
    "Authentic unedited photograph at a ready-mix concrete plant, MAIN SUBJECT fresh gray plastic "
    "concrete flowing from mixer chute into a metal hopper, wet workable concrete texture clearly visible, "
    "rotating drum of a concrete mixer truck on the RIGHT, cement silos and batching plant in background, "
    "gray asphalt yard, Moscow region overcast daylight, natural true-to-life colors, "
    "real construction industry photo for concrete supplier website, 35mm documentary style f/8, "
    "calm darker empty area on the LEFT third for headline text, "
    "must look like a real photo not CGI not illustration not AI art, "
    "no people, no text, no logos, no watermarks"
)


def seed_for(key: str) -> int:
    return int(hashlib.md5(key.encode()).hexdigest()[:8], 16) % 2_000_000


def download(prompt: str, dest: Path, seed: int) -> bool:
    q = urllib.parse.quote(prompt, safe="")
    url = f"https://image.pollinations.ai/prompt/{q}?width={W}&height={H}&nologo=true&seed={seed}"
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=180) as resp:
            data = resp.read()
        if len(data) < 20_000:
            return False
        dest.write_bytes(data)
        return True
    except OSError as e:
        print(f"  {e}")
        return False


def normalize(path: Path) -> None:
    """Масштаб без растягивания: вписать в 1920×1080, обрезать лишнее."""
    from PIL import Image

    img = Image.open(path).convert("RGB")
    ar = img.size[0] / img.size[1]
    target = W / H
    if ar > target:
        nh = H
        nw = int(nh * ar)
    else:
        nw = W
        nh = int(nw / ar)
    img = img.resize((nw, nh), Image.Resampling.LANCZOS)
    left = max(0, (nw - W) // 2)
    top = max(0, (nh - H) // 2)
    img = img.crop((left, top, left + W, top + H))
    img.save(path, "JPEG", quality=90, optimize=True)


def main():
    fresh = "--fresh" in sys.argv
    OUT.parent.mkdir(parents=True, exist_ok=True)
    if OUT.is_file() and OUT.stat().st_size > 20_000:
        backup = OUT.with_suffix(".jpg.bak")
        if fresh or not backup.is_file():
            shutil.copy2(OUT, backup)
            print(f"Backup → {backup.name}")

    seed = seed_for("hero-premium-2026")
    if fresh:
        seed = (seed + int(time.time())) % 2_000_000

    print(f"Hero {W}×{H}, seed={seed}")
    for attempt in range(5):
        print(f"Attempt {attempt + 1}…", flush=True)
        if download(PROMPT, OUT, seed + attempt * 47):
            try:
                normalize(OUT)
                print(f"OK → {OUT} ({OUT.stat().st_size // 1024} KB)")
                return 0
            except subprocess.CalledProcessError:
                print("  sips failed")
        time.sleep(3)
    print("FAIL (Pollinations)")
    return 1


if __name__ == "__main__":
    sys.exit(main())
