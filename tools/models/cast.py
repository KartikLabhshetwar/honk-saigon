"""Everyone in the game: how they are built, what they wear and how their clothes are coloured."""
from collections import Counter

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage

import things
from art import centred, fitted
from atlas import charts, spread
from figure import Figure, file
from heads import skin, triangles
from human import BONES, Shape, normals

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



FAIR, LIGHT, TAN, WEATHERED = (0.77, 0.61, 0.51), (0.72, 0.55, 0.45), (0.66, 0.49, 0.385), (0.57, 0.415, 0.32)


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


def ends_of(garment):
    """The points along a garment's open edges."""
    edges = Counter(frozenset((a[0], b[0])) for f in garment.faces for a, b in zip(f, [*f[1:], f[0]]))
    return np.unique([list(e) for e, n in edges.items() if n == 1])


def under(inner, outer, faces):
    """Draws in what clothes cover, so that no bent arm or leg shows through them; where a sleeve ends the arm has its full width again. The neck stays, because the inside of the mouth lies right behind it."""
    ends = ends_of(outer)
    near = things.cKDTree(outer.points).query(inner.points)[1]
    deep = things.cKDTree(outer.points[ends]).query(inner.points)[0]
    out, gap = normals(inner.points, faces), outer.points[near] - inner.points
    over = (gap * out).sum(1)
    aside = np.linalg.norm(gap - out * over[:, None], axis=1)
    covered = (over > -0.006) & (over < 0.05) & (aside < 0.02) & ~np.isin(near, ends)
    neck = np.clip(inner.weights[:, BONES.index("Head")] * 5, 0, 1)
    inner.points -= out * (np.clip(deep / 0.04, 0, 1) * (1 - neck) * covered * 0.007)[:, None]


def dotted(part):
    """Points all over a garment or skin."""
    return skin(part.points, triangles(part.faces), np.zeros((len(part.points), 1)), 0.004)


def beneath(points, faces, outer):
    """Which points of a skin lie well inside a garment, not counting the inner side of its collar."""
    out = normals(points, faces)
    _, at, facing, _ = dotted(outer).near(points)
    gap = at - points
    over = (gap * out).sum(1)
    aside = np.linalg.norm(gap - out * over[:, None], axis=1)
    inside = (aside < 0.012) & (over > -0.02) & (over < 0.03) & ((facing * out).sum(1) > 0)
    return inside & (things.cKDTree(outer.points[ends_of(outer)]).query(points)[0] > np.where(over > 0, 0.018, 0.04))


def finish(figure, side, near, far):
    figure.parts = [part for part in figure.parts if part.faces]
    suit, real = next(p for p in figure.parts if "suit" in p.name), figure.real
    under(figure.body, suit, figure.body.faces)
    whole = real.face.faces + real.rest.faces
    under(real.face, suit, whole)
    lost = beneath(real.face.points, whole, suit) & (real.rim < 0.035) & (dotted(figure.body).near(real.face.points)[0] < 0.012)
    real.rest.faces = [f for f in real.rest.faces if not all(lost[c[0]] for c in f)]
    figure.side, figure.relief = side, 1 if side == 1024 else 2
    figure.budget = budget(near, far)
    for part in figure.parts:
        part.facing = normals(part.points, part.faces)
    return figure


DETAILS = ("strap", "helmet_lining", "helmet_edge", "mask_loop", "thong", "leaf_hat_in", "leaf_hat_rim", "pack_zip", "pack_pull", "pack_piping", "pack_grip", "pack_patch")


GREY = (0.40, 0.39, 0.38)
WHITE = (0.86, 0.85, 0.82)
DENIM = (0.145, 0.19, 0.265)


SHOES = ("shoes01", "shoes03", "shoes04", "shoes05", "toigo_ballet_flats")


def shares(suit, near, far, skin, shoes):
    """How many triangles skin and clothes keep from near and from far; a photographed head keeps all of its own."""
    return {"skin": skin, suit: near, **dict.fromkeys(SHOES, shoes)}, {"skin": 90, "head": 210, "locks": 60, suit: far, **dict.fromkeys(SHOES, 60)}


crowd = lambda suit, near=2800: shares(suit, near, 420, 1500, 420)
hero = lambda suit: shares(suit, 7200, 460, 4200, 900)


def under_hat(figure, *hair, line, grow=0.012):
    """Presses everything on the head above a line flat, so that it fits under what is worn there; locks that would not show are left out."""
    high = figure.head.centre[1] + line
    for part in (figure.real.face, *hair):
        things.tuck(part, figure.head, grow, high)
    for part in hair:
        part.faces = [f for f in part.faces if part.points[[c[0] for c in f], 1].min() < high + 0.02]


def driver():
    f = Figure(Shape(1, 0.53, 0.56, 0.44, 0.56, 0.65, asian=0.7), "young_man", curl=1.05, thumb=0.75, moody=True)
    suit = f.wear("clothes/male_casualsuit05", rough=0.82, flaps=True, density=1.15)
    shoes = f.wear("clothes/shoes05", rough=0.7)
    f.settle()
    locks = f.meet("Male_Adult_10", LIGHT)
    high = f.joints["UpperArmL"][1]
    jacket = (0.125, 0.335, 0.265)
    suit.paint = cloth(
        (blue, [tint(DENIM, 1.0, 0.25)]),
        (red, [tint((0.80, 0.77, 0.70), 0.7)]),
        (always, [tint(jacket, 0.9), badge(sun_print(), (0, high - 0.13), 0.27), soil()]),
        folds=0.7, pressed=blue,
    )
    shoes.paint = cloth((always, [tint((0.62, 0.61, 0.59), 0.9, 0.4)]))
    under_hat(f, locks, line=-0.02)
    f.add(*things.helmet(f.head, helmet_paint((0.93, 0.66, 0.10), (0.96, 0.94, 0.88), (0.12, 0.12, 0.13), soft=0.02)))
    f.add(things.strap(f.bare, f.head, things.plain((0.06, 0.06, 0.06))))
    return finish(f, 2048, *hero("male_casualsuit05"))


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


def worn(figure, frames, ahead=0.0):
    """Sets glasses on the nose, clear of the brows and cheeks, with their arms at the temples and hooked behind the ears."""
    face, eyes = figure.real.points[figure.real.shown], figure.real.sight
    front = frames.points[:, 2] > frames.points[:, 2].max() - 0.03
    far, near = things.cKDTree(face[:, :2]).query(frames.points[front][:, :2], 4)
    clear = (face[near, 2].max(1) + 0.0015 - frames.points[front][:, 2]).max()
    back = np.clip((frames.points[:, 2].max() - 0.012 - frames.points[:, 2]) / 0.07, 0, 1)
    side = face[(np.abs(face[:, 1] - eyes[1] - 0.004) < 0.012) & (face[:, 2] < eyes[2] - 0.045) & (face[:, 2] > eyes[2] - 0.075)]
    wide = (np.percentile(np.abs(side[:, 0]), 80) + 0.003) / np.abs(frames.points[~front][:, 0]).max()
    hook = np.clip((eyes[2] - 0.076 - frames.points[:, 2]) / 0.02, 0, 1)
    frames.points = frames.points * np.column_stack([(1 + (wide - 1) * back) * (1 - 0.13 * hook), np.ones(len(back)), np.ones(len(back))]) + [0, 0, np.clip(clear, -0.004, 0.012) + ahead]


def leaf_hat(figure, locks, seed, ribbon, width=0.008):
    """The conical hat with its ribbon under the chin."""
    things.tuck(figure.real.face, figure.head, 0.016, figure.head.centre[1] + 0.02)
    figure.add(*things.cone_hat(figure.head, figure.bare, np.random.default_rng(seed), locks))
    figure.add(things.strap(figure.bare, figure.head, things.plain(ribbon), width=width))


def student():
    f = Figure(Shape(1, 0.5, 0.42, 0.36, 0.6, 0.55), "young_man", moody=True)
    suit = f.wear("clothes/male_casualsuit06", rough=0.88, flaps=True)
    shoes = f.wear("clothes/shoes05", rough=0.7)
    frames = f.wear("more/clothes/spamrakuen_tbm_glasses_frames_01", image=file("more/clothes/spamrakuen_tbm_glasses_frames_01/TBM_Glasses_Frames_01.png"), rough=0.3, density=0.5)
    f.settle()
    f.meet("Business_Male_02", FAIR)
    worn(f, frames)
    tuck_in(suit, f.waist)
    frames.paint = only((0.05, 0.045, 0.045))
    chest = (0, f.joints["UpperArmL"][1] - 0.13)
    suit.paint = cloth((bottoms(suit, f.waist), [tint((0.11, 0.13, 0.21), 1.0, 0.1)]), (always, [tint((0.80, 0.80, 0.77), 0), badge(bridge_print(), chest, 0.2, front=True), soil(0.03)]), folds=0.4)
    shoes.paint = cloth((always, [tint((0.76, 0.75, 0.71), 0.9, 0.35)]))
    shoulder(f, suit, (0.20, 0.235, 0.30), (0.17, 0.175, 0.19))
    return finish(f, 1024, *hero("male_casualsuit06"))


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
    f = Figure(Shape(1, 0.68, 0.46, 0.62, 0.55, 0.45), "man", curl=0.8, thumb=0.6, moody=True)
    suit = f.wear("clothes/male_elegantsuit01", rough=0.78, flaps=True)
    f.wear("clothes/shoes03", rough=0.32)
    frames = f.wear("more/clothes/spamrakuen_tbm_glasses_frames_01", image=file("more/clothes/spamrakuen_tbm_glasses_frames_01/TBM_Glasses_Frames_01.png"), rough=0.25, metal=0.6, density=0.5)
    f.settle()
    f.meet("Business_Male_02", LIGHT, mix=("Male_Adult_14", 0.75), hair=(0.17, 0.16, 0.155))
    worn(f, frames)
    frames.paint = only((0.32, 0.28, 0.2))
    suit.paint = cloth((darker(0.3), [tint((0.115, 0.13, 0.17), 0.9), lines((1.18, 1.18, 1.16), 0.016, 0.1), soil(0.04)]), (always, [tint((0.82, 0.84, 0.87), 0.6, 0.5)]), folds=0.3)
    f.prop = things.briefcase()
    return finish(f, 1024, *hero("male_elegantsuit01"))


def aunty():
    f = Figure(Shape(0, 0.68, 0.45, 0.66, 0.5, 0.4), "woman", curl=0.8, thumb=0.6, moody=True)
    suit = f.wear("clothes/female_casualsuit01", rough=0.86, flaps=True)
    f.settle()
    locks = f.meet("Business_Female_03", TAN)
    tile = flowers((0.62, 0.16, 0.14), [(0.93, 0.80, 0.62), (0.95, 0.62, 0.34), (0.90, 0.88, 0.82)], (0.20, 0.34, 0.20))
    suit.paint = cloth((always, [plainly(0.3), printed(tile), soil(0.04)]), folds=0.45)
    leaf_hat(f, locks, 5, (0.62, 0.22, 0.28), 0.009)
    soles, thick = things.sandals(f.bare, (0.24, 0.12, 0.09), (0.16, 0.08, 0.07))
    f.add(*soles)
    f.raise_by(thick)
    f.prop = things.basket()
    return finish(f, 1024, *hero("female_casualsuit01"))


def grandma():
    f = Figure(Shape(0, 0.9, 0.38, 0.5, 0.45, 0.35), "old_woman", curl=0.8, thumb=0.6, moody=True)
    suit = f.wear("clothes/male_casualsuit03", rough=0.82, flaps=True)
    frames = f.wear("more/clothes/toigo_round_glasses_leopard", "toigo_round_glasses_leopard", image=file("more/clothes/toigo_round_glasses_leopard/Glasses-leopard.png"), rough=0.25, metal=0.7, density=0.4)
    f.settle()
    locks = f.meet("Female_Adult_11", FAIR, old=0.9, hair=(0.62, 0.61, 0.60))
    locks.faces = []
    no_glass(frames)
    worn(f, frames, 0.0015)
    frames.paint = only((0.42, 0.33, 0.2))
    tile = flowers((0.47, 0.35, 0.58), [(0.72, 0.62, 0.80), (0.80, 0.74, 0.84)], (0.33, 0.26, 0.44), seed=9, count=60)
    suit.paint = cloth((bottoms(suit, f.waist), [tint((0.10, 0.10, 0.12), 0.7), soil(0.04)]), (always, [even(), printed(tile, 0.12), soil(0.03)]))
    f.add(things.bun(f.real.egg(), things.leather((0.62, 0.61, 0.60), 4)))
    soles, thick = things.sandals(f.bare, (0.15, 0.13, 0.14), (0.35, 0.12, 0.2))
    f.add(*soles)
    f.raise_by(thick)
    f.prop = things.oranges()
    return finish(f, 1024, *hero("male_casualsuit03"))


def tourist():
    f = Figure(Shape(0, 0.52, 0.5, 0.5, 0.58, 0.6, asian=0.25, african=0.1), "young_woman", moody=True)
    suit = f.wear("clothes/female_casualsuit02", rough=0.88, flaps=True)
    shoes = f.wear("clothes/shoes05", rough=0.75)
    f.settle()
    locks = f.meet("Business_Female_01", (0.60, 0.43, 0.32))
    tuck_in(suit, f.waist)
    suit.paint = cloth((bottoms(suit, f.waist), [tint((0.30, 0.38, 0.50), 1.0, 0.2)]), (always, [plainly(0.22), tint((0.86, 0.60, 0.12), 0.4), soil(0.03)]), folds=1.1)
    shoes.paint = cloth((always, [tint((0.70, 0.68, 0.65), 0.9, 0.2)]))
    under_hat(f, locks, line=-0.01)
    f.add(*things.helmet(f.head, helmet_paint((0.70, 0.10, 0.10), (0.94, 0.92, 0.88), (0.10, 0.09, 0.09), soft=0.03), visor=False))
    f.add(things.strap(f.bare, f.head, things.plain((0.07, 0.07, 0.07))))
    shoulder(f, suit, (0.285, 0.335, 0.245), (0.18, 0.185, 0.165), bottle=True)
    return finish(f, 1024, *hero("female_casualsuit02"))


def chef():
    f = Figure(Shape(1, 0.66, 0.5, 0.74, 0.52, 0.4), "man", curl=0.8, thumb=0.6, moody=True)
    suit = f.wear("clothes/male_casualsuit03", rough=0.86, flaps=True)
    f.wear("clothes/shoes04", rough=0.45)
    f.settle()
    locks = f.meet("Male_Adult_09", TAN)
    locks.faces = []
    suit.paint = cloth((bottoms(suit, f.waist), [tint((0.13, 0.14, 0.17), 0.8), soil(0.04)]), (always, [even(), tint((0.80, 0.79, 0.76), 0.6), soil(0.05)]))
    under_hat(f, line=0.0, grow=0.008)
    linen = things.plain((0.84, 0.83, 0.80), 0.03)
    f.add(things.toque(f.head, linen))
    f.add(*things.scarf(f.joints["Head"], suit, f.neck, things.plain((0.60, 0.10, 0.09))))
    hips = f.joints["Hips"][1]
    under(suit, f.add(things.wrap([suit], hips + 0.1, hips - 0.42, 1.5, things.plain((0.78, 0.77, 0.74), 0.03), rough=0.9, flare=0.03, density=0.8)), suit.faces)
    f.prop = things.pot()
    return finish(f, 1024, *hero("male_casualsuit03"))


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


def rider(shape, face, tone, suit, rules, shell, veil=None, shoes=None, sandal=None, visor=True, dyed=0.0, **looks):
    """Someone on a scooter: helmet on, and often a cloth mask."""
    f = Figure(shape, "young_man" if shape.gender > 0.5 else "young_woman", curl=1.05, thumb=0.75)
    top = f.top = f.wear("clothes/" + suit, rough=0.86, flaps=True)
    if shoes:
        shod = f.wear("clothes/" + shoes[0], rough=0.6)
        shod.paint = cloth((always, [tint(shoes[1], 0.9, 0.2)]))
    f.settle()
    locks = f.meet(face, tone, **looks)
    tuck_in(top, f.waist)
    if shoes and suit != "female_casualsuit02":
        hide_socks(shod, f.joints)
    top.paint = cloth(*rules(f), folds=0.45 if suit.startswith("female") else 0.12)
    top.dye = dyed
    under_hat(f, locks, line=-0.015)
    f.add(*things.helmet(f.head, shell, visor=visor))
    f.add(things.strap(f.bare, f.head, things.plain((0.07, 0.07, 0.07))))
    if veil is not None:
        f.add(*things.mask(f.bare, f.head, veil))
    if sandal:
        soles, thick = things.sandals(f.bare, *sandal)
        f.add(*soles)
        f.raise_by(thick)
    return finish(f, 1024, *crowd(suit))


def dye_top(f, trousers, *more):
    """White tops take each person's own colour in the game; what they wear below stays as it is. Of the men's shirt nothing but its folds is kept, because there is a print on it."""
    return [(bottoms(f.top, f.waist), trousers), (always, [plainly(0.35), tint((0.88, 0.88, 0.87), 0 if f.top.name == "male_casualsuit06" else 0.3), *more])]


def rider_0():
    return rider(Shape(1, 0.53, 0.5, 0.45, 0.55), "Business_Male_02", LIGHT, "male_casualsuit06", lambda f: dye_top(f, [tint(DENIM, 1, 0.2)]),
                 helmet_paint((0.12, 0.24, 0.42), (0.86, 0.86, 0.84), (0.1, 0.1, 0.1)), veil=things.plain((0.32, 0.36, 0.40), 0.06), shoes=("shoes05", (0.3, 0.3, 0.32)), dyed=1.0, mix=("Male_Adult_10", 0.5))


def rider_1():
    tile = flowers((0.80, 0.66, 0.66), [(0.72, 0.36, 0.42), (0.90, 0.84, 0.80)], (0.42, 0.50, 0.40), seed=11)
    rules = lambda f: [(blue, [tint((0.16, 0.19, 0.25), 1, 0.2)]), (red, [tint((0.7, 0.68, 0.64), 0.4)]), (always, [printed(tile, 0.14)])]
    return rider(Shape(0, 0.55, 0.45, 0.45, 0.5), "Female_Adult_03", LIGHT, "male_casualsuit05", rules,
                 helmet_paint((0.80, 0.50, 0.55), (0.92, 0.88, 0.86), (0.5, 0.26, 0.3)), veil=flowers((0.86, 0.84, 0.80), [(0.56, 0.66, 0.74), (0.80, 0.56, 0.6)], (0.5, 0.6, 0.5), seed=2, side=160, count=26), sandal=((0.5, 0.42, 0.36), (0.2, 0.16, 0.15)))


def rider_2():
    rules = lambda f: [(bottoms(f.top, f.waist), [tint((0.15, 0.14, 0.13), 0.7)]), (always, [even(), tint((0.86, 0.86, 0.84), 0.7), lines((0.86, 0.88, 0.9), 0.011, 0.22), soil(0.04)])]
    return rider(Shape(1, 0.7, 0.46, 0.6, 0.5), "Business_Male_07", TAN, "male_casualsuit03", rules,
                 helmet_paint((0.07, 0.07, 0.075), (0.07, 0.07, 0.075), (0.4, 0.4, 0.4)), sandal=((0.13, 0.1, 0.08), (0.1, 0.08, 0.07)), dyed=1.0, hair=(0.25, 0.235, 0.225), mix=("Male_Adult_09", 0.35))


def rider_3():
    return rider(Shape(0, 0.57, 0.45, 0.5, 0.52), "Sports_Female_02", LIGHT, "female_casualsuit01", lambda f: dye_top(f, [tint((0.11, 0.12, 0.15), 0.8)]),
                 helmet_paint((0.84, 0.83, 0.80), (0.72, 0.45, 0.30), (0.3, 0.25, 0.22)), veil=things.plain((0.70, 0.78, 0.82), 0.04), shoes=("shoes05", (0.78, 0.76, 0.74)), dyed=1.0)


def rider_4():
    rules = lambda f: [(blue, [tint((0.12, 0.12, 0.14), 0.8)]), (red, [tint((0.3, 0.3, 0.32), 0.4)]), (always, [tint((0.62, 0.30, 0.07), 0.9), soil()])]
    return rider(Shape(1, 0.56, 0.55, 0.52, 0.56), "Male_Adult_09", TAN, "male_casualsuit05", rules,
                 helmet_paint((0.72, 0.36, 0.08), (0.9, 0.88, 0.84), (0.1, 0.1, 0.1)), shoes=("shoes05", (0.2, 0.2, 0.2)), mix=("Male_Adult_17", 0.4))


def walker(shape, face, tone, suit, rules, shoes=None, sandal=None, dyed=0.0, hat=None, curl=0.35, thumb=0.3, **looks):
    """Someone on the pavement."""
    f = Figure(shape, "young_man" if shape.gender > 0.5 else "young_woman", curl=curl, thumb=thumb)
    top = f.top = f.wear("clothes/" + suit, rough=0.86, flaps=True)
    if shoes:
        shod = f.wear(("more/clothes/" if shoes[0].startswith("toigo") else "clothes/") + shoes[0], **shoes[2])
        shod.paint = cloth((always, [tint(shoes[1], 0.9, 0.2)]))
    f.settle()
    locks = f.meet(face, tone, **looks)
    tuck_in(top, f.waist)
    if shoes and suit != "female_casualsuit02":
        hide_socks(shod, f.joints)
    if suit == "female_elegantsuit01":
        smooth_skirt(f, top)
    top.paint = cloth(*rules(f), folds=0.45 if suit.startswith("female") else 0.12)
    top.dye = dyed
    if hat:
        leaf_hat(f, locks, hat, (0.5, 0.36, 0.3))
    if sandal:
        soles, thick = things.sandals(f.bare, *sandal)
        f.add(*soles)
        f.raise_by(thick)
    return f, top


TRAINERS = {"rough": 0.7}
FLATS = {"rough": 0.5, "image": file("more/clothes/toigo_ballet_flats/BalletFlats.png")}


def ped_0():
    f, _ = walker(Shape(0, 0.52, 0.45, 0.42, 0.56, 0.6), "Sports_Female_02", LIGHT, "female_casualsuit01", lambda f: dye_top(f, [tint((0.24, 0.32, 0.42), 1, 0.2)]), ("shoes05", (0.74, 0.73, 0.7), TRAINERS), dyed=1.0)
    return finish(f, 1024, *crowd("female_casualsuit01"))


def ped_1():
    tile = flowers((0.20, 0.30, 0.42), [(0.80, 0.78, 0.70), (0.64, 0.74, 0.80)], (0.28, 0.42, 0.40), seed=15)
    f, _ = walker(Shape(0, 0.72, 0.45, 0.62, 0.46), "Female_Adult_11", TAN, "female_casualsuit01", lambda f: [(always, [plainly(0.3), printed(tile, 0.15), soil(0.04)])], sandal=((0.3, 0.26, 0.24), (0.2, 0.2, 0.25)), hat=8, mix=("Business_Female_03", 0.45), old=0.45)
    return finish(f, 1024, *crowd("female_casualsuit01"))


def ped_2():
    f, _ = walker(Shape(1, 0.52, 0.5, 0.42, 0.6, 0.6), "Business_Male_02", LIGHT, "male_casualsuit06", lambda f: dye_top(f, [tint((0.20, 0.22, 0.25), 1, 0.1)]), ("shoes05", (0.5, 0.5, 0.5), TRAINERS), dyed=1.0, mix=("Male_Adult_09", 0.55))
    return finish(f, 1024, *crowd("male_casualsuit06"))


def ped_3():
    rules = lambda f: [(bottoms(f.top, f.waist), [tint((0.27, 0.24, 0.20), 0.7), soil()]), (always, [even(), tint((0.86, 0.86, 0.85), 0.7), soil(0.05)])]
    f, _ = walker(Shape(1, 0.88, 0.42, 0.5, 0.48), "Business_Male_02", TAN, "male_casualsuit03", rules, sandal=((0.2, 0.15, 0.12), (0.12, 0.1, 0.09)), dyed=1.0, hair=(0.36, 0.35, 0.34), mix=("Business_Male_07", 0.8))
    return finish(f, 1024, *crowd("male_casualsuit03"))


def ped_4():
    rules = lambda f: [(bottoms(f.top, f.waist), [tint((0.10, 0.105, 0.13), 0.8)]), (always, [even(), tint((0.88, 0.88, 0.87), 0.6)])]
    f, _ = walker(Shape(0, 0.58, 0.45, 0.46, 0.54, 0.6), "Female_Adult_03", FAIR, "female_elegantsuit01", rules, ("toigo_ballet_flats", (0.10, 0.09, 0.09), FLATS), dyed=1.0)
    return finish(f, 1024, *crowd("female_elegantsuit01"))


def ped_5():
    f, _ = walker(Shape(0, 0.5, 0.5, 0.4, 0.55, 0.6, asian=0), "Female_Adult_01", (0.80, 0.62, 0.53), "female_casualsuit02", lambda f: dye_top(f, [tint((0.42, 0.50, 0.60), 1, 0.2)]), ("shoes05", (0.76, 0.74, 0.72), TRAINERS), dyed=1.0, sight="Female_Adult_01")
    return finish(f, 1024, *crowd("female_casualsuit02"))


def cyclist():
    rules = lambda f: [(bottoms(f.top, f.waist), [tint((0.20, 0.21, 0.20), 0.7), soil()]), (always, [even(), tint((0.40, 0.46, 0.50), 0.7), soil(0.1)])]
    f, _ = walker(Shape(1, 0.86, 0.55, 0.36, 0.5), "Business_Male_07", WEATHERED, "male_casualsuit03", rules, sandal=((0.2, 0.15, 0.12), (0.12, 0.1, 0.09)), hat=3, hair=(0.4, 0.39, 0.38), mix=("Male_Adult_10", 0.3))
    return finish(f, 1024, *crowd("male_casualsuit03"))


def fare():
    rules = lambda f: [(bottoms(f.top, f.waist), [tint((0.34, 0.30, 0.27), 0.8)]), (always, [even(), tint((0.88, 0.88, 0.87), 0.6)])]
    f, _ = walker(Shape(0, 0.62, 0.45, 0.5, 0.55, 0.5), "Female_Adult_11", LIGHT, "female_elegantsuit01", rules, ("toigo_ballet_flats", (0.35, 0.22, 0.15), FLATS), dyed=1.0, mix=("Female_Adult_03", 0.35))
    return finish(f, 1024, *crowd("female_elegantsuit01"))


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


def troupe(shape, face, tone, band, **looks):
    """A lion dancer: the troupe's red shirt, a sash, and satin trousers that take each person's own colour."""
    high = lambda f: f.joints["UpperArmL"][1]
    rules = lambda f: [(bottoms(f.top, f.waist), [even(0.03), tint((0.90, 0.90, 0.88), 0.35)]), (always, [tint((0.52, 0.036, 0.04), 0), badge(troupe_print(), (0, high(f) - 0.15), 0.27), badge(troupe_print(), (0, high(f) - 0.14), 0.21, front=True), soil(0.04)])]
    f, top = walker(shape, face, tone, "male_casualsuit06", rules, ("shoes05", (0.72, 0.70, 0.67), TRAINERS), **FIST, **looks)
    legs = below(top, f.waist)
    top.dye, top.rough = legs * 1.0, np.where(legs, 0.42, 0.86)
    f.add(*things.headband(f.real.egg(), things.plain(band), grow=0.004))
    f.add(things.wrap([top], f.waist - 0.075, f.waist - 0.135, np.pi, things.plain((0.80, 0.52, 0.10), 0.06), rows=4, cols=33, gap=0.010, name="sash", rough=0.6, density=0.7))
    return finish(f, 1024, *crowd("male_casualsuit06"))


def troupe_0():
    return troupe(Shape(1, 0.5, 0.62, 0.42, 0.55, 0.62), "Business_Male_02", TAN, (0.80, 0.52, 0.10), mix=("Male_Adult_10", 0.7))


def troupe_1():
    return troupe(Shape(0, 0.5, 0.55, 0.42, 0.55, 0.6), "Female_Adult_11", LIGHT, (0.80, 0.52, 0.10), mix=("Sports_Female_02", 0.5))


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


def police(shape, face, tone, **looks):
    """A traffic officer: sand-coloured uniform, white belt, safety vest and cap."""
    f = Figure(shape, "young_man" if shape.gender > 0.5 else "young_woman", **FIST)
    top = f.top = f.wear("clothes/male_casualsuit01", rough=0.84, flaps=True)
    shoes = f.wear("clothes/shoes03", rough=0.3)
    f.settle()
    locks = f.meet(face, tone, **looks)
    hide_socks(shoes, f.joints)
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
    under_hat(f, locks, line=0.0, grow=0.007)
    f.add(*things.cap(f.head, things.plain(SAND, 0.05), things.plain((0.60, 0.05, 0.05), 0.03)))
    return finish(f, 1024, *crowd("male_casualsuit01", 3200))


def police_0():
    return police(Shape(1, 0.6, 0.55, 0.5, 0.56, 0.5), "Male_Adult_09", TAN, mix=("Business_Male_02", 0.5))


def police_1():
    return police(Shape(0, 0.53, 0.5, 0.42, 0.56, 0.55), "Sports_Female_02", LIGHT, mix=("Female_Adult_11", 0.5))


CAST = {f.__name__: f for f in (driver, student, business, aunty, grandma, tourist, chef, rider_0, rider_1, rider_2, rider_3, rider_4, ped_0, ped_1, ped_2, ped_3, ped_4, ped_5, cyclist, fare, troupe_0, troupe_1, police_0, police_1)}
