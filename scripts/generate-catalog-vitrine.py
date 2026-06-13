#!/usr/bin/env python3
"""AI-генерация фото каталога — реалистичный стиль (см. catalog-prompts.json), 800×600."""
import hashlib
import json
import os
import subprocess
import sys
import time
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROMPTS = os.path.join(ROOT, "scripts/catalog-prompts.json")
OUT = os.path.join(ROOT, "assets/img/catalog")
W, H = 800, 600
UA = "Mozilla/5.0 (compatible; BetoPlusCatalog/1.0)"


def seed_for(slug: str) -> int:
    return int(hashlib.md5(slug.encode()).hexdigest()[:8], 16) % 2_000_000


def download_prompt(prompt: str, dest: str, seed: int) -> bool:
    q = urllib.parse.quote(prompt, safe="")
    url = f"https://image.pollinations.ai/prompt/{q}?width={W}&height={H}&nologo=true&seed={seed}"
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            data = resp.read()
        if len(data) < 10_000:
            return False
        with open(dest, "wb") as f:
            f.write(data)
        return True
    except OSError as e:
        print(f"  error: {e}")
        return False


def normalize(path: str) -> None:
    subprocess.run(
        ["sips", "-s", "format", "jpeg", "-z", str(H), str(W), path, "--out", path],
        check=True,
        capture_output=True,
    )


def main():
    data = json.load(open(PROMPTS, encoding="utf-8"))
    style = data["style"]
    os.makedirs(OUT, exist_ok=True)
    ok = 0

    only_missing = "--all" not in sys.argv

    for i, item in enumerate(data["items"]):
        slug = item["slug"]
        dest = os.path.join(OUT, f"{slug}.jpg")
        if only_missing and os.path.isfile(dest) and os.path.getsize(dest) > 10_000:
            print(f"[{i+1}/{len(data['items'])}] {slug} skip (exists)")
            ok += 1
            continue
        prompt = f"{style}. {item['subject']}"
        seed = seed_for(slug)
        print(f"[{i+1}/{len(data['items'])}] {slug} …", flush=True)

        for attempt in range(3):
            if download_prompt(prompt, dest, seed + attempt):
                try:
                    normalize(dest)
                    print(f"  ok ({os.path.getsize(dest)//1024} KB)")
                    ok += 1
                    break
                except subprocess.CalledProcessError:
                    print("  sips failed")
            else:
                print(f"  retry {attempt + 1}")
            time.sleep(2)
        else:
            print(f"  FAIL: {slug}")
        time.sleep(1.5)

    print(f"\nDone: {ok}/{len(data['items'])} → {OUT}")


if __name__ == "__main__":
    main()
