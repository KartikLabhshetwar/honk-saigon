"""Everyone in the game: how they are built, what they wear and how their clothes are coloured."""
from collections import Counter
from functools import cache

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

import things
from art import centred, fitted
from atlas import charts, spread
from figure import EVEN, Figure, file
from human import BONES, Shape, normals, spot

LUMA = np.array([0.3, 0.59, 0.11])
FONT = "/System/Library/Fonts/Supplemental/Arial Rounded Bold.ttf"


def light(rgb):
    return rgb @ LUMA


def shade(c, rgb, inside, low, high):
    """How light each pixel is against the whole piece of cloth. That fades towards a seam, because the next piece was painted in another light."""
    tone = light(rgb)
    middle = np.median(tone[inside]) if inside.any() else tone.mean()
    return (1 + (np.clip(tone / max(middle, 0.02), low, high) - 1) * c.rim)[..., None]


def tint(colour, contrast=1.0, colourful=0.0):
    """Gives cloth a new colour and keeps its folds, seams and wear."""
    colour = np.array(colour, float)

    def go(c, rgb, inside, place):
        own = rgb / np.maximum(light(rgb)[..., None], 0.02)
        return np.clip(colour * shade(c, rgb, inside, 0.2, 2.4) ** contrast * (1 - colourful + own * colourful), 0, 1)

    return go


def plainly(limit=0.09):
    """Paints out printed marks and coloured trims so that only the cloth remains."""

    def go(c, rgb, inside, place):
        hue = rgb / np.maximum(rgb.sum(-1, keepdims=True), 0.05)
        middle = np.median(hue[inside], 0)
        tone = light(rgb)
        off = (np.abs(hue - middle).sum(-1) > limit) | (np.abs(tone - np.median(tone[inside])) > 0.22)
        off = ndimage.binary_dilation(off, iterations=2)
        good = inside & ~off
        if good.sum() < 0.2 * inside.sum():
            return rgb
        return np.where((inside & off)[..., None], spread(rgb, good, 4), rgb)

    return go


def badge(image, centre, width, front=False):
    """Prints an image on the front or back of a top."""
    tall = width * image.height / image.width

    def go(c, rgb, inside, place):
        at, facing = place()
        x = (at[..., 0] - centre[0]) / width * (1 if front else -1) + 0.5
        y = (centre[1] - at[..., 1]) / tall + 0.5
        hit = (x > 0) & (x < 1) & (y > 0) & (y < 1) & ((facing[..., 2] > 0.15) if front else (facing[..., 2] < -0.15))
        small = np.asarray(image.convert("RGBA").resize((round(width / c.pixel), round(tall / c.pixel)), Image.LANCZOS), np.float32) / 255
        px = small[np.clip((y * len(small)).astype(int), 0, len(small) - 1), np.clip((x * small.shape[1]).astype(int), 0, small.shape[1] - 1)]
        a = (px[..., 3] * hit)[..., None] * 0.94
        return rgb * (1 - a) + np.clip(px[..., :3] * shade(c, rgb, inside, 0.5, 1.35), 0, 1) * a

    return go


def soil(amount=0.06, seed=1):
    """Unevenness that keeps large plain areas from looking new."""

    def go(c, rgb, inside, place):
        h, w = rgb.shape[:2]
        n = things.smooth_noise(np.random.default_rng(seed), max(h, 16), max(w, 16), (60, 60))[:h, :w]
        return np.clip(rgb * (1 + (n * c.rim)[..., None] * amount * 2), 0, 1)

    return go


def creases(seed, height, width, pixel):
    """A fold map for cloth that came without one: long soft folds that run across each other."""
    rng = np.random.default_rng(seed)
    size = int(np.ceil(np.hypot(height, width))) + 8
    total = np.zeros((height, width))
    for turn, long, thin, weight in ((17, 0.34, 0.07, 1.0), (-38, 0.22, 0.05, 0.35), (4, 0.15, 0.026, 0.3)):
        flat = things.smooth_noise(rng, size, size, (max(4, thin / pixel), max(8, long / pixel)))
        spun = np.asarray(Image.fromarray(flat.astype(np.float32), "F").rotate(turn, Image.BICUBIC))
        top, left = (size - height) // 2, (size - width) // 2
        fold = spun[top:top + height, left:left + width]
        total += weight * (0.5 - np.abs(fold)) ** 2 * thin
    total = ndimage.gaussian_filter(total, max(0.6, 0.004 / pixel))
    dy, dx = np.gradient(total / pixel)
    return -dx, dy


def cloth(*rules, folds=0.0, relief=2.0, pressed=None):
    """Each rule colours the pixels its test picks, out of those that no rule before it took; folds adds some to flat cloth that is not `pressed`."""

    def go(c, rgba, inside, normal):
        cache = {}

        def place():
            if not cache:
                cache["at"] = c.spread_out(c.part.points)
                cache["n"] = c.spread_out(c.part.facing)
            return cache["at"], cache["n"]

        rgb = rgba[..., :3]
        out, left = rgb.copy(), np.ones(rgb.shape[:2], bool)
        for test, steps in rules:
            mine = left & test(c, rgb)
            if not (mine & inside).any():
                continue
            fresh = rgb
            for step in steps:
                fresh = step(c, fresh, inside & mine, place)
            out[mine] = fresh[mine]
            left &= ~mine
        slope = (normal[..., :2] * 2 - 1) * relief if normal is not None else np.zeros(rgb.shape[:2] + (2,))
        if folds:
            x, y = creases(int(c.box[0] * 997 + c.box[1] * 331), rgb.shape[0], rgb.shape[1], c.pixel)
            if pressed:
                loose = ndimage.gaussian_filter((~pressed(c, rgb)).astype(float), 3)
                x, y = x * loose, y * loose
            slope = slope + np.dstack([x, y]) * folds
            out = np.clip(out * (1 + ((x * 0.25 + y * 0.6) * c.rim)[..., None] * folds * 0.2), 0, 1)
        slope = slope * c.rim[..., None]
        up = np.sqrt(1 + (slope ** 2).sum(-1))
        bump = np.dstack([slope[..., 0] / up, slope[..., 1] / up, 1 / up]) * 0.5 + 0.5
        return np.dstack([out, rgba[..., 3]]), bump

    return go


def pieces(part):
    """Which sewn piece each point belongs to."""
    parent = np.arange(len(part.points))

    def root(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for f in part.faces:
        for corner in f[1:]:
            parent[root(corner[0])] = root(f[0][0])
    return np.array([root(i) for i in range(len(parent))])


def below(part, waist):
    """Which points belong to trousers, shorts or a skirt: sewn pieces that stay below the waist."""
    own = pieces(part)
    return np.isin(own, [k for k in np.unique(own) if part.points[own == k][:, 1].max() < waist])


def bottoms(part, waist):
    """Tests a picture for trousers, shorts or a skirt."""
    legs = below(part, waist)[:, None] * 1.0
    return lambda c, rgb: c.spread_out(legs)[..., 0] > 0.5


whole = lambda test: lambda c, rgb: np.full(rgb.shape[:2], bool(test(c)))
blue = whole(lambda c: c.colour[2] > c.colour[0] * 1.35)
red = whole(lambda c: c.colour[0] > c.colour[1] * 1.45)
always = whole(lambda c: True)
darker = lambda limit: lambda c, rgb: ndimage.gaussian_filter(light(rgb), 1.2) < limit


def even(blur=0.014):
    """Melts woven stripes into one tone and keeps the larger folds."""

    def go(c, rgb, inside, place):
        wide = max(1.0, blur / c.pixel)
        solid = np.where(inside[..., None], rgb, 0)
        weight = ndimage.gaussian_filter(inside.astype(float), wide)[..., None]
        return np.where(inside[..., None], ndimage.gaussian_filter(solid, (wide, wide, 0)) / np.maximum(weight, 1e-3), rgb)

    return go


def flowers(ground, petals, leaf, seed=7, side=384, count=46):
    """A repeating flower print."""
    rng = np.random.default_rng(seed)
    big = Image.new("RGB", (side * 2, side * 2), tuple(int(v * 255) for v in ground))
    d = ImageDraw.Draw(big)
    shade = lambda c, k: tuple(int(np.clip(v * k, 0, 1) * 255) for v in c)
    for _ in range(count):
        x, y, r = rng.uniform(0, side * 2), rng.uniform(0, side * 2), rng.uniform(16, 40)
        turn, colour, k = rng.uniform(0, 6.28), petals[rng.integers(len(petals))], rng.uniform(0.85, 1.1)
        for ox in (-side * 2, 0, side * 2):
            for oy in (-side * 2, 0, side * 2):
                cx, cy = x + ox, y + oy
                for a in (turn + 0.5, turn + 2.8):
                    lx, ly = cx + np.cos(a) * r * 1.5, cy + np.sin(a) * r * 1.5
                    d.ellipse((lx - r * 0.5, ly - r * 0.32, lx + r * 0.5, ly + r * 0.32), fill=shade(leaf, k))
                for q in range(5):
                    a = turn + q * 6.2832 / 5
                    px, py = cx + np.cos(a) * r * 0.62, cy + np.sin(a) * r * 0.62
                    d.ellipse((px - r * 0.52, py - r * 0.52, px + r * 0.52, py + r * 0.52), fill=shade(colour, k * (0.92 + 0.04 * q)))
                d.ellipse((cx - r * 0.26, cy - r * 0.26, cx + r * 0.26, cy + r * 0.26), fill=shade((0.95, 0.75, 0.25), k))
    return np.asarray(big.resize((side, side), Image.LANCZOS), np.float32) / 255


def printed(tile, size=0.17):
    """Covers cloth with a repeating print, `size` metres to a repeat, and keeps its folds."""

    def go(c, rgb, inside, place):
        h, w = rgb.shape[:2]
        step = tile.shape[0] * c.pixel / size
        small = np.asarray(Image.fromarray((tile * 255).astype(np.uint8)).resize((max(8, int(tile.shape[1] / step)),) * 2, Image.LANCZOS), np.float32) / 255
        y, x = np.mgrid[0:h, 0:w]
        return np.clip(small[y % small.shape[0], x % small.shape[1]] * shade(c, rgb, inside, 0.45, 1.5), 0, 1)

    return go


def lines(colour, pitch=0.012, width=0.3, upright=True):
    """Thin woven stripes."""

    def go(c, rgb, inside, place):
        at, _ = place()
        k = at[..., 0 if upright else 1] / pitch % 1
        return np.where((k < width)[..., None], rgb * np.array(colour), rgb)

    return go



FAIR, LIGHT, TAN, WEATHERED, BROWN = (0.76, 0.60, 0.50), (0.70, 0.53, 0.43), (0.60, 0.445, 0.345), (0.50, 0.36, 0.275), (0.49, 0.35, 0.27)


def sampled(card, step=0.0004):
    """Places spread evenly over a small card."""
    p = card.points[np.array([[f[0][0], f[k][0], f[k + 1][0]] for f in card.faces for k in range(1, len(f) - 1)])]
    count = np.ceil(np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1) / step ** 2).astype(int)
    pick = np.repeat(np.arange(len(p)), count)
    a, b = np.random.default_rng(1).random((2, len(pick), 1))
    a, b = np.where(a + b > 1, 1 - a, a), np.where(a + b > 1, 1 - b, b)
    return p[pick, 0] * (1 - a - b) + p[pick, 1] * a + p[pick, 2] * b


def brow_hairs(figure, count=520, steps=24):
    """Every hair of both brows as a row of points seen from the front, with how strong each point is."""
    lift, thick, arch, full = figure.brow
    eye = spot(figure.marks, "joint-l-eye")
    rng = np.random.default_rng(4)
    rows = []
    for side in (1, -1):
        n = int(count * full)
        u, v = rng.random(n) ** 0.92, rng.triangular(-1, 0, 1, n)
        hill = np.where(u < 0.62, 1 - ((u - 0.62) / 0.62) ** 2, 1 - (1 + 0.0045 / arch) * ((u - 0.62) / 0.38) ** 2) * arch
        half = thick / 2 * np.interp(u, [0, 0.14, 0.5, 0.8, 1], [0.7, 1, 0.95, 0.55, 0.22])
        x, y = eye[0] - 0.0165 + u * 0.0385, eye[1] + lift + hill + v * half
        lean = np.interp(u, [0, 0.12, 0.35, 0.65, 1], [1.25, 0.95, 0.45, 0.02, -0.5]) - v * 0.28 + rng.normal(0, 0.13, n)
        long = np.interp(u, [0, 0.3, 1], [0.0058, 0.008, 0.0052]) * rng.uniform(0.75, 1.15, n)
        strong = np.interp(u, [0, 0.09, 0.3, 0.85, 1], [0.3, 0.75, 1, 0.9, 0.5]) * rng.uniform(0.6, 1, n)
        for k in np.linspace(0, 1, steps):
            rows.append(np.column_stack([side * x, y, strong * (1 - 0.75 * k ** 2)]))
            x, y, lean = x + np.cos(lean) * long / steps, y + np.sin(lean) * long / steps, lean - 0.045
    return np.concatenate(rows)


def inner(figure):
    """Which points of the skin lie inside the mouth: something stands close in front of them."""
    p = figure.body.points
    lips = spot(figure.marks, "joint-mouth")
    near = lambda q, wide, tall: (np.abs(q[..., 0]) < wide) & (np.abs(q[..., 1] - lips[1]) < tall) & (q[..., 2] > figure.head.centre[2] - 0.03)
    tris = np.array([[f[0][0], f[k][0], f[k + 1][0]] for f in figure.body.faces for k in range(1, len(f) - 1)])
    a, b, c = np.swapaxes(p[tris[near(p[tris], 0.05, 0.06).any(1)]], 0, 1)
    nose = ((p[:, 1] > lips[1] + 0.012) & (p[:, 2] > figure.mouth[2] - 0.03)) | ((p[:, 1] > lips[1] + 0.001) & (p[:, 2] > figure.mouth[2] - 0.009))
    ids = np.intersect1d(np.nonzero(near(p, 0.04, 0.045) & ~nose)[0], np.unique(tris))
    way = np.array([0, -0.24, 0.97])
    across = np.cross(way, c - a)
    det = (across * (b - a)).sum(1)
    det = np.where(np.abs(det) < 1e-12, 1e-12, det)
    off = p[ids][:, None] - a
    u = (off * across).sum(2) / det
    turned = np.cross(off, b - a)
    v = (turned @ way) / det
    far = (turned * (c - a)).sum(2) / det
    out = np.zeros(len(p), bool)
    out[ids] = ((u >= 0) & (v >= 0) & (u + v <= 1) & (far > 0.0012)).any(1)
    link = tris[out[tris].all(1)]
    room = connected_components(coo_matrix((np.ones(len(link) * 2), (link[:, [0, 1]].ravel(), link[:, [1, 2]].ravel())), (len(p), len(p))), directed=False)[1]
    return (out & np.isin(room, room[out & (p[:, 2] < figure.mouth[2] - 0.035)]))[:, None].astype(float)


def lifted(points, figure, gap=0.003):
    """Moves hair that touches the scalp a little away from it, so that no skin cuts through."""
    skin, facing = figure.bare, normals(figure.body.points, figure.body.faces)[figure.used()]
    far, i = things.cKDTree(skin).query(points)
    up = ((points - skin[i]) * facing[i]).sum(1)
    return points + facing[i] * (np.clip(gap - up, 0, gap * 2) * (far < 0.012))[:, None]


def open_brow(locks, head):
    """Takes stray hair off the forehead."""
    x, y, z = locks.points.T
    low = (np.abs(x) < 0.056) & (y < head.eyes + 0.066) & (z > head.centre[2] + 0.04)
    locks.faces = [f for f in locks.faces if not low[[c[0] for c in f]].any()]


def no_tail(locks, head):
    """Cuts off a ponytail."""
    behind = head.centre[2] - head.radii[2] - 0.012
    locks.faces = [f for f in locks.faces if locks.points[[c[0] for c in f], 2].min() > behind]


def mouth_lines(figure):
    """Half the width of the mouth, and how high the top, the gap and the bottom of the lips are in the middle."""
    p, lips = figure.body.points, figure.lips
    near = (lips > 0) & (p[:, 2] > figure.mouth[2] - 0.03)
    x, y, lips = np.abs(p[near, 0]), p[near, 1], lips[near]
    middle = x < x.min() + 0.001
    high, low = y[middle & (lips > 0.4)].max(), y[middle & (lips > 0.2)].min()
    return x[lips > 0.5].max() + 0.002, high, y[middle & (lips < 0.4) & (y > low + 0.004) & (y < high - 0.004)].max(), low


def lip_shape(x, y, wide, high, gap, low):
    """How much of a lip there is: full in the middle and pointed at the corners. The base mesh ends its lips in square corners."""
    t = np.clip(x / wide, 0, 1)
    line = gap + 0.0008 * t ** 2
    top = line + (high - gap) * 0.94 * (1 - t ** 2) ** 0.8 - 0.0007 * np.exp(-(x / 0.0028) ** 2)
    bottom = line - (gap - low) * 0.88 * (1 - t ** 2.4) ** 0.8
    return np.clip(np.minimum(top - y, y - bottom) / 0.0014 + 0.5, 0, 1) * (t < 1)


def strands(at, facing, size):
    """Streaks along the hair where it starts to grow: up the forehead and back along the temples."""
    lane = np.random.default_rng(11).random(4001)
    front = np.clip(np.abs(facing[..., 2]) * 1.6 - 0.4, 0, 1)
    across = lambda v: np.interp(v / size % 4000, np.arange(4001), lane)
    return across(at[..., 0]) * front + across(at[..., 1] + at[..., 2] * 0.3) * (1 - front)


def flushed(figure, at, lips, ears, nod, pixel):
    """How the colour of a living face departs from an even tone: a red nose, cheeks and ears, tired eyes, darker lips, a shaved jaw on men, and blotches."""
    man = figure.shape.gender > 0.5
    x, y = np.abs(at[..., 0]), at[..., 1] - figure.head.eyes
    front = np.clip((at[..., 2] - figure.head.centre[2] - 0.01) / 0.03, 0, 1)
    spotted = lambda px, py, wide, tall: np.exp(-((x - px) / wide) ** 2 - ((y - py) / tall) ** 2) * front
    low = figure.mouth[1] - figure.head.eyes
    out = np.ones(at.shape)
    for amount, colour in (
        (np.clip(spotted(0, low * 0.6, 0.013, 0.013) + 0.8 * spotted(0.036, low * 0.55, 0.018, 0.015) + 0.8 * ears * np.clip((x - 0.07) / 0.007, 0, 1), 0, 1), (0.03, -0.09, -0.09)),
        (spotted(0.031, -0.0145, 0.013, 0.0055), (-0.07, -0.11, -0.08)),
        (spotted(0.031, 0.0085, 0.017, 0.005), (-0.10, -0.14, -0.13)),
        (lips, (-0.13, -0.21, -0.19) if man else (-0.09, -0.25, -0.22)),
        (np.clip((low * 0.76 - y) / 0.01, 0, 1) * np.clip((y - low * 1.95) / 0.02, 0, 1) * np.clip((at[..., 2] - figure.head.centre[2] + 0.02) / 0.03, 0, 1) * (1 - lips) * np.clip((nod - 0.35) / 0.4, 0, 1) * man, (-0.15, -0.125, -0.09)),
    ):
        out = out * (1 + amount[..., None] * np.array(colour))
    for seed, size, much in ((5, 0.009, 0.045), (6, 0.0022, 0.035)):
        n = things.smooth_noise(np.random.default_rng(seed), *(max(16, k) for k in x.shape), (max(2, size / pixel),) * 2)[: x.shape[0], : x.shape[1]]
        out = out * (1 + n[..., None] * much * np.array([0.7, 1.15, 1.15]))
    return out


def complexion(figure, hair=None, reach=0.013, skin=LIGHT, moustache=None):
    """Brings face and limbs to one skin colour, draws brows and lashes on it, darkens the mouth and gives skin under hair the hair's colour."""
    body = figure.body
    skin = np.array(skin)
    cheek = figure.cheeks()
    under = np.zeros((len(body.points), 1))
    mouth_hole = inner(figure)

    @cache
    def drawn():
        """Where the mouth, the brows and the lashes are by the time of painting, since sandals raise the whole figure."""
        return figure.mouth, brow_hairs(figure), sampled(figure.lashes), mouth_lines(figure)

    if hair is not None:
        locks = [p for p in figure.parts if p.name in hair[0]]
        d, _ = things.cKDTree(np.concatenate([p.points for p in locks])).query(body.points)
        for p in locks:
            p.points = lifted(p.points, figure)
        y, z = body.points[:, 1] - figure.head.eyes, body.points[:, 2] - figure.head.centre[2]
        brow = np.clip((z - 0.04) / 0.02, 0, 1) * np.clip((0.066 - y) / 0.014, 0, 1)
        under[:, 0] = np.clip(1.6 - d / reach, 0, 1) * (y > -0.045) * (1 - 0.88 * brow) * (1 - figure.ears)

    def go(c, rgba, inside, normal):
        mouth, hairs, lashes, lines = drawn()
        rgb = rgba[..., :3]
        head = c.part.weights[[k[0] for f in c.faces for k in f]][:, BONES.index("Head")].mean()
        middle = cheek if head > 0.1 else np.median(rgb[inside], 0)
        rgb = rgb * np.clip(skin / np.maximum(middle, 0.02), 0.45, 2.2)
        calm = light(rgb)[..., None] * skin / light(skin)
        rgb = rgb * 0.72 + calm * 0.28
        fine = c.pixel
        tone = light(rgb)
        if head > 0.1:
            at = c.spread_out(c.part.points)
            x, y = np.abs(at[..., 0]), at[..., 1] - figure.head.eyes
            corner = 1.3 - np.hypot(x - 0.027, at[..., 1] - mouth[1] + 0.008) / 0.009
            edge = np.clip(np.maximum(np.maximum((x - 0.042) / 0.008, (y - 0.026) / 0.008), corner), 0, 1)
            clean = ndimage.grey_closing(tone, size=max(3, int(0.004 / fine)))
            rgb = rgb * (1 + (clean / np.maximum(tone, 0.02) - 1) * edge)[..., None]
            front = np.clip((at[..., 2] - mouth[2] + 0.03) / 0.01, 0, 1)
            lips = lip_shape(x, at[..., 1], *lines) * front
            old = ndimage.gaussian_filter((c.spread_out(figure.lips[:, None])[..., 0] > 0.02) * 1.0, 0.0015 / fine) * 2
            old = (np.clip(np.maximum(old, 1.7 - np.hypot(x - lines[0], at[..., 1] - lines[2]) / 0.0045), 0, 1) * front)[..., None]
            blur = lambda v: ndimage.gaussian_filter(v, (0.005 / fine, 0.005 / fine, 0))
            plain = blur(rgb * (1 - old)) / np.maximum(blur(1 - old), 0.001)
            dimple = np.exp(-((at[..., 1] - lines[2] + 0.001) / 0.0025) ** 2) * np.clip(x / lines[0] * 5 - 3.9, 0, 1) * np.clip(6.1 - x / lines[0] * 5, 0, 1) * front
            rgb = (rgb + (plain - rgb) * old * (1 - lips[..., None])) * (1 - dimple[..., None] * np.array([0.13, 0.19, 0.18]))
            tone = light(rgb)
            rgb = rgb * flushed(figure, at, lips, c.spread_out(figure.ears[:, None])[..., 0], c.spread_out(c.part.weights[:, BONES.index("Head")][:, None])[..., 0], fine)
        if hair is not None and head > 0.1:
            k = c.spread_out(under)
            facing = c.spread_out(body.facing)
            streak = strands(at, facing, 0.0009) * 0.6 + strands(at, facing, 0.0035) * 0.4 - 0.5
            k = np.clip((k - 0.45 + streak[..., None] * 0.7) * 4 + 0.5, 0, 1) * np.clip(k * 6 - 0.5, 0, 1)
            rgb = rgb * (1 - k * 0.93) + np.array(hair[1]) * k * 0.93
        if moustache is not None and c.at[2] > figure.head.centre[2] - 0.03:
            at = c.spread_out(c.part.points)
            x, y = np.abs(at[..., 0]), at[..., 1] - mouth[1] + np.abs(at[..., 0]) * 0.24
            grain = np.random.default_rng(3).random(x.shape) * 0.35 + 0.65
            k = np.clip((0.031 - x) / 0.007, 0, 1) * np.clip((y + 0.001) / 0.002, 0, 1) * np.clip((0.0105 - y) / 0.003, 0, 1) * (at[..., 2] > mouth[2] - 0.03) * grain
            rgb = rgb * (1 - k[..., None]) + np.array(moustache) * k[..., None]
        if head > 0.1:
            close = np.nonzero((np.abs(at[..., 1] - figure.head.eyes) < 0.05) & (at[..., 2] > figure.head.centre[2] + 0.02))
            if len(close[0]):
                places = at[close]
                wide = max(0.00013, fine * 0.62)
                far, i = things.cKDTree(places[:, :2]).query(hairs[:, :2], 6)
                ink = np.zeros(len(places))
                np.add.at(ink, i, np.exp(-(far / wide) ** 2) * hairs[:, 2:] * 0.16 * max(1, 0.00024 / wide) ** 2)
                brow = np.zeros(tone.shape)
                brow[close] = 1 - np.exp(-ink)
                brow = np.clip(brow * 0.72 + ndimage.gaussian_filter(brow, 0.0008 / fine) * 0.34, 0, 0.88)
                far, i = things.cKDTree(lashes).query(places)
                lash = np.zeros(tone.shape)
                lash[close] = np.clip(1.15 - far / 0.0021, 0, 1) * np.where(lashes[i][:, 1] < figure.head.eyes - 0.001, 0.35, 1)
                for k in (brow, np.clip(ndimage.gaussian_filter(lash, 0.0004 / fine) * 0.8, 0, 0.9)):
                    rgb = rgb * (1 - k[..., None]) + figure.ink * k[..., None]
            k = c.spread_out(mouth_hole)
            rgb = rgb * (1 - k) + np.array((0.06, 0.02, 0.018)) * k
        rise = (tone - ndimage.gaussian_filter(tone, 0.0022 / fine)) * 0.0018 + things.smooth_noise(np.random.default_rng(8), *(max(16, n) for n in tone.shape), (3, 3))[:tone.shape[0], :tone.shape[1]] * 0.00008
        dy, dx = np.gradient(rise / fine)
        up = np.sqrt(1 + dx ** 2 + dy ** 2)
        return np.dstack([np.clip(rgb, 0, 1), np.ones(rgb.shape[:2])]), np.dstack([-dx / up, dy / up, 1 / up]) * 0.5 + 0.5

    return go


def hair_colour(colour, contrast=1.15, solid=1.5, down=None):
    """Recolours hair lock by lock, tilts it across its strands so that they catch the light in streaks, and fills it out so that it does not vanish far away; `down` runs from 0 to 1 along long hair, whose locks end at different heights and lose the shine painted across the crown."""

    def go(c, rgba, inside, normal):
        tone = np.clip(light(rgba[..., :3]) / EVEN, 0.15, 3)
        if down is not None:
            shine = len(tone) * 3 // 8
            tone[:shine] = tone[shine:shine * 2][::-1]
        dy, dx = np.gradient(ndimage.gaussian_filter(tone, 0.5))
        xx, xy, yy = (ndimage.gaussian_filter(v, 3) for v in (dx * dx, dx * dy, dy * dy))
        way = np.arctan2(2 * xy, xx - yy) / 2
        across = np.clip((dx * np.cos(way) + dy * np.sin(way)) * 0.0125 / c.pixel, -1.1, 1.1)
        x, y = -across * np.cos(way), across * np.sin(way)
        up = np.sqrt(1 + x ** 2 + y ** 2)
        full = np.clip(rgba[..., 3] * solid, 0, 1)
        if down is not None:
            side = c.spread_out(c.part.points)[..., 0]
            lanes = np.random.default_rng(17).random((2, 400))
            ends = sum(much * np.interp(side * wide % 400, np.arange(400), lane) for much, wide, lane in zip((0.16, 0.10), (70, 260), lanes))
            full = np.where(c.spread_out(down[:, None])[..., 0] > 1 - ends, 0, full)
        tuft, _ = ndimage.label(full > 0.4)
        big = np.bincount(tuft.ravel()) * c.pixel ** 2 >= 0.0009
        big[0] = False
        stray = ndimage.binary_dilation((tuft > 0) & ~big[tuft], iterations=2) & ~big[tuft]
        shade = np.clip(np.array(colour) * (tone ** contrast)[..., None], 0, 1)
        return np.dstack([shade, np.where(stray, 0, full)]), np.dstack([x / up, y / up, 1 / up]) * 0.5 + 0.5

    return go


def trimmed(locks, figure, share, narrow=0.32):
    """Cuts long hair to a share of its length below the shoulders, draws it in towards the tips, keeps it on the back and says how far down each point lies."""
    old, back = locks.points, figure.top.points
    top = figure.joints["UpperArmL"][1] + 0.02
    down = np.clip((top - old[:, 1]) / (top - old[:, 1].min()), 0, 1)
    wide = np.abs(old[down > 0][:, 0]).max()
    x = old[:, 0] * (1 - narrow * down)
    y = np.where(down > 0, top - (top - old[:, 1]) * share, old[:, 1]) + 0.07 * down * (old[:, 0] / wide) ** 2
    steps = np.arange(figure.joints["Hips"][1] - 0.1, top + 0.05, 0.02)
    spine = back[np.abs(back[:, 0]) < 0.09]
    rear = np.array([spine[np.abs(spine[:, 1] - s) < 0.02][:, 2].min() for s in steps])
    z = old[:, 2] + (np.interp(y, steps, rear) - np.interp(old[:, 1], steps, rear)) * np.minimum(1, down * 6)
    locks.points = np.column_stack([x, y, z])
    locks.weights = locks.weights[things.cKDTree(old).query(locks.points)[1]]
    locks.flaps = True
    return down


def only(colour):
    """One flat colour."""
    return lambda c, rgba, inside, normal: np.dstack([np.ones(rgba.shape[:2] + (3,)) * np.array(colour), np.ones(rgba.shape[:2])])


def sun_print():
    """The jacket print: a low sun behind the city's name."""
    size = (900, 760)
    art = Image.new("RGBA", size)
    d = ImageDraw.Draw(art)
    cream, amber, coral = (244, 232, 206, 255), (240, 170, 62, 255), (226, 98, 62, 255)
    d.pieslice((210, 40, 690, 520), 180, 360, fill=amber)
    for k, y in enumerate((120, 172, 220, 262)):
        d.rectangle((200, y, 700, y + 9 + k * 4), fill=(0, 0, 0, 0))
    d.pieslice((290, 120, 610, 440), 180, 360, fill=coral)
    for k, y in enumerate((220, 262)):
        d.rectangle((200, y, 700, y + 14 + k * 4), fill=(0, 0, 0, 0))
    font = lambda n: ImageFont.truetype(FONT, n)
    d.text((450, 385), "HONK", font=font(170), fill=cream, anchor="mm")
    d.text((450, 545), "SAIGON", font=font(170), fill=cream, anchor="mm")
    d.rounded_rectangle((130, 655, 770, 668), 6, fill=amber)
    return art


def helmet_paint(base, stripe, second, soft=0.05):
    """A lacquered shell with two racing stripes and a few scuffs."""
    h, w = 256, 1024
    rng = np.random.default_rng(12)
    out = np.ones((h, w, 3)) * np.array(base)
    y, x = np.mgrid[0:h, 0:w]
    around = (x / w - 0.5) * things.TAU
    up = y / h
    across = np.sin(around) * np.cos(up * 1.45)
    for lo, hi, colour in ((0.10, 0.23, stripe), (0.26, 0.30, second)):
        band = np.clip((((hi - lo) / 2 - np.abs(np.abs(across) - (lo + hi) / 2)) / soft + 0.5), 0, 1)[..., None]
        out = out * (1 - band) + np.array(colour) * band
    low = up < 0.1
    out[low] = np.array(second) * 0.9
    out *= 1 + things.smooth_noise(rng, h, w, (50, 80))[..., None] * 0.05
    return np.clip(out, 0, 1)


def budget(near, far):
    """Shares triangles between the parts of a figure."""

    def go(data):
        now = {k: len(d["tris"]) for k, d in data.items()}
        n = {k: min(now[k], int(near.get(k, now[k]))) for k in now}
        for k in ("small", "prop"):
            if k in now:
                n[k] = now[k]
        f = {k: min(now[k], int(far.get(k, now[k] * 0.14))) for k in now if k not in ("small", "prop", *DETAILS)}
        return n, f

    return go


def under(inner, outer):
    """Draws in what clothes cover, so that no bent arm or leg shows through them; where a sleeve ends the arm has its full width again. The neck stays, because the inside of the mouth lies right behind it."""
    edges = Counter(frozenset((a[0], b[0])) for f in outer.faces for a, b in zip(f, [*f[1:], f[0]]))
    ends = np.unique([list(e) for e, n in edges.items() if n == 1])
    near = things.cKDTree(outer.points).query(inner.points)[1]
    deep = things.cKDTree(outer.points[ends]).query(inner.points)[0]
    out, gap = normals(inner.points, inner.faces), outer.points[near] - inner.points
    over = (gap * out).sum(1)
    aside = np.linalg.norm(gap - out * over[:, None], axis=1)
    covered = (over > -0.006) & (over < 0.05) & (aside < 0.02) & ~np.isin(near, ends)
    neck = np.clip(inner.weights[:, BONES.index("Head")] * 5, 0, 1)
    inner.points = inner.points - out * (np.clip(deep / 0.04, 0, 1) * (1 - neck) * covered * 0.007)[:, None]


def finish(figure, side, near, far):
    under(figure.body, next(p for p in figure.parts if "suit" in p.name))
    figure.side, figure.relief = side, 1 if side == 1024 else 2
    figure.budget = budget(near, far)
    for part in figure.parts:
        part.facing = normals(part.points, part.faces)
    return figure


BLACK = (0.17, 0.148, 0.14)
DETAILS = ("strap", "helmet_lining", "helmet_edge", "mask_loop", "thong", "leaf_hat_in", "leaf_hat_rim", "pack_zip", "pack_pull", "pack_piping", "pack_grip", "pack_patch")


GREY = (0.40, 0.39, 0.38)
WHITE = (0.86, 0.85, 0.82)
DENIM = (0.145, 0.19, 0.265)


def crowd_budget(suit, *hair, suit_near=2800, skin=5000):
    """Triangles for people who are mostly seen in passing."""
    near = {"skin": skin, suit: suit_near}
    far = {"skin": 250, suit: 420}
    for name in hair:
        near[name], far[name] = 800, 90
    for name in ("shoes01", "shoes03", "shoes04", "shoes05", "toigo_ballet_flats"):
        near[name], far[name] = 420, 60
    return near, far


def hero_budget(suit, *hair):
    near = {"skin": 8800, suit: 7200}
    far = {"skin": 260, suit: 460}
    for name in hair:
        near[name], far[name] = 2200, 110
    for name in ("shoes01", "shoes03", "shoes04", "shoes05"):
        near[name], far[name] = 900, 60
    near["toigo_round_glasses_leopard"], far["toigo_round_glasses_leopard"] = 900, 0
    return near, far


SLIM = {"head/head-oval": 0.35, "head/head-fat-decr": 0.3, "chin/chin-width-decr": 0.2, "nose/nose-scale-horiz-decr": 0.35}


def driver():
    f = Figure(Shape(1, 0.53, 0.56, 0.44, 0.56, 0.65, asian=0.7, extra=SLIM), "young_man", curl=1.05, thumb=0.75, moody=True)
    suit = f.wear("clothes/male_casualsuit05", rough=0.82, flaps=True, density=1.15)
    shoes = f.wear("clothes/shoes05", rough=0.7)
    hair = f.grow("short02")
    f.face(lift=0.0145, full=1.5)
    f.settle()
    f.body.paint = complexion(f, (["short02"], BLACK), skin=TAN)
    hair.paint = hair_colour(BLACK)
    high = f.joints["UpperArmL"][1]
    jacket = (0.125, 0.335, 0.265)
    suit.paint = cloth(
        (blue, [tint(DENIM, 1.0, 0.25)]),
        (red, [tint((0.80, 0.77, 0.70), 0.7)]),
        (always, [tint(jacket, 0.9), badge(sun_print(), (0, high - 0.13), 0.27), soil()]),
        folds=0.7, pressed=blue,
    )
    shoes.paint = cloth((always, [tint((0.62, 0.61, 0.59), 0.9, 0.4)]))
    things.tuck(hair, f.head, 0.012, lambda p: f.head.centre[1] - 0.02)
    f.add(*things.helmet(f.head, helmet_paint((0.93, 0.66, 0.10), (0.96, 0.94, 0.88), (0.12, 0.12, 0.13), soft=0.02)))
    f.add(things.strap(f.bare, f.head, things.plain((0.06, 0.06, 0.06))))
    return finish(f, 2048, {"skin": 8800, "male_casualsuit05": 7200, "shoes05": 1100, "short02": 700}, {"skin": 260, "male_casualsuit05": 480, "shoes05": 80, "short02": 40})


def shoulder(figure, suit, colour, trim, **more):
    """Puts a day pack on someone's back, with folds in its cloth."""
    parts = things.backpack(suit, figure.joints, things.nylon(colour, 21), things.webbing(trim), **more)
    for part in parts:
        if part.name in ("pack", "pack_pocket"):
            part.paint = cloth((always, [soil(0.05, 4)]), folds=0.9)
    figure.add(*parts)


def no_glass(frames):
    """Takes the clear lenses out. Simplified together with the rims, they left gaps in them."""
    glass = [id(f) for c in charts([frames]) if c.box[1] > 0.6 and len(c.faces) > 1 for f in c.faces]
    frames.faces = [f for f in frames.faces if id(f) not in glass]


def worn(frames, ahead=0.003):
    """Brings glasses forward so that the bridge rests on the nose and no brow or cheek cuts through the rims."""
    frames.points = frames.points + [0, -0.002, ahead]


def student():
    f = Figure(Shape(1, 0.5, 0.42, 0.36, 0.6, 0.55, extra={"head/head-oval": 0.2, "head/head-fat-decr": 0.3, "chin/chin-width-decr": 0.4, "nose/nose-scale-horiz-decr": 0.15}), "young_man", moody=True)
    suit = f.wear("clothes/male_casualsuit06", rough=0.88, flaps=True)
    shoes = f.wear("clothes/shoes05", rough=0.7)
    hair = f.grow("short01")
    frames = f.wear("more/clothes/spamrakuen_tbm_glasses_frames_01", image=file("more/clothes/spamrakuen_tbm_glasses_frames_01/TBM_Glasses_Frames_01.png"), rough=0.3, density=0.5)
    f.face(full=1.3)
    f.settle()
    worn(frames)
    tuck_in(suit, f.waist)
    f.body.paint = complexion(f, (["short01"], BLACK), skin=FAIR)
    hair.paint = hair_colour(BLACK)
    frames.paint = only((0.05, 0.045, 0.045))
    chest = (0, f.joints["UpperArmL"][1] - 0.13)
    suit.paint = cloth((bottoms(suit, f.waist), [tint((0.11, 0.13, 0.21), 1.0, 0.1)]), (always, [tint((0.80, 0.80, 0.77), 0), badge(bridge_print(), chest, 0.2, front=True), soil(0.03)]), folds=0.4)
    shoes.paint = cloth((always, [tint((0.76, 0.75, 0.71), 0.9, 0.35)]))
    shoulder(f, suit, (0.20, 0.235, 0.30), (0.17, 0.175, 0.19))
    return finish(f, 1024, *hero_budget("male_casualsuit06", "short01"))


def bridge_print():
    """A pencil sketch of a cable bridge."""
    art = Image.new("RGBA", (600, 380))
    d = ImageDraw.Draw(art)
    ink = (38, 74, 84, 255)
    d.line((10, 270, 590, 270), fill=ink, width=9)
    for x in (190, 410):
        d.line((x, 60, x, 330), fill=ink, width=13)
        for k in range(1, 8):
            for s in (-1, 1):
                d.line((x, 66 + k * 5, x + s * k * 26, 268), fill=ink, width=4)
    for k in range(3):
        d.arc((40 + k * 180, 300, 200 + k * 180, 345), 200, 340, fill=ink, width=5)
    return art


def business():
    f = Figure(Shape(1, 0.68, 0.46, 0.62, 0.55, 0.45, extra={"head/head-square": 0.2, "nose/nose-scale-horiz-decr": 0.2}), "man", curl=0.8, thumb=0.6, moody=True)
    suit = f.wear("clothes/male_elegantsuit01", rough=0.78, flaps=True)
    f.wear("clothes/shoes03", rough=0.32)
    hair = f.grow("short04")
    frames = f.wear("more/clothes/spamrakuen_tbm_glasses_frames_01", image=file("more/clothes/spamrakuen_tbm_glasses_frames_01/TBM_Glasses_Frames_01.png"), rough=0.25, metal=0.6, density=0.5)
    f.face(full=1.35)
    f.settle()
    worn(frames)
    f.body.paint = complexion(f, (["short04"], (0.19, 0.172, 0.168)))
    open_brow(hair, f.head)
    hair.paint = hair_colour((0.19, 0.172, 0.168))
    frames.paint = only((0.32, 0.28, 0.2))
    suit.paint = cloth((darker(0.3), [tint((0.115, 0.13, 0.17), 0.9), lines((1.18, 1.18, 1.16), 0.016, 0.1), soil(0.04)]), (always, [tint((0.82, 0.84, 0.87), 0.6, 0.5)]), folds=0.3)
    f.prop = things.briefcase()
    return finish(f, 1024, *hero_budget("male_elegantsuit01", "short04"))


def aunty():
    f = Figure(Shape(0, 0.68, 0.45, 0.66, 0.5, 0.4, extra={"head/head-round": 0.5, "head/head-fat-incr": 0.35}), "woman", curl=0.8, thumb=0.6, moody=True)
    suit = f.wear("clothes/female_casualsuit01", rough=0.86, flaps=True)
    hair = f.grow("ponytail01")
    f.face(full=1.15)
    f.settle()
    f.body.paint = complexion(f, (["ponytail01"], BLACK), skin=TAN)
    hair.paint = hair_colour(BLACK)
    tile = flowers((0.62, 0.16, 0.14), [(0.93, 0.80, 0.62), (0.95, 0.62, 0.34), (0.90, 0.88, 0.82)], (0.20, 0.34, 0.20))
    suit.paint = cloth((always, [plainly(0.3), printed(tile), soil(0.04)]), folds=0.45)
    things.tuck(hair, f.head, 0.014, lambda p: f.head.centre[1] + 0.02)
    f.add(*things.cone_hat(f.head, f.bare, np.random.default_rng(5), hair))
    f.add(things.strap(f.bare, f.head, things.plain((0.62, 0.22, 0.28)), width=0.009))
    soles, thick = things.sandals(f.bare, (0.24, 0.12, 0.09), (0.16, 0.08, 0.07))
    f.add(*soles)
    f.raise_by(thick)
    f.prop = things.basket()
    return finish(f, 1024, *hero_budget("female_casualsuit01", "ponytail01"))


def grandma():
    f = Figure(Shape(0, 0.9, 0.38, 0.5, 0.45, 0.35, extra={"head/head-oval": 0.3}), "old_woman", curl=0.8, thumb=0.6, moody=True)
    suit = f.wear("clothes/male_casualsuit03", rough=0.82, flaps=True)
    hair = f.grow("ponytail01")
    frames = f.wear("more/clothes/toigo_round_glasses_leopard", "toigo_round_glasses_leopard", image=file("more/clothes/toigo_round_glasses_leopard/Glasses-leopard.png"), rough=0.25, metal=0.7, density=0.4)
    f.face(hair=(0.40, 0.375, 0.36), full=0.7)
    f.settle()
    f.body.paint = complexion(f, (["ponytail01"], (0.60, 0.59, 0.58)))
    hair.paint = hair_colour((0.56, 0.55, 0.54), 0.75)
    no_tail(hair, f.head)
    no_glass(frames)
    worn(frames, 0.0045)
    frames.paint = only((0.42, 0.33, 0.2))
    tile = flowers((0.47, 0.35, 0.58), [(0.72, 0.62, 0.80), (0.80, 0.74, 0.84)], (0.33, 0.26, 0.44), seed=9, count=60)
    suit.paint = cloth((bottoms(suit, f.waist), [tint((0.10, 0.10, 0.12), 0.7), soil(0.04)]), (always, [even(), printed(tile, 0.12), soil(0.03)]))
    f.add(things.bun(f.head, things.leather((0.60, 0.59, 0.58), 4)))
    soles, thick = things.sandals(f.bare, (0.15, 0.13, 0.14), (0.35, 0.12, 0.2))
    f.add(*soles)
    f.raise_by(thick)
    f.prop = things.oranges()
    return finish(f, 1024, *hero_budget("male_casualsuit03", "ponytail01"))


def tourist():
    f = Figure(Shape(0, 0.52, 0.5, 0.5, 0.58, 0.6, asian=0.25, african=0.1, extra={"nose/nose-scale-depth-incr": 0.3}), "young_woman", moody=True)
    suit = f.wear("clothes/female_casualsuit02", rough=0.88, flaps=True)
    shoes = f.wear("clothes/shoes05", rough=0.75)
    hair = f.grow("braid01")
    f.face(lift=0.0165, full=1.15)
    f.settle()
    tuck_in(suit, f.waist)
    f.body.paint = complexion(f, (["braid01"], BLACK), skin=(0.57, 0.405, 0.305))
    hair.paint = hair_colour((0.19, 0.155, 0.14))
    suit.paint = cloth((bottoms(suit, f.waist), [tint((0.30, 0.38, 0.50), 1.0, 0.2)]), (always, [plainly(0.22), tint((0.86, 0.60, 0.12), 0.4), soil(0.03)]), folds=1.1)
    shoes.paint = cloth((always, [tint((0.70, 0.68, 0.65), 0.9, 0.2)]))
    things.tuck(hair, f.head, 0.013, lambda p: f.head.centre[1] - 0.01)
    fringe = (hair.points[:, 2] > f.head.centre[2] + 0.05) & (np.abs(hair.points[:, 0]) < 0.062)
    hair.faces = [face for face in hair.faces if not fringe[[c[0] for c in face]].any()]
    f.add(*things.helmet(f.head, helmet_paint((0.70, 0.10, 0.10), (0.94, 0.92, 0.88), (0.10, 0.09, 0.09), soft=0.03), visor=False))
    f.add(things.strap(f.bare, f.head, things.plain((0.07, 0.07, 0.07))))
    shoulder(f, suit, (0.285, 0.335, 0.245), (0.18, 0.185, 0.165), bottle=True)
    return finish(f, 1024, *hero_budget("female_casualsuit02", "braid01"))


def chef():
    f = Figure(Shape(1, 0.66, 0.5, 0.74, 0.52, 0.4, extra={"head/head-round": 0.5, "head/head-fat-incr": 0.5}), "man", curl=0.8, thumb=0.6, moody=True)
    suit = f.wear("clothes/male_casualsuit03", rough=0.86, flaps=True)
    f.wear("clothes/shoes04", rough=0.45)
    hair = f.grow("short01")
    f.face(lift=0.016, full=1.4)
    f.settle()
    f.body.paint = complexion(f, (["short01"], BLACK), skin=TAN, moustache=(0.06, 0.05, 0.05))
    hair.paint = hair_colour(BLACK)
    suit.paint = cloth((bottoms(suit, f.waist), [tint((0.13, 0.14, 0.17), 0.8), soil(0.04)]), (always, [even(), tint((0.80, 0.79, 0.76), 0.6), soil(0.05)]))
    things.tuck(hair, f.head, 0.008, lambda p: f.head.centre[1] - 0.005)
    linen = things.plain((0.84, 0.83, 0.80), 0.03)
    f.add(things.toque(f.head, linen))
    f.add(*things.scarf(f.joints["Head"], suit, f.body, things.plain((0.60, 0.10, 0.09))))
    hips = f.joints["Hips"][1]
    under(suit, f.add(things.wrap([suit], hips + 0.1, hips - 0.42, 1.5, things.plain((0.78, 0.77, 0.74), 0.03), rough=0.9, flare=0.03, density=0.8)))
    f.prop = things.pot()
    return finish(f, 1024, *hero_budget("male_casualsuit03", "short01"))


def hide_socks(shoes, joints):
    """Takes away the part of a sock that tight trousers cover."""
    top = joints["FootL"][1] + 0.035
    shoes.faces = [f for f in shoes.faces if shoes.points[[c[0] for c in f]][:, 1].max() < top]


def tuck_in(suit, waist):
    """Draws the top of trousers or a skirt in under the shirt, so that no stride pushes it through."""
    lower = below(suit, waist)
    trunk = suit.weights[:, [BONES.index(b) for b in ("Hips", "Spine")]].sum(1) > 0.6
    tail = suit.points[~lower & trunk][:, 1].min()
    suit.points = suit.points - normals(suit.points, suit.faces) * (np.clip((suit.points[:, 1] - tail) / 0.02, 0, 1) * lower * 0.012)[:, None]


def smooth_skirt(figure, suit):
    """Takes away the thighs that a skirt covers and slims what is left at its hem, so that no stride pushes one through the other."""
    body, skirt = figure.body, below(suit, figure.waist)
    hem = suit.points[skirt][:, 1].min()
    legs = body.weights[:, [BONES.index(b) for b in ("Hips", "ThighL", "ThighR")]].sum(1) > 0.5
    up = body.points[:, 1] - hem
    body.points = body.points - normals(body.points, body.faces) * (np.clip((up + 0.02) / 0.04, 0, 1) * legs * 0.012)[:, None]
    body.faces = [f for f in body.faces if not all(legs[c[0]] and up[c[0]] > 0.05 for c in f)]


def rider(shape, skin, suit, rules, hair, hair_tone, shell, veil=None, shoes=None, sandal=None, visor=True, skin_tone=LIGHT, dyed=0.0, gap=0.013, long=0):
    """Someone on a scooter: helmet on, and often a cloth mask."""
    f = Figure(shape, skin, curl=1.05, thumb=0.75)
    top = f.top = f.wear("clothes/" + suit, rough=0.86, flaps=True)
    if shoes:
        shod = f.wear("clothes/" + shoes[0], rough=0.6)
        shod.paint = cloth((always, [tint(shoes[1], 0.9, 0.2)]))
    locks = f.grow(hair)
    f.face(lift=0.0155)
    f.settle()
    tuck_in(top, f.waist)
    if shoes and suit != "female_casualsuit02":
        hide_socks(shod, f.joints)
    f.body.paint = complexion(f, ([hair], hair_tone), skin=skin_tone)
    locks.paint = hair_colour(hair_tone, down=trimmed(locks, f, long) if long else None)
    top.paint = cloth(*rules(f), folds=0.45 if suit.startswith("female") else 0.12)
    top.dye = dyed
    things.tuck(locks, f.head, gap, lambda p: f.head.centre[1] - 0.015)
    f.add(*things.helmet(f.head, shell, visor=visor))
    f.add(things.strap(f.bare, f.head, things.plain((0.07, 0.07, 0.07))))
    if veil is not None:
        f.add(*things.mask(f.body, f.head, veil))
    if sandal:
        soles, thick = things.sandals(f.bare, *sandal)
        f.add(*soles)
        f.raise_by(thick)
    return finish(f, 512, *crowd_budget(suit, hair))


def dye_top(f, trousers, *more):
    """White tops take each person's own colour in the game; what they wear below stays as it is. Of the men's shirt nothing but its folds is kept, because there is a print on it."""
    return [(bottoms(f.top, f.waist), trousers), (always, [plainly(0.35), tint((0.88, 0.88, 0.87), 0 if f.top.name == "male_casualsuit06" else 0.3), *more])]


def rider_0():
    return rider(Shape(1, 0.53, 0.5, 0.45, 0.55), "young_man", "male_casualsuit06", lambda f: dye_top(f, [tint(DENIM, 1, 0.2)]), "short02", BLACK,
                 helmet_paint((0.12, 0.24, 0.42), (0.86, 0.86, 0.84), (0.1, 0.1, 0.1)), veil=things.plain((0.32, 0.36, 0.40), 0.06), shoes=("shoes05", (0.3, 0.3, 0.32)), dyed=1.0)


def rider_1():
    tile = flowers((0.80, 0.66, 0.66), [(0.72, 0.36, 0.42), (0.90, 0.84, 0.80)], (0.42, 0.50, 0.40), seed=11)
    rules = lambda f: [(blue, [tint((0.16, 0.19, 0.25), 1, 0.2)]), (red, [tint((0.7, 0.68, 0.64), 0.4)]), (always, [printed(tile, 0.14)])]
    return rider(Shape(0, 0.55, 0.45, 0.45, 0.5), "young_woman", "male_casualsuit05", rules, "ponytail01", BLACK,
                 helmet_paint((0.80, 0.50, 0.55), (0.92, 0.88, 0.86), (0.5, 0.26, 0.3)), veil=flowers((0.86, 0.84, 0.80), [(0.56, 0.66, 0.74), (0.80, 0.56, 0.6)], (0.5, 0.6, 0.5), seed=2, side=160, count=26), sandal=((0.5, 0.42, 0.36), (0.2, 0.16, 0.15)))


def rider_2():
    rules = lambda f: [(bottoms(f.top, f.waist), [tint((0.15, 0.14, 0.13), 0.7)]), (always, [even(), tint((0.86, 0.86, 0.84), 0.7), lines((0.86, 0.88, 0.9), 0.011, 0.22), soil(0.04)])]
    return rider(Shape(1, 0.7, 0.46, 0.6, 0.5), "man", "male_casualsuit03", rules, "short02", (0.25, 0.235, 0.225),
                 helmet_paint((0.07, 0.07, 0.075), (0.07, 0.07, 0.075), (0.4, 0.4, 0.4)), sandal=((0.13, 0.1, 0.08), (0.1, 0.08, 0.07)), skin_tone=TAN, dyed=1.0)


def rider_3():
    return rider(Shape(0, 0.57, 0.45, 0.5, 0.52), "young_woman", "female_casualsuit01", lambda f: dye_top(f, [tint((0.11, 0.12, 0.15), 0.8)]), "long01", BLACK,
                 helmet_paint((0.84, 0.83, 0.80), (0.72, 0.45, 0.30), (0.3, 0.25, 0.22)), veil=things.plain((0.70, 0.78, 0.82), 0.04), shoes=("shoes05", (0.78, 0.76, 0.74)), dyed=1.0, gap=0.016, long=0.5)


def rider_4():
    rules = lambda f: [(blue, [tint((0.12, 0.12, 0.14), 0.8)]), (red, [tint((0.3, 0.3, 0.32), 0.4)]), (always, [tint((0.62, 0.30, 0.07), 0.9), soil()])]
    return rider(Shape(1, 0.56, 0.55, 0.52, 0.56), "young_man", "male_casualsuit05", rules, "short02", BLACK,
                 helmet_paint((0.72, 0.36, 0.08), (0.9, 0.88, 0.84), (0.1, 0.1, 0.1)), shoes=("shoes05", (0.2, 0.2, 0.2)), skin_tone=TAN)


def walker(shape, skin, suit, rules, hair, hair_tone, shoes=None, sandal=None, skin_tone=LIGHT, dyed=0.0, hat=None, moustache=None, brows=None, long=0, **hands):
    """Someone on the pavement."""
    f = Figure(shape, skin, **hands)
    top = f.top = f.wear("clothes/" + suit, rough=0.86, flaps=True)
    if shoes:
        shod = f.wear(("more/clothes/" if shoes[0].startswith("toigo") else "clothes/") + shoes[0], **shoes[2])
        shod.paint = cloth((always, [tint(shoes[1], 0.9, 0.2)]))
    locks = f.grow(hair)
    f.face(hair=brows or [k * 0.24 for k in hair_tone])
    f.settle()
    tuck_in(top, f.waist)
    if shoes and suit != "female_casualsuit02":
        hide_socks(shod, f.joints)
    if suit == "female_elegantsuit01":
        smooth_skirt(f, top)
    f.body.paint = complexion(f, ([hair], hair_tone), skin=skin_tone, moustache=moustache)
    if hair == "short04":
        open_brow(locks, f.head)
    locks.paint = hair_colour(hair_tone, down=trimmed(locks, f, long) if long else None)
    top.paint = cloth(*rules(f), folds=0.45 if suit.startswith("female") else 0.12)
    top.dye = dyed
    if hat:
        things.tuck(locks, f.head, 0.014, lambda p: f.head.centre[1] + 0.02)
        f.add(*things.cone_hat(f.head, f.bare, np.random.default_rng(hat), locks))
        f.add(things.strap(f.bare, f.head, things.plain((0.5, 0.36, 0.3)), width=0.008))
    if sandal:
        soles, thick = things.sandals(f.bare, *sandal)
        f.add(*soles)
        f.raise_by(thick)
    return f, top


TRAINERS = {"rough": 0.7}
FLATS = {"rough": 0.5, "image": file("more/clothes/toigo_ballet_flats/BalletFlats.png")}


def ped_0():
    f, _ = walker(Shape(0, 0.52, 0.45, 0.42, 0.56, 0.6), "young_woman", "female_casualsuit01", lambda f: dye_top(f, [tint((0.24, 0.32, 0.42), 1, 0.2)]), "long01", (0.21, 0.165, 0.145), ("shoes05", (0.74, 0.73, 0.7), TRAINERS), dyed=1.0, long=0.6)
    return finish(f, 512, *crowd_budget("female_casualsuit01", "long01"))


def ped_1():
    tile = flowers((0.20, 0.30, 0.42), [(0.80, 0.78, 0.70), (0.64, 0.74, 0.80)], (0.28, 0.42, 0.40), seed=15)
    f, _ = walker(Shape(0, 0.72, 0.45, 0.62, 0.46), "woman", "female_casualsuit01", lambda f: [(always, [plainly(0.3), printed(tile, 0.15), soil(0.04)])], "ponytail01", BLACK, sandal=((0.3, 0.26, 0.24), (0.2, 0.2, 0.25)), skin_tone=TAN, hat=8)
    return finish(f, 512, *crowd_budget("female_casualsuit01", "ponytail01"))


def ped_2():
    f, _ = walker(Shape(1, 0.52, 0.5, 0.42, 0.6, 0.6), "young_man", "male_casualsuit06", lambda f: dye_top(f, [tint((0.20, 0.22, 0.25), 1, 0.1)]), "short04", BLACK, ("shoes05", (0.5, 0.5, 0.5), TRAINERS), dyed=1.0)
    return finish(f, 512, *crowd_budget("male_casualsuit06", "short04"))


def ped_3():
    rules = lambda f: [(bottoms(f.top, f.waist), [tint((0.27, 0.24, 0.20), 0.7), soil()]), (always, [even(), tint((0.86, 0.86, 0.85), 0.7), soil(0.05)])]
    f, _ = walker(Shape(1, 0.88, 0.42, 0.5, 0.48), "old_man", "male_casualsuit03", rules, "short01", (0.46, 0.45, 0.44), sandal=((0.2, 0.15, 0.12), (0.12, 0.1, 0.09)), skin_tone=TAN, dyed=1.0, brows=(0.3, 0.29, 0.28))
    return finish(f, 512, *crowd_budget("male_casualsuit03", "short01"))


def ped_4():
    rules = lambda f: [(bottoms(f.top, f.waist), [tint((0.10, 0.105, 0.13), 0.8)]), (always, [even(), tint((0.88, 0.88, 0.87), 0.6)])]
    f, top = walker(Shape(0, 0.58, 0.45, 0.46, 0.54, 0.6), "young_woman", "female_elegantsuit01", rules, "ponytail01", BLACK, ("toigo_ballet_flats", (0.10, 0.09, 0.09), FLATS), dyed=1.0)
    return finish(f, 512, *crowd_budget("female_elegantsuit01", "ponytail01"))


def ped_5():
    f, _ = walker(Shape(0, 0.5, 0.5, 0.4, 0.55, 0.6), "young_woman", "female_casualsuit02", lambda f: dye_top(f, [tint((0.42, 0.50, 0.60), 1, 0.2)]), "braid01", (0.27, 0.195, 0.155), ("shoes05", (0.76, 0.74, 0.72), TRAINERS), dyed=1.0)
    return finish(f, 512, *crowd_budget("female_casualsuit02", "braid01"))


def cyclist():
    rules = lambda f: [(bottoms(f.top, f.waist), [tint((0.20, 0.21, 0.20), 0.7), soil()]), (always, [even(), tint((0.40, 0.46, 0.50), 0.7), soil(0.1)])]
    f, _ = walker(Shape(1, 0.86, 0.55, 0.36, 0.5), "old_man", "male_casualsuit03", rules, "short01", (0.4, 0.39, 0.38), sandal=((0.2, 0.15, 0.12), (0.12, 0.1, 0.09)), skin_tone=WEATHERED, hat=3, brows=(0.25, 0.24, 0.23))
    return finish(f, 512, *crowd_budget("male_casualsuit03", "short01"))


def fare():
    rules = lambda f: [(bottoms(f.top, f.waist), [tint((0.34, 0.30, 0.27), 0.8)]), (always, [even(), tint((0.88, 0.88, 0.87), 0.6)])]
    f, _ = walker(Shape(0, 0.62, 0.45, 0.5, 0.55, 0.5), "woman", "female_elegantsuit01", rules, "long01", (0.23, 0.17, 0.14), ("toigo_ballet_flats", (0.35, 0.22, 0.15), FLATS), dyed=1.0, long=0.42)
    return finish(f, 512, *crowd_budget("female_elegantsuit01", "long01"))


FIST = {"curl": 1.05, "thumb": 0.75}


def troupe_print():
    """What a lion-dance troupe prints on its shirts."""
    art = Image.new("RGBA", (900, 520))
    d = ImageDraw.Draw(art)
    gold = (250, 206, 80, 255)
    for text, y, tall, name in (("LÂN SƯ RỒNG", 120, 170, "tight"), ("SÀI GÒN", 380, 230, "wide")):
        centred(d, 450, y, text, fitted(name, text, 880, tall), fill=gold)
    d.rectangle((20, 226, 880, 246), fill=gold)
    return art


def troupe(shape, skin, hair, band, **looks):
    """A lion dancer: the troupe's red shirt, a sash, and satin trousers that take each person's own colour."""
    high = lambda f: f.joints["UpperArmL"][1]
    rules = lambda f: [(bottoms(f.top, f.waist), [even(0.03), tint((0.90, 0.90, 0.88), 0.35)]), (always, [tint((0.52, 0.036, 0.04), 0), badge(troupe_print(), (0, high(f) - 0.15), 0.27), badge(troupe_print(), (0, high(f) - 0.14), 0.21, front=True), soil(0.04)])]
    f, top = walker(shape, skin, "male_casualsuit06", rules, hair, BLACK, ("shoes05", (0.72, 0.70, 0.67), TRAINERS), **FIST, **looks)
    legs = below(top, f.waist)
    top.dye, top.rough = legs * 1.0, np.where(legs, 0.42, 0.86)
    things.tuck(f.parts[[p.name for p in f.parts].index(hair)], f.head, 0.006, lambda p: f.head.centre[1] - 0.012)
    f.add(*things.headband(f.head, things.plain(band)))
    f.add(things.wrap([top], f.waist - 0.075, f.waist - 0.135, np.pi, things.plain((0.80, 0.52, 0.10), 0.06), rows=4, cols=33, gap=0.010, name="sash", rough=0.6, density=0.7))
    return finish(f, 512, *crowd_budget("male_casualsuit06", hair, suit_near=2800))


def troupe_0():
    return troupe(Shape(1, 0.5, 0.62, 0.42, 0.55, 0.62), "young_man", "short02", (0.80, 0.52, 0.10), skin_tone=TAN)


def troupe_1():
    return troupe(Shape(0, 0.5, 0.55, 0.42, 0.55, 0.6), "young_woman", "ponytail01", (0.80, 0.52, 0.10))


SAND, NEON, SILVER = (0.49, 0.40, 0.26), (0.54, 0.68, 0.06), (0.70, 0.72, 0.73)


def police_back():
    """The back of a traffic officer's safety vest."""
    art = Image.new("RGBA", (900, 420))
    d = ImageDraw.Draw(art)
    for text, y in (("CẢNH SÁT", 110), ("GIAO THÔNG", 310)):
        centred(d, 450, y, text, fitted("tight", text, 860, 165), fill=(20, 34, 92, 255))
    return art


def vest(f):
    """Paints a safety vest over the trunk of a shirt: bright cloth, two silver bands round it and two over the shoulders."""
    part, high = f.top, f.joints["UpperArmL"][1]
    trunk = part.weights[:, [BONES.index(b) for b in ("Hips", "Spine", "Chest")]].sum(1)[:, None]
    wide = f.joints["UpperArmL"][0]

    def on(c, rgb):
        at = c.spread_out(part.points)
        x, y = np.abs(at[..., 0]), at[..., 1]
        neck = (y > high - 0.115 + x * 1.35) & (at[..., 2] > f.joints["Chest"][2]) | (x < 0.072) & (y > high + 0.012)
        return (c.spread_out(trunk)[..., 0] > 0.5) & (x < wide + 0.012) & ~neck

    def paint(c, rgb, inside, place):
        at, _ = place()
        x, y = np.abs(at[..., 0]), at[..., 1]
        behind = np.clip((f.joints["Chest"][2] - at[..., 2]) / 0.08, 0, 1)
        bands = (np.abs(y - high + 0.215) < 0.022) | (np.abs(y - high + 0.315) < 0.022) | (np.abs(x - 0.098 - 0.034 * behind) < 0.021) & (y > high - 0.20)
        seam = (x < 0.004) & (at[..., 2] > f.joints["Chest"][2])
        colour = np.where(bands[..., None], SILVER, np.where(seam[..., None], (0.10, 0.12, 0.05), NEON))
        return np.clip(colour * shade(c, rgb, inside, 0.6, 1.4), 0, 1)

    return on, paint


def police(shape, skin, hair, tone=LIGHT):
    """A traffic officer: sand-coloured uniform, white belt, safety vest and cap."""
    f = Figure(shape, skin, **FIST)
    top = f.top = f.wear("clothes/male_casualsuit01", rough=0.84, flaps=True)
    shoes = f.wear("clothes/shoes03", rough=0.3)
    locks = f.grow(hair)
    f.face()
    f.settle()
    hide_socks(shoes, f.joints)
    f.body.paint = complexion(f, ([hair], BLACK), skin=tone)
    locks.paint = hair_colour(BLACK)
    trousers = lambda u: (u > 0.35) & (u < 0.715)
    legs = whole(lambda c: trousers((c.box[0] + c.box[2]) / 2))
    belt = top.points[[k[0] for face in top.faces for k in face if trousers(top.uvs[k[1], 0])]][:, 1].max()
    high = lambda low, up: lambda c, rgb: (lambda y: (y > low) & (y < up))(c.spread_out(top.points)[..., 1])
    vested, paint = vest(f)
    top.paint = cloth(
        (lambda c, rgb: legs(c, rgb) & high(belt - 0.052, belt - 0.004)(c, rgb), [even(), tint((0.86, 0.86, 0.84), 0.3)]),
        (legs, [even(0.02), tint(SAND, 0.8), soil(0.04)]),
        (vested, [paint, badge(police_back(), (0, f.joints["UpperArmL"][1] - 0.105), 0.21)]),
        (always, [plainly(0.3), tint(SAND, 0.9), soil(0.04)]),
        relief=1.5,
    )
    things.tuck(locks, f.head, 0.006, lambda p: f.head.centre[1] - 0.004)
    f.add(*things.cap(f.head, things.plain(SAND, 0.05), things.plain((0.60, 0.05, 0.05), 0.03)))
    return finish(f, 1024, *crowd_budget("male_casualsuit01", hair, suit_near=3200))


def police_0():
    return police(Shape(1, 0.6, 0.55, 0.5, 0.56, 0.5), "man", "short02", TAN)


def police_1():
    return police(Shape(0, 0.53, 0.5, 0.42, 0.56, 0.55), "young_woman", "ponytail01")


CAST = {f.__name__: f for f in (driver, student, business, aunty, grandma, tourist, chef, rider_0, rider_1, rider_2, rider_3, rider_4, ped_0, ped_1, ped_2, ped_3, ped_4, ped_5, cyclist, fare, troupe_0, troupe_1, police_0, police_1)}
