"""Fetches public-domain photo surfaces from Poly Haven and packs each as grey detail plus normal map."""

import io
import os
import sys
import urllib.request

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "..", "public", "art", "surface")
SOURCE = "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/{0}/{0}_{1}_1k.jpg"
SURFACES = {"asphalt": "asphalt_pit_lane", "paving": "concrete_pavers_03", "plaster": "painted_plaster_wall", "stain": "concrete_wall_006"}
SIZE = 1024
CONTRAST = 1.6
GRIT = {"asphalt": (48, 4)}


def fetch(name, kind):
    request = urllib.request.Request(SOURCE.format(name, kind), headers={"User-Agent": "game-asset-build"})
    with urllib.request.urlopen(request, timeout=60) as reply:
        return Image.open(io.BytesIO(reply.read())).convert("RGB").resize((SIZE, SIZE), Image.LANCZOS)


def even(picture, reach):
    """Takes out what is broader than the reach in pixels, because it shows as stripes where the tile repeats."""
    broad = gaussian_filter(picture, (reach, reach, 0), mode="wrap")
    return picture - broad + picture.mean((0, 1))


def main():
    os.makedirs(OUT, exist_ok=True)
    for name in sys.argv[1:] or SURFACES:
        source = SURFACES[name]
        grey, bump = (np.asarray(fetch(source, kind)).astype(float) for kind in ("diff", "nor_gl"))
        reach, contrast = GRIT.get(name, (None, CONTRAST))
        if reach:
            grey, bump = (even(picture, reach) for picture in (grey, bump))
        grey = grey @ (0.299, 0.587, 0.114)
        spread = np.clip(0.5 + (grey - grey.mean()) / 255 * contrast, 0, 1)
        Image.fromarray((spread * 255).astype(np.uint8)).convert("RGB").save(os.path.join(OUT, f"{name}.webp"), "WEBP", quality=72, method=6)
        Image.fromarray(np.clip(bump, 0, 255).round().astype(np.uint8)).save(os.path.join(OUT, f"{name}_n.webp"), "WEBP", quality=78, method=6)


if __name__ == "__main__":
    main()
