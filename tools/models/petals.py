"""Cuts flowers out of photographs and puts them together as blossoming twigs."""
import os

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, label, map_coordinates, minimum

from scan import SOURCE, filled

HEADS = {"mum": ("dandelion_01", (0.585, 0.016, 0.782, 0.250)), "daisy": ("flower_gazania", (0.020, 0.660, 0.341, 0.979)), "aster": ("leipoldtia_schultzei", (0.016, 0.549, 0.253, 0.793)), "ring": ("shrub_sorrel_01", (0.470, 0.427, 0.807, 0.764))}
HOLE = 0.24
APRICOT = ((0.96, 0.62, 0.02), (0.62, 0.20, 0.01), (0.80, 0.30, 0.02), ((15, 1.0, 0.8), (-6, 0.97, 1.0)))
PEACH = ((1.0, 0.42, 0.54), (0.60, 0.05, 0.15), (0.95, 0.62, 0.25), ((36, 1.0, 0.72), (16, 0.94, 0.86), (0, 0.8, 1.0)))


def flower(name, size):
    """One photographed flower in the middle of a square, with its colour spread past the edge of the petals."""
    source, box = HEADS[name]
    path = lambda part: os.path.join(SOURCE, "petals", f"{source}_{part}.png")
    whole = Image.open(path("colour")).convert("RGB")
    box = [round(v * whole.width) for v in box]
    colour = np.asarray(whole.crop(box)).astype(float)
    cut = np.asarray(Image.open(path("cut")).convert("L").crop(box)).astype(float) if os.path.exists(path("cut")) else np.clip((colour.max(-1) - 45) * 5, 0, 255)
    y, x = np.mgrid[-1:1:cut.shape[0] * 1j, -1:1:cut.shape[1] * 1j]
    parts, count = label(cut > 60)
    inner = minimum(np.hypot(x, y), parts, range(1, count + 1))
    cut = np.where(np.isin(parts, np.flatnonzero(inner < 0.55) + 1), cut, 0)
    image = Image.fromarray(np.dstack([filled(colour, cut > 160), cut]).round().astype(np.uint8), "RGBA")
    return np.asarray(image.resize((size, size), Image.LANCZOS))


def heads(size):
    """Four flowers seen from above: a chrysanthemum, an orange daisy, an aster and a peach blossom."""
    half = size // 2
    out = np.vstack([np.hstack([flower("mum", half), flower("daisy", half)]), np.hstack([flower("aster", half), blossom(half, *PEACH)])])
    return out, matt(size)


def matt(size):
    shape = np.full((size, size, 3), 128, np.uint8)
    shape[..., 2] = 215
    return shape


def blossom(size, tint, heart, tip, layers, seed=1):
    """Petals pulled together round a heart with stamens; each layer of five has its own turn, size and shade."""
    rng = np.random.default_rng(seed)
    big = size * 2
    ring = flower("ring", 256).astype(float)
    y, x = (np.mgrid[0:big, 0:big] + 0.5) / size - 1
    image = Image.new("RGBA", (big, big))
    for spin, wide, shade in layers:
        far, turn = np.hypot(x, y) / wide, np.arctan2(y, x) + np.radians(spin)
        reach = (HOLE + (1 - HOLE) * far) * 127
        colour = np.dstack([map_coordinates(ring[..., k], [127.5 + reach * np.sin(turn), 127.5 + reach * np.cos(turn)], order=1, cval=0) for k in range(4)])
        light = (colour[..., :3] / 255) ** 2.2 @ [0.3, 0.5, 0.2]
        light = np.clip(light / np.quantile(light[colour[..., 3] > 200], 0.9), 0.3, 1.15)
        deep = np.clip((0.42 - far) / 0.34, 0, 1)[..., None] ** 1.4
        paint = np.array(tint) * shade * light[..., None] ** 0.8 * (1 - deep) + np.array(heart) * deep
        image.alpha_composite(Image.fromarray(np.dstack([np.clip(paint, 0, 1) ** (1 / 2.2) * 255, colour[..., 3]]).round().astype(np.uint8), "RGBA"))
    d = ImageDraw.Draw(image)
    gold = tuple(int(v ** (1 / 2.2) * 255) for v in tip)
    for k in range(17):
        a, r = k * 2.4 + rng.uniform(-0.2, 0.2), size * rng.uniform(0.12, 0.34)
        at = (size + r * np.cos(a), size + r * np.sin(a))
        d.line((size, size, *at), fill=(*gold, 170), width=max(1, size // 60))
        d.ellipse((at[0] - size / 32, at[1] - size / 32, at[0] + size / 32, at[1] + size / 32), fill=(*gold, 255))
    return np.asarray(image.resize((size, size), Image.LANCZOS))


def twig(size, look, leaf, seed):
    """A twig in full bloom, growing up from the middle of the lower edge."""
    rng = np.random.default_rng(seed)
    big = size * 2
    image = Image.new("RGBA", (big, big))
    d = ImageDraw.Draw(image)
    bark = (74, 56, 44, 255)
    shoots = []

    def shoot(x, y, way, long, wide):
        path = [(x, y)]
        for k in range(8):
            way += rng.uniform(-0.17, 0.17)
            x, y = x + np.sin(way) * long / 8 * big, y - np.cos(way) * long / 8 * big
            path.append((x, y))
            d.line((*path[-2], x, y), fill=bark, width=max(2, round(wide * (1 - k / 11) * big)))
        shoots.append(path)
        return path

    stem = shoot(big / 2, big, 0.0, 0.88, 0.022)
    for k, side, long in ((1, 1, 0.46), (2, -1, 0.5), (3, 1, 0.5), (4, -1, 0.44), (6, 1, 0.3), (6, -1, 0.3)):
        shoot(*stem[k], side * rng.uniform(0.8, 1.15), long, 0.012)
    places = [(p, rng.random()) for path in shoots for p in path[2:]]
    for (x, y), _ in places[::3]:
        a, long, wide = rng.uniform(0, 6.28), big * rng.uniform(0.045, 0.075), big * 0.016
        tip = (x + np.cos(a) * long, y + np.sin(a) * long)
        middle = ((x + tip[0]) / 2, (y + tip[1]) / 2)
        d.polygon([(x, y), (middle[0] - np.sin(a) * wide, middle[1] + np.cos(a) * wide), tip, (middle[0] + np.sin(a) * wide, middle[1] - np.cos(a) * wide)], fill=(*leaf, 255))
    petal = tuple(int(v ** (1 / 2.2) * 255) for v in look[0])
    for (x, y), chance in places:
        if chance > 0.7:
            r = big * rng.uniform(0.012, 0.02)
            bx, by = x + rng.uniform(-0.03, 0.03) * big, y + rng.uniform(-0.03, 0.03) * big
            d.ellipse((bx - r, by - r * 1.2, bx + r, by + r * 1.2), fill=(*petal, 255), outline=(*leaf, 255))
    faces = [Image.fromarray(blossom(size // 2, *look, seed=k)) for k in range(3)]
    order = rng.permutation(len(places))
    for step, k in enumerate(order):
        (x, y), chance = places[k]
        if chance > 0.86:
            continue
        r = big * rng.uniform(0.055, 0.082)
        face = faces[k % 3].rotate(rng.uniform(0, 360), Image.BICUBIC).resize((round(r * 2), max(4, round(r * 2 * rng.uniform(0.5, 1)))), Image.LANCZOS).rotate(rng.uniform(0, 180), Image.BICUBIC, expand=True)
        at = (round(np.clip(x + rng.uniform(-0.035, 0.035) * big, r, big - r) - face.width / 2), round(np.clip(y + rng.uniform(-0.035, 0.035) * big, r, big - r) - face.height / 2))
        shade = np.asarray(face).astype(float)
        shade[..., :3] *= 0.72 + 0.28 * step / len(order)
        under = Image.fromarray(np.dstack([np.zeros((face.height, face.width, 3)), gaussian_filter(shade[..., 3], r * 0.12) * 0.35]).astype(np.uint8), "RGBA")
        layer = Image.new("RGBA", (big, big))
        layer.paste(under, (at[0] + round(r * 0.08), at[1] + round(r * 0.16)))
        kept = np.asarray(image)[..., 3:]
        image = Image.fromarray(np.dstack([np.asarray(Image.alpha_composite(image, layer))[..., :3], kept]), "RGBA")
        image.alpha_composite(Image.fromarray(shade.astype(np.uint8), "RGBA"), (max(0, at[0]), max(0, at[1])))
        d = ImageDraw.Draw(image)
    small = np.asarray(image.resize((size, size), Image.LANCZOS)).astype(float)
    return np.dstack([filled(small[..., :3], small[..., 3] > 150), small[..., 3]]).round().astype(np.uint8), matt(size)


def apricot(size):
    """Yellow apricot blossom, the flower of the southern New Year."""
    return twig(size, APRICOT, (120, 150, 52), 3)


def peach(size):
    """Pink peach blossom, the flower of the northern one."""
    return twig(size, PEACH, (104, 138, 60), 8)
