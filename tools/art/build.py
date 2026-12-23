"""Turns the raw painted art in tools/art/raw into the keyed, cropped and packed game assets."""

import os
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, "raw")
PUBLIC = os.path.join(HERE, "..", "..", "public")
ART = os.path.join(PUBLIC, "art")
PORTRAITS = os.path.join(PUBLIC, "portraits")

PERSONAS = ["aunty", "student", "business", "grandma", "tourist", "chef"]
FACES = PERSONAS + ["tuan"]
MOODS = ["neutral", "happy", "scared", "angry"]
LEVELS = ["morning", "lunch", "monsoon", "neon", "festival", "night", "daily"]
SHOPS = ["banhmi", "fruit", "cafe", "pho", "repair", "tailor", "lantern", "grocery"]
FLOORS = ["a", "b", "c", "d", "e", "f"]
SHOP_CROP = {"repair": 0.035, "lantern": 0.055}
MAGENTA = np.array([255.0, 0.0, 255.0])


def raw(name):
    return Image.open(os.path.join(RAW, f"{name}.png")).convert("RGB")


def smooth(x, lo, hi):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def key(im, despill_all=False):
    """Removes the flat magenta backdrop and its spill from an image."""
    c = np.asarray(im).astype(float)
    excess = np.minimum(c[..., 0], c[..., 2]) - c[..., 1]
    distance = np.linalg.norm(c - MAGENTA, axis=-1)
    alpha = np.maximum(1 - smooth(excess, 105, 225), smooth(distance, 150, 240))
    near = np.asarray(Image.fromarray((alpha < 0.98).astype(np.uint8) * 255).resize(im.size)).astype(bool)
    grown = near.copy()
    for axis in (0, 1):
        for shift in (-2, -1, 1, 2):
            grown |= np.roll(near, shift, axis)
    a = alpha[..., None]
    color = np.where(a > 0.02, (c - (1 - a) * MAGENTA) / np.maximum(a, 0.02), 0)
    spill = np.maximum(np.minimum(color[..., 0], color[..., 2]) - color[..., 1], 0) * (1 if despill_all else grown)
    color[..., 0] -= spill * 0.8
    color[..., 2] -= spill * 0.8
    return Image.fromarray(np.dstack([np.clip(color, 0, 255), alpha * 255]).astype(np.uint8), "RGBA")


def trim(im, pad=4):
    box = im.getchannel("A").point(lambda v: 255 if v > 24 else 0).getbbox()
    return im.crop((max(0, box[0] - pad), max(0, box[1] - pad), min(im.width, box[2] + pad), min(im.height, box[3] + pad)))


def largest(im):
    """Keeps only the biggest connected shape of a keyed image."""
    a = np.asarray(im).copy()
    labels, count = ndimage.label(a[..., 3] > 24)
    sizes = ndimage.sum(np.ones_like(labels), labels, range(1, count + 1))
    a[..., 3] = np.where(labels == int(np.argmax(sizes)) + 1, a[..., 3], 0)
    return Image.fromarray(a, "RGBA")


def inset(im, f):
    dx, dy = int(im.width * f), int(im.height * f)
    return im.crop((dx, dy, im.width - dx, im.height - dy))


def save(im, *path, quality=84):
    out = os.path.join(*path)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    im.save(out, "WEBP", quality=quality, method=6)
    print(f"{os.path.relpath(out, PUBLIC)} {im.size} {os.path.getsize(out) // 1024} KB")


def decal(cell):
    """Turns a face painted on flat skin into transparent features."""
    c = np.asarray(cell).astype(float)
    skin = np.median(np.concatenate([c[:20].reshape(-1, 3), c[-20:].reshape(-1, 3), c[:, :20].reshape(-1, 3)]), axis=0)
    distance = np.linalg.norm(c - skin, axis=-1)
    alpha = smooth(distance, 16, 62)[..., None]
    h, w = distance.shape
    yy, xx = np.mgrid[0:h, 0:w]
    edge = np.minimum(np.minimum(xx, w - 1 - xx) / w, np.minimum(yy, h - 1 - yy) / h)
    alpha = alpha * smooth(edge, 0.03, 0.1)[..., None]
    color = np.where(alpha > 0.03, (c - (1 - alpha) * skin) / np.maximum(alpha, 0.03), skin)
    return Image.fromarray(np.dstack([np.clip(color, 0, 255), alpha[..., 0] * 255]).astype(np.uint8), "RGBA"), skin


def quarter(im, i):
    s = im.width // 2
    return im.crop(((i % 2) * s, (i // 2) * s, (i % 2 + 1) * s, (i // 2 + 1) * s))


def atlas(cells, cols, size, mode="RGB"):
    rows = -(-len(cells) // cols)
    out = Image.new(mode, (cols * size, rows * size))
    for i, cell in enumerate(cells):
        out.paste(cell.resize((size, size), Image.LANCZOS), ((i % cols) * size, (i // cols) * size))
    return out


def cutout(name, out, quality=80, solid=False):
    im = key(raw(name), name == "cast_chef")
    save(trim(largest(im) if solid else im), ART, "cover", f"{out}.webp", quality=quality)


def skyline():
    im = raw("skyline")
    w, h = im.size
    save(trim(key(im.crop((int(w * 0.085), int(h * 0.07), int(w * 0.94), int(h * 0.865))))), ART, "cover", "skyline.webp", quality=80)


def cloud(i, box):
    save(trim(largest(key(raw("cloud").crop(box)))), ART, f"cloud_{i}.webp", quality=78)


def level(name):
    save(inset(raw(f"level_{name}"), 0.055).resize((640, 640), Image.LANCZOS), ART, "level", f"{name}.webp", quality=74)


def portraits(who):
    sheet = raw(f"mood_{who}")
    for i, mood in enumerate(MOODS):
        name = {"tuan": "driver"}.get(who, who) + ("" if mood == "neutral" else f"_{mood}")
        save(quarter(sheet, i).resize((256, 256), Image.LANCZOS), PORTRAITS, f"{name}.webp", quality=80)


def faces():
    columns = [[decal(quarter(raw(f"face_{who}"), i)) for i in range(4)] for who in FACES]
    save(atlas([columns[c][r][0] for r in range(4) for c in range(len(FACES))], len(FACES), 256, "RGBA"), ART, "faces.webp", quality=88)


def shops():
    save(atlas([inset(raw(f"shop_{s}"), SHOP_CROP.get(s, 0.004)) for s in SHOPS], 4, 512), ART, "shops.webp", quality=80)


def floors():
    save(atlas([inset(raw(f"floor_{f}"), 0.004) for f in FLOORS], 3, 512), ART, "floors.webp", quality=80)


def main():
    jobs = [(cutout, f"cast_{p}", f"cast_{p}") for p in FACES]
    jobs += [(cutout, n, n) for n in ("row_left", "row_right", "branch")]
    jobs += [(cutout, "word_b", "word", 88), (cutout, "side", "side"), (skyline,), (faces,), (shops,), (floors,)]
    jobs += [(cloud, 0, (0, 0, 620, 580)), (cloud, 1, (440, 80, 1024, 400)), (cloud, 2, (330, 460, 1024, 900))]
    jobs += [(save, raw("road"), ART, "cover", "road.webp")]
    jobs += [(level, n) for n in LEVELS] + [(portraits, p) for p in FACES]
    with ProcessPoolExecutor() as pool:
        for done in [pool.submit(*job) for job in jobs]:
            done.result()


if __name__ == "__main__":
    main()
