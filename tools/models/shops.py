"""Ten kinds of open-fronted shop, four metres wide with the pavement at zero and the street toward +z."""
import numpy as np

from kit import Q, Stuff, lathe, loft, tube
from scan import BARE
from vehicles import cub
from yard import (ALLOY, BLACK, CREAM, GUAVAS, INOX, IRON, MANGOES, ORANGES, PLASTICS, POMELOS, RED_P, ROPE, STONE, WHITE, YELLOW_P, BLUE_P, bar, clad, crate, cyl, few, flat, fridge, heap, lamp_tube, lantern, lite, loaf, nest, packet,
                  patch, put, shelves, shrine, stocked, stool, table, wall)

W, D, H = 3.84, 3.7, 3.25
FLOOR = 0.06


def shell(floor, tint, lower=None, back=None, lit=2):
    """Floor, walls, ceiling, rolled-up shutter and lamps of a room."""
    paint = Stuff(tint, 1.0)
    tile = Stuff((0.95, 0.95, 0.95), 0.9)
    out = [flat(floor, W, D, 0.6).moved(y=FLOOR), bar(W, FLOOR + 0.02, 0.05, STONE, 0, FLOOR / 2, 0.02), flat("wall", W, D, 0.7, Stuff((0.95, 0.94, 0.9), 1.0), True).moved(y=H)]
    low = 1.4 if lower else 0.0
    for x, yaw in ((-W / 2, 90), (W / 2, -90)):
        if lower:
            out.append(wall(lower, D, low, 0.7, tile).turned(yaw=yaw).moved(x, FLOOR, -D / 2))
        out.append(wall("wall", D, H - low - FLOOR, 0.7, paint, (0.4, 0)).turned(yaw=yaw).moved(x, FLOOR + low, -D / 2))
    if lower:
        out.append(wall(lower, W, low, 0.7, tile).moved(0, FLOOR, -D))
    out.append(wall("wall", W, H - low - FLOOR, 0.7, Stuff(back, 1.0) if back else paint, (0.9, 0.3)).moved(0, FLOOR + low, -D))
    roll = lathe([(0.15, -W / 2 + 0.05), (0.15, W / 2 - 0.05)], BARE, 12, axis="x")
    out.append(clad(roll, "shutter", 4.0, Stuff((0.8, 0.8, 0.78), 0.9, 0.6)).moved(0, H - 0.2, -0.24))
    out.append(wall("shutter", W - 0.1, 0.2, 9, Stuff((0.8, 0.8, 0.78), 0.9, 0.6)).moved(0, H - 0.52, -0.12))
    out += [bar(0.06, H, 0.09, ALLOY, s * (W / 2 - 0.03), H / 2, -0.12) for s in (1, -1)]
    out.append(bar(W, 0.05, 0.05, ALLOY, 0, H - 0.52, -0.12))
    lamps = []
    for k in range(lit):
        z = -1.0 - k * 1.7
        out += lamp_tube(0.1 * (-1) ** k, H - 0.05, z)
        lamps.append((0.1 * (-1) ** k, H - 0.1, z, 1.0))
    if not lite():
        out += [tube([(-W / 2 + 0.05, H - 0.04, -0.4), (-W / 2 + 0.03, H - 0.04, -2.2), (-W / 2 + 0.03, 1.9, -2.24)], 0.009, WHITE, 5, 1), bar(0.02, 0.1, 0.08, WHITE, -W / 2 + 0.02, 1.86, -2.24)]
    return out, lamps


def printed(k, w, h):
    """One of the four printed boards."""
    return patch("boards_print", w, h, Stuff((0.95, 0.95, 0.95), 1.0), ((k % 2) / 2 + 0.004, (k // 2) / 2 + 0.004, 0.492, 0.492))


def fan(x, z):
    return put("fan", x, H - 0.52, z)


def bakery(rng):
    out, lamps = shell("checks", (0.70, 0.74, 0.60), "white")
    out += [bar(1.75, 0.82, 0.56, INOX, -0.78, 0.47, 0.42), bar(1.82, 0.03, 0.64, INOX, -0.78, 0.89, 0.42)]
    out.append(printed(2, 0.5, 0.5).moved(-0.3, 0.2, 0.705))
    out += [bar(0.02, 0.56, 0.02, INOX, -0.78 + sx * 0.86, 1.18, 0.42 + sz * 0.27) for sx in (1, -1) for sz in (1, -1)] + [bar(1.76, 0.02, 0.58, INOX, -0.78, y, 0.42) for y in (1.20, 1.46)]
    for k in range(few(22)):
        out.append(loaf(rng, -1.5 + 0.082 * (k % 11) * 2 * 0.62 + rng.uniform(-0.02, 0.02), 0.94 + 0.062 * (k // 11), 0.42 + rng.uniform(-0.03, 0.03), 90 + rng.uniform(-12, 12)))
    for k in range(few(14)):
        out.append(loaf(rng, -1.35 + 0.1 * k, 1.255, 0.42, 90 + rng.uniform(-10, 10), 0, 0.22))
    tones = [(0.34, 0.12, 0.06), (0.10, 0.26, 0.05), (0.60, 0.24, 0.03), (0.45, 0.03, 0.02), (0.60, 0.50, 0.34)]
    for k, c in enumerate(tones):
        out += [bar(0.15, 0.07, 0.22, INOX, 0.24 - 0.17 * k - 0.05, 0.93, 0.32), bar(0.13, 0.03, 0.2, Stuff(c, 0.6), 0.24 - 0.17 * k - 0.05, 0.965, 0.32)]
    out += shelves(rng, 1.9, 2, -0.8, -D + 0.2, 0, 0.4, 0.95, 0.55, "table", False)
    for k in range(3):
        x = -1.42 + 0.62 * k
        out += nest(x, 0.955, -D + 0.2, 0.52, 0.34)
        out += [loaf(rng, x + rng.uniform(-0.13, 0.13), 1.03 + 0.035 * (j // 4), -D + 0.2 + rng.uniform(-0.05, 0.05), rng.uniform(-30, 30)) for j in range(few(8))]
    out += put("carton", -1.5, 1.52, -D + 0.22, 20) + put("carton", -0.9, 1.52, -D + 0.22, -8) + stocked(rng, -0.5, 0.1, 1.51, -D + 0.2)
    out.append(printed(0, 0.95, 0.95).moved(0.85, 1.75, -D + 0.012))
    out += fridge(rng, 1.42, -D + 0.42)
    out += table(0.85, 0.6, 0.7, 1.05, -1.4) + stool(RED_P, 0.72, -0.85, 10, 0.44) + stool(RED_P, 1.4, -0.9, -15, 0.44) + stool(BLUE_P, 0.75, -1.95, 5, 0.44)
    out += [cyl(0.03, 0.16, Stuff((0.45, 0.02, 0.01), 0.2), 1.0, 0.7, -1.4, 8), cyl(0.03, 0.15, Stuff((0.05, 0.03, 0.02), 0.2), 1.1, 0.7, -1.36, 8), cyl(0.045, 0.12, INOX, 1.2, 0.7, -1.45, 9)]
    out += crate(3, 1.5, FLOOR, 0.15, 6) + crate(0, 1.5, 0.35, 0.16, -4) + put("gas", -1.7, FLOOR, -0.25)
    return out + fan(0.2, -1.9) + shrine(0.35, -D + 0.24), lamps


def orchard(rng):
    out, lamps = shell("terracotta", (0.72, 0.70, 0.52))
    fruits = [("round", 0.08, 13, ORANGES), ("lime", 0.06, 15, BARE), ("mango", 0.11, 10, MANGOES), ("lychee", 0.045, 20, BARE), ("round", 0.14, 6, POMELOS), ("apple", 0.085, 12, BARE), ("pear", 0.095, 11, BARE), ("mango", 0.1, 10, GUAVAS)]
    k = 0
    for row in range(3):
        y, z = 0.34 + row * 0.26, 0.55 - row * 0.44
        out.append(clad(bar(3.2, 0.03, 0.46, BARE, -0.15, y - 0.02, z, 0, 12), "ply", seed=row))
        for sx in (-1, 0, 1):
            out.append(bar(0.05, y, 0.05, IRON, -0.15 + sx * 1.5, y / 2, z))
        for c in range(6):
            x = -1.45 + c * 0.52
            fruit, size, count, stuff = fruits[(k * 5 + row) % 8]
            k += 1
            if (c + row) % 3 == 0:
                out += nest(x, y, z) + [p.moved(x, 0, z) for p in heap(rng, fruit, 0.42, 0.32, y + 0.05, count, size, stuff)]
            else:
                tone = [Stuff((0.10, 0.28, 0.12), 0.6), Stuff((0.50, 0.30, 0.05), 0.6), Stuff((0.55, 0.55, 0.52), 0.8)][(c * 7 + row) % 3]
                for sx in (1, -1):
                    out.append(bar(0.015, 0.13, 0.36, tone, x + sx * 0.235, y + 0.065, z))
                    out.append(bar(0.47, 0.13, 0.015, tone, x, y + 0.065, z + sx * 0.18))
                out.append(bar(0.46, 0.02, 0.35, tone, x, y + 0.05, z))
                out += [p.moved(x, 0, z) for p in heap(rng, fruit, 0.44, 0.34, y + 0.06, count + 2, size, stuff)]
    rail = bar(3.2, 0.02, 0.02, IRON, -0.15, 1.95, 0.2)
    out.append(rail)
    for x in (-1.5, -1.05, -0.5, 0.1, 0.62):
        out += put("bunch", x, 1.5, 0.2, rng.uniform(0, 360), 1.2, pitch=78)
        out.append(bar(0.006, 0.2, 0.006, ROPE, x, 1.86, 0.2))
    out += shelves(rng, 2.4, 4, -0.5, -D + 0.22, 0, 0.36, 0.5, 0.42)
    out += put("carton", 1.35, FLOOR, -0.92, 14, 1.25) + put("carton", 1.42, 0.5, -0.94, -10, 1.1) + put("carton", 1.5, FLOOR, -1.68, 40, 1.2) + put("basket", 1.45, FLOOR, 0.25, 0, 1.5)
    out += [p.moved(1.45, 0, 0.25) for p in heap(rng, "lime", 0.36, 0.3, 0.34, 14, 0.06)]
    out += [bar(0.36, 0.05, 0.3, INOX, 1.7, 0.95, -0.35), bar(0.3, 0.12, 0.26, YELLOW_P, 1.7, 0.87, -0.35), bar(0.4, 0.8, 0.4, CREAM, 1.7, 0.41, -0.35)]
    out += put("chair", 0.9, FLOOR, -1.7, 200) + put("bag", -1.6, FLOOR, -1.2)
    return out + fan(0.0, -1.9) + shrine(1.55, -D + 0.24), lamps


def coffee(rng):
    out, lamps = shell("terrazzo", (0.34, 0.42, 0.38), None, (0.50, 0.24, 0.12))
    out.append(clad(bar(1.9, 1.02, 0.5, BARE, -0.85, 0.57, -D + 1.05), "boards", 2.0, seed=2))
    out.append(clad(bar(2.0, 0.05, 0.6, BARE, -0.85, 1.1, -D + 1.05), "table", 2.1, seed=5))
    out += shelves(rng, 2.0, 3, -0.8, -D + 0.18, 0, 0.26, 1.2, 0.42, "table")
    out += [bar(0.52, 0.36, 0.42, INOX, -1.35, 1.31, -D + 1.05), bar(0.4, 0.05, 0.1, BLACK, -1.35, 1.18, -D + 1.3), cyl(0.07, 0.16, INOX, -1.45, 1.49, -D + 1.05, 10), cyl(0.07, 0.16, INOX, -1.22, 1.49, -D + 1.05, 10)]
    for k in range(few(9)):
        out.append(cyl(0.032, 0.12, Stuff((0.55, 0.58, 0.58), 0.08), -0.85 + 0.09 * (k % 5), 1.13, -D + 0.95 + 0.1 * (k // 5), 9, 0.038))
    out.append(printed(2, 0.8, 0.8).moved(0.95, 1.6, -D + 0.012))
    out.append(printed(1, 0.42, 0.42).turned(yaw=90).moved(-W / 2 + 0.012, 1.7, -1.0))
    wicker = Stuff((0.62, 0.48, 0.32), 1.0)
    for x, z, yaw in ((-1.15, -0.75, 20), (1.1, -0.65, -10), (0.95, -2.0, 6), (-0.9, 0.95, 4), (0.75, 1.0, -8)):
        out += table(0.52, 0.52, 0.42, x, z, yaw, "table", 0 if z > 0 else FLOOR)
        for a in ((90, 270) if z < 0 else (80, 180, 280)):
            t = np.radians(a + yaw)
            sx, sz = x + 0.5 * np.sin(t), z + 0.5 * np.cos(t)
            if z > 0:
                out += stool(PLASTICS[int(rng.integers(3))], sx, sz, a, 0.29)
            else:
                seat = [clad(bar(0.42, 0.05, 0.4, BARE, 0, 0.30, 0), "bamboo", 1.0, wicker, 1), clad(bar(0.42, 0.42, 0.04, BARE, 0, 0.52, -0.2, 0, -14), "bamboo", 1.0, wicker, 2)] + [bar(0.03, 0.3, 0.03, IRON, u * 0.18, 0.15, v * 0.17) for u in (1, -1) for v in (1, -1)]
                out += [p.turned(yaw=a + yaw + 180).moved(sx, FLOOR, sz) for p in seat]
        base = 0.42 + (0 if z > 0 else FLOOR)
        out += [cyl(0.034, 0.12, Stuff((0.10, 0.045, 0.02), 0.08), x + 0.1, base, z + 0.05, 9, 0.038), cyl(0.034, 0.11, Stuff((0.42, 0.22, 0.08), 0.08), x - 0.12, base, z - 0.04, 9, 0.038), cyl(0.035, 0.03, INOX, x - 0.12, base + 0.11, z - 0.04, 8)]
    out += put("money_tree", 1.5, FLOOR, -3.0, 0, 0.85) + put("plant_b", -1.55, 0, 0.5, 40, 0.95) + put("broad", 1.55, 0.28, 0.35, 10, 0.8) + put("clay", 1.55, 0, 0.35, 0, 1.4)
    for k in range(few(6)):
        x = -1.6 + 0.64 * k
        out += [bar(0.006, 0.5 + 0.1 * (k % 2), 0.006, ROPE, x, H - 0.3, -0.5), lathe([(0, 0), (0.035, 0.03), (0.042, 0.06), (0.018, 0.11)], Stuff((1.0, 0.62, 0.28), 0.3, 0, 0, 0.9), 8, axis="y", crease=80).moved(x, H - 0.66 - 0.1 * (k % 2), -0.5)]
        lamps.append((x, H - 0.7, -0.5, 0.16))
    return out + fan(0.4, -1.7), lamps


def noodles(rng):
    out, lamps = shell("beige", (0.66, 0.72, 0.62), "white")
    out += [bar(1.5, 0.74, 0.62, INOX, -0.98, 0.43, 0.38), bar(1.56, 0.03, 0.68, INOX, -0.98, 0.81, 0.38)]
    for x, r in ((-1.42, 0.24), (-0.86, 0.2)):
        out += [lathe([(0, 0), (r, 0), (r, 0.40), (r + 0.018, 0.41), (r + 0.018, 0.425), (r - 0.012, 0.42), (r - 0.012, 0.36), (0, 0.36)], INOX, few(20, 0.5), axis="y", crease=40).moved(x, 0.82, 0.38), cyl(r - 0.014, 0.004, Stuff((0.20, 0.09, 0.03), 0.1), x, 1.175, 0.38, 16)]
        out += [bar(0.03, 0.03, 0.09, INOX, x + s * (r + 0.02), 1.12, 0.38) for s in (1, -1)]
    out += put("gas", 0.02, 0, 0.3) + put("gas", -1.72, 0.0, -0.15)
    out += [bar(0.02, 0.5, 0.02, INOX, -0.45 + sx * 0.18, 1.07, 0.38 + sz * 0.3) for sx in (1, -1) for sz in (1, -1)] + [bar(0.4, 0.02, 0.64, INOX, -0.45, 1.32, 0.38)]
    for k in range(few(12)):
        out.append(lathe([(0, 0), (0.06, 0.008), (0.07, 0.03), (0.045, 0.05), (0, 0.052)], Stuff((0.66, 0.63, 0.54), 0.7), 9, axis="y", crease=80).moved(-0.56 + 0.11 * (k % 3), 0.83 + 0.05 * (k // 6), 0.22 + 0.12 * (k % 6 // 3) + 0.1 * (k % 2)))
    for k in range(few(7)):
        out.append(tube([(-1.62 + 0.1 * k, 1.5, 0.12), (-1.62 + 0.1 * k + 0.01, 1.38, 0.13), (-1.62 + 0.1 * k, 1.27, 0.12)], [0.012, 0.03, 0.018], Stuff((0.30, 0.09, 0.05), 0.6), 6, 1))
    for x, z in ((0.9, -0.55), (-0.95, -1.75), (0.95, -2.3)):
        out += table(1.1, 0.62, 0.72, x, z, 0, y=FLOOR)
        for sx in (-0.3, 0.3):
            for sz in (-1, 1):
                out += stool(RED_P if x > 0 else BLUE_P, x + sx, z + sz * 0.5, rng.uniform(-12, 12), 0.45, FLOOR)
        top = 0.72 + FLOOR
        out += [cyl(0.045, 0.13, INOX, x - 0.2, top, z, 9), cyl(0.026, 0.17, Stuff((0.42, 0.03, 0.01), 0.2), x - 0.06, top, z + 0.05, 7), cyl(0.026, 0.17, Stuff((0.04, 0.02, 0.015), 0.2), x + 0.01, top, z - 0.03, 7), cyl(0.05, 0.08, Stuff((0.5, 0.5, 0.48), 0.3), x + 0.13, top, z, 9)]
        out.append(lathe([(0, 0.01), (0.05, 0.012), (0.1, 0.06), (0.105, 0.065), (0.05, 0.0)], WHITE, 14, axis="y", crease=60).moved(x + 0.3, top, z + 0.14))
        if not lite():
            out += [bar(0.004, 0.2, 0.004, Stuff((0.42, 0.25, 0.1), 0.6), x - 0.2 + rng.uniform(-0.02, 0.02), top + 0.13, z + rng.uniform(-0.02, 0.02), 0, rng.uniform(-9, 9), rng.uniform(-9, 9)) for _ in range(6)]
    out.append(printed(0, 1.25, 1.25).moved(-0.6, 1.62, -D + 0.012))
    out.append(printed(1, 0.4, 0.4).turned(yaw=-90).moved(W / 2 - 0.012, 1.75, -1.4))
    out += put("tv", 1.35, 2.15, -D + 0.32, -12) + [bar(0.6, 0.03, 0.4, INOX, 1.35, 2.13, -D + 0.25)] + fridge(rng, 1.45, -D + 0.42)
    out += put("clock", 0.35, 2.35, -D + 0.03)
    return out + fan(0.0, -1.6) + shrine(0.5, -D + 0.24), lamps


def garage(rng):
    out, lamps = shell("concrete", (0.42, 0.50, 0.54), None, (0.46, 0.50, 0.50))
    dark = Stuff((0.42, 0.40, 0.38), 0.75)
    out[0] = flat("concrete", W, D, 0.6, dark).moved(y=FLOOR)
    keep, Q["detail"] = Q["detail"], 0.18 * Q["detail"]
    for n, (pieces, at) in enumerate(cub().values()):
        coat = Stuff((0.32, 0.02, 0.02), 0.2)
        if lite() and n > 1:
            continue
        out += [(p if p.stuff.paint == 0 else p.made_of(coat)).moved(*at).turned(yaw=24).moved(0.55, FLOOR + 0.08, -0.75) for p in pieces if p.uvs is None]
    Q["detail"] = keep
    out += [bar(0.5, 0.08, 0.3, IRON, 0.55, FLOOR + 0.04, -0.78)]
    for k in range(9):
        x, y = -W / 2 + 0.1, 1.5 + 0.62 * (k // 5)
        out += put("tyre", x, y, -0.55 - 0.62 * (k % 5) - 0.3 * (k // 5), 90, 0.92)
    for k in range(5):
        out += put("tyre", 1.36, FLOOR + 0.09 + k * 0.165, -0.45, k * 40, 0.95, pitch=90) if k < 4 else put("tyre", -1.5, FLOOR, 0.35, 70, 0.95, pitch=-12)
    out += put("rim", -0.2, 2.1, -D + 0.1) + put("rim", 0.3, 2.1, -D + 0.1, 0, 1, BARE, 0, 40) + put("rim", 0.8, 2.12, -D + 0.1)
    out += table(1.7, 0.55, 0.82, -0.75, -D + 0.42, 0, "boards", FLOOR) + put("tools", -1.2, 0.86 + FLOOR, -D + 0.42, 8, 0.8) + put("tools", 1.3, FLOOR, -1.9, -70)
    out += shelves(rng, 1.7, 3, -0.8, -D + 0.16, 0, 0.24, 1.35, 0.4, "boards")
    oil = [(0.55, 0.36, 0.03), (0.42, 0.03, 0.02), (0.03, 0.10, 0.34), (0.05, 0.05, 0.05)]
    for k in range(few(9)):
        c = oil[k % 4]
        out += [bar(0.09, 0.2, 0.055, Stuff(c, 0.3), -0.35 + 0.105 * k * (3 if lite() else 1), 0.97 + FLOOR, -D + 0.3), cyl(0.016, 0.04, BLACK, -0.37 + 0.105 * k * (3 if lite() else 1), 1.07 + FLOOR, -D + 0.3, 6)]
    tank = Stuff((0.42, 0.10, 0.03), 0.4)
    out += [lathe([(0, -0.42), (0.12, -0.40), (0.17, -0.34), (0.17, 0.34), (0.12, 0.40), (0, 0.42)], tank, few(16, 0.6), axis="x", crease=50).moved(1.3, 0.34 + FLOOR, -2.75), bar(0.34, 0.2, 0.22, BLACK, 1.35, 0.6 + FLOOR, -2.75), cyl(0.15, 0.05, IRON, 1.05, 0.56 + FLOOR, -2.75, 12)]
    out += [bar(0.05, 0.2, 0.05, IRON, 1.3 + s * 0.28, 0.1 + FLOOR, -2.75 + t * 0.1) for s in (1, -1) for t in (1, -1)]
    out += put("can", 1.6, FLOOR, 0.3, 30) + put("can", 0.05, FLOOR, -2.9, 80) + stool(BLUE_P, -0.35, -0.35, 14, 0.29, FLOOR) + crate(1, -1.45, FLOOR, -1.1, 12) + put("broom", 1.46, FLOOR, -1.2, 80)
    out.append(printed(3, 0.5, 0.5).turned(yaw=-90).moved(W / 2 - 0.012, 1.6, -1.6))
    hose = [(1.6 + 0.16 * np.cos(a), 1.5 + 0.2 * np.sin(a), -2.9 - 0.01 * a) for a in np.linspace(0, 11, 24)]
    out.append(tube(hose, 0.012, Stuff((0.5, 0.05, 0.02), 0.5), 5, 1).moved(0.24, 0, 0))
    return out + fan(-0.1, -2.3), lamps


def tailor(rng):
    out, lamps = shell("beige", (0.70, 0.62, 0.52), None, (0.62, 0.52, 0.40))
    cloths = [("damask", (0.62, 0.05, 0.05)), ("satin", (0.10, 0.14, 0.42)), ("plaid", (1, 1, 1)), ("damask", (0.62, 0.42, 0.08)), ("gingham", (1, 1, 1)), ("satin", (0.50, 0.12, 0.26)), ("weave", (0.18, 0.34, 0.20)), ("damask", (0.06, 0.26, 0.26)), ("satin", (0.64, 0.58, 0.46)), ("weave", (0.42, 0.20, 0.36)), ("damask", (0.70, 0.34, 0.30)), ("satin", (0.08, 0.08, 0.10))]
    deep = 0.36
    for side in (-1, 1):
        rack = []
        for k in range(6):
            y = 0.12 + 0.46 * k
            rack.append(clad(bar(2.9, 0.028, deep, BARE, 0, y, 0), "ply", 3.0, seed=k))
            for j in range(few(17, 0.5)):
                n = few(17, 0.5)
                cloth, tone = cloths[int(rng.integers(len(cloths)))]
                r = 0.074 * (17 / n)
                roll = lathe([(r, -0.17), (r, 0.17), (0.0, 0.17)], BARE, few(7, 0.8), axis="z")
                rack.append(clad(roll, cloth, 0.45, Stuff(tone, 0.95), int(rng.integers(99))).moved(-1.4 + 2.8 * (j + 0.5) / n, y + r + 0.014, 0))
                if not lite() and j % 2:
                    rack.append(clad(lathe([(r, -0.165), (r, 0.165), (0.0, 0.165)], BARE, 6, axis="z"), cloth, 0.45, Stuff(tone, 0.95), int(rng.integers(99))).moved(-1.4 + 2.8 * (j + 0.5) / n + 0.05, y + r * 2.75, 0))
        for sx in (-1.45, 0, 1.45):
            rack.append(clad(bar(0.035, 2.75, deep, BARE, sx, 1.4, 0), "ply", 2.8, seed=8))
        out += [p.turned(yaw=-90 * side).moved(side * (W / 2 - deep / 2), FLOOR, -1.95) for p in rack]
    out += [bar(1.7, 0.02, 0.6, Stuff((0.30, 0.34, 0.35), 0.05), 0, 0.98, -2.35), clad(bar(1.7, 0.9, 0.58, BARE, 0, 0.51, -2.35), "ply", 1.8, seed=4)]
    out += [clad(bar(0.5, 0.05, 0.34, BARE, -0.4, 1.02, -2.35, 12), "damask", 0.6, Stuff((0.66, 0.10, 0.14), 0.9)), clad(bar(0.42, 0.04, 0.3, BARE, 0.3, 1.01, -2.3, -8), "satin", 0.6, Stuff((0.12, 0.30, 0.44), 0.9))]
    for x, tone, z in ((-0.95, (0.62, 0.04, 0.05), 0.1), (-0.42, (0.62, 0.55, 0.46), 0.16), (0.9, (0.08, 0.22, 0.44), 0.1), (1.42, (0.60, 0.30, 0.38), 0.16)):
        out += gown(x, z, tone, rng)
    out += [bar(0.02, 0.02, 0.5, INOX, x, 2.36, 0.0) for x in (-1.7, -0.2, 0.6, 1.7)] + [bar(1.6, 0.022, 0.022, INOX, -0.9, 2.36, 0.13), bar(1.3, 0.022, 0.022, INOX, 1.15, 2.36, 0.13)]
    out.append(wall("paper", 1.4, 2.3, 9, Stuff((0.9, 0.8, 0.7), 1)).moved(0, 0.1, -D + 0.02))
    out += put("clock", 0, 2.6, -D + 0.04)
    return out + fan(0.0, -1.5), lamps


def gown(x, z, tone, rng):
    """A long silk dress on a hanger, facing the street."""
    n = few(18, 0.6)
    a = np.arange(n) / n * 2 * np.pi
    rings = []
    for y, w, d, wave in ((1.98, 0.05, 0.03, 0), (1.95, 0.17, 0.05, 0), (1.80, 0.19, 0.075, 0), (1.62, 0.155, 0.07, 0), (1.52, 0.135, 0.065, 0), (1.30, 0.175, 0.08, 0.004), (0.95, 0.20, 0.085, 0.012), (0.55, 0.225, 0.09, 0.02)):
        r = 1 + wave * 6 * np.cos(a * 5 + x * 9)
        rings.append(np.column_stack([np.cos(a) * w * r, np.full(n, y), np.sin(a) * d * r]))
    body = clad(loft(rings, BARE, (False, False), 80), "satin", 1.5, Stuff(tone, 0.9), int(rng.integers(99)))
    out = [body.moved(x, 0.3, z), tube([(x, 2.36, z), (x, 2.31, z), (x + 0.02, 2.29, z)], 0.004, INOX, 4, 1)]
    out += [clad(tube([(x + s * 0.15, 2.22, z), (x + s * 0.23, 2.0, z), (x + s * 0.25, 1.66, z + 0.02)], [0.045, 0.04, 0.036], BARE, 7, 2), "satin", 1.5, Stuff(tone, 0.9), 3) for s in (1, -1)]
    return out


def lanterns(rng):
    out, lamps = shell("terracotta", (0.60, 0.40, 0.26), None, (0.50, 0.10, 0.06), 1)
    tones = [(1.0, 1.0, 1.0), (1.0, 2.2, 0.9), (1.0, 1.0, 1.0), (0.9, 6.0, 4.0), (0.25, 5.0, 14.0), (1.0, 1.0, 1.0), (1.4, 12.0, 16.0), (0.8, 8.0, 2.0)]
    for k in range(few(46, 0.4)):
        r = rng.uniform(0.11, 0.2)
        x, z = rng.uniform(-W / 2 + 0.25, W / 2 - 0.25), rng.uniform(-3.2, 0.25)
        y = rng.uniform(2.15, 2.85) if abs(x) < 1.0 and z < -0.2 else rng.uniform(1.5, 2.85)
        out += lantern(r, x, y, z, tones[k % len(tones)], 0.62, 0.7 + 0.25 * (k % 3))
        if not lite():
            out.append(bar(0.005, H - y - r, 0.005, ROPE, x, (H + y + r) / 2, z))
        if k % 6 == 0:
            lamps.append((x, y - 0.3, z, 0.22))
    for s in (1, -1):
        out += shelves(rng, 2.6, 3, s * (W / 2 - 0.18), -2.0, -90 * s, 0.32, 0.3, 0.36, "table", True, FLOOR)
        for k in range(few(5, 0.5)):
            strip = Stuff((0.52, 0.02, 0.015), 0.5)
            out += [bar(0.16, 0.9, 0.006, strip, s * (0.75 + 0.2 * k), 2.1, 0.02), bar(0.09, 0.09, 0.008, Stuff((0.75, 0.45, 0.05), 0.4, 0.3), s * (0.75 + 0.2 * k), 2.35, 0.024, 0, 0, 45), bar(0.09, 0.09, 0.008, Stuff((0.75, 0.45, 0.05), 0.4, 0.3), s * (0.75 + 0.2 * k), 2.05, 0.024, 0, 0, 45)]
    out += table(1.7, 0.6, 0.76, 0, -D + 0.5, 0, "table", FLOOR) + [p for k in range(few(7)) for p in packet(k * 9 + 3, 0.2, 0.14 + 0.06 * (k % 3), 0.16, -0.68 + 0.225 * k * (3 if lite() else 1), 0.76 + FLOOR, -D + 0.5, rng.uniform(-8, 8))]
    out += put("chest", -0.9, FLOOR, 0.35, 6, 0.9) + [p for k in range(few(4)) for p in packet(k * 13 + 1, 0.19, 0.2, 0.2, -1.2 + 0.2 * k * (3 if lite() else 1), 0.37, 0.35, 5)]
    out += put("basket", 1.2, FLOOR, 0.3, 0, 1.3)
    return out + shrine(1.3, -D + 0.24), lamps


def grocery(rng):
    out, lamps = shell("beige", (0.62, 0.70, 0.72))
    out += shelves(rng, 3.0, 5, -W / 2 + 0.18, -1.95, 90, 0.32, 0.3, 0.42, "ply", True, FLOOR) + shelves(rng, 2.7, 5, W / 2 - 0.18, -2.15, -90, 0.32, 0.3, 0.42, "ply", True, FLOOR) + shelves(rng, 1.7, 5, -0.55, -D + 0.18, 0, 0.32, 0.3, 0.42, "ply", True, FLOOR)
    out += fridge(rng, 0.85, -D + 0.42)
    glass = Stuff((0.30, 0.34, 0.36), 0.04)
    out += [clad(bar(1.5, 0.8, 0.5, BARE, 0.75, 0.46, -0.2), "ply", 1.6, seed=7), bar(1.54, 0.03, 0.54, glass, 0.75, 0.88, -0.2)] + stocked(rng, 0.1, 1.45, 0.9, -0.15, 0.2, 0.24)
    for k in range(few(5)):
        jar = Stuff([(0.45, 0.06, 0.03), (0.58, 0.40, 0.08), (0.12, 0.30, 0.10), (0.60, 0.55, 0.45), (0.50, 0.18, 0.04)][k], 0.12)
        out += [cyl(0.075, 0.17, jar, 0.12 + 0.17 * k * (3 if lite() else 1), 0.895, -0.36, 9), cyl(0.078, 0.03, RED_P, 0.12 + 0.17 * k * (3 if lite() else 1), 1.065, -0.36, 9)]
    chill = Stuff((0.62, 0.64, 0.66), 0.3)
    out += [bar(1.0, 0.72, 0.62, chill, -1.15, 0.42, 0.42), bar(1.02, 0.05, 0.64, Stuff((0.10, 0.22, 0.42), 0.2), -1.15, 0.8, 0.42), bar(0.94, 0.01, 0.56, glass, -1.15, 0.83, 0.42), printed(2, 0.52, 0.52).moved(-1.15, 0.12, 0.735)]
    out += crate(0, 0.35, 0, 0.35, 4) + crate(0, 0.35, 0.29, 0.35, -5) + crate(1, 0.86, 0, 0.36, 6) + crate(2, 0.86, 0.29, 0.36, -3) + crate(3, 1.42, 0, 0.36, 3)
    for k in range(few(10)):
        out += [cyl(0.03, 0.17, Stuff([(0.05, 0.20, 0.06), (0.22, 0.09, 0.02)][k % 2], 0.12), 1.24 + 0.08 * (k % 5) * (2 if lite() else 1), 0.1, 0.27 + 0.16 * (k // 5), 7), cyl(0.012, 0.09, Stuff((0.22, 0.09, 0.02), 0.12), 1.24 + 0.08 * (k % 5) * (2 if lite() else 1), 0.27, 0.27 + 0.16 * (k // 5), 5)]
    jug = Stuff((0.10, 0.30, 0.50), 0.12)
    for x, y in ((1.72, 0.0), (1.72, 0.42), (0.0, 0.0)):
        out.append(lathe([(0, 0), (0.13, 0.0), (0.135, 0.12), (0.127, 0.14), (0.135, 0.16), (0.135, 0.28), (0.05, 0.37), (0.035, 0.42), (0, 0.42)], jug, few(12, 0.6), axis="y", crease=50).moved(x - 0.06, FLOOR + y, 0.28))
    out.append(bar(3.4, 0.02, 0.02, IRON, 0, 2.42, 0.05))
    for k in range(few(14)):
        x = -1.6 + 3.2 * (k + 0.5) / few(14)
        kind = int(rng.integers(64))
        for j in range(3 if k % 2 else 4):
            e = 0.008
            u, v = ((kind + j * 0) % 8) / 8, (kind // 8) / 8
            wide = 0.13 if not lite() else 0.3
            out.append(patch("labels", wide, 0.17, Stuff((0.95, 0.95, 0.95), 0.5), (u + e, v + e, 0.125 - 2 * e, 0.125 - 2 * e)).turned(pitch=rng.uniform(-6, 6), yaw=rng.uniform(-14, 14)).moved(x, 2.22 - 0.185 * j, 0.05))
            out.append(patch("labels", wide, 0.17, Stuff((0.95, 0.95, 0.95), 0.5), (u + e, v + e, 0.125 - 2 * e, 0.125 - 2 * e)).turned(yaw=180).moved(x, 2.22 - 0.185 * j, 0.045))
    out += put("carton", 0.2, FLOOR, -1.4, 10, 1.1) + put("carton", 0.25, 0.44, -1.42, -14) + put("chair", 0.75, FLOOR, -0.95, 170)
    return out + fan(-0.2, -2.0) + shrine(1.55, -D + 0.24), lamps


def shut(rng):
    """A shop that is closed: steel slats down to the ground."""
    out = [bar(W, FLOOR, 0.3, STONE, 0, FLOOR / 2, -0.12)]
    for k, x in enumerate((-W / 4, W / 4)):
        out.append(wall("rusty" if k else "shutter", W / 2 - 0.06, H - 0.1, 0.8, Stuff((1.0, 1.0, 1.0), 0.95, 0.35, 0.9), (0.2 * k, 0)).moved(x, FLOOR, -0.14))
    out += [bar(0.08, H, 0.1, ALLOY, x, H / 2, -0.12) for x in (-W / 2 + 0.03, 0, W / 2 - 0.03)] + [bar(W, 0.24, 0.14, ALLOY, 0, H - 0.02, -0.1), bar(W - 0.1, 0.06, 0.03, ALLOY, 0, FLOOR + 0.05, -0.12)]
    out += [printed(3, 0.22, 0.22).moved(-1.2, 1.4, -0.128), printed(3, 0.18, 0.18).moved(-0.55, 1.55, -0.128), printed(3, 0.2, 0.2).moved(1.25, 1.3, -0.128)]
    out += [bar(0.05, 0.07, 0.03, Stuff((0.6, 0.4, 0.1), 0.3, 0.9), x, 0.25, -0.1) for x in (-0.9, 0.95)]
    out += put("plant_a", 1.55, 0, 0.35, 60) + put("chair", -1.35, 0, 0.42, 24) + put("bag", 0.5, 0, 0.3, 50) + put("carton", 0.95, 0, 0.32, -14)
    return out, []


def clinic(rng):
    """A bright shop behind an aluminium front: medicine or telephones."""
    out, lamps = shell("beige", (0.86, 0.90, 0.88), None, (0.82, 0.88, 0.88), 2)
    white = Stuff((0.80, 0.82, 0.82), 0.3)
    glass = Stuff((0.36, 0.42, 0.44), 0.04)
    for x, yaw, w in ((-W / 2 + 0.17, 90, 3.0), (W / 2 - 0.17, -90, 3.0), (0, 0, 3.0)):
        z = -D + 0.17 if yaw == 0 else -1.9
        rack = [bar(w, 0.02, 0.3, white, 0, 0.95 + 0.33 * k, 0) for k in range(5)] + [bar(0.03, 2.3, 0.3, white, s * w / 2, 1.2, 0) for s in (1, -1)] + [bar(w, 0.9, 0.34, white, 0, 0.47, 0)]
        for k in range(4):
            rack += stocked(rng, -w / 2 + 0.05, w / 2 - 0.05, 0.965 + 0.33 * k, 0.02, 0.16, 0.24)
        out += [p.turned(yaw=yaw).moved(x, FLOOR, z) for p in rack]
    out += [bar(2.5, 0.5, 0.5, white, -0.3, 0.31, -1.15), bar(2.5, 0.03, 0.54, glass, -0.3, 1.0, -1.15)] + [bar(0.025, 0.42, 0.025, INOX, -0.3 + sx * 1.23, 0.78, -1.15 + sz * 0.25) for sx in (1, -1) for sz in (1, -1)] + stocked(rng, -1.5, 0.9, 0.57, -1.1, 0.2, 0.22) + stocked(rng, -1.5, 0.9, 0.79, -1.1, 0.2, 0.16)
    for x in (-W / 2 + 0.05, -0.95, 0.0, 0.95, W / 2 - 0.05):
        out.append(bar(0.055, H - 0.55, 0.05, ALLOY, x, (H - 0.55) / 2 + FLOOR, -0.02))
    out += [bar(W, 0.07, 0.055, ALLOY, 0, H - 0.55, -0.02), bar(1.85, 0.1, 0.05, ALLOY, -0.95, FLOOR + 0.05, -0.02), bar(0.95, 0.1, 0.05, ALLOY, 1.43, FLOOR + 0.05, -0.02), bar(1.85, 0.04, 0.05, ALLOY, -0.95, 1.05, -0.02), bar(0.95, 0.04, 0.05, ALLOY, 1.43, 1.05, -0.02), bar(0.02, 0.4, 0.04, INOX, 0.1, 1.1, 0.03)]
    out += [printed(2, 0.44, 0.44).moved(-1.4, 1.15, 0.01), printed(3, 0.36, 0.36).moved(1.45, 1.2, 0.01)] + put("plant_b", 1.5, 0, 0.45, 100, 0.9) + put("chair", 0.62, FLOOR, -0.5, 150)
    lamps = [(x, y, z, p * 1.5) for x, y, z, p in lamps]
    return out, lamps


SHOPS = {"bakery": bakery, "orchard": orchard, "coffee": coffee, "noodles": noodles, "garage": garage, "tailor": tailor, "lanterns": lanterns, "grocery": grocery, "shut": shut, "clinic": clinic}
