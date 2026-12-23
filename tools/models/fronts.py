"""Eight kinds of upper floor, four metres wide and 3.4 high, that stand out from the plastered wall behind them."""
import numpy as np

from kit import Stuff, block, lathe, tube
from scan import BARE
from yard import ALLOY, BLUE_P, CREAM, INOX, IRON, ROPE, STONE, WHITE, bar, clad, cyl, few, lite, patch, put, wall

HIGH = 3.4
GLASS = Stuff((0.5, 0.5, 0.5), 1.0, 0.0, 0.0, 0.6)
WOOD = Stuff((0.75, 0.62, 0.5), 0.95)
PAINTED = Stuff((0.42, 0.42, 0.42), 0.6, 0.0, 1.0)


def pane(k, x, y, w, h, z=0.03):
    """Glass with what hangs behind it."""
    c, r = k % 4, k // 4 % 2
    return patch("curtains", w, h, GLASS, (c / 4 + 0.004, r / 2 + 0.004, 0.242, 0.492)).moved(x, y, z)


def window(k, x, y, w, h, frame, cols=2, rows=2, hood=False, deep=0.13):
    """A glazed opening with its frame, bars and sill."""
    t, mid = 0.06, y + h / 2
    out = [pane(k + i, x - w / 2 + w * (i + 0.5) / 2, y, w / 2, h) for i in range(2)]
    out += [bar(t, h + t * 2, deep, frame, x + s * (w + t) / 2, mid, deep / 2) for s in (-1, 1)] + [bar(w, t, deep, frame, x, mid + s * (h + t) / 2, deep / 2) for s in (-1, 1)]
    out.append(bar(w + 0.28, 0.07, deep + 0.11, STONE, x, y - 0.09, deep / 2 + 0.04))
    if not lite():
        out += [bar(0.045, h, 0.05, frame, x - w / 2 + w * i / cols, mid, 0.05) for i in range(1, cols)] + [bar(w, 0.035, 0.045, frame, x, y + h * i / rows, 0.05) for i in range(1, rows)]
    if hood:
        out += [bar(w + 0.42, 0.08, deep + 0.24, STONE, x, y + h + 0.2, deep / 2 + 0.1), bar(w + 0.3, 0.08, deep + 0.1, STONE, x, y + h + 0.12, deep / 2 + 0.04)]
    return out


def shutter(x, y, w, h, stuff, side, opened):
    """A louvred leaf hinged at x and turned out from the wall."""
    leaf = [bar(w, h, 0.02, stuff, w / 2, h / 2, 0)]
    if not lite():
        leaf += [bar(0.055, h, 0.045, stuff, d, h / 2, 0) for d in (0.03, w - 0.03)] + [bar(w - 0.1, 0.06, 0.045, stuff, w / 2, d, 0) for d in (0.03, h / 2, h - 0.03)]
        leaf += [bar(w - 0.1, 0.012, 0.05, stuff, w / 2, d, 0, 0, 35) for d in np.arange(0.12, h - 0.06, 0.085)]
    turn = -opened if side > 0 else 180 + opened
    return [p.turned(yaw=turn).moved(x, y, 0.11) for p in leaf]


def balcony(w, deep, kind="iron", x=0.0):
    """A slab with a railing of iron, cast stone or polished steel."""
    top = 0.95
    out = [bar(w, 0.14, deep, STONE, x, 0.02, deep / 2), bar(w - 0.2, 0.09, deep - 0.12, STONE, x, -0.09, deep / 2 - 0.05)]
    edge = deep - 0.06
    if kind == "stone":
        rail, gap, thick = CREAM, 0.2, 0.0
        out += [bar(w, 0.09, 0.13, rail, x, top, edge), bar(w, 0.08, 0.13, rail, x, 0.13, edge)] + [bar(0.13, 0.09, deep, rail, x + s * (w / 2 - 0.07), top, deep / 2) for s in (1, -1)] + [bar(0.14, top, 0.14, rail, x + s * (w / 2 - 0.07), top / 2, edge) for s in (1, 0, -1)]
        if lite():
            return out + [bar(w, 0.7, 0.05, rail, x, 0.5, edge)]
        urn = [(0.03, 0), (0.045, 0.06), (0.06, 0.18), (0.035, 0.42), (0.028, 0.56), (0.045, 0.7), (0.035, 0.75)]
        return out + [lathe(urn, rail, 6, axis="y", crease=70).moved(px, 0.16, edge) for px in np.arange(x - w / 2 + 0.26, x + w / 2 - 0.2, gap)]
    rail = IRON if kind == "iron" else INOX
    gap, thick = (0.13, 0.016) if kind == "iron" else (0.12, 0.018)
    out += [bar(w, 0.035, 0.05, rail, x, top, edge)] + [bar(0.05, 0.035, deep, rail, x + s * (w / 2 - 0.03), top, deep / 2) for s in (1, -1)]
    if lite():
        return out + [bar(w, 0.02, 0.02, rail, x, h, edge) for h in (0.25, 0.6)]
    out += [bar(w, 0.02, 0.025, rail, x, 0.17, edge), bar(w, 0.02, 0.025, rail, x, 0.8, edge)]
    bars = np.arange(x - w / 2 + 0.03, x + w / 2, gap)
    out += [bar(thick, top - 0.1, thick, rail, px, top / 2 + 0.02, edge) for px in bars]
    if kind == "iron":
        out += [bar(0.075, 0.012, 0.012, rail, px + gap / 2, h, edge + 0.004, 0, 0, a) for px in bars[1:-2:2] for h, a in ((0.44, 45), (0.44, -45), (0.55, 45), (0.55, -45))]
    out += [bar(thick, top - 0.1, thick, rail, x + s * (w / 2 - 0.03), top / 2 + 0.02, z) for s in (1, -1) for z in np.arange(0.12, edge - 0.05, gap)]
    return out


def cooler(x, y, z=0.26):
    """The outside half of an air conditioner on its brackets, with its pipe."""
    case, dark = Stuff((0.60, 0.58, 0.52), 0.55), Stuff((0.03, 0.03, 0.032), 0.7)
    if lite():
        return [bar(0.8, 0.54, 0.29, case, x, y + 0.3, z), bar(0.44, 0.44, 0.01, dark, x - 0.13, y + 0.3, z + 0.146)]
    r, mid = 0.225, (x - 0.13, y + 0.3, z + 0.147)
    out = [block(0.8, 0.54, 0.29, case, 0.012, 0.03).moved(x, y + 0.3, z), bar(0.8, 0.012, 0.3, STONE, x, y + 0.12, z), bar(0.012, 0.5, 0.294, STONE, x + 0.13, y + 0.3, z)]
    out += [lathe([(0, 0), (r, 0)], dark, 16, axis="z").moved(*mid), lathe([(0, 0.012), (0.05, 0.012), (0.05, 0.004)], case, 10, axis="z").moved(*mid)]
    out += [lathe([(q, 0.006), (q + 0.009, 0.012), (q + 0.018, 0.006)], case, 16, axis="z").moved(*mid) for q in (0.09, 0.135, 0.18, 0.216)] + [bar(0.01, r * 2, 0.008, case, mid[0], mid[1], mid[2] + 0.01, 0, 0, a) for a in (0, 60, 120)]
    out += [bar(0.22, 0.02, 0.008, dark, x + 0.265, y + 0.42 - k * 0.045, z + 0.146) for k in range(5)] + [bar(0.03, 0.03, 0.42, IRON, x + s * 0.3, y + 0.015, z - 0.05) for s in (1, -1)] + [bar(0.03, 0.42, 0.03, IRON, x + s * 0.3, y - 0.12, z - 0.12, 0, 52) for s in (1, -1)]
    return out + [tube([(x + 0.36, y + 0.3, z - 0.1), (x + 0.5, y + 0.2, 0.06), (x + 0.5, 0.05, 0.05)], 0.02, WHITE, 5, 2)]


def pipe(x):
    stuff = Stuff((0.42, 0.42, 0.40), 0.6)
    return [cyl(0.05, HIGH, stuff, x, 0, 0.08, 7, cap=False)] + ([] if lite() else [bar(0.16, 0.05, 0.12, stuff, x, y, 0.06) for y in (0.5, 2.0)])


CLOTHES = [(0.24, 0.03, 0.03), (0.46, 0.43, 0.38), (0.03, 0.06, 0.15), (0.36, 0.20, 0.03), (0.05, 0.10, 0.07), (0.15, 0.12, 0.20), (0.50, 0.50, 0.50), (0.02, 0.02, 0.025)]


def washing(w, y, z, count, rng):
    """Shirts and trousers on a line."""
    out = [cyl(0.011, w, INOX, sides=5).turned(roll=90).moved(w / 2, y, z)]
    for i in range(few(count, 0.5)):
        x = -w / 2 + w * (i + 0.6) / few(count, 0.5)
        tone = Stuff(CLOTHES[int(rng.integers(len(CLOTHES)))], 0.95)
        lean = rng.uniform(-8, 8)
        long = i % 3 == 1
        h, wide = (0.82, 0.3) if long else (0.56, 0.4)
        out.append(bar(wide, h, 0.02, tone, x, y - h / 2 - 0.02, z, lean, rng.uniform(-3, 5)))
        if not long and not lite():
            out += [bar(0.17, 0.13, 0.02, tone, x + s * 0.24, y - 0.12, z, lean, 0, s * -28) for s in (1, -1)]
    return out


def jade(rng):
    out = window(0, 0, 0.12, 1.3, 2.3, CREAM, 2, 3, True) + shutter(-0.68, 0.12, 0.66, 2.3, PAINTED, -1, 24) + shutter(0.68, 0.12, 0.66, 2.3, PAINTED, 1, 38) + balcony(3.5, 0.85)
    out += put("plant_a", -1.4, 0.1, 0.5, 30, 0.72) + put("plant_b", 1.3, 0.1, 0.48, 80, 0.7) + put("plant_c", -0.85, 0.1, 0.62, 0, 1.3) + cooler(1.45, 1.75)
    return out


def french(rng):
    out = window(2, -0.95, 0.12, 0.95, 2.35, CREAM, 2, 4, True) + window(5, 0.95, 0.12, 0.95, 2.35, CREAM, 2, 4, True) + balcony(3.7, 0.82, "stone") + washing(3.0, 2.42, 0.58, 7, rng)
    return out + put("striped", -1.5, 0.1, 0.45, 0, 1.2) + put("plant_c", 0.1, 1.0, 0.76, 0, 0.9)


def caged(rng):
    out = window(1, -1.0, 0.95, 1.15, 1.3, WOOD, 2, 1) + window(6, 1.0, 0.95, 1.15, 1.3, WOOD, 2, 1) + cooler(0.0, 0.1) + pipe(1.88)
    for x in (-1.0, 1.0):
        out += [bar(1.42, 0.02, 0.02, IRON, x, y, 0.36) for y in ((0.8, 2.36) if lite() else (0.8, 1.2, 1.6, 2.0, 2.36))]
        if not lite():
            out += [bar(0.014, 1.56, 0.014, IRON, x - 0.7 + i * 0.14, 1.58, 0.36) for i in range(11)] + [bar(0.02, 0.02, 0.36, IRON, x + s * 0.7, y, 0.18) for s in (1, -1) for y in (0.8, 2.36)]
            out += [bar(1.4, 0.012, 0.34, IRON, x, 0.8, 0.18)]
        out.append(wall("tin", 1.55, 0.62, 9, Stuff((0.7, 0.72, 0.7), 0.95, 0.5)).turned(pitch=-66).moved(x, 2.42, 0.62))
    return out + put("bloom", -1.0, 0.82, 0.2, 0, 0.9) + put("plant_c", 1.25, 0.81, 0.2, 0, 1.1)


def blossom(rng):
    out = window(4, 0, 0.8, 1.9, 1.7, CREAM, 4, 2, True) + shutter(-0.98, 0.8, 0.62, 1.7, PAINTED, -1, 14) + shutter(0.98, 0.8, 0.62, 1.7, PAINTED, 1, 22)
    out.append(clad(bar(2.6, 0.26, 0.3, BARE, 0, 0.5, 0.27), "table", 2.7, Stuff((0.8, 0.6, 0.45), 1)))
    pink = Stuff((1.35, 0.72, 1.0), 1.0)
    for k in range(few(5, 0.6)):
        out += put("bloom", -1.0 + 0.5 * k, 0.5, 0.36, 70 * k, 1.0 + 0.2 * (k % 2), pink if k % 2 else BARE)
    return out + put("bloom", -0.6, 0.62, 0.42, 20, 1.3, pink, 100) + put("bloom", 0.7, 0.62, 0.42, 200, 1.2, pink, 105) + pipe(-1.86)


def modern(rng):
    out = window(3, -0.5, 0.75, 2.5, 1.65, ALLOY, 4, 1) + cooler(1.35, 2.3) + pipe(1.9)
    out += [bar(3.9, 0.1, 0.62, STONE, -0.02, 2.72, 0.31), bar(0.1, 2.3, 0.45, STONE, -1.92, 1.55, 0.22)]
    if lite():
        return out + [bar(0.8, 1.5, 0.08, STONE, 1.4, 1.1, 0.05)]
    for i in range(4):
        for j in range(7):
            x, y = 1.08 + i * 0.21, 0.42 + j * 0.21
            out += [bar(0.21, 0.04, 0.12, STONE, x, y - 0.085, 0.06), bar(0.04, 0.17, 0.12, STONE, x - 0.085, y + 0.02, 0.06), bar(0.05, 0.05, 0.06, STONE, x + 0.02, y + 0.02, 0.03, 0, 0, 45)]
    return out + [bar(0.17, 1.47, 0.01, Stuff((0.03, 0.028, 0.025), 0.9), 1.08 + i * 0.21 + 0.02, 1.05, 0.008) for i in range(4)]


def narrow(rng):
    out = []
    for i, x in enumerate((-1.28, 0, 1.28)):
        out += window(i * 3 + 1, x, 0.6, 0.7, 1.9, CREAM, 2, 3) + shutter(x - 0.36, 0.6, 0.38, 1.9, PAINTED, -1, 12 + i * 16) + shutter(x + 0.36, 0.6, 0.38, 1.9, PAINTED, 1, 30 - i * 8)
    out += [bar(3.9, 0.12, 0.3, STONE, 0, 0.36, 0.15), bar(3.9, 0.08, 0.2, STONE, 0, 2.86, 0.1)] + put("plant_c", -0.64, 0.42, 0.2, 0, 1.0) + put("plant_c", 0.6, 0.42, 0.2, 90, 1.1)
    return out + ([] if lite() else [tube([(-2.0, 2.98, 0.12), (-0.6, 2.93, 0.14), (0.8, 2.97, 0.12), (2.0, 2.94, 0.13)], 0.016, ROPE, 4, 3), tube([(-2.0, 3.03, 0.1), (0.2, 2.99, 0.11), (2.0, 3.02, 0.1)], 0.012, ROPE, 4, 3)])


def glassy(rng):
    out = []
    for i in range(4):
        x = -1.38 + 0.92 * i
        out.append(pane(i * 3 + 2, x, 0.12, 0.9, 2.5, 0.03 + 0.03 * (i % 2)))
        out += [bar(0.05, 2.55, 0.06, ALLOY, x + s * 0.45, 1.4, 0.05) for s in (1, -1)]
    out += [bar(3.8, 0.07, 0.09, ALLOY, 0, 2.68, 0.05), bar(3.8, 0.05, 0.07, ALLOY, 0, 0.12, 0.05), bar(4.0, 0.16, 0.95, WHITE, 0, 3.02, 0.47)] + balcony(3.8, 0.95, "steel")
    return out + put("money_tree", -1.45, 0.1, 0.5, 0, 0.72) + put("broad", 1.35, 0.1, 0.5, 40, 0.9) + put("chair", 0.75, 0.1, 0.42, 200)


def sheeted(rng):
    out = [wall("old_tin", 3.86, 1.5, 9, Stuff((0.9, 0.85, 0.8), 1.0, 0.2)).moved(0, 1.62, 0.32), wall("tin", 3.86, 1.35, 9, Stuff((0.42, 0.52, 0.56), 0.95, 0.4)).moved(0, 0.1, 0.28)]
    out += [bar(3.9, 0.06, 0.34, IRON, 0, y, 0.16) for y in (0.08, 1.5, 3.14)] + [bar(0.05, 3.05, 0.05, IRON, s * 1.93, 1.6, 0.3) for s in (1, -1)]
    out += [p.moved(z=0.34) for p in window(7, 0.75, 1.75, 1.1, 1.0, ALLOY, 2, 1, False, 0.07)] + cooler(-1.15, 1.7, 0.55)
    return out + [cyl(0.055, 3.2, BLUE_P, 1.72, 0.1, 0.4, 7, cap=False)] + washing(1.6, 1.44, 0.5, 4, rng)


FRONTS = {"jade": jade, "french": french, "caged": caged, "blossom": blossom, "modern": modern, "narrow": narrow, "glassy": glassy, "sheeted": sheeted}
