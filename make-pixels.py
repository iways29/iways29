#!/usr/bin/env python3
"""Turn photo.jpg into photo.pixels.json (a 64x64 grid of hex colors)
for the header card. Run this after replacing photo.jpg:

    pip install Pillow   # one-time
    python3 make-pixels.py
    node generate.mjs
"""
import json
from PIL import Image, ImageEnhance

im = Image.open("photo.jpg").convert("RGB")
# Square center-crop so the grid never distorts the photo.
w, h = im.size
side = min(w, h)
im = im.crop(((w - side) // 2, (h - side) // 2, (w + side) // 2, (h + side) // 2))
im = im.point(lambda v: int(255 * (v / 255) ** 0.9))  # slight shadow lift
im = ImageEnhance.Color(im).enhance(1.15)
im = ImageEnhance.Contrast(im).enhance(1.05)
small = im.resize((64, 64), Image.LANCZOS)
px = small.load()
rows = [[f"#{px[x, y][0]:02x}{px[x, y][1]:02x}{px[x, y][2]:02x}"
         for x in range(64)] for y in range(64)]

with open("photo.pixels.json", "w") as f:
    json.dump({"width": 64, "height": 64, "source": "photo.jpg", "rows": rows}, f)
print("wrote photo.pixels.json (64x64) — now run: node generate.mjs")
