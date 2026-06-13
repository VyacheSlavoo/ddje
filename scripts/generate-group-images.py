#!/usr/bin/env python3
"""Новое AI-фото только для imgKey-дублей (тот же стиль, что каталог)."""
import hashlib
import json
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA_JS = ROOT / "assets/js/data.js"
GROUPS = ROOT / "assets/img/catalog/groups"
W, H = 800, 600
UA = "Mozilla/5.0 (compatible; BetoPlusCatalog/1.0)"

STYLE = (
    "Ultra-realistic photograph from a real Russian concrete plant or builder materials yard. "
    "Natural daylight, asphalt or worn concrete ground, authentic industrial atmosphere. "
    "The product is the clear main subject in a real environment — not studio cyclorama, not CGI, "
    "not a marketplace product card. No text, no letters, no logos, no labels, no watermarks, no people. "
    "4:3 horizontal, photorealistic"
)

GROUP_SUBJECTS = {
    "arenda-hose": "Heavy rubber concrete delivery hose coiled on ground at batching plant",
    "arenda-pumi": "PUMI truck concrete mixer with pump unit parked at Russian batching plant",
    "beton-tov": "Commercial ready-mix concrete truck drum and fresh concrete on plant apron",
    "scheme-g": "Concrete grade sample cubes lined up at laboratory yard outdoors",
    "suhoy": "Loose pile of dry ready-mix concrete powder and aggregate scattered on asphalt at batching plant yard",
    "toshiy": "Lean dry concrete mix pile and thin mortar sample on gravel ground",
    "pesobeton": "Sandy concrete cube sawn in half showing sand aggregate on dusty floor",
    "rastvor-klad": "Fresh gray masonry mortar in plastic tub with metal trowel",
    "rastvor-mont": (
        "Thick wet mounting mortar for precast concrete, "
        "fresh gray mix in galvanized bucket beside steel anchor bolts on construction site"
    ),
}

# Один «эталон» на мастер — остальные с тем же masters/*.jpg перегенерировать
MASTER_KEEPER = {
    "arenda": "arenda-abn",
    "rastvor": "rastvor-cps",
    "beton": "beton",
    "fibro": "fibro",
    "granite": "granite",
    "keramzit": "keramzit",
    "gravel": "gravel-fine",
    "pmd": "pmd",
}


def load_img_keys():
    cmd = (
        "const fs=require('fs');"
        f"const s=fs.readFileSync({json.dumps(str(DATA_JS))},'utf8');"
        "const fn=new Function(s+'return PRODUCTS;');"
        "const k=new Set(fn().map(p=>p.imgKey));"
        "console.log(JSON.stringify([...k].sort()));"
    )
    return json.loads(subprocess.check_output(["node", "-e", cmd], text=True))


def master_for(key: str) -> str:
    import importlib.util

    spec = importlib.util.spec_from_file_location("sg", ROOT / "scripts/sync-group-images.py")
    sg = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(sg)
    return sg.master_for(key)


def keys_to_regenerate():
    keys = load_img_keys()
    by_master = {}
    for k in keys:
        m = master_for(k)
        by_master.setdefault(m, []).append(k)
    regen = []
    for m, group in by_master.items():
        keeper = MASTER_KEEPER.get(m, sorted(group)[0])
        for k in group:
            if k != keeper and k in GROUP_SUBJECTS:
                regen.append(k)
    return sorted(regen)


def seed_for(key: str) -> int:
    return int(hashlib.md5(key.encode()).hexdigest()[:8], 16) % 2_000_000


def download(prompt: str, dest: Path, seed: int) -> bool:
    q = urllib.parse.quote(prompt, safe="")
    url = f"https://image.pollinations.ai/prompt/{q}?width={W}&height={H}&nologo=true&seed={seed}"
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=180) as resp:
            data = resp.read()
        if len(data) < 12_000:
            return False
        dest.write_bytes(data)
        return True
    except OSError as e:
        print(f"  {e}")
        return False


def normalize(path: Path) -> None:
    subprocess.run(
        ["sips", "-s", "format", "jpeg", "-z", str(H), str(W), str(path), "--out", str(path)],
        check=True,
        capture_output=True,
    )


def main():
    fresh = "--fresh" in sys.argv
    only = [a for a in sys.argv[1:] if not a.startswith("-")]
    if only:
        regen = [k for k in only if k in GROUP_SUBJECTS]
    else:
        regen = keys_to_regenerate()
    print("Regenerate:", ", ".join(regen), "(fresh seed)" if fresh else "")
    ok = 0
    for key in regen:
        subject = GROUP_SUBJECTS.get(key)
        if not subject:
            continue
        dest = GROUPS / f"{key}.jpg"
        prompt = f"{STYLE}. {subject}"
        seed = seed_for(key)
        if fresh:
            seed = (seed + int(time.time())) % 2_000_000
        print(f"{key} …", flush=True)
        for attempt in range(4):
            if download(prompt, dest, seed + attempt * 31):
                try:
                    normalize(dest)
                    print(f"  ok ({dest.stat().st_size // 1024} KB)")
                    ok += 1
                    break
                except subprocess.CalledProcessError:
                    print("  sips failed")
            time.sleep(2.5)
        else:
            print("  FAIL (Pollinations)")
        time.sleep(1.5)
    print(f"\nDone: {ok}/{len(regen)}")
    return 0 if ok == len(regen) else 1


if __name__ == "__main__":
    sys.exit(main())
