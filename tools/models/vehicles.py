"""Builds the motorbikes, the scooter and the cyclo: python3 tools/models/vehicles.py [name ...]."""
import os
import sys
from concurrent.futures import ProcessPoolExecutor
from dataclasses import replace

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from glb import Writer
from kit import (AMBER, CAST, CHROME, CREAM, DARK, LENS, MIRROR, PAINT, PLASTIC, Q, RED, RUBBER, STEEL, VINYL, Stuff, assemble, block, both, curve, fender, fine, lathe, oval,
                 picture, shell, slab, spine, tube, wheel)

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
FONT = "/System/Library/Fonts/Supplemental/DIN Alternate Bold.ttf"
PLATES = ("59-C1 248.36", "59-X2 071.95", "50-N1 663.02", "59-T1 415.78", "51-F3 902.14", "59-P2 338.60", "54-Y1 127.49", "59-S3 556.81")
LEATHER = Stuff((0.115, 0.052, 0.026), 0.46)
WOOD = Stuff((0.20, 0.10, 0.05), 0.5)
CANVAS = Stuff((0.045, 0.075, 0.13), 0.86)


def sheet(path):
    """Draws the small pictures that vehicles wear: number plates, a speedometer and a lamp glass."""
    size = 1024
    art = Image.new("RGB", (size, size), (255, 255, 255))
    d = ImageDraw.Draw(art)
    type_ = lambda n: ImageFont.truetype(FONT, n) if os.path.exists(FONT) else ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial Bold.ttf", n)
    for k, text in enumerate(PLATES):
        x, y, w, h = 512, k * 128, 512, 128
        d.rectangle((x, y, x + w, y + h), fill=(222, 222, 216))
        tile = Image.new("RGB", (380, 280), (226, 226, 220))
        t = ImageDraw.Draw(tile)
        t.rounded_rectangle((5, 5, 374, 274), 22, outline=(24, 24, 26), width=7)
        top, low = text.split()
        t.text((190, 82), top, font=type_(118), fill=(22, 22, 25), anchor="mm")
        t.text((190, 194), low, font=type_(128), fill=(22, 22, 25), anchor="mm")
        for bx in (60, 320):
            t.ellipse((bx - 9, 24, bx + 9, 42), fill=(120, 120, 120))
        art.paste(tile.resize((w, h), Image.LANCZOS), (x, y))
    x, y = 0, 512
    d.rectangle((x, y, x + 256, y + 256), fill=(14, 14, 15))
    c = np.array([x + 128, y + 128])
    d.ellipse((*(c - 122), *(c + 122)), fill=(20, 21, 23), outline=(190, 190, 185), width=5)
    for k in range(0, 41):
        a = np.radians(215 - k * 250 / 40)
        out, near = np.array([np.cos(a), -np.sin(a)]) * 112, np.array([np.cos(a), -np.sin(a)]) * (92 if k % 5 == 0 else 103)
        d.line((*(c + near), *(c + out)), fill=(235, 232, 220), width=4 if k % 5 == 0 else 2)
        if k % 10 == 0:
            d.text(tuple(c + near * 0.8), str(k * 3), font=type_(25), fill=(235, 232, 220), anchor="mm")
    d.line((*c, *(c + np.array([-62, 52]))), fill=(214, 60, 38), width=6)
    d.ellipse((*(c - 11), *(c + 11)), fill=(60, 60, 62))
    d.rectangle((c[0] - 34, c[1] + 46, c[0] + 34, c[1] + 66), fill=(8, 8, 8), outline=(120, 120, 120))
    d.text((c[0], c[1] + 56), "24836", font=type_(20), fill=(235, 235, 230), anchor="mm")
    x = 256
    lamp = np.zeros((256, 256, 3))
    gy, gx = np.mgrid[-1:1:256j, -1:1:256j]
    r = np.hypot(gx, gy)
    ribs = 0.5 + 0.5 * np.cos(gx * 46)
    lamp += (0.62 + 0.2 * ribs * (np.abs(gy) < 0.55) + 0.22 * np.exp(-(r / 0.22) ** 2) - 0.25 * np.clip(r - 0.8, 0, 1) * 5)[..., None] * np.array([1.0, 0.99, 0.95])
    art.paste(Image.fromarray((np.clip(lamp, 0, 1) * 255).astype(np.uint8)), (x, y))
    d.rectangle((0, 0, 120, 120), fill=(255, 255, 255))
    art.save(path, quality=88, method=6)


def lamp(radius, depth, rim=CHROME, glass=LENS):
    """A round lamp that faces forward: shell, bright ring and domed glass."""
    r = radius
    out = [
        lathe([(r * 1.02, -depth), (r * 1.1, -depth * 0.6), (r * 1.1, 0.002), (r * 1.02, 0.012), (r * 0.95, 0.008), (r * 0.93, -0.004)], rim, 30, axis="z", crease=60),
    ]
    if glass is LENS:
        out.append(replace(picture("lens", r * 1.95, r * 1.95, LENS, 0.016), crease=80).moved(z=-0.004))
        gone = np.hypot(*out[-1].points[:, :2].T) > r * 0.985
        out[-1].points[gone, :2] *= (r * 0.97 / np.hypot(*out[-1].points[gone, :2].T))[:, None]
        out[-1].points[gone, 2] = -0.004
    else:
        out.append(lathe([(r * 0.95, -0.004), (r * 0.8, 0.008), (r * 0.45, 0.015), (0, 0.018)], glass, 24, axis="z", crease=80))
    return out


def blinker(x, y, z, back=False):
    """An amber lamp on a short stalk."""
    parts = [lathe([(0.012, -0.03), (0.024, -0.02), (0.026, 0.0), (0.024, 0.002)], CHROME, 16, axis="z"), lathe([(0.0245, 0.0), (0.022, 0.012), (0.012, 0.02), (0, 0.022)], AMBER, 16, axis="z", crease=80)]
    return [(p.turned(yaw=180) if back else p).moved(x, y, z) for p in parts]


def rear_view(x, y, z, tilt=6):
    """A round mirror on a bent stalk that looks back; its glass is domed, so it shows some sky and some road."""
    top = (x + 0.075, y + 0.175, z - 0.02)
    head = [lathe([(0.0, 0.024), (0.03, 0.02), (0.05, 0.008), (0.054, -0.002), (0.051, -0.006)], CHROME, 24, axis="z"), lathe([(0.0495, -0.0045), (0.04, -0.0063), (0.028, -0.0079), (0.014, -0.0091), (0.0, -0.0095)], MIRROR, 24, axis="z")]
    return [tube([(x, y, z), (x + 0.012, y + 0.075, z), (x + 0.05, y + 0.145, z - 0.008), top], 0.005, CHROME, 7), *[p.turned(yaw=-tilt).moved(*top) for p in head]]


def gauge(radius, y, z, tilt):
    """A round speedometer in a bright ring that looks back and up at the rider."""
    r = radius
    face = picture("dial", 2 * r, 2 * r)
    ring = np.hypot(*face.points[:, :2].T)
    face.points[ring > r, :2] *= (r / ring[ring > r])[:, None]
    parts = [face.moved(z=0.004), lathe([(r * 0.9, -0.03), (r * 1.12, -0.02), (r * 1.14, 0.004), (r * 1.06, 0.009), (r * 0.97, 0.005)], CHROME, 26, axis="z", crease=60)]
    return [p.turned(yaw=180).turned(pitch=tilt).moved(0, y, z) for p in parts]


def plate(y, z, tilt):
    """A number plate that looks back, on a thin bracket."""
    face = picture("plate", 0.19, 0.14).turned(yaw=180, pitch=0)
    back = block(0.196, 0.146, 0.004, DARK, 0.0015, 0.012)
    back = replace(back, points=back.points[:, [0, 1, 2]])
    return [p.turned(pitch=tilt).moved(y=y, z=z) for p in (face.moved(z=-0.0035), back)]


def saddle(stations, stuff, ribs=0, trim=CHROME, square=3.0):
    """A padded seat along the bike with a bright strip round its edge."""
    def shape(w, h, n):
        o = oval(w, h, square, n)
        o[:, 1] = np.where(o[:, 1] < 0, o[:, 1] * 0.8, o[:, 1])
        return o

    pad = spine(stations, stuff, count=30, per=8 if ribs else 5, shape=shape, crease=70)
    if ribs:
        top = pad.points[:, 1] > np.interp(-pad.points[:, 2], [-s[0] for s in stations], [s[1] for s in stations]) + 0.012
        pad.points[top, 1] += 0.0022 * np.sin(pad.points[top, 2] * 2 * np.pi * ribs)
    line = curve(stations, 4)
    edge = [(w * 1.005, y - h * 0.28, z) for z, y, w, h in line]
    ring = np.array(edge + [(-x, y, z) for x, y, z in edge[::-1]])
    return [pad, tube(ring, 0.0042, trim, 5, 1, closed=True)]


CUB = {"pivot": (0, 0.78, 0.37), "front": (0, 0.275, 0.60), "rear": (0, 0.275, -0.585)}


def cub():
    """An underbone motorbike of the kind that fills every street here."""
    pivot, front, rear = (np.array(CUB[k]) for k in ("pivot", "front", "rear"))
    body = [
        spine([(0.392, 0.755, 0.040, 0.050), (0.350, 0.655, 0.045, 0.056), (0.275, 0.548, 0.050, 0.060), (0.165, 0.476, 0.056, 0.064), (0.04, 0.462, 0.066, 0.072), (-0.07, 0.500, 0.078, 0.092), (-0.16, 0.560, 0.086, 0.12)], PAINT, 2.6),
        slab([(0.02, 0.60), (-0.03, 0.69), (-0.12, 0.735), (-0.32, 0.738), (-0.54, 0.736), (-0.69, 0.71), (-0.72, 0.62), (-0.55, 0.555), (-0.37, 0.47), (-0.25, 0.405), (-0.11, 0.40), (-0.01, 0.46)], -0.086, 0.086, PAINT, 0.028),
        fender(rear[[2, 1]], 0.328, 0.074, 0.10, 42, 203, PAINT, flare=0.0),
        *both(slab([(-0.05, 0.635), (-0.19, 0.668), (-0.33, 0.655), (-0.345, 0.585), (-0.25, 0.485), (-0.14, 0.455), (-0.06, 0.50)], 0.084, 0.108, CREAM, 0.012, bulge=0.006)),
        *both(lathe([(0.0, 0.004), (0.011, 0.003), (0.014, 0.0)], CHROME, 12).moved(0.113, 0.565, -0.2)),
    ]
    down = curve([(0.845, 0.318, 0.075, 0.03), (0.80, 0.335, 0.125, 0.05), (0.72, 0.352, 0.185, 0.085), (0.62, 0.350, 0.228, 0.115), (0.50, 0.318, 0.250, 0.130), (0.40, 0.262, 0.252, 0.130), (0.32, 0.190, 0.242, 0.118), (0.262, 0.105, 0.225, 0.09)], 5)
    u = np.linspace(-1, 1, fine(31, 13))
    grid = np.array([np.column_stack([u * w, np.full(len(u), y) + 0.012 * u ** 2, z - back * np.abs(u) ** 2.4 + 0.016 * np.exp(-(u / 0.22) ** 2)]) for y, z, w, back in down])
    body.append(shell(grid, 0.005, CREAM, 50))
    edge = lambda s: np.array([row[-1 if s > 0 else 0] for row in grid])
    body += [tube(edge(s), 0.006, CREAM, 6, 1) for s in (1, -1)]
    body += engine() + exhaust()
    body += both(
        tube([(0.083, 0.315, -0.22), (0.088, 0.292, -0.42), (0.09, 0.275, -0.60)], 0.013, STEEL, 8, 2),
        lathe([(0.0, 0.012), (0.017, 0.012), (0.019, 0.0), (0.0, -0.002)], CHROME, 10).moved(0.095, 0.275, -0.585),
        tube([(0.112, 0.655, -0.50), (0.112, 0.46, -0.546)], 0.0265, PAINT, 14, 1),
        tube([(0.112, 0.47, -0.543), (0.112, 0.292, -0.584)], 0.018, CHROME, 12, 1),
        lathe([(0.0, 0.01), (0.013, 0.008), (0.014, 0.0)], CHROME, 10).moved(0.128, 0.648, -0.502),
    )
    a = np.radians(np.linspace(90, 270, 9))
    case = [(-0.585 + 0.092 * np.cos(t), 0.275 + 0.092 * np.sin(t)) for t in a] + [(-0.155 - 0.062 * np.cos(t), 0.292 - 0.062 * np.sin(t)) for t in a]
    body.append(slab(np.array(case), 0.052, 0.082, PAINT, 0.009, per=1))
    body += saddle([(0.035, 0.738, 0.070, 0.018), (0.0, 0.744, 0.096, 0.032), (-0.08, 0.746, 0.113, 0.041), (-0.22, 0.744, 0.124, 0.044), (-0.34, 0.750, 0.126, 0.050), (-0.42, 0.760, 0.124, 0.058), (-0.55, 0.764, 0.120, 0.058), (-0.65, 0.765, 0.110, 0.052), (-0.70, 0.762, 0.088, 0.034), (-0.715, 0.760, 0.06, 0.014)], VINYL, 26)
    body += both(tube([(0.088, 0.700, -0.60), (0.092, 0.735, -0.70), (0.094, 0.745, -0.80), (0.075, 0.748, -0.895), (0.0, 0.748, -0.925)], 0.0065, CHROME, 8), tube([(0.072, 0.745, -0.86), (0.060, 0.62, -0.735)], 0.005, CHROME, 6, 1))
    body += [tube([(-0.094, 0.746, z), (0.094, 0.746, z)], 0.005, CHROME, 6, 1) for z in (-0.74, -0.79, -0.84)]
    body += [
        block(0.105, 0.062, 0.05, DARK, 0.01, 0.018).moved(0, 0.545, -0.835),
        slab([(0.046, 0.024), (-0.046, 0.024), (-0.046, -0.024), (0.046, -0.024)], 0.0, 0.026, RED, 0.008, per=3, bulge=0.006).turned(yaw=90).moved(0, 0.548, -0.852),
        *plate(0.415, -0.925, 12),
        block(0.05, 0.10, 0.006, DARK, 0.002, 0.004).moved(0, 0.47, -0.905),
        *[q for x in (0.118, -0.118) for q in blinker(x, 0.55, -0.80, True)],
        tube([(-0.118, 0.55, -0.79), (0.118, 0.55, -0.79)], 0.006, CHROME, 6, 1),
        tube([(-0.255, 0.268, 0.075), (0.255, 0.268, 0.075)], 0.0085, DARK, 8, 1),
        tube([(0.095, 0.28, 0.06), (0.112, 0.262, 0.14), (0.118, 0.255, 0.215)], 0.006, CHROME, 6),
        lathe([(0.0, -0.028), (0.010, -0.026), (0.010, 0.026), (0.0, 0.028)], RUBBER, 9).moved(0.132, 0.256, 0.218),
        tube([(-0.10, 0.262, 0.02), (-0.128, 0.235, 0.10), (-0.142, 0.242, 0.19)], 0.006, CHROME, 6),
        block(0.055, 0.012, 0.032, RUBBER, 0.004).moved(-0.150, 0.247, 0.20),
        tube([(-0.125, 0.285, -0.06), (-0.142, 0.33, -0.075), (-0.15, 0.43, -0.13), (-0.175, 0.445, -0.135)], 0.0065, CHROME, 7),
        tube([(0.095, 0.235, -0.06), (0.105, 0.21, -0.16), (0.108, 0.215, -0.28), (0.13, 0.19, -0.33)], 0.0075, DARK, 7),
    ]
    body += both(
        lathe([(0.0, -0.055), (0.014, -0.053), (0.0165, 0.0), (0.014, 0.053), (0.0, 0.055)], RUBBER, 10).moved(0.205, 0.27, 0.075),
        tube([(0.088, 0.31, -0.27), (0.135, 0.315, -0.285)], 0.008, DARK, 7, 1),
        lathe([(0.0, -0.045), (0.012, -0.043), (0.013, 0.0), (0.012, 0.043), (0.0, 0.045)], RUBBER, 9).moved(0.185, 0.318, -0.287),
    )
    return {"Body": (body, np.zeros(3)), "Fork": (fork(pivot), pivot), "WheelF": (wheel(0.275, 0.058, 0.217, 0.048), front), "WheelR": (wheel(0.275, 0.066, 0.217, 0.052, drum=0.062), rear)}


def engine():
    """The lying single cylinder with its cooling fins, and round covers on both sides."""
    out = [
        slab([(0.05, 0.365), (0.065, 0.29), (0.03, 0.215), (-0.08, 0.188), (-0.18, 0.215), (-0.215, 0.29), (-0.17, 0.375), (-0.06, 0.40)], -0.078, 0.078, CAST, 0.016),
        lathe([(0.082, 0.07), (0.084, 0.10), (0.074, 0.115), (0.04, 0.122), (0.0, 0.124)], CAST, 30).moved(0, 0.288, -0.005),
        slab([(-0.09, 0.35), (-0.20, 0.35), (-0.235, 0.29), (-0.19, 0.225), (-0.09, 0.225)], 0.07, 0.098, CAST, 0.010),
        lathe([(0.0, -0.13), (0.045, -0.128), (0.070, -0.12), (0.078, -0.105), (0.076, -0.07)], CAST, 30).moved(0, 0.282, -0.03),
        lathe([(0.0, -0.137), (0.018, -0.136), (0.02, -0.12)], CHROME, 14).moved(0, 0.282, -0.03),
        block(0.094, 0.098, 0.12, CAST, 0.006, 0.02).moved(0, 0.312, 0.105),
        block(0.112, 0.112, 0.052, CAST, 0.012, 0.022).moved(0, 0.315, 0.195),
        lathe([(0.0, 0.07), (0.022, 0.068), (0.026, 0.055)], CHROME, 14).moved(0, 0.33, 0.195),
        lathe([(0.026, -0.03), (0.026, 0.03)], STEEL, 14, axis="z").moved(0, 0.40, 0.06),
        tube([(0.0, 0.372, 0.15), (0.0, 0.398, 0.12), (0.0, 0.405, 0.06), (0.0, 0.43, -0.02)], 0.015, RUBBER, 9),
        tube([(-0.05, 0.325, 0.21), (-0.09, 0.36, 0.19), (-0.07, 0.41, 0.10)], 0.0035, RUBBER, 5),
    ]
    out += [block(0.118, 0.118, 0.0036, CAST, 0.0014, 0.02).moved(0, 0.313, 0.062 + k * 0.0115) for k in range(fine(10, 6))]
    out += [lathe([(0.0, 0.0), (0.005, 0.0), (0.005, 0.004), (0.0, 0.005)], CHROME, 6).moved(0.098, 0.288 + 0.07 * np.sin(a), -0.005 + 0.07 * np.cos(a)) for a in np.arange(3) * 2.1]
    return out


def exhaust(x=-0.15, end=-0.80):
    """A chrome pipe that runs low on the right and ends in a long silencer."""
    return [
        tube([(-0.02, 0.262, 0.20), (-0.03, 0.215, 0.215), (-0.062, 0.182, 0.175), (-0.108, 0.17, 0.05), (-0.132, 0.18, -0.10), (x + 0.004, 0.20, -0.25)], 0.0125, CHROME, 10, 7),
        tube([(x + 0.005, 0.198, -0.23), (x, 0.206, -0.30), (x - 0.004, 0.222, -0.38), (x - 0.006, 0.243, -0.56), (x - 0.006, 0.262, end + 0.05), (x - 0.006, 0.267, end)], [0.015, 0.027, 0.037, 0.040, 0.038, 0.031], CHROME, 18, 6),
        tube([(x - 0.006, 0.267, end + 0.01), (x - 0.006, 0.270, end - 0.03)], 0.011, DARK, 9, 1),
        slab([(-0.36, 0.262), (-0.36, 0.236), (-0.66, 0.262), (-0.66, 0.290)], x - 0.044, x - 0.052, CHROME, 0.002, per=3),
        block(0.012, 0.06, 0.02, DARK, 0.003).moved(x + 0.02, 0.29, -0.50),
    ]


def fork(pivot):
    """Everything that turns with the handlebar, measured from the steering head."""
    out = [
        tube([(0, 0.86, 0.332), (0, 0.70, 0.412)], 0.030, PAINT, 14, 1),
        spine([(0.402, 0.745, 0.052, 0.036), (0.424, 0.70, 0.070, 0.040), (0.446, 0.655, 0.082, 0.040), (0.46, 0.625, 0.080, 0.030)], PAINT, 2.8),
        *both(tube([(0.066, 0.67, 0.438), (0.072, 0.54, 0.490), (0.072, 0.42, 0.535), (0.070, 0.33, 0.572), (0.068, 0.275, 0.600)], [0.030, 0.027, 0.0245, 0.022, 0.019], PAINT, 14, 5, flat=0.62)),
        *both(lathe([(0.0, 0.014), (0.016, 0.013), (0.018, 0.0), (0.0, -0.002)], CHROME, 10).moved(0.080, 0.275, 0.60)),
        *both(tube([(0.083, 0.40, 0.548), (0.083, 0.31, 0.590)], 0.011, CHROME, 8, 1)),
        fender((0.60, 0.275), 0.322, 0.062, 0.075, 18, 172, PAINT, flare=0.02),
        spine([(0.286, 0.955, 0.050, 0.020), (0.305, 0.945, 0.066, 0.036), (0.345, 0.922, 0.078, 0.055), (0.40, 0.896, 0.085, 0.074), (0.445, 0.880, 0.087, 0.084), (0.468, 0.874, 0.086, 0.085)], PAINT, 2.2),
        *[p.turned(pitch=6).moved(0, 0.873, 0.476) for p in lamp(0.074, 0.03)],
        *both(tube([(0.045, 0.932, 0.345), (0.115, 0.955, 0.330), (0.180, 0.974, 0.308), (0.232, 0.980, 0.288)], [0.036, 0.029, 0.022, 0.0165], PAINT, 14, 5)),
        *both(tube([(0.21, 0.979, 0.297), (0.265, 0.980, 0.274), (0.352, 0.968, 0.232)], 0.0095, CHROME, 8)),
        *both(tube([(0.248, 0.981, 0.281), (0.30, 0.976, 0.257), (0.358, 0.967, 0.229)], [0.0165, 0.0155, 0.0175], RUBBER, 12, 5)),
        *both(block(0.034, 0.034, 0.036, PLASTIC, 0.008, 0.012).moved(0.232, 0.980, 0.289)),
        tube([(-0.225, 0.972, 0.312), (-0.262, 0.968, 0.322), (-0.315, 0.954, 0.300), (-0.360, 0.944, 0.276)], [0.006, 0.0055, 0.005, 0.0065], CHROME, 7),
        *both(*rear_view(0.215, 0.99, 0.300)),
        *[q for x in (0.140, -0.140) for q in blinker(x, 0.940, 0.378)],
        *gauge(0.041, 0.984, 0.312, 48),
        *both(tube([(0.225, 0.970, 0.310), (0.16, 0.945, 0.36), (0.09, 0.84, 0.40), (0.05, 0.72, 0.44)], 0.0032, RUBBER, 5)),
    ]
    return [p.moved(*(-pivot)) for p in out]


SCOOTER = {"pivot": (0, 0.80, 0.42), "front": (0, 0.222, 0.67), "rear": (0, 0.222, -0.60)}


def scooter():
    """A step-through scooter with round steel sides."""
    pivot, front, rear = (np.array(SCOOTER[k]) for k in ("pivot", "front", "rear"))
    down = curve([(0.93, 0.375, 0.085, 0.045), (0.87, 0.400, 0.135, 0.07), (0.78, 0.430, 0.185, 0.105), (0.66, 0.445, 0.215, 0.135), (0.52, 0.440, 0.225, 0.150), (0.40, 0.420, 0.215, 0.150), (0.30, 0.385, 0.200, 0.140), (0.245, 0.330, 0.190, 0.12)], 5)
    u = np.linspace(-1, 1, fine(29, 13))
    shield = np.array([np.column_stack([u * w, np.full(len(u), y), z - back * np.abs(u) ** 2.6 + 0.014 * np.exp(-(u / 0.2) ** 2)]) for y, z, w, back in down])
    inner = shield * [0.94, 1, 1] - [0, 0, 0.055]
    side = lambda s: np.array([row[-1 if s > 0 else 0] for row in shield])
    body = [
        shell(shield, 0.006, PAINT, 50), shell(inner, 0.005, PLASTIC, 50),
        *[tube(side(s), 0.008, CHROME, 6, 1) for s in (1, -1)],
        tube([(0, y, z + 0.012) for y, z, _, _ in down[(down[:, 0] > 0.36) & (down[:, 0] < 0.9)][::3]], 0.013, PAINT, 8, 2, flat=0.6),
        slab([(0.35, 0.278), (0.30, 0.232), (0.10, 0.222), (-0.12, 0.226), (-0.16, 0.262), (-0.10, 0.284), (0.15, 0.284)], -0.182, 0.182, PAINT, 0.022),
        *[block(0.022, 0.006, 0.36, RUBBER, 0.002, 0.002).moved(x, 0.287, 0.10) for x in np.linspace(-0.13, 0.13, 5)],
        slab([(-0.045, 0.70), (-0.040, 0.50), (-0.055, 0.30), (-0.12, 0.255), (-0.24, 0.29), (-0.34, 0.40), (-0.36, 0.60), (-0.28, 0.735), (-0.12, 0.742)], -0.122, 0.122, PAINT, 0.036),
        spine([(-0.10, 0.60, 0.06, 0.06), (-0.16, 0.585, 0.125, 0.135), (-0.28, 0.580, 0.155, 0.160), (-0.44, 0.585, 0.162, 0.156), (-0.62, 0.592, 0.148, 0.138), (-0.78, 0.602, 0.115, 0.106), (-0.87, 0.608, 0.070, 0.062), (-0.895, 0.610, 0.025, 0.022)], PAINT, 2.7),
        *both(spine([(-0.10, 0.44, 0.004, 0.02), (-0.16, 0.45, 0.034, 0.09), (-0.28, 0.468, 0.060, 0.140), (-0.42, 0.480, 0.070, 0.152), (-0.58, 0.492, 0.064, 0.142), (-0.74, 0.512, 0.044, 0.104), (-0.85, 0.535, 0.016, 0.045), (-0.875, 0.54, 0.003, 0.01)], PAINT, 2.2).moved(0.122)),
        fender((-0.60, 0.222), 0.285, 0.07, 0.05, 96, 196, PLASTIC),
        *saddle([(-0.045, 0.745, 0.075, 0.016), (-0.075, 0.752, 0.105, 0.032), (-0.18, 0.755, 0.128, 0.042), (-0.33, 0.758, 0.135, 0.046), (-0.43, 0.772, 0.132, 0.056), (-0.58, 0.778, 0.122, 0.056), (-0.72, 0.778, 0.100, 0.046), (-0.78, 0.775, 0.06, 0.018)], LEATHER, 0, PLASTIC),
        *both(tube([(0.10, 0.735, -0.62), (0.115, 0.775, -0.72), (0.085, 0.785, -0.85), (0.0, 0.787, -0.885)], 0.0085, CHROME, 8)),
        slab([(0.055, 0.026), (-0.055, 0.026), (-0.045, -0.03), (0.045, -0.03)], 0, 0.03, RED, 0.01, per=4, bulge=0.008).turned(yaw=90).turned(pitch=-12).moved(0, 0.60, -0.878),
        *plate(0.43, -0.955, 14), block(0.05, 0.12, 0.007, PLASTIC, 0.002, 0.004).moved(0, 0.49, -0.93),
        *[q for x in (0.115, -0.115) for q in blinker(x, 0.565, -0.855, True)],
        slab([(-0.24, 0.30), (-0.30, 0.355), (-0.50, 0.33), (-0.66, 0.30), (-0.70, 0.225), (-0.62, 0.165), (-0.40, 0.185), (-0.26, 0.215)], 0.055, 0.125, CAST, 0.016, bulge=0.006),
        tube([(-0.10, 0.25, -0.20), (-0.14, 0.20, -0.30), (-0.16, 0.20, -0.40)], 0.012, DARK, 8),
        slab([(-0.38, 0.262), (-0.39, 0.185), (-0.62, 0.182), (-0.84, 0.225), (-0.86, 0.285), (-0.66, 0.285)], -0.115, -0.205, DARK, 0.024, bulge=0.004),
        slab([(-0.44, 0.255), (-0.45, 0.205), (-0.62, 0.203), (-0.74, 0.225), (-0.74, 0.268)], -0.203, -0.212, CHROME, 0.003),
        *both(tube([(0.10, 0.50, -0.60), (0.10, 0.25, -0.635)], 0.022, DARK, 9, 1)),
        tube([(0.12, 0.205, -0.10), (0.135, 0.17, -0.24), (0.145, 0.165, -0.32)], 0.008, DARK, 6),
    ]
    turn = [
        tube([(0, 0.95, 0.345), (0, 0.62, 0.510)], 0.026, PLASTIC, 12, 1),
        spine([(0.535, 0.475, 0.012, 0.012), (0.55, 0.478, 0.052, 0.052), (0.60, 0.474, 0.076, 0.078), (0.67, 0.445, 0.080, 0.085), (0.76, 0.420, 0.070, 0.070), (0.85, 0.385, 0.045, 0.045), (0.885, 0.365, 0.015, 0.015)], PAINT, 2.2),
        fender((0.67, 0.222), 0.258, 0.074, 0.07, 14, 165, PAINT, flare=0.012),
        *both(tube([(0.0, 0.50, 0.57), (0.068, 0.44, 0.60), (0.078, 0.33, 0.635), (0.075, 0.222, 0.67)], [0.02, 0.019, 0.018, 0.016], CAST, 10)),
        spine([(0.325, 1.025, 0.060, 0.018), (0.345, 1.015, 0.082, 0.040), (0.40, 0.995, 0.098, 0.062), (0.46, 0.975, 0.100, 0.076), (0.505, 0.962, 0.092, 0.074), (0.52, 0.957, 0.082, 0.070)], PAINT, 2.3),
        *[p.turned(pitch=5).moved(0, 0.956, 0.522) for p in lamp(0.068, 0.02)],
        *both(tube([(0.05, 1.0, 0.395), (0.13, 1.018, 0.375), (0.20, 1.03, 0.345), (0.232, 1.032, 0.33)], [0.045, 0.034, 0.024, 0.018], PAINT, 14)),
        *both(tube([(0.225, 1.032, 0.333), (0.30, 1.028, 0.302), (0.352, 1.018, 0.276)], [0.0165, 0.0155, 0.0178], RUBBER, 12)),
        *both(tube([(0.21, 1.022, 0.372), (0.26, 1.016, 0.378), (0.33, 0.998, 0.345), (0.362, 0.990, 0.322)], 0.0055, CHROME, 6)),
        *both(*rear_view(0.185, 1.045, 0.345)),
        *gauge(0.046, 1.055, 0.372, 50),
        *[q for x in (0.135, -0.135) for q in blinker(x, 0.80, 0.425)],
    ]
    round_ = dict(spokes=0, alloy=5, drum=0.05)
    return {"Body": (body, np.zeros(3)), "Fork": ([p.moved(*(-pivot)) for p in turn], pivot), "WheelF": (wheel(0.222, 0.092, 0.152, 0.045, **round_), front), "WheelR": (wheel(0.222, 0.10, 0.152, 0.05, **round_), rear)}


TRIKE = {"left": (0.50, 0.335, 0.40), "right": (-0.50, 0.335, 0.40), "back": (0, 0.335, -0.98), "pedals": (0, 0.40, -0.55)}


def cyclo():
    """A three-wheeled pedal taxi: a padded armchair between two wheels and a rider behind it."""
    left, right, back, pedals = (np.array(TRIKE[k]) for k in ("left", "right", "back", "pedals"))
    tone = PAINT
    pipe = lambda path, r=0.0145, stuff=tone, **k: tube(path, r, stuff, 9, **k)
    body = [
        *both(
            pipe([(0.33, 0.335, 0.98), (0.40, 0.32, 0.86), (0.42, 0.32, 0.40), (0.38, 0.33, 0.02), (0.20, 0.36, -0.22), (0.045, 0.40, -0.48)], 0.0165),
            pipe([(0.42, 0.32, 0.12), (0.41, 0.62, 0.02), (0.38, 1.00, -0.10), (0.35, 1.04, -0.14)]),
            pipe([(0.42, 0.33, 0.66), (0.43, 0.54, 0.70), (0.42, 0.70, 0.62), (0.415, 0.725, 0.30), (0.405, 0.70, 0.02)], 0.013, CHROME),
            pipe([(0.40, 0.48, 0.68), (0.40, 0.47, 0.05)]),
            pipe([(0.055, 0.40, -0.55), (0.062, 0.36, -0.78), (0.066, 0.335, -0.98)], 0.0125),
            pipe([(0.03, 0.98, -0.80), (0.058, 0.66, -0.90), (0.066, 0.335, -0.98)], 0.0095),
            fender((0.40, 0.335), 0.375, 0.040, 0.03, 20, 150, tone).moved(0.50),
            pipe([(0.42, 0.335, 0.40), (0.565, 0.335, 0.40)], 0.012, STEEL, per=1),
            lathe([(0.0, 0.0), (0.03, 0.002), (0.034, 0.014), (0.02, 0.028), (0.0, 0.030)], CHROME, 12).moved(0.555, 0.335, 0.40),
        ),
        pipe([(-0.42, 0.32, 0.40), (0.42, 0.32, 0.40)], 0.018), pipe([(-0.40, 0.48, 0.66), (0.40, 0.48, 0.66)]), pipe([(-0.38, 0.33, 0.02), (0.38, 0.33, 0.02)]), pipe([(-0.35, 1.04, -0.14), (0.35, 1.04, -0.14)]),
        pipe([(-0.33, 0.335, 0.98), (0.33, 0.335, 0.98)], 0.0165),
        pipe([(0, 0.40, -0.53), (0, 0.72, -0.68), (0, 1.02, -0.79)], 0.017), pipe([(0, 0.42, -0.50), (0, 0.80, -0.30), (0, 1.12, -0.20)], 0.018),
        pipe([(0, 1.0, -0.77), (0, 1.0, -0.45), (0, 1.02, -0.22)], 0.015),
        pipe([(-0.28, 1.17, -0.40), (-0.26, 1.18, -0.30), (-0.18, 1.18, -0.20), (0.18, 1.18, -0.20), (0.26, 1.18, -0.30), (0.28, 1.17, -0.40)], 0.0115, CHROME),
        *both(tube([(0.272, 1.176, -0.35), (0.282, 1.17, -0.41), (0.284, 1.168, -0.46)], 0.0165, RUBBER, 10)),
        pipe([(0, 1.05, -0.20), (0, 1.18, -0.20)], 0.015, CHROME, per=1),
        fender((-0.98, 0.335), 0.372, 0.040, 0.03, 25, 200, tone),
        spine([(-0.66, 1.075, 0.020, 0.014), (-0.72, 1.085, 0.032, 0.020), (-0.82, 1.09, 0.075, 0.028), (-0.90, 1.095, 0.105, 0.034), (-0.955, 1.095, 0.085, 0.026), (-0.97, 1.095, 0.04, 0.010)], VINYL, 2.4),
        *both(tube([(0.05, 1.0, -0.90), (0.052, 1.065, -0.90)], 0.013, CHROME, 8, 1)),
        slab([(0.99, 0.348), (0.99, 0.362), (0.62, 0.362), (0.62, 0.348)], -0.36, 0.36, WOOD, 0.004, per=1),
        *[block(0.70, 0.007, 0.05, DARK, 0.002, 0.003).moved(0, 0.366, z) for z in np.linspace(0.66, 0.96, 5)],
        slab([(0.66, 0.50), (0.68, 0.545), (0.65, 0.585), (0.40, 0.60), (0.12, 0.585), (0.08, 0.54), (0.10, 0.50)], -0.375, 0.375, LEATHER, 0.03),
        slab([(0.10, 0.585), (0.13, 0.64), (0.06, 0.92), (-0.02, 1.06), (-0.075, 1.045), (-0.045, 0.90), (0.0, 0.62)], -0.36, 0.36, LEATHER, 0.03),
        *both(slab([(0.60, 0.70), (0.60, 0.735), (0.30, 0.748), (0.05, 0.735), (0.05, 0.70)], 0.375, 0.445, LEATHER, 0.012)),
        *[tube([(x, 0.603, 0.62), (x, 0.612, 0.40), (x, 0.60, 0.14)], 0.004, DARK, 5) for x in (-0.19, 0.0, 0.19)],
        *[tube([(x, 0.66, 0.118), (x, 0.92, 0.062), (x, 1.05, -0.018)], 0.004, DARK, 5) for x in (-0.18, 0.0, 0.18)],
    ]
    a = np.linspace(0, 1, fine(19, 9))
    rows = []
    for k in np.linspace(0, 1, 6):
        lean = np.radians(8 + 56 * k)
        rows.append(np.column_stack([0.40 * np.cos(a * np.pi) * (1 - 0.0 * k), 0.98 + (0.74 + 0.02 * np.sin(k * 15.7)) * np.sin(a * np.pi) ** 0.55 * np.cos(lean - 0.18), -0.12 + 0.86 * np.sin(a * np.pi) ** 0.6 * np.sin(lean) * 0.98]))
    hood = shell(np.array([curve(col, 3) for col in np.array(rows).transpose(1, 0, 2)]).transpose(1, 0, 2), 0.006, CANVAS, 50)
    body.append(hood)
    body += [tube(np.array(row) * [1.0, 1.0, 1.0], 0.007, CHROME, 5, 1) for row in rows[::2]]
    crank = [
        lathe([(0.0, -0.075), (0.02, -0.073), (0.02, 0.073), (0.0, 0.075)], CHROME, 10),
        lathe([(0.075, 0.030), (0.092, 0.032), (0.092, 0.036), (0.075, 0.038)], STEEL, 30, shut=True),
        *[tube([(0.034, 0.015 * np.sin(t), 0.015 * np.cos(t)), (0.034, 0.08 * np.sin(t), 0.08 * np.cos(t))], 0.006, STEEL, 5, 1) for t in np.arange(5) * 1.2566],
        tube([(0.072, 0, 0), (0.078, 0.15, 0)], [0.012, 0.009], CHROME, 7, 1), tube([(-0.072, 0, 0), (-0.078, -0.15, 0)], [0.012, 0.009], CHROME, 7, 1),
        block(0.085, 0.02, 0.06, DARK, 0.005).moved(0.13, 0.15, 0), block(0.085, 0.02, 0.06, DARK, 0.005).moved(-0.13, -0.15, 0),
    ]
    hoop = lambda hub: wheel(0.335, 0.042, 0.300, hub, 36, drum=0.026)
    return {"Cyclo": (body, np.zeros(3)), "Pedals": (crank, pedals), "WheelL": (hoop(0.045), left), "WheelR": (hoop(0.045), right), "WheelB": (hoop(0.05), back)}


BUILDS = {"cub": (cub, 1.0), "cub_far": (cub, 0.36), "cub_low": (cub, 0.2), "scooter": (scooter, 0.58), "scooter_low": (scooter, 0.2), "cyclo": (cyclo, 0.62)}
CELL = 0.075


def coarse(meshes):
    """Melts all parts into one rough mesh for bikes that stand far away: points in the same small cell and of the same stuff become one."""
    points, normals, uvs, colours, looks = (np.concatenate([m[k] + m["at"] if k == "points" else m[k] for m in meshes.values()]) for k in ("points", "normals", "uvs", "colours", "looks"))
    start = np.cumsum([0] + [len(m["points"]) for m in meshes.values()])
    tris = np.concatenate([m["triangles"] + s for m, s in zip(meshes.values(), start)])
    key = np.column_stack([np.floor(points / CELL), np.round(colours[:, :3] * 6), np.round(looks * 2), np.sign(np.round(normals * 0.8))])
    _, first, back, count = np.unique(key, axis=0, return_index=True, return_inverse=True, return_counts=True)
    back = back.ravel()
    mean = lambda v: np.stack([np.bincount(back, v[:, k]) for k in range(v.shape[1])], 1) / count[:, None]
    tris = back[tris]
    tris = tris[(tris[:, 0] != tris[:, 1]) & (tris[:, 1] != tris[:, 2]) & (tris[:, 0] != tris[:, 2])]
    tris = tris[np.unique(np.sort(tris, 1), axis=0, return_index=True)[1]]
    used, small = np.unique(tris, return_inverse=True)
    lines = mean(normals)
    lines /= np.maximum(np.linalg.norm(lines, axis=1, keepdims=True), 1e-6)
    return {"Body": {"points": mean(points)[used], "normals": lines[used], "uvs": uvs[first][used], "colours": mean(colours)[used], "looks": looks[first][used], "triangles": small.reshape(-1, 3), "at": np.zeros(3)}}


def write(path, meshes):
    """Saves meshes as a binary glTF file with whole-number vertex data."""
    out = Writer()
    everything = np.concatenate([m["points"] for m in meshes.values()])
    low, size = everything.min(0), np.ptp(everything, 0)
    nodes, built = [], []
    for name, m in meshes.items():
        kind = np.uint16 if len(m["points"]) < 65536 else np.uint32
        attributes = {
            "POSITION": out.add(np.round((m["points"] - low) / size * 65535 - 32768), np.int16, True, bounds=True),
            "NORMAL": out.add(np.round(m["normals"] * 127), np.int8, True),
            "TEXCOORD_0": out.add(np.round(m["uvs"] * 65535), np.uint16, True),
            "COLOR_0": out.add(np.round(np.clip(m["colours"], 0, 1) * 65535), np.uint16, True),
            "_LOOK": out.add(np.round(np.clip(m["looks"], 0, 1) * 255), np.uint8, True),
        }
        built.append({"name": name, "primitives": [{"attributes": attributes, "indices": out.add(m["triangles"].reshape(-1), kind, target=34963)}]})
        nodes.append({"name": name, "mesh": len(built) - 1, "translation": m["at"].tolist()})
    return out.save(path, nodes, built, {"low": low.tolist(), "size": size.tolist()})


def build(name):
    make, detail = BUILDS[name]
    Q["detail"] = detail
    meshes = assemble(make())
    if name.endswith("_low"):
        meshes = coarse(meshes)
    size = write(os.path.join(ROOT, "public", "models", name + ".glb.gz"), meshes)
    return f"{name}: " + ", ".join(f"{k} {len(m['triangles'])}" for k, m in meshes.items()) + f" triangles, {size / 1024:.0f} KB"


def main(names):
    sheet(os.path.join(ROOT, "public", "art", "machines.webp"))
    with ProcessPoolExecutor() as pool:
        for line in pool.map(build, names):
            print(line)


if __name__ == "__main__":
    main(sys.argv[1:] or list(BUILDS))
