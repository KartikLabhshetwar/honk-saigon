"""Fetches public-domain photo surfaces from Poly Haven and packs each as grey detail plus normal map."""

import io
import os
import urllib.request

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "..", "public", "art", "surface")
SOURCE = "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/{0}/{0}_{1}_1k.jpg"
SURFACES = {"asphalt": "worn_asphalt", "paving": "concrete_pavers_03", "plaster": "painted_plaster_wall", "stain": "concrete_wall_006"}
SIZE = 1024


def fetch(name, kind):
    request = urllib.request.Request(SOURCE.format(name, kind), headers={"User-Agent": "game-asset-build"})
    with urllib.request.urlopen(request, timeout=60) as reply:
        return Image.open(io.BytesIO(reply.read())).convert("RGB").resize((SIZE, SIZE), Image.LANCZOS)


def main():
    os.makedirs(OUT, exist_ok=True)
    for name, source in SURFACES.items():
        grey = np.asarray(fetch(source, "diff").convert("L")).astype(float)
        spread = np.clip(0.5 + (grey - grey.mean()) / 255 * 1.6, 0, 1)
        Image.fromarray((spread * 255).astype(np.uint8)).convert("RGB").save(os.path.join(OUT, f"{name}.webp"), "WEBP", quality=72, method=6)
        fetch(source, "nor_gl").save(os.path.join(OUT, f"{name}_n.webp"), "WEBP", quality=78, method=6)


if __name__ == "__main__":
    main()
