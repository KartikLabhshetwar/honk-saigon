"""What the New Year flower market and a football night put on the pavement and hang over the road."""
import numpy as np

from kit import Piece, Stuff, lathe, lattice, tube
from outside import flag, strand, tied
from scan import BARE
from tree import lines
from yard import BLACK, BLUE_P, IRON, PLASTICS, RED_P, YELLOW_P, bar, clad, cyl, few, here, lite, patch, stool

GOLD, FLAME, WINE = (1.0, 1.0, 1.0), (1.0, 0.46, 0.7), (0.86, 0.09, 0.6)
MUM, DAISY, ASTER, ROSE = ((x, y, 0.5, 0.5) for y in (0.0, 0.5) for x in (0.0, 0.5))
LEAF = Stuff((0.88, 0.9, 0.8), 0.62, 1.0, 0.2)
BARK = Stuff((0.13, 0.085, 0.055), 0.95)
SOIL = Stuff((0.035, 0.022, 0.014), 1.0)
TURN = 2.39996


def cards(cell, at, face, size, stuff, rng, loose=0.3, part=(0.0, 0.0, 1.0, 1.0), up=None):
    """Cut-out pictures that look roughly the way `face` points; with `up` they grow that way from their point, otherwise the point is their middle and their turn is free."""
    n = len(at)
    face = lines(np.asarray(face, float) + rng.normal(0, loose, (n, 3)))
    rise = rng.normal(0, 1, (n, 3)) if up is None else np.asarray(up, float) + rng.normal(0, loose, (n, 3))
    rise = lines(rise - face * (rise * face).sum(1, keepdims=True))
    side = np.cross(rise, face)
    half = np.broadcast_to(size, n)[:, None] / 2
    middle = at if up is None else at + rise * half
    points = np.stack([middle + (side * x + rise * y) * half for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))], 1).reshape(-1, 3)
    corner = np.array([[0, 1], [1, 1], [1, 0], [0, 0]]) * part[2:] + part[:2]
    face_of = np.array([[0, 1, 2], [0, 2, 3]])
    return Piece(points, (np.arange(n)[:, None, None] * 4 + face_of).reshape(-1, 3), stuff, here["yard"].sheet.at(cell, np.tile(corner[face_of], (n, 1, 1))), 66, True)


def dome(n, low=-0.12):
    """Directions spread evenly over the upper part of a ball."""
    k = np.arange(n)
    y = 1 - (k + 0.5) / n * (1 - low)
    r = np.sqrt(1 - y ** 2)
    return np.column_stack([r * np.cos(k * TURN), y, r * np.sin(k * TURN)])


def pot(x, z, r, tall, glaze):
    """A glazed pot with a thick rim, full of earth."""
    body = lathe([(r * 0.62, 0), (r * 0.8, tall * 0.12), (r * 0.98, tall * 0.62), (r * 0.92, tall * 0.86), (r * 1.04, tall * 0.9), (r * 1.04, tall), (r * 0.88, tall), (r * 0.86, tall * 0.9), (0, tall * 0.9)], glaze, few(18, 0.5), axis="y", crease=50)
    return [body.made_of(glaze).moved(x, 0, z), cyl(r * 0.86, 0.01, SOIL, x, tall * 0.91, z, few(12, 0.6))]


def basket(x, z, r, tone, rng):
    """Chrysanthemums that were clipped into a dome, in a bamboo basket."""
    weave = lathe([(r * 0.44, 0), (r * 0.6, r * 0.62), (r * 0.66, r * 0.86), (r * 0.6, r * 0.86), (r * 0.5, r * 0.6)], BARE, few(12, 0.6), axis="y", crease=70)
    out = [clad(weave, "bamboo", 0.6, Stuff((0.74, 0.60, 0.40), 1.0), int(rng.integers(99)))]
    y = r * 1.12
    shade = Stuff(tuple(np.multiply(tone, (0.20, 0.12, 0.012))), 1.0)
    out.append(lathe([(r * 0.3, y - r * 0.42), (r * 0.8, y - r * 0.24), (r * 0.94, y), (r * 0.8, y + r * 0.5), (r * 0.46, y + r * 0.82), (0, y + r * 0.92)], shade, few(12, 0.7), axis="y", crease=80))
    way = dome(few(190, 0.17))
    out.append(cards("heads", way * r * [1, 0.96, 1] + [0, y, 0], way, 0.085 * (2.3 if lite() else 1), Stuff(tone, 0.8, 0.0, 0.06), rng, 0.34, MUM))
    a = np.arange(few(11, 0.5)) * TURN
    around = np.column_stack([np.cos(a), np.full(len(a), 0.0), np.sin(a)])
    out.append(cards("sprig_1", around * r * 0.7 + [0, y - r * 0.42, 0], around + [0, 0.6, 0], r * 0.95, LEAF, rng, 0.2, up=around + [0, 0.25, 0]))
    return [p.moved(x, 0, z) for p in out]


def mums(rng):
    """Four baskets of chrysanthemums in a row along the kerb."""
    return [p for x, tone in ((-0.99, GOLD), (-0.33, GOLD), (0.33, FLAME), (0.99, GOLD)) for p in basket(x, rng.uniform(-0.05, 0.05), rng.uniform(0.3, 0.345), tone, rng)]


def hung(points, rng):
    """Envelopes with lucky money that hang in a tree."""
    out = []
    for k, (x, y, z) in enumerate(points):
        front = patch("match", 0.075, 0.13, Stuff((0.95, 0.95, 0.95), 0.6), (k % 4 / 4 + 0.004, 0.57, 0.242, 0.42))
        turn = np.degrees(np.arctan2(x, z)) + rng.uniform(-25, 25)
        out += [p.turned(yaw=turn).moved(x, y - 0.13, z) for p in (front, front.turned(yaw=180), bar(0.004, 0.06, 0.004, YELLOW_P, 0, 0.15, 0))]
    return out


def kumquat(rng):
    """Two kumquat trees clipped into cones, full of fruit and hung with lucky envelopes."""
    out = []
    for x, big, glaze in ((-0.52, 1.0, Stuff((0.02, 0.05, 0.21), 0.14)), (0.52, 0.84, Stuff((0.30, 0.016, 0.014), 0.16))):
        foot, tall = 0.36, 1.32 * big
        tree = [cyl(0.03, 0.3, BARK, 0, foot - 0.05, 0, 6)]
        wide = lambda h, big=big: (0.47 * (1 - h) ** 0.8 + 0.035) * big
        tree.append(lathe([(0.02, 0.1), (0.62 * wide(0.05), 0.12), (0.62 * wide(0.4), 0.4 * tall), (0.02, 0.92 * tall)], Stuff((0.012, 0.026, 0.007), 1.0), few(9, 0.7), axis="y", crease=80).moved(0, foot, 0))
        at = lambda n, shift, foot=foot, tall=tall, wide=wide: (lambda h, a: (np.column_stack([np.cos(a) * wide(h), foot + 0.1 + h * tall, np.sin(a) * wide(h)]), np.column_stack([np.cos(a), np.full(n, 0.5), np.sin(a)])))(1 - np.sqrt(1 - (np.arange(n) + 0.5) / n * 0.985), np.arange(n) * TURN + shift)
        for k in range(4):
            spot, way = at(few(46, 0.24), k * 0.6 + 0.3)
            tree.append(cards(f"sprig_{k}", spot * [0.8, 1, 0.8] - [0, 0.09, 0], way, (0.52 if lite() else 0.3) * big, LEAF, rng, 0.35, up=way + [0, 0.7, 0]))
        spot, _ = at(few(60, 0.26), 1.0)
        r = 0.05 if lite() else 0.028
        for q in spot:
            tone = np.array([0.92, 0.27, 0.008]) * rng.uniform(0.82, 1.1)
            tree.append(lathe([(0, -r), (r * 0.8, -r * 0.55), (r, 0), (r * 0.8, r * 0.55), (0, r)], Stuff(tuple(tone), 0.34), 4 if lite() else 7, axis="y", crease=100).moved(*(q * [1.03, 1, 1.03])))
        if not lite():
            tree += hung(at(7, 2.0)[0] * [1.08, 1, 1.08], rng)
        out += [p.moved(x, 0, 0) for p in tree] + pot(x, 0, 0.27 * big, foot, glaze)
    return out


def blossoming(cell, glaze, rng):
    """An old flowering tree in a wide pot: bent trunk, open crown and hardly a leaf."""
    foot = 0.36
    out = pot(0, 0, 0.42, foot, glaze)
    stem = np.array([(0, foot - 0.04, 0), (0.07, 0.62, 0.03), (-0.05, 0.94, -0.04), (0.04, 1.3, 0.02), (0.0, 1.66, 0.0)])
    out.append(tube(stem, [0.062, 0.05, 0.04, 0.028, 0.014], BARK, few(8, 0.6), 1 if lite() else 4))
    at, up = [], []
    for k in range(10):
        q = 0.25 + 0.7 * k / 9
        start = np.array([np.interp(q * 4, range(5), stem[:, j]) for j in range(3)])
        a, long = k * TURN + rng.uniform(-0.2, 0.2), 0.86 - 0.48 * q
        way = np.array([np.cos(a), 0.55 + 0.6 * q, np.sin(a)])
        way /= np.linalg.norm(way)
        path = [start, start + way * long * 0.5 + [0, -0.03, 0], start + way * long + [0, 0.05, 0]]
        out.append(tube(path, [0.02, 0.013, 0.006], BARK, 4, 1 if lite() else 2, (False, False)))
        for t in np.linspace(0.3, 1, few(9, 0.3)):
            at.append(start + way * long * t)
            up.append(way + rng.normal(0, 0.55, 3) + [0, 0.25, 0])
    at, up = np.array(at), np.array(up)
    out.append(cards(cell, at, rng.normal(0, 1, (len(at), 3)) + [0, 0, 0.4], 0.62 if lite() else 0.36, Stuff((1.0, 1.0, 1.0), 0.8, 0.0, 0.16), rng, 0.2, up=up))
    if not lite():
        out += hung(at[rng.choice(len(at), 8, replace=False)] - [0, 0.03, 0], rng)
    return out


def cloth(cell, w, h, stuff, wave=0.05, cols=12):
    """A banner that hangs in soft folds and can be read from both sides; its picture is stored as two halves."""
    n = few(cols, 0.35)
    out = []
    for k in (0, 1):
        u, v = np.meshgrid(np.linspace(0, 1, n + 1), [0.0, 1.0])
        x = (u + k - 1) * w / 2
        points = np.stack([x, (1 - v) * h, wave * np.sin(x * 3.1) * (0.4 + 0.6 * v)], -1).reshape(-1, 3)
        tris = lattice(2, n + 1, False)[:, ::-1]
        at = np.column_stack([u.ravel(), (v.ravel() + k) / 2])[tris]
        out.append(Piece(points, tris, stuff, here["yard"].sheet.at(cell, at), 80))
    return out + [p.turned(yaw=180) for p in out]


def stall(rng):
    """A flower seller's two steps of buckets with a New Year cloth in front."""
    boards = lambda w, d, y, z, k: clad(bar(w, 0.035, d, BARE, 0, y, z), "boards", 2.3, Stuff((0.72, 0.6, 0.46), 1.0), k)
    out = [boards(2.1, 0.42, 0.44, 0.24, 1), boards(2.1, 0.42, 0.78, -0.2, 2)]
    out += [bar(0.05, h, 0.05, IRON, s * 0.98, h / 2, z) for s in (1, -1) for h, z in ((0.43, 0.42), (0.77, 0.02), (0.77, -0.38))]
    out += [p.moved(0, 0.03, 0.47) for p in cloth("new_year", 2.06, 0.41, Stuff((0.9, 0.9, 0.9), 1.0), 0.012)]
    bunches = [(MUM, GOLD), (ASTER, GOLD), (DAISY, GOLD), (ROSE, GOLD), (MUM, WINE), (ROSE, (1.0, 0.5, 0.6)), (DAISY, (1.0, 0.45, 0.5)), (MUM, GOLD), (ASTER, (1.0, 0.7, 0.8)), (MUM, FLAME)]
    for k, (part, tone) in enumerate(bunches):
        x, y, z = -0.84 + 0.42 * (k % 5), (0.46, 0.80)[k // 5], (0.24, -0.2)[k // 5]
        out.append(lathe([(0.1, 0), (0.135, 0.24), (0.125, 0.24), (0.1, 0.2)], PLASTICS[k % len(PLASTICS)], few(12, 0.5), axis="y", crease=50).moved(x, y, z))
        out.append(lathe([(0.07, 0.16), (0.12, 0.3), (0.17, 0.42), (0.08, 0.52), (0, 0.54)], Stuff((0.02, 0.045, 0.012), 1.0), few(8, 0.7), axis="y", crease=80).moved(x, y, z))
        way = dome(few(34, 0.24), 0.1)
        out.append(cards("heads", way * [0.205, 0.19, 0.205] + [x, y + 0.4, z], way + [0, 0, 0.25], 0.1 * (1.9 if lite() else 1), Stuff(tone, 0.8, 0.0, 0.1), rng, 0.3, part))
        a = np.arange(few(6, 0.5)) * TURN + k
        around = np.column_stack([np.cos(a), np.zeros(len(a)), np.sin(a)])
        out.append(cards(f"sprig_{k % 4}", around * 0.09 + [x, y + 0.2, z], around, 0.3, LEAF, rng, 0.2, up=around * 0.6 + [0, 1, 0]))
    return out


def pennants(rng):
    """A rope of red flags with the star and red and yellow pennants across the road, along z from 0 to 12."""
    drop, long, n = 1.0, 12.0, few(23, 0.5)
    red, gold = Stuff((0.62, 0.012, 0.014), 0.85, 0.0, 0.0, 0.5), Stuff((0.92, 0.55, 0.015), 0.8, 0.0, 0.0, 0.5)
    out = [strand((0, 0, 0), (0, 0, long), drop, 0.01 * (2 if lite() else 1), 5 if lite() else 12), *tied()]
    for k in range(n):
        q = (k + 0.5) / n
        y, z = -drop * 4 * q * (1 - q), q * long
        wide = 0.44 * (1.5 if lite() else 1)
        lean = rng.uniform(-14, 14)
        if k % 2:
            shape = np.array([[-wide / 2, 0, 0], [wide / 2, 0, 0], [0, -0.42, 0.03]])
            tris, stuff = np.array([[0, 2, 1]]), gold if k % 4 == 1 else red
        else:
            shape = np.array([[-wide / 2, 0, 0], [wide / 2, 0, 0], [wide / 2, -0.32, 0.03], [-wide / 2, -0.32, 0.045]])
            tris, stuff = np.array([[0, 3, 2], [0, 2, 1]]), red
        flags = [Piece(shape, tris, stuff), Piece(shape, tris[:, ::-1], stuff)]
        if not k % 2 and not lite():
            a = np.arange(10) * np.pi / 5 + np.pi / 2
            r = np.where(np.arange(10) % 2 == 0, 0.1, 0.04)
            rim = np.column_stack([r * np.cos(a), r * np.sin(a) - 0.16, np.full(10, 0.018)])
            fan = np.array([[10, j, (j + 1) % 10] for j in range(10)])
            flags += [Piece(np.vstack([rim, [0, -0.16, 0.018]]) + [0, 0, s * 0.006], fan if s > 0 else fan[:, ::-1], gold) for s in (1, -1)]
        out += [p.turned(pitch=lean, yaw=90).moved(0, y, z) for p in flags]
    return out


def strung(cell, rng):
    """A long cloth banner between two ropes over the road, along z from 0 to 12."""
    out = [p.turned(yaw=90).moved(0, -1.35, 6) for p in cloth(cell, 6.4, 0.9, Stuff((0.95, 0.95, 0.95), 1.0, 0.0, 0.0, 0.55), 0.07, 16)]
    for y in (-0.47, -1.33):
        out += [strand((0, y + 0.42 if y > -1 else y, z), (0, y, 6 + s * 3.2), 0.1, 0.01 * (2 if lite() else 1), 3) for s, z in ((-1, 0), (1, 12))]
    return out + tied(-0.05) + tied(-1.33)


def screen(rng):
    """The match on a big screen outside a café, with stools and tables for everyone."""
    w, h, low, back = 2.5, 1.41, 0.92, -0.9
    out = [patch("match", w, h, Stuff((1.0, 1.0, 1.0), 0.5, 0.0, 0.0, 0.5), (0.0, 0.002, 1.0, 0.558)).moved(0, low, back), bar(w + 0.1, h + 0.1, 0.05, BLACK, 0, low + h / 2, back - 0.03)]
    out += [bar(0.05, low + 0.1, 0.05, IRON, s * 1.05, (low + 0.1) / 2, back - 0.03) for s in (1, -1)] + [bar(0.06, 0.04, 0.6, IRON, s * 1.05, 0.02, back) for s in (1, -1)]
    out += [bar(0.34, 0.95, 0.3, BLACK, s * 1.55, 0.475, back + 0.05) for s in (1, -1)]
    if not lite():
        out += [lathe([(0.13, 0), (0.1, -0.03), (0.03, -0.045), (0, -0.03)], Stuff((0.06, 0.06, 0.065), 0.7), 14, axis="z").moved(s * 1.55, y, back + 0.215) for s in (1, -1) for y in (0.3, 0.66)]
    out += [p.turned(yaw=s * 24).moved(s * 1.3, -0.25, back) for s in (1, -1) for p in flag(rng)[:-1]]
    for row, z in enumerate((-0.05, 0.72)):
        for k in range(4):
            x = (k - 1.5) * 0.62 + 0.12 * row
            out += stool(PLASTICS[(k + row * 2) % len(PLASTICS)], x + rng.uniform(-0.05, 0.05), z + rng.uniform(-0.05, 0.05), rng.uniform(-20, 20))
    for x, z, tone in ((-0.6, 0.34, BLUE_P), (0.66, 0.36, RED_P)):
        out += [bar(0.5, 0.03, 0.4, tone, x, 0.4, z)] + [bar(0.03, 0.39, 0.03, tone, x + a * 0.2, 0.195, z + b * 0.15) for a in (1, -1) for b in (1, -1)]
        if not lite():
            beer, foam = Stuff((0.80, 0.42, 0.03), 0.12), Stuff((0.9, 0.88, 0.8), 0.9)
            out += [p for a in (-0.12, 0.02, 0.15) for p in (cyl(0.036, 0.1, beer, x + a, 0.415, z + a * 0.6, 9, 0.04), cyl(0.041, 0.022, foam, x + a, 0.515, z + a * 0.6, 9))]
    return out, [(0.0, low + 0.7, back + 0.5, 0.9), (0.0, 0.9, 0.3, 0.35)]


CELADON, EARTH = Stuff((0.10, 0.17, 0.12), 0.16), Stuff((0.16, 0.055, 0.025), 0.4)
MARKET = {"mums": mums, "kumquat": kumquat, "apricot": lambda rng: blossoming("apricot", EARTH, rng), "peach": lambda rng: blossoming("peach", CELADON, rng), "stall": stall,
          "newyear": lambda rng: strung("new_year", rng), "pennants": pennants, "champions": lambda rng: strung("champions", rng), "screen": screen}
