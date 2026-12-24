"""Turns photographed skies into small pictures (the upper half, as squeezed light) and tells where their sun stands: python3 tools/art/skies.py [names]."""
import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, zoom

HERE = os.path.dirname(os.path.abspath(__file__))
SOURCE = os.environ.get("MODEL_SOURCE", os.path.join(HERE, "..", "models", "source"))
OUT = os.path.join(HERE, "..", "..", "public", "art", "sky")
SKIES = {"morning": "table_mountain_2_puresky", "noon": "kloofendal_48d_partly_cloudy_puresky", "monsoon": "overcast_soil_puresky", "night": "qwantani_dusk_2_puresky", "festival": "industrial_sunset_puresky", "moon": "qwantani_moonrise_puresky", "sunset": "belfast_sunset_puresky", "flowers": "sunflowers_puresky", "storm": "kloofendal_overcast_puresky", "match": "kloppenheim_07_puresky", "stars": "qwantani_night_puresky"}
CLOUDY = {"noon": 98, "morning": 98, "festival": 98, "sunset": 96, "flowers": 96, "match": 96, "stars": 90}
CAST = {"flowers"}
GREY = np.array([0.2126, 0.7152, 0.0722], np.float32)
TOP = 24.0
DIP = 0.06


def radiance(path):
    """Reads a run-length coded .hdr picture as linear light."""
    data = open(path, "rb").read()
    head = data.index(b"\n\n") + 2
    size, body = data[head:].split(b"\n", 1)
    tall, wide = int(size.split()[1]), int(size.split()[3])
    raw = np.frombuffer(body, np.uint8)
    out = np.empty((tall, 4, wide), np.uint8)
    at = 0
    for y in range(tall):
        at += 4
        for k in range(4):
            x = 0
            while x < wide:
                n = int(raw[at])
                if n > 128:
                    out[y, k, x:x + n - 128] = raw[at + 1]
                    x += n - 128
                    at += 2
                else:
                    out[y, k, x:x + n] = raw[at + 1:at + 1 + n]
                    x += n
                    at += 1 + n
    e = out[:, 3].astype(np.int32)
    return out[:, :3].transpose(0, 2, 1).astype(np.float32) * np.ldexp(1.0, e - 136)[..., None].astype(np.float32)


def balanced(light):
    """Takes a colour cast out of a photo, so that its clouds are white."""
    sky = light[: len(light) // 2]
    grey = sky @ GREY
    low, high = np.percentile(grey, (86, 96))
    clouds = sky[(grey > low) & (grey < high)].mean(0)
    return light * (clouds @ GREY / clouds)


def unlit(light):
    """Takes the glow of lamps out of a photo of the stars and lifts the Milky Way out of the haze."""
    tall, wide = light.shape[:2]
    step = 8
    small = np.median(light.reshape(tall // step, step, wide // step, step, 3).transpose(0, 2, 1, 3, 4).reshape(tall // step, wide // step, -1, 3), 2)
    glow = gaussian_filter(small, (16, 16, 0), mode=("nearest", "wrap", "nearest"))
    faint = np.percentile(glow[: tall // step // 3], 30, (0, 1))
    lamps = np.clip((glow @ np.array([0.2, 0.6, 0.2]) / faint[1] - 1.3) / 1.2, 0, 1)[..., None]
    band = gaussian_filter(np.maximum(small - glow * 0.93, 0), (0.7, 0.7, 0), mode=("nearest", "wrap", "nearest"))
    band, ground, clear = [zoom(np.pad(layer, ((0, 0), (4, 4), (0, 0)), "wrap"), (step, step, 1), order=1)[:, 4 * step:-4 * step] for layer in (band, small, 1 - lamps)]
    stars = np.maximum(light - ground * 1.35, 0)
    up = np.clip(1 - np.arange(tall)[:, None, None] / (tall / 2), 0, 1)
    dusk = faint * np.array([0.38, 0.5, 0.82]) * (0.7 + 0.55 * (1 - up) ** 3)
    return (dusk + (band * 3 + stars * 2.2) * clear * np.clip(up * 6, 0, 1)).astype(np.float32)


def convert(item):
    name, source = item
    light = radiance(os.path.join(SOURCE, "skies", source + ".hdr"))
    if name == "stars":
        light = unlit(light)
    if name in CAST:
        light = balanced(light)
    tall, wide = light.shape[:2]
    grey = light @ GREY
    small = grey[: tall // 2].reshape(tall // 8, 4, wide // 4, 4).mean((1, 3))
    y, x = np.unravel_index(small.argmax(), small.shape)
    sun = [(x + 0.5) / small.shape[1] * 360, 90 - (y + 0.5) / (tall // 4) * 180]
    keep = int(tall * (0.5 + DIP))
    part = light[:keep]
    level = float(np.median(grey[: tall // 2]))
    scaled = part / level * 0.35
    peak = scaled.max(-1, keepdims=True)
    squeezed = np.sqrt(scaled / (1 + peak) * (1 + 1 / TOP))
    smooth = name not in CLOUDY
    if smooth:
        soft = gaussian_filter(squeezed, (1.5, 1.5, 0), mode=("nearest", "wrap", "nearest"))
        squeezed = soft[: keep // 2 * 2].reshape(keep // 2, 2, wide // 2, 2, 3).mean((1, 3))
    Image.fromarray((np.clip(squeezed, 0, 1) * 255).round().astype(np.uint8)).save(os.path.join(OUT, name + ".webp"), "WEBP", quality=CLOUDY.get(name, 100), lossless=smooth, method=6)
    ring = scaled[int(tall * 0.47):int(tall * 0.5)].reshape(-1, 3)
    return name, {"sun": [round(v, 2) for v in sun], "peak": round(float(grey.max() / level * 0.35), 1), "level": round(level, 4), "zenith": np.round(scaled[: tall // 12].reshape(-1, 3).mean(0), 3).tolist(), "rim": np.round(np.median(ring, 0), 3).tolist()}


def main():
    os.makedirs(OUT, exist_ok=True)
    with ProcessPoolExecutor() as pool:
        facts = dict(pool.map(convert, [(k, v) for k, v in SKIES.items() if not sys.argv[1:] or k in sys.argv[1:]]))
    print(json.dumps(facts, indent=1))


if __name__ == "__main__":
    main()
