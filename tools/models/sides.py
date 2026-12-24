"""What stands against the side wall of a corner house, four metres wide, from the pavement up to the first floor. The plaster behind it is not part of it."""
import numpy as np

from fronts import PAINTED, WOOD, cooler, pane, window
from kit import Stuff, block, tube
from scan import BARE
from yard import ALLOY, BLACK, BLUE_P, INOX, IRON, RED_P, ROPE, STONE, TUBE, WHITE, bar, clad, crate, cyl, few, lite, patch, put, stool, wall

W, TOP = 3.84, 4.1
PVC = Stuff((0.42, 0.42, 0.40), 0.55)
CASE = Stuff((0.44, 0.45, 0.44), 0.5)
PAPER = Stuff((0.88, 0.88, 0.88), 1.0)
RUSTY = Stuff((1.0, 1.0, 1.0), 0.95, 0.35, 0.9)


def plinth(cell, high, tone=BARE):
    """A band of tiles along the foot of the wall."""
    return [wall(cell, W, high, 0.8, tone).moved(z=0.024), bar(W, 0.035, 0.045, STONE, 0, high + 0.015, 0.022)]


def drain(x):
    """A rain pipe from the roof that ends over the pavement."""
    out = [cyl(0.055, TOP - 0.34, PVC, x, 0.34, 0.09, 9, cap=False), tube([(x, 0.4, 0.09), (x, 0.24, 0.1), (x, 0.14, 0.2)], 0.055, PVC, 8, 3)]
    if lite():
        return out
    return out + [cyl(0.066, 0.13, PVC, x, y, 0.09, 9) for y in (1.5, 3.3)] + [bar(0.16, 0.03, 0.12, IRON, x, y, 0.05) for y in (0.8, 2.3, 3.75)]


def meters(x, y, count):
    """Electricity meters on a board, with the cables that come down to them."""
    wide = 0.29 * count
    out = [clad(bar(wide + 0.08, 0.52, 0.025, BARE, x, y, 0.014), "ply", seed=count)]
    for k in range(count):
        px = x + (k - (count - 1) / 2) * 0.29
        if lite():
            out.append(bar(0.22, 0.34, 0.14, CASE, px, y, 0.09))
            continue
        out += [block(0.22, 0.34, 0.13, CASE, 0.008, 0.02).moved(px, y, 0.09), bar(0.14, 0.11, 0.004, Stuff((0.03, 0.035, 0.04), 0.08), px, y + 0.07, 0.157), bar(0.05, 0.02, 0.02, BLACK, px, y - 0.08, 0.16)]
        out += [tube([(px + d, y + 0.16, 0.08), (px + d * 2, y + 0.55, 0.045), (x + 0.1 * k + d, TOP - 0.5, 0.05), (x + 0.1 * k + d, TOP, 0.05)], 0.011, ROPE, 4, 3) for d in (-0.05, 0.05)]
        out.append(tube([(px, y - 0.17, 0.07), (px + 0.02, y - 0.5, 0.04), (px, 0.95, 0.035)], 0.01, WHITE, 4, 2))
    return out


def wires(rng, y, count):
    """Telephone lines tacked along the wall."""
    out = []
    for _ in range(few(count, 0.4)):
        at = [(x, y + rng.uniform(-0.07, 0.07) - 0.05 * (k % 2), 0.04 + rng.uniform(0, 0.02)) for k, x in enumerate(np.linspace(-W / 2, W / 2, 6))]
        out.append(tube(at, 0.011 * (2 if lite() else 1), ROPE, 4, 1 if lite() else 3))
    return out


def mural(k, w=3.3):
    """An advertisement that somebody painted on the wall long ago."""
    return patch("murals", w, w / 2, Stuff((0.86, 0.86, 0.86), 1.0), (0.004, k / 2 + 0.004, 0.992, 0.492))


def offer(k, w=0.95):
    """A square of whitewash with a handyman's stencil on it."""
    return patch("bills", w, w / 2, PAPER, (k % 2 / 2 + 0.004, k // 2 / 4 + 0.004, 0.492, 0.242))


def notice(k, w=0.42):
    """A sheet of paper or a small tin sign."""
    return patch("bills", w, w, PAPER, (k / 4 + 0.004, 0.504, 0.242, 0.242))


def number(k, x, y):
    """An enamel plate with the number of the house."""
    return [bar(0.27, 0.15, 0.012, WHITE, x, y, 0.008), patch("bills", 0.26, 0.13, Stuff((0.95, 0.95, 0.95), 0.4), (k / 4 + 0.004, 0.754, 0.242, 0.117)).moved(x, y - 0.065, 0.016)]


def door(x, w=1.05, h=2.2):
    """A steel door with bars over glass and a light above it."""
    leaf, out = w / 2, [bar(0.1, h + 0.55, 0.16, STONE, x + s * (w / 2 + 0.05), (h + 0.55) / 2, 0.08) for s in (1, -1)] + [bar(w + 0.3, 0.1, 0.18, STONE, x, h + 0.6, 0.09)]
    out += [pane(3, x, h + 0.04, w, 0.48, 0.03), bar(w, 0.06, 0.1, PAINTED, x, h, 0.07), clad(bar(w + 0.5, 0.15, 0.42, BARE, x, 0.075, 0.2), "terrazzo", seed=2)]
    for s in (1, -1):
        mid = x + s * leaf / 2
        out += [bar(leaf - 0.012, 1.1, 0.035, PAINTED, mid, 0.7, 0.06), pane(5 if s > 0 else 6, mid, 1.27, leaf - 0.05, 0.85, 0.045)]
        out += [bar(0.05, h - 0.16, 0.05, PAINTED, mid + d * (leaf / 2 - 0.03), h / 2 + 0.07, 0.065) for d in (1, -1)] + [bar(leaf - 0.02, 0.05, 0.05, PAINTED, mid, y, 0.065) for y in (1.26, h - 0.05)]
        if not lite():
            out += [bar(0.013, 0.86, 0.013, PAINTED, mid + (i - 1.5) * 0.095, 1.7, 0.08) for i in range(4)] + [bar(leaf - 0.16, 0.38, 0.02, PAINTED, mid, y, 0.08) for y in (0.44, 0.94)]
    if not lite():
        out += [bar(0.013, 0.48, 0.02, PAINTED, x + (i - 3.5) * 0.13, h + 0.28, 0.06) for i in range(8)] + [bar(0.03, 0.18, 0.035, INOX, x - 0.06, 1.12, 0.1), bar(0.08, 0.05, 0.03, INOX, x - 0.05, 0.92, 0.09)]
    return out + [bar(0.2, 0.06, 0.12, BLACK, x + w / 2 + 0.24, h + 0.12, 0.07), bar(0.14, 0.05, 0.08, TUBE, x + w / 2 + 0.24, h + 0.07, 0.08)]


def cage(x, y, w, h, deep=0.32):
    """Iron bars that stand out from a window, with a shelf for plants."""
    out = [bar(w, 0.022, 0.022, IRON, x, level, deep) for level in ((y, y + h) if lite() else np.linspace(y, y + h, 4))]
    if lite():
        return out + [bar(0.022, h, 0.022, IRON, x + s * w / 2, y + h / 2, deep) for s in (1, -1)]
    out += [bar(0.014, h, 0.014, IRON, px, y + h / 2, deep) for px in np.linspace(x - w / 2, x + w / 2, int(w / 0.13) + 1)]
    out += [bar(0.02, 0.02, deep, IRON, x + s * w / 2, level, deep / 2) for s in (1, -1) for level in (y, y + h / 2, y + h)] + [bar(w, 0.012, 0.03, IRON, x, y, z) for z in np.linspace(0.05, deep, 5)]
    return out


def flowers(x, y, z, yaw=0.0, size=1.0, stuff=BARE):
    """A flowering plant in a clay pot."""
    return put("clay", x, y, z, 0, 0.62 * size) + put("bloom", x, y + 0.1 * size, z, yaw, 1.15 * size, stuff)


def entrance(rng):
    """The door that the family uses, beside a barred window."""
    out = plinth("beige", 0.82, Stuff((0.9, 0.9, 0.9), 0.9)) + door(-0.85) + window(4, 0.92, 1.18, 1.0, 1.15, WOOD, 2, 2, True) + meters(0.0, 2.05, 2)
    if not lite():
        out += [bar(0.013, 1.15, 0.013, IRON, 0.92 + (i - 3) * 0.14, 1.755, 0.14) for i in range(7)] + [bar(1.05, 0.016, 0.016, IRON, 0.92, y, 0.14) for y in (1.5, 2.0)]
    out += number(0, -1.72, 1.9) + drain(1.78) + wires(rng, 2.98, 4) + flowers(0.72, 1.12, 0.17) + put("plant_c", 1.15, 1.12, 0.14, 90, 1.0)
    out += put("plant_b", 0.62, 0, 0.26, 40, 0.8) + put("bloom", 1.2, 0.2, 0.25, 0, 1.5) + put("clay", 1.2, 0, 0.25, 0, 1.3)
    return out + [notice(0, 0.4).moved(0.0, 1.05, 0.03)], [(-0.1, 2.2, 0.35, 0.4)]


def barred(rng):
    """A wide window behind bars, with a cooler and whatever has no room inside."""
    out = window(1, -0.55, 1.05, 1.9, 1.25, PAINTED, 4, 1) + cage(-0.55, 0.92, 2.1, 1.5) + plinth("white", 0.62) + cooler(1.2, 2.2) + meters(1.45, 1.55, 1) + drain(-1.8)
    out.append(wall("tin", 2.3, 0.62, 9, Stuff((0.62, 0.66, 0.66), 0.95, 0.5)).turned(pitch=-68).moved(-0.55, 2.48, 0.62))
    out += flowers(-1.3, 0.94, 0.23) + put("plant_b", -0.78, 0.94, 0.2, 0, 0.6) + flowers(-0.12, 0.94, 0.23, 140, 1.15, Stuff((1.35, 0.72, 1.0), 1.0)) + wires(rng, 2.96, 5)
    out += [offer(0, 0.8).moved(1.15, 0.78, 0.02)] + put("chair", 0.2, 0, 0.32, 12) + crate(1, 1.1, 0, 0.24, 6) + crate(3, 1.08, 0.29, 0.24, -5) + number(1, 0.72, 1.95)
    return out + stool(RED_P, -0.45, 0.3, 20)


def shuttered(rng):
    """A second roller shutter, closed for good, with papers on it."""
    w, h = 3.05, 2.72
    out = [wall("shutter", w / 2 + 0.1, h, 0.8, RUSTY, (0.1, 0)).moved(-w / 4, 0.1, 0.05), wall("rusty", w / 2 + 0.1, h, 0.8, RUSTY, (0.5, 0.2)).moved(w / 4, 0.1, 0.05)]
    out += [bar(0.09, h + 0.12, 0.12, ALLOY, x, h / 2 + 0.05, 0.06) for x in (-w / 2, 0, w / 2)] + [bar(w + 0.1, 0.3, 0.2, ALLOY, 0, h + 0.1, 0.1), clad(bar(w + 0.3, 0.1, 0.4, BARE, 0, 0.05, 0.2), "concrete", 2.7, STONE, 4)]
    out += [offer(2, 0.85).moved(-0.8, 1.15, 0.062), notice(1, 0.36).moved(0.45, 1.35, 0.062), notice(2, 0.4).moved(0.95, 1.2, 0.062), notice(0, 0.3).moved(1.22, 1.75, 0.062)] + number(2, 1.72, 2.1) + drain(-1.8) + wires(rng, 3.02, 3)
    return out + put("bag", 1.15, 0.1, 0.24, 60, 0.9) + put("carton", 0.6, 0.1, 0.22, 10) + put("broom", -1.4, 0.1, 0.12, 20)


def painted(rng, k):
    """A bare wall with a painted advertisement."""
    out = [mural(k).moved(0.12, 1.1, 0.012), offer(1 + 2 * k, 0.9).moved(-0.95, 0.42, 0.012), offer(0, 0.72).moved(0.55, 0.5, 0.013), notice(3, 0.34).moved(1.28, 0.58, 0.014)]
    return out + number(3, 1.66, 2.62) + drain(-1.78 if k else 1.8) + wires(rng, 2.98, 5)


def coffee_wall(rng):
    out = painted(rng, 1) + meters(1.62, 1.75, 1)
    return out + stool(BLUE_P, 0.35, 0.34, 10) + stool(RED_P, 0.85, 0.36, 40) + stool(RED_P, 0.85, 0.36, 12, 0.29, 0.15) + put("plant_a", -0.4, 0, 0.3, 20, 0.8)


def taxi_wall(rng):
    return painted(rng, 0) + put("bag", -1.45, 0, 0.26, 10, 1.0) + put("bag", -1.05, 0, 0.24, 130, 0.8) + crate(0, 1.3, 0, 0.24, 8) + put("tyre", 0.75, 0.0, 0.16, 0, 0.9, BARE, 72)


SIDES = {"entrance": entrance, "barred": barred, "shuttered": shuttered, "coffeewall": coffee_wall, "taxiwall": taxi_wall}
