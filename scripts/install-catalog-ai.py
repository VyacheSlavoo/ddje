#!/usr/bin/env python3
"""Установить AI-фото в assets/img/catalog/ (только slug из catalog-prompts.json)."""
import json
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.environ.get(
    "CURSOR_ASSETS",
    os.path.expanduser("~/.cursor/projects/Users-vizilo-Downloads-site/assets"),
)
OUT = os.path.join(ROOT, "assets/img/catalog")
PY = os.path.join(ROOT, "scripts/normalize-catalog-image.py")
PROMPTS = os.path.join(ROOT, "scripts/catalog-prompts.json")


def main():
    slugs = [i["slug"] for i in json.load(open(PROMPTS, encoding="utf-8"))["items"]]
    ok = miss = 0
    for slug in slugs:
        src = os.path.join(SRC, f"{slug}.jpg")
        dst = os.path.join(OUT, f"{slug}.jpg")
        if not os.path.isfile(src):
            print(f"MISSING: {src}")
            miss += 1
            continue
        subprocess.run([sys.executable, PY, src, dst], check=True)
        print(f"ok: {slug}")
        ok += 1
    print(f"\nInstalled {ok}/{len(slugs)}, missing {miss}")


if __name__ == "__main__":
    main()
