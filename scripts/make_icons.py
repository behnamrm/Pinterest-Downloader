"""Render the extension's icon set (original artwork) with Pillow + NumPy.

A hand-painted look: a Pinterest-red watercolor rounded square with ragged,
faded edges, paper grain and pigment blooms, and a white circle holding a
download arrow.

Usage: python3 scripts/make_icons.py [--variant disc|ring] [--out DIR]
"""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
S = 1024  # supersampled canvas
RED = np.array([230, 0, 35], dtype=np.float32)      # #E60023
DEEP = np.array([196, 0, 28], dtype=np.float32)     # pooled pigment
WHITE = np.array([255, 255, 255], dtype=np.float32)


def fractal_noise(rng, size, octaves, persistence=0.55, base=4):
    """Smooth value noise in [0, 1] built from bicubic-upscaled random grids."""
    out = np.zeros((size, size), dtype=np.float32)
    amp, total = 1.0, 0.0
    for o in range(octaves):
        cells = base * (2 ** o)
        grid = rng.random((cells, cells)).astype(np.float32)
        img = Image.fromarray((grid * 255).astype(np.uint8), "L").resize((size, size), Image.BICUBIC)
        out += amp * (np.asarray(img, dtype=np.float32) / 255.0)
        total += amp
        amp *= persistence
    out /= total
    return (out - out.min()) / (out.max() - out.min() + 1e-6)


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def rounded_box_sdf(px, py, half, radius):
    qx = np.abs(px) - half + radius
    qy = np.abs(py) - half + radius
    outside = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0))
    inside = np.minimum(np.maximum(qx, qy), 0)
    return outside + inside - radius


def segment_sdf(px, py, ax, ay, bx, by):
    pax, pay = px - ax, py - ay
    bax, bay = bx - ax, by - ay
    h = np.clip((pax * bax + pay * bay) / (bax * bax + bay * bay), 0, 1)
    return np.hypot(pax - bax * h, pay - bay * h)


def render(variant="disc", pad=40, rough=1.0, seed=7):
    rng = np.random.default_rng(seed)
    ys, xs = np.mgrid[0:S, 0:S].astype(np.float32)
    px, py = xs - S / 2, ys - S / 2

    # --- watercolor tile -------------------------------------------------
    half = S / 2 - pad - 18 * rough
    wobble = (fractal_noise(rng, S, 3, base=3) - 0.5) * 34 * rough \
        + (fractal_noise(rng, S, 4, base=12) - 0.5) * 12 * rough
    d = rounded_box_sdf(px, py, half, half * 0.36) + wobble

    # Faded, feathered edge whose softness varies around the shape.
    soft = 6 + 16 * rough * fractal_noise(rng, S, 2, base=3)
    grain = fractal_noise(rng, S, 3, persistence=0.7, base=96)
    edge = 1.0 - smoothstep(-soft, soft * 0.35, d + (grain - 0.5) * 10 * rough)

    # Pigment density: blooms, a darker pooled rim, and paper grain.
    blooms = fractal_noise(rng, S, 4, base=3)
    rim = np.exp(-np.square((d + 10) / 16)) * 0.55
    density = 0.74 + 0.26 * blooms + rim * 0.6 - (grain - 0.5) * 0.10
    density = np.clip(density, 0, 1.15)
    lightness = np.clip(density, 0, 1)[..., None]
    deep = np.clip(density - 1.0, 0, 0.15)[..., None] / 0.15
    color = WHITE + (RED - WHITE) * lightness
    color = color + (DEEP - color) * deep * 0.8
    alpha = edge * np.clip(0.55 + 0.5 * density, 0, 1)

    # --- hand-drawn glyph: white circle + download arrow -----------------
    R = half * 0.62
    ang = np.arctan2(py, px)
    r = np.hypot(px, py)
    hand = (fractal_noise(rng, S, 2, base=4) - 0.5) * 10 * rough
    circle_d = r - R * (1 + 0.012 * np.sin(3 * ang + 0.8) * rough) + hand

    sw = R * 0.17  # arrow stroke width
    top, tip = -R * 0.50, R * 0.45
    head = R * 0.36
    arrow_d = np.minimum.reduce([
        segment_sdf(px, py, 0, top, 0, tip - sw * 0.2),
        segment_sdf(px, py, -head, tip - head, 0, tip),
        segment_sdf(px, py, head, tip - head, 0, tip),
    ]) - sw / 2 + hand * 0.4

    aa = 1.6
    if variant == "ring":
        ring_w = R * 0.15
        ring = 1 - smoothstep(-aa, aa, np.abs(circle_d) - ring_w / 2)
        arrow = 1 - smoothstep(-aa, aa, arrow_d * 1.0)
        glyph = np.maximum(ring, arrow * (1 - smoothstep(-aa, aa, circle_d + ring_w)))
        white_amt = glyph
        red_on_white = np.zeros_like(glyph)
    else:  # white disc with a red arrow inside
        disc = 1 - smoothstep(-aa, aa, circle_d)
        arrow = 1 - smoothstep(-aa, aa, arrow_d)
        white_amt = disc
        red_on_white = arrow * disc

    # paper-white glyph with a whisper of texture so it feels painted
    paper = (WHITE - (grain[..., None] - 0.5) * 8)
    color = color + (paper - color) * white_amt[..., None]
    arrow_col = RED + (blooms[..., None] - 0.5) * np.array([10, 0, 10], dtype=np.float32)
    color = color + (arrow_col - color) * red_on_white[..., None]
    alpha = np.maximum(alpha, white_amt * edge)

    rgba = np.dstack([np.clip(color, 0, 255), np.clip(alpha, 0, 1) * 255]).astype(np.uint8)
    return Image.fromarray(rgba, "RGBA")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--variant", default="disc", choices=["disc", "ring"])
    ap.add_argument("--out", default=str(ROOT / "extension" / "icons"))
    ap.add_argument("--store", default=str(ROOT / "store"))
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)

    full = render(a.variant, pad=40)                 # 128 px icon: ~4 px padding
    small = render(a.variant, pad=8, rough=0.45)     # toolbar sizes: fill the box, calmer edges
    for size, src in ((16, small), (32, small), (48, full), (128, full)):
        src.resize((size, size), Image.LANCZOS).save(out / f"icon-{size}.png")

    store = Path(a.store)
    if store.exists():
        # Web Store: 96x96 artwork centered in a 128x128 transparent canvas.
        canvas = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
        canvas.alpha_composite(render(a.variant, pad=40).resize((104, 104), Image.LANCZOS), (12, 12))
        canvas.save(store / "store-icon-128.png")
        full.save(store / "logo-1024.png")
    print("icons written to", out)


if __name__ == "__main__":
    main()
