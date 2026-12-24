"""Fetches public-domain photo surfaces from Poly Haven and ambientCG and packs each as a picture plus normal map. Only grass keeps its colours, everything else becomes grey detail."""

import io
import os
import sys
import urllib.request
import zipfile

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "..", "public", "art", "surface")
HAVEN = "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/{0}/{0}_{1}_1k.jpg"
AMBIENT = "https://ambientcg.com/get?file={0}_1K-JPG.zip"
PARTS = {"diff": "Color", "nor_gl": "NormalGL"}
SURFACES = {"asphalt": "asphalt_pit_lane", "paving": "concrete_pavers_03", "plaster": "painted_plaster_wall", "stain": "concrete_wall_006", "plates": "concrete_pavement_02", "grass": "Grass004"}
SIZE = 1024
SMALL = {"plates": 512, "grass": 512}
CONTRAST = 1.6
GRIT = {"asphalt": (48, 4)}


def read(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "game-asset-build"}), timeout=60) as reply:
        return io.BytesIO(reply.read())


def fetch(source):
    """The colours and the normal map of a surface."""
    if source.islower():
        return [Image.open(read(HAVEN.format(source, part))) for part in PARTS]
    archive = zipfile.ZipFile(read(AMBIENT.format(source)))
    return [Image.open(archive.open(f"{source}_1K-JPG_{part}.jpg")) for part in PARTS.values()]


def even(picture, reach):
    """Takes out what is broader than the reach in pixels, because it shows as stripes where the tile repeats."""
    broad = gaussian_filter(picture, (reach, reach, 0), mode="wrap")
    return picture - broad + picture.mean((0, 1))


def main():
    os.makedirs(OUT, exist_ok=True)
    for name in sys.argv[1:] or SURFACES:
        size = SMALL.get(name, SIZE)
        seen, bump = (np.asarray(picture.convert("RGB").resize((size, size), Image.LANCZOS)).astype(float) for picture in fetch(SURFACES[name]))
        reach, contrast = GRIT.get(name, (None, CONTRAST))
        if reach:
            seen, bump = (even(picture, reach) for picture in (seen, bump))
        if name != "grass":
            grey = seen @ (0.299, 0.587, 0.114)
            seen = np.repeat((0.5 + (grey - grey.mean()) / 255 * contrast)[..., None] * 255, 3, -1)
        for suffix, picture, quality in (("", seen, 72), ("_n", bump.round(), 78)):
            Image.fromarray(np.clip(picture, 0, 255).astype(np.uint8)).save(os.path.join(OUT, f"{name}{suffix}.webp"), "WEBP", quality=quality, method=6)


if __name__ == "__main__":
    main()
