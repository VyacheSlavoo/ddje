#!/bin/bash
# Копирует сгенерированные AI-фото из assets Cursor → каталог сайта (800×600)
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="${CURSOR_ASSETS:-$HOME/.cursor/projects/Users-vizilo-Downloads-site/assets}"
OUT="$ROOT/assets/img/catalog"
PY="$ROOT/scripts/normalize-catalog-image.py"

for f in "$SRC"/*.jpg; do
  [ -f "$f" ] || continue
  base=$(basename "$f" .jpg)
  python3 "$PY" "$f" "$OUT/${base}.jpg"
  echo "installed: $base"
done
