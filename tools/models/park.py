"""What stands in parks, on squares and in alleys. Benches and beds face +z, and what hangs over an alley runs across it along x."""
import numpy as np

from fronts import washing
from kit import Piece, Stuff, lathe, loft, tube
from market import DAISY, FLAME, GOLD, LEAF, MUM, SOIL, WINE, cards
from outside import strand
from scan import BARE
from yard import BLACK, STONE, bar, clad, cyl, few, lite, put

SLAT = Stuff((0.92, 0.62, 0.38), 0.85)
CASTING = Stuff((0.018, 0.028, 0.022), 0.42, 0.35)
PANE = Stuff((1.0, 0.86, 0.62), 0.25, 0.0, 0.0, 0.85)
POOL = Stuff((0.012, 0.022, 0.02), 0.045)
ENAMEL = Stuff((0.02, 0.09, 0.06), 0.25)
THICKET = Stuff((0.012, 0.024, 0.007), 1.0)
BLADES = [Stuff(c, 0.7, 0.0, 0.1) for c in ((0.12, 0.21, 0.035), (0.16, 0.25, 0.05), (0.095, 0.18, 0.03), (0.23, 0.27, 0.08))]
ALLEY = 5.2


def bench(rng):
    """A bench with cast ends and wooden slats."""
    wide, out = 1.7, []
    for x in (-0.7, 0.7):
        side = lambda path, r, x=x: tube([(x, y, z) for z, y in path], r, CASTING, 7, 1 if lite() else 4)
        out += [side([(0.28, 0.0), (0.23, 0.2), (0.24, 0.39), (0.08, 0.42), (-0.14, 0.385), (-0.22, 0.6), (-0.33, 0.9)], 0.021), side([(-0.14, 0.385), (-0.24, 0.2), (-0.36, 0.0)], 0.021)]
        out += [side([(0.24, 0.39), (0.28, 0.55), (0.14, 0.655), (-0.1, 0.645), (-0.235, 0.63)], 0.017)] + [bar(0.07, 0.025, 0.1, CASTING, x, 0.012, z) for z in (0.28, -0.36)]
    slat = lambda k: clad(bar(wide, 0.03, 0.068, BARE), "boards", 1.8, SLAT, k)
    out += [slat(k).turned(pitch=-7).moved(0, 0.455 - 0.011 * k, 0.215 - 0.078 * k) for k in range(5)]
    return out + [slat(5 + k).turned(pitch=70).moved(0, 0.545 + 0.095 * k, -0.17 - 0.04 * k) for k in range(4)]


def lamp(rng):
    """A cast iron post with a glass lantern on top."""
    out = [lathe([(0.17, 0), (0.17, 0.07), (0.135, 0.11), (0.125, 0.36), (0.095, 0.44), (0.1, 0.5), (0.07, 0.58), (0.055, 0.8), (0.043, 2.5), (0.066, 2.54), (0.066, 2.6), (0.04, 2.66), (0.034, 2.92), (0.07, 2.98), (0.0, 2.99)], CASTING, few(16, 0.5), axis="y", crease=38)]
    out.append(bar(0.56, 0.026, 0.026, CASTING, 0, 2.7, 0))
    square = lambda r, y: [(sx * r, y, sz * r) for sx, sz in ((1, 1), (-1, 1), (-1, -1), (1, -1))]
    low, high = 0.115, 0.2
    out.append(loft([square(low, 3.02), square(high, 3.42)], PANE, crease=20))
    out += [bar(0.27, 0.03, 0.27, CASTING, 0, 3.005, 0), bar(0.46, 0.03, 0.46, CASTING, 0, 3.43, 0)]
    out += [tube([(sx * low, 3.02, sz * low), (sx * high, 3.42, sz * high)], 0.011, CASTING, 4, 1) for sx in (1, -1) for sz in (1, -1)]
    out.append(loft([square(0.23, 3.445), square(0.13, 3.55), square(0.075, 3.6), square(0.07, 3.66)], CASTING, crease=25))
    return out + [lathe([(0.0, 3.65), (0.07, 3.66), (0.045, 3.7), (0.02, 3.73), (0.035, 3.76), (0.0, 3.81)], CASTING, few(9, 0.6), axis="y", crease=50)]


def fountain(rng):
    """A round stone basin with two bowls and a jet, still without water."""
    stone = lambda profile, sides, seed: clad(lathe(profile, BARE, few(sides, 0.4), axis="y", crease=36), "concrete", 5.6, Stuff((0.98, 0.93, 0.82), 0.9), seed)
    out = [stone([(2.78, 0), (2.78, 0.08), (2.64, 0.12), (2.64, 0.4), (2.76, 0.45), (2.76, 0.54), (2.42, 0.54), (2.42, 0.3)], 56, 1)]
    out.append(stone([(0.62, 0.2), (0.62, 0.46), (0.44, 0.52), (0.24, 0.72), (0.2, 1.08), (0.32, 1.24), (0.7, 1.33), (1.16, 1.47), (1.2, 1.53), (1.12, 1.54), (0.7, 1.43)], 36, 2))
    out.append(stone([(0.17, 1.44), (0.13, 1.6), (0.11, 1.92), (0.2, 2.02), (0.56, 2.13), (0.58, 2.17), (0.52, 2.18), (0.2, 2.12)], 24, 3))
    return out + [cyl(0.03, 0.1, CASTING, 0, 2.2, 0, 8)]


def skirt(line, sides):
    """A round sheet of water, open above and below."""
    a = np.arange(sides) / sides * 2 * np.pi
    return loft([np.column_stack([r * np.sin(a), np.full(sides, y), r * np.cos(a)]) for r, y in line], POOL, (False, False), 180)


def falls(rng):
    """The water of a fountain: what stands in its bowls, and what jumps up and runs over their edges."""
    k = np.linspace(0, 1, 4 if lite() else 9)
    arc = lambda r0, y0, r1, y1, hop: list(zip(r0 + (r1 - r0) * k ** 0.6, y0 + 4 * hop * k * (1 - k) + (y1 - y0) * k ** 1.7))
    out = [skirt([(r, y), (0.02, y)], few(sides, 0.4)) for r, y, sides in ((2.44, 0.41, 56), (1.12, 1.5, 36), (0.52, 2.15, 24))]
    return out + [skirt(arc(*line), few(sides, 0.5)) for line, sides in (((1.21, 1.545, 1.5, 0.41, 0.03), 40), ((0.585, 2.185, 0.8, 1.5, 0.02), 28), ((0.015, 2.24, 0.42, 2.15, 0.62), 20))]


def hedge(rng):
    """Two metres of clipped hedge."""
    long, high, deep = 2.0, 0.52, 0.42
    out = [bar(long - 0.06, high - 0.07, deep - 0.08, THICKET, 0, (high - 0.07) / 2, 0)]
    n = few(150, 0.2)
    spot = rng.uniform(-1, 1, (n, 3)) * [long / 2, high / 2, deep / 2]
    side = np.arange(n) % 9
    way = np.zeros((n, 3))
    for k, (axis, sign) in enumerate(((1, 1), (1, 1), (1, 1), (2, 1), (2, 1), (2, -1), (2, -1), (0, 1), (0, -1))):
        spot[side == k, axis] = sign * (long, high, deep)[axis] / 2
        way[side == k, axis] = sign
    spot[:, 1] += high / 2
    for k in range(4):
        mine = np.arange(n) % 4 == k
        out.append(cards(f"sprig_{k}", spot[mine] * [0.97, 0.9, 0.84], way[mine], 0.36 if lite() else 0.2, LEAF, rng, 0.42, up=way[mine] * 0.5 + [0, 0.9, 0]))
    return out


def bed(rng):
    """A bed of marigolds, periwinkles and striped leaves with a rim of stone."""
    long, deep = 2.3, 0.95
    out = [bar(long - 0.1, 0.07, deep - 0.1, SOIL, 0, 0.035, 0)]
    out += [clad(bar(w, 0.13, d, BARE, x, 0.065, z), "concrete", 2.7, STONE, k) for k, (w, d, x, z) in enumerate(((long, 0.09, 0, deep / 2 - 0.045), (long, 0.09, 0, 0.045 - deep / 2), (0.09, deep - 0.18, long / 2 - 0.045, 0), (0.09, deep - 0.18, 0.045 - long / 2, 0)))]
    out.append(bar(long - 0.2, 0.13, 0.34, THICKET, 0, 0.1, 0.22))
    n = few(300, 0.16)
    x, z = rng.uniform(-1.02, 1.02, n), rng.uniform(0.03, 0.41, n)
    side = (z - 0.22) / 0.19
    spot = np.column_stack([x, 0.225 + 0.035 * np.sin(x * 9) + 0.02 * np.cos(x * 23 + z * 11) - 0.085 * np.abs(side) ** 3 + rng.normal(0, 0.012, n), z])
    way = np.column_stack([0.25 * np.cos(x * 9), np.ones(n), 0.9 * side])
    patchwork = (np.floor((x + 1.02) / 0.34 + rng.normal(0, 0.12, n)).astype(int) % 6) % 4
    for k, (tone, part) in enumerate(((GOLD, MUM), (FLAME, MUM), (GOLD, DAISY), (WINE, MUM))):
        mine = patchwork == k
        out.append(cards("heads", spot[mine], way[mine], 0.078 * (2.1 if lite() else 1) * rng.uniform(0.75, 1.15, mine.sum()), Stuff(tone, 0.8, 0.0, 0.05), rng, 0.32, part))
    n = few(56, 0.25)
    root = np.column_stack([rng.uniform(-1.04, 1.04, n), np.full(n, 0.08), np.where(np.arange(n) % 2, 0.4, 0.05) + rng.uniform(-0.03, 0.03, n)])
    out.append(cards("sprig_1", root, [0, 0.4, 1] * np.where(root[:, 2:] > 0.2, 1, -1), 0.19 * (1.8 if lite() else 1), LEAF, rng, 0.4, up=[0, 1, 0.25]))
    pink = Stuff((1.35, 0.72, 1.0), 1.0)
    out += [p for k in range(few(6, 0.6)) for p in put("bloom", -0.95 + 0.38 * k, 0.06, -0.02, 67 * k, 1.15, pink if k % 2 else BARE)]
    return out + [p for k in range(few(5, 0.6)) for p in put("striped", -0.9 + 0.45 * k, 0.06, -0.28, 91 * k, 1.25)]


def grass(rng):
    """A round patch of cropped grass, a good two metres wide, that thins out towards its rim."""
    n = few(430, 0.14)
    big = 2.1 if lite() else 1.0
    away, around = np.sqrt(rng.uniform(0, 1, n)) * rng.uniform(0.55, 1, n), rng.uniform(0, 2 * np.pi, n)
    root = np.column_stack([np.cos(around) * away, np.zeros(n), np.sin(around) * away]) * 1.15
    turn, tall = rng.uniform(0, 2 * np.pi, n), rng.uniform(0.045, 0.1, n) * (1.15 - 0.6 * away ** 2) * (1.3 if lite() else 1.0)
    half = np.column_stack([np.cos(turn), np.zeros(n), np.sin(turn)]) * rng.uniform(0.004, 0.0075, n)[:, None] * big
    lean = np.column_stack([rng.normal(0, 0.34, n), np.ones(n), rng.normal(0, 0.34, n)]) * tall[:, None]
    points = np.stack([root - half, root + half, root + lean], 1)
    out = []
    for k, stuff in enumerate(BLADES):
        mine = points[np.arange(n) % len(BLADES) == k].reshape(-1, 3)
        out.append(Piece(mine, np.arange(len(mine)).reshape(-1, 3), stuff, None, 5, True))
    return out


def laundry(rng):
    """Washing on a line across an alley."""
    return [strand((-ALLEY / 2, 0.02, 0), (ALLEY / 2, 0.02, 0), 0.03, 0.007 * (2 if lite() else 1), 3), *washing(ALLEY - 0.9, 0.0, 0.0, 9, rng)[1:]]


def pendant(rng):
    """A tin lamp that hangs on a wire over the middle of an alley."""
    wire = lambda: strand((-ALLEY / 2, 0.55, 0), (ALLEY / 2, 0.55, 0), 0.24, 0.008 * (2 if lite() else 1), 6)
    out = [wire(), bar(0.014, 0.14, 0.014, BLACK, 0, 0.25, 0), cyl(0.04, 0.07, BLACK, 0, 0.12, 0, 8)]
    out.append(lathe([(0.04, 0.14), (0.1, 0.11), (0.24, 0.0), (0.25, -0.02), (0.235, -0.015), (0.09, 0.09), (0.0, 0.1)], ENAMEL, few(18, 0.5), axis="y", crease=40))
    return out + [lathe([(0.0, 0.08), (0.035, 0.04), (0.05, -0.02), (0.035, -0.06), (0.0, -0.075)], Stuff((1.0, 0.8, 0.5), 0.3, 0.0, 0.0, 1.0), few(10, 0.6), axis="y", crease=80)]


PARK = {"bench": bench, "parklamp": lamp, "fountain": fountain, "falls": falls, "hedge": hedge, "bed": bed, "grass": grass, "laundry": laundry, "pendant": pendant}
