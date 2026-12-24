"""Makes the half-size copies of the game's pictures that the start and small screens use: python3 tools/art/small.py [names, for example people/driver]"""
import os
import sys
from concurrent.futures import ProcessPoolExecutor

from PIL import Image

ART = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "public", "art")
SHEETS = ["street", "street_n", "signs", "events", "events_n", "machines"]
FOLDERS = ["people", "surface", "sky"]
QUALITY = 78


def bled(picture):
    """Carries the colour of leaves and hair on into what is cut out around them, so that no dark rim shows."""
    below = Image.new("RGBA", picture.size)
    for k in (64, 32, 16, 8, 4, 2):
        below.alpha_composite(picture.reduce(k).resize(picture.size, Image.BILINEAR))
    below.alpha_composite(picture)
    below.putalpha(picture.getchannel("A"))
    return below


def shrink(name):
    picture = Image.open(os.path.join(ART, name + ".webp")).reduce(2)
    path = os.path.join(ART, "small", name + ".webp")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    (bled(picture) if picture.mode == "RGBA" else picture).save(path, quality=QUALITY, method=6, exact=True)
    return os.path.getsize(path)


if __name__ == "__main__":
    names = sys.argv[1:] or SHEETS + [f"{folder}/{file[:-5]}" for folder in FOLDERS for file in sorted(os.listdir(os.path.join(ART, folder)))]
    with ProcessPoolExecutor() as pool:
        sizes = dict(zip(names, pool.map(shrink, names)))
    for group in SHEETS + FOLDERS:
        print(f"{group}: {sum(size for name, size in sizes.items() if name.split('/')[0] == group) / 1024:.0f} KB")
