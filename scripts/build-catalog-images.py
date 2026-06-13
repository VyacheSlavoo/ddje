#!/usr/bin/env python3
"""Сборка уникальных фото каталога 800×600 в едином формате."""
import hashlib
import json
import os
import subprocess
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PHOTOS = os.path.join(ROOT, "assets/img/photos")
OUT = os.path.join(ROOT, "assets/img/catalog")
MANIFEST = os.path.join(ROOT, "scripts/catalog-images.json")
W, H = 800, 600


UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
)


def pexels_url(pid: int) -> str:
    return (
        f"https://images.pexels.com/photos/{pid}/pexels-photo-{pid}.jpeg"
        f"?auto=compress&cs=tinysrgb&w={W}&h={H}&fit=crop"
    )


def download(url: str, dest: str) -> bool:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Referer": "https://www.pexels.com/"})
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            data = resp.read()
        if len(data) < 8000:
            return False
        with open(dest, "wb") as f:
            f.write(data)
        return True
    except OSError as e:
        print(f"  download error: {e}")
        return False


def process_image(src: str, dest: str, slug: str = "") -> None:
    """Кроп 4:3 и ресайз через sips (macOS). Сдвиг кропа по slug — разные кадры из одного файла."""
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    subprocess.run(["cp", src, dest], check=True)
    subprocess.run(["sips", "-s", "format", "jpeg", dest, "--out", dest], check=True, capture_output=True)
    # чуть крупнее, затем кроп со сдвигом
    subprocess.run(["sips", "-Z", "1200", dest, "--out", dest], check=True, capture_output=True)
    h = int(subprocess.check_output(["sips", "-g", "pixelHeight", dest], text=True).split()[-1])
    w = int(subprocess.check_output(["sips", "-g", "pixelWidth", dest], text=True).split()[-1])
    seed = int(hashlib.md5(slug.encode()).hexdigest()[:8], 16) if slug else 0
    max_ox = max(0, w - W)
    max_oy = max(0, h - H)
    ox = (seed % 1000) * max_ox // 1000 if max_ox else 0
    oy = ((seed // 1000) % 1000) * max_oy // 1000 if max_oy else 0
    if max_ox or max_oy:
        subprocess.run(
            ["sips", "-c", str(H), str(W), "--cropOffset", str(ox), str(oy), dest, "--out", dest],
            check=True,
            capture_output=True,
        )
    else:
        subprocess.run(["sips", "-z", str(H), str(W), dest, "--out", dest], check=True, capture_output=True)


def main():
    data = json.load(open(MANIFEST, encoding="utf-8"))
    os.makedirs(OUT, exist_ok=True)
    tmp = os.path.join(OUT, ".tmp")
    os.makedirs(tmp, exist_ok=True)

    used_local = set()
    ok = 0

    for slug, spec in data["products"].items():
        dest = os.path.join(OUT, f"{slug}.jpg")
        raw = os.path.join(tmp, f"{slug}-raw.jpg")
        got = False

        if spec.get("local"):
            name = spec["local"]
            if name in used_local:
                print(f"warn: {slug} — local {name} already used, try pexels")
            else:
                path = os.path.join(PHOTOS, name)
                if os.path.isfile(path):
                    subprocess.run(["cp", path, raw], check=True)
                    used_local.add(name)
                    got = True

        if not got and spec.get("pexels"):
            got = download(pexels_url(int(spec["pexels"])), raw)

        if not got:
            pool = sorted(f for f in os.listdir(PHOTOS) if f.lower().endswith(".jpg"))
            if pool:
                idx = int(hashlib.md5(slug.encode()).hexdigest(), 16) % len(pool)
                subprocess.run(["cp", os.path.join(PHOTOS, pool[idx]), raw], check=True)
                got = True
                print(f"  fallback: {pool[idx]}")

        if not got:
            print(f"FAIL: {slug}")
            continue

        process_image(raw, dest, slug)
        print(f"ok: {slug}")
        ok += 1

    print(f"\n{ok}/{len(data['products'])} images → {OUT}")


if __name__ == "__main__":
    main()
