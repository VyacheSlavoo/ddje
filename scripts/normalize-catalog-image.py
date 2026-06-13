#!/usr/bin/env python3
"""Привести фото к 800×600, cover-crop 4:3, JPEG."""
import sys
from PIL import Image

W, H = 800, 600
TARGET = W / H


def main(src: str, dst: str):
    img = Image.open(src).convert("RGB")
    w, h = img.size
    ar = w / h
    if ar > TARGET:
        nw = int(h * TARGET)
        left = (w - nw) // 2
        img = img.crop((left, 0, left + nw, h))
    else:
        nh = int(w / TARGET)
        top = (h - nh) // 2
        img = img.crop((0, top, w, top + nh))
    img = img.resize((W, H), Image.Resampling.LANCZOS)
    img.save(dst, "JPEG", quality=92, optimize=True)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
