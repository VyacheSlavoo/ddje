#!/bin/bash
# Перемещает сгенерированные PNG/JPG из корня проекта в assets/img/catalog и нормализует размер
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/assets/img/catalog"
mkdir -p "$OUT"

for slug in $(python3 -c "import json; d=json.load(open('$ROOT/scripts/catalog-prompts.json')); print(' '.join(i['slug'] for i in d['items']))"); do
  for ext in jpg jpeg png webp; do
    for base in "$ROOT/$slug.$ext" "$ROOT/assets/$slug.$ext"; do
      if [ -f "$base" ]; then
        dest="$OUT/$slug.jpg"
        cp "$base" "$dest"
        sips -s format jpeg -z 600 800 "$dest" --out "$dest" >/dev/null 2>&1 || true
        echo "applied: $slug"
        break 2
      fi
    done
  done
done

echo "Catalog images in $OUT: $(ls -1 "$OUT"/*.jpg 2>/dev/null | wc -l | tr -d ' ')"
