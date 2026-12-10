#!/usr/bin/env python3
"""Builds the web-ready artwork from the drawings in assets/source.

- assets/hub.webp: the centre piece, trimmed and resized.
- assets/trains/train-<colour>.webp: one train per colour in js/rules.js,
  with only the white paintwork recoloured (linework, gold bands and coal stay as drawn).
- assets/trains/train-results.webp: the train that delivers the results.

Run from the project folder:  python3 tools/make_assets.py   (needs Pillow and numpy)
Re-run it after changing the colours in js/rules.js or replacing a source drawing.
"""

import re
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "assets" / "source"
OUT = ROOT / "assets"

RESULTS_TRAIN = "#8A2432"
# Very dark paint would swallow the black linework, so those colours are lightened for the drawing only.
TINT_OVERRIDES = {"black": "#4A4A52"}
UNTINTED = {"white"}  # the drawing is already white


def colours_from_rules():
    text = (ROOT / "js" / "rules.js").read_text()
    return re.findall(r'id:\s*"([a-z]+)",\s*name:\s*"[^"]+",\s*hex:\s*"(#[0-9A-Fa-f]{6})"', text)


def trim(im, pad=6):
    alpha = np.asarray(im)[..., 3]
    ys, xs = np.where(alpha > 10)
    box = (max(xs.min() - pad, 0), max(ys.min() - pad, 0), min(xs.max() + pad + 1, im.width), min(ys.max() + pad + 1, im.height))
    return im.crop(box)


def smooth(x, lo, hi):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def hex_rgb(h):
    return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], dtype=float) / 255


def tint(im, hex_colour):
    a = np.asarray(im).astype(float) / 255
    rgb, alpha = a[..., :3], a[..., 3]
    mx, mn = rgb.max(-1), rgb.min(-1)
    sat = (mx - mn) / np.maximum(mx, 1e-6)
    # Paintwork = light and colourless. Outlines (dark) and gold bands (saturated) are left alone.
    paint = smooth(mx, 0.48, 0.66) * (1 - smooth(sat, 0.12, 0.24))
    lum = rgb @ np.array([0.299, 0.587, 0.114])
    ref = np.percentile(lum[(paint > 0.9) & (alpha > 0.9)], 97)
    shade = np.clip(lum / ref, 0, 1)[..., None]
    painted = shade * hex_rgb(hex_colour)
    out = rgb * (1 - paint[..., None]) + painted * paint[..., None]
    return Image.fromarray((np.dstack([out, alpha]) * 255).round().astype(np.uint8), "RGBA")


def main():
    (OUT / "trains").mkdir(parents=True, exist_ok=True)

    hub = trim(Image.open(SRC / "centre.png").convert("RGBA"))
    side = max(hub.size)
    square = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    square.paste(hub, ((side - hub.width) // 2, (side - hub.height) // 2))
    hub = square.resize((1000, 1000), Image.LANCZOS)
    hub.save(OUT / "hub.webp", quality=86, method=6)

    train = trim(Image.open(SRC / "train.png").convert("RGBA"))
    height = 520
    train = train.resize((round(train.width * height / train.height), height), Image.LANCZOS)
    print("train size:", train.size, "aspect:", round(train.width / train.height, 4))

    jobs = [(cid, hexc) for cid, hexc in colours_from_rules()] + [("results", RESULTS_TRAIN)]
    for cid, hexc in jobs:
        img = train if cid in UNTINTED else tint(train, TINT_OVERRIDES.get(cid, hexc))
        img.save(OUT / "trains" / f"train-{cid}.webp", quality=90, method=6)
        print("train", cid)


if __name__ == "__main__":
    main()
