#!/bin/bash
# Копирует AI-мастера из Cursor assets в assets/img/stock/masters/
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="${CURSOR_ASSETS:-$HOME/.cursor/projects/Users-vizilo-Downloads-site/assets}"
DST="$ROOT/assets/img/stock/masters"
mkdir -p "$DST"
map=(
  "master-beton.jpg:beton"
  "master-granite.jpg:granite"
  "master-gravel.jpg:gravel"
  "master-pmd.jpg:pmd"
  "master-fibro.jpg:fibro"
  "master-keramzit.jpg:keramzit"
  "master-rastvor.jpg:rastvor"
  "master-pesok.jpg:pesok"
  "master-arenda.jpg:arenda"
  "master-armatura.jpg:armatura"
  "master-special.jpg:special"
)
for pair in "${map[@]}"; do
  f="${pair%%:*}"
  p="${pair##*:}"
  if [[ -f "$SRC/$f" ]]; then
    cp "$SRC/$f" "$DST/$p.jpg"
    echo "ok $p.jpg"
  else
    echo "skip (not found): $SRC/$f"
  fi
done
echo "Masters → $DST"
