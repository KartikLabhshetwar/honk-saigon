"""What stands on the pavement, hangs over the road or sits on the roofs. Everything faces +z, toward the road."""
import numpy as np

import tree
from kit import Piece, Stuff, lathe, lattice, loft, shell, tube
from scan import BARE
from yard import (ALLOY, BLACK, BLUE_P, INOX, IRON, MANGOES, ORANGES, PLASTICS, POMELOS, RED_P, ROPE, STONE, TUBE, WHITE, YELLOW_P, bar, clad, crate, cyl, few, heap, here, lamp_tube, lantern,
                  lite, loaf, nest, patch, put, stool, wall)
from fronts import washing

SPAN = 17.3
ACROSS = 15.4
POLE = 8.2
CEMENT = Stuff((0.78, 0.76, 0.72), 0.95)
RUST = Stuff((0.16, 0.07, 0.035), 0.85, 0.3)
GREY_BOX = Stuff((0.30, 0.31, 0.31), 0.55)
CREAM_CLOTH = Stuff((0.70, 0.66, 0.56), 0.92)
DYED = Stuff((0.80, 0.80, 0.80), 0.92, 0.0, 1.0)


def wood_of(parts):
    """The trunk and branches of the scanned tree as pieces, already simplified."""
    out = []
    raw = tree.wood(parts)
    level = "far" if lite() else "near"
    for name, cell in (("trunk", "bark"), ("boughs" if lite() else "branches", "branch")):
        get = lambda k, name=name: raw[f"{name}/{level}/{k}"]
        out.append(Piece(get("points").astype(float), get("tris").astype(np.int64), BARE, here["yard"].sheet.at(cell, get("uvs").astype(float) % 1.0000001), 80))
    return out


def pit(size=1.15):
    """The square of earth that a street tree grows from."""
    e = size / 2
    soil = clad(bar(size - 0.1, 0.05, size - 0.1, BARE, 0, 0.0, 0), "concrete", 2.7, Stuff((0.24, 0.17, 0.11), 1.0), 5)
    rim = [bar(size, 0.09, 0.09, STONE, 0, 0.02, s * e) for s in (1, -1)] + [bar(0.09, 0.09, size, STONE, s * e, 0.02, 0) for s in (1, -1)]
    return [soil, *rim]


def pole(rng, heavy=False):
    """A round concrete pole with its brackets, boxes and coils of spare cable."""
    out = [clad(cyl(0.165, POLE, BARE, 0, 0, 0, 12, 0.105), "concrete", 4.2, CEMENT, 2)]
    for y, w in ((POLE - 0.35, 1.5), (POLE - 1.0, 1.1)):
        out += [bar(w, 0.075, 0.075, IRON, 0, y, 0.15), bar(0.05, 0.05, 0.36, IRON, 0, y, 0.02)]
        n = few(4, 0.5)
        for k in range(n):
            x = -w / 2 + 0.1 + (w - 0.2) * k / max(1, n - 1)
            out.append(lathe([(0, 0), (0.035, 0), (0.05, 0.03), (0.03, 0.05), (0.048, 0.07), (0.026, 0.12), (0, 0.125)], Stuff((0.36, 0.20, 0.12), 0.2), 7, axis="y", crease=50).moved(x, y + 0.035, 0.15))
    out += put("cabinet", 0, 2.55, 0.22, 0, 0.62) + [bar(0.34, 0.46, 0.2, GREY_BOX, 0.02, 4.1, 0.24), bar(0.26, 0.30, 0.16, GREY_BOX, -0.24, 4.75, 0.06, 80), bar(0.2, 0.36, 0.14, BLACK, 0.2, 5.0, 0.16, 12)]
    if heavy:
        out += [clad(cyl(0.29, 0.85, BARE, s * 0.42, POLE - 2.35, 0.3, 12), "wall", 2.0, Stuff((0.34, 0.37, 0.38), 0.6, 0.2), 3) for s in (1, -1)]
        out += [bar(1.7, 0.09, 0.09, IRON, 0, POLE - 2.4, 0.3 + s * 0.2) for s in (1, -1)] + [cyl(0.03, 0.2, Stuff((0.36, 0.20, 0.12), 0.2), s * 0.42 + a, POLE - 1.5, 0.3, 6) for s in (1, -1) for a in (0.12, -0.12)]
    for turns, r, x, y, z, lean in ((7, 0.33, 0.12, 5.75, 0.24, 8), (5, 0.26, -0.28, 5.45, 0.16, -20), (4, 0.4, 0.05, 6.35, 0.28, 0)):
        for k in range(few(turns, 0.3)):
            a = np.linspace(0, 2 * np.pi, 9 if lite() else 15)[:-1]
            q = r * rng.uniform(0.86, 1.12)
            ring = np.column_stack([np.cos(a) * q * rng.uniform(0.7, 1), np.sin(a) * q * rng.uniform(0.95, 1.25), 0.02 * np.sin(a * 2 + k)])
            out.append(tube(ring, 0.011 * (2.2 if lite() else 1), ROPE, 4, 1, closed=True).turned(yaw=rng.uniform(-14, 14), roll=lean).moved(x + rng.uniform(-0.03, 0.03), y, z + k * 0.018))
    for k in range(few(9, 0.35)):
        a = rng.uniform(-1.2, 1.2) + (np.pi / 2)
        x, z = 0.17 * np.cos(a), 0.17 * np.sin(a)
        low = rng.choice([0.0, 2.7, 3.9, 4.4])
        path = [(x * 0.8, 6.9, z * 0.8), (x + rng.uniform(-0.05, 0.05), 5.6, z + 0.02), (x + rng.uniform(-0.04, 0.04), 4.6, z), (x, max(low, 3.0) - 0.0 if low else 3.0, z)] + ([(x, 0.0, z)] if low == 0 else [(x, low, z)])
        out.append(tube(path, 0.012 * (2 if lite() else 1), ROPE, 4, 2))
    out.append(clad(cyl(0.05, 2.6, BARE, 0.18, 0, 0.1, 7), "tin", 2.7, Stuff((0.30, 0.31, 0.31), 0.7, 0.4), 1))
    return out + ([] if lite() else [patch("boards_print", 0.22, 0.22, Stuff((0.9, 0.9, 0.9), 1), (0.504, 0.504, 0.492, 0.492)).moved(0, 1.55, 0.172), patch("labels", 0.18, 0.24, Stuff((0.8, 0.8, 0.8), 1), (0.13, 0.13, 0.11, 0.11)).turned(yaw=58).moved(0.14, 1.75, 0.09)])


def strand(a, b, drop, r, steps, sway=0.0, shift=0.0):
    """One hanging cable between two points."""
    k = np.linspace(0, 1, steps + 1)[:, None]
    path = np.array(a) * (1 - k) + np.array(b) * k
    path[:, 1] -= drop * 4 * k[:, 0] * (1 - k[:, 0])
    path[:, 2] += sway * np.sin(k[:, 0] * np.pi * 3 + shift) * np.sin(k[:, 0] * np.pi)
    return tube(path, r, ROPE, 4, 1, (False, False), crease=100)


def tied(y=0.0):
    """Cords from both ends of a rope over the road to the houses, 3 m behind the kerbs."""
    return [strand((0, y, z), (0, y + 0.45, z + s * 3.3), 0.05, 0.01 * (2 if lite() else 1), 2) for s, z in ((-1, 0), (1, 12))]


def cables(rng):
    """The mass of telephone and power lines between two poles, along x from -SPAN/2 to SPAN/2."""
    out = []
    ends = lambda y, z: ((-SPAN / 2, y, z), (SPAN / 2, y + rng.uniform(-0.12, 0.12), z))
    for k, x in enumerate((-0.65, -0.2, 0.25, 0.65)):
        if not lite() or k % 2:
            out.append(strand(*ends(POLE - 0.2, 0.15 + x * 0.12), rng.uniform(0.25, 0.42), 0.014 * (2 if lite() else 1), 5 if lite() else 9))
    for k in range(5 if lite() else 17):
        y = rng.uniform(5.35, 6.75)
        out.append(strand(*ends(y, 0.2 + rng.uniform(-0.12, 0.14)), 0.3 + rng.gamma(2.0, 0.17), rng.uniform(0.009, 0.019) * (2.2 if lite() else 1), 5 if lite() else 10, rng.uniform(0, 0.09), rng.uniform(0, 6)))
    if not lite():
        for x in (-3.6, 4.4):
            for k in range(4):
                a = np.linspace(0, 2 * np.pi, 13)[:-1]
                q = 0.24 * rng.uniform(0.85, 1.15)
                ring = np.column_stack([np.cos(a) * q, np.sin(a) * q * 1.2, 0 * a])
                out.append(tube(ring, 0.011, ROPE, 4, 1, closed=True).turned(yaw=rng.uniform(-15, 15)).moved(x + rng.uniform(-0.05, 0.05), 5.0, 0.22 + k * 0.02))
        out += [bar(0.13, 0.46, 0.13, BLACK, -6.9, 5.35, 0.24, 0, 0, 88), bar(0.12, 0.4, 0.12, BLACK, 6.6, 5.6, 0.2, 0, 0, 92)]
    return out


def drops(rng):
    """Lines that cross the road from a pole to the houses on the other side, along z."""
    out = []
    for k in range(few(5, 0.5)):
        x, y = rng.uniform(-1.6, 1.6), rng.uniform(5.0, 6.6)
        path = strand((0, POLE - 1.4 - k * 0.12, 0.15), (x * 2.2, y, ACROSS), rng.uniform(0.4, 1.0), 0.011 * (2 if lite() else 1), 5 if lite() else 9)
        out.append(path)
    return out


def lamp(rng):
    """A street lamp on a long arm, fixed to a pole."""
    steel = Stuff((0.42, 0.43, 0.43), 0.5, 0.7)
    out = [tube([(0, 7.0, 0.1), (0, 7.55, 0.5), (0, 7.8, 1.3), (0, 7.86, 2.1)], 0.032, steel, 7, 3), bar(0.13, 0.4, 0.05, steel, 0, 7.0, 0.13)]
    out.append(loft([[(sx * w, 7.86 + h, z) for sx, h in ((1, 0), (0.8, t), (-0.8, t), (-1, 0), (-0.8, -0.03), (0.8, -0.03))] for z, w, t in ((2.0, 0.05, 0.04), (2.15, 0.12, 0.09), (2.6, 0.14, 0.08), (2.78, 0.07, 0.03))], steel, crease=40))
    out.append(bar(0.2, 0.012, 0.42, TUBE, 0, 7.822, 2.4))
    return out


def drape(w, z0, y0, z1, y1, sag, cols, rows, wave=0.0, thick=0.0, stuff=DYED, seed=0.0):
    """A sheet of cloth or tin from the wall out to its front edge."""
    u, v = np.linspace(0, 1, cols + 1), np.linspace(0, 1, rows + 1)
    gu, gv = np.meshgrid(u, v)
    y = y0 + (y1 - y0) * gv - sag * np.sin(gv * np.pi) * (0.55 + 0.45 * np.sin(gu * np.pi * 2 + seed)) + wave * np.sin(gu * w * 9.3 + seed)
    grid = np.stack([(gu - 0.5) * w, y, z0 + (z1 - z0) * gv], -1)
    if thick:
        return shell(grid[::-1], thick, stuff, 80)
    return Piece(grid.reshape(-1, 3), lattice(rows + 1, cols + 1, False)[:, ::-1], stuff, None, 80)


def awning_cloth(rng):
    """A striped shop blind on folding arms with a scalloped edge."""
    w, out = 3.9, []
    n = 7 if lite() else 13
    y0, y1, z1 = 3.02, 2.42, 1.5
    for k in range(n):
        x = -w / 2 + w * (k + 0.5) / n
        stuff = DYED if k % 2 == 0 else CREAM_CLOTH
        strip = drape(w / n, 0.1, y0, z1, y1, 0.035, 1, 2 if lite() else 4, 0, 0.008, stuff, 1.1)
        out.append(strip.moved(x))
        if lite():
            out.append(bar(w / n, 0.2, 0.01, stuff, x, y1 - 0.1, z1))
            continue
        a = np.linspace(0, np.pi, 6)
        edge = np.column_stack([-np.cos(a) * w / n / 2, -0.15 - 0.09 * np.sin(a)])
        ring = np.vstack([[(-w / n / 2, 0)], edge, [(w / n / 2, 0)]])
        front, back = np.column_stack([ring, np.full(len(ring), 0.004)]), np.column_stack([ring, np.full(len(ring), -0.004)])
        out.append(loft([back, front], stuff, crease=30).moved(x, y1 + 0.005, z1 + 0.012))
    out += [bar(w + 0.04, 0.05, 0.05, ALLOY, 0, y1 + 0.005, z1), bar(w + 0.06, 0.13, 0.13, ALLOY, 0, y0 + 0.02, 0.08)]
    return out + ([] if lite() else [bar(0.03, 0.03, 1.5, ALLOY, s * 1.5, 2.66, 0.8, 0, 20) for s in (1, -1)])


def awning_tin(rng):
    """A corrugated steel canopy on angle-iron brackets."""
    sheet = Stuff((0.62, 0.66, 0.68), 0.95, 0.55, 0.75)
    w, z1, y0, y1 = 4.0, 1.75, 3.05, 2.62
    slope = float(np.degrees(np.arctan2(y0 - y1, z1)))
    top = wall("tin", w, np.hypot(z1, y0 - y1), 9, sheet).turned(pitch=-90 + slope)
    under = wall("tin", w, np.hypot(z1, y0 - y1), 9, Stuff((0.30, 0.31, 0.32), 0.95, 0.4)).turned(pitch=90 + slope)
    out = [top.moved(0, y1, z1 + 0.05), under.moved(0, y0 - 0.012, 0.05), bar(w, 0.05, 0.02, sheet, 0, y1, z1 + 0.05)]
    out += [bar(w, 0.05, 0.05, IRON, 0, y0 - 0.06, 0.08), bar(w, 0.05, 0.05, IRON, 0, y1 - 0.03, z1 - 0.05)]
    for x in ((-1.8, 1.8) if lite() else (-1.85, -0.6, 0.6, 1.85)):
        out += [bar(0.04, 0.04, z1, IRON, x, (y0 + y1) / 2 - 0.045, z1 / 2 + 0.05, 0, slope), bar(0.035, 0.035, 1.05, IRON, x, 2.55, 0.5, 0, -28)]
    return out


def awning_tarp(rng):
    """A sagging tarpaulin tied to the front with rope."""
    w = 3.9
    out = [drape(w, 0.06, 3.0, 1.7, 2.5, 0.12, 6 if lite() else 16, 3 if lite() else 8, 0.012, 0.006, DYED, 0.7)]
    out += [bar(w + 0.1, 0.035, 0.035, INOX, 0, 2.5, 1.72), bar(0.03, 0.03, 1.75, INOX, -w / 2, 2.72, 0.88, 0, 16), bar(0.03, 0.03, 1.75, INOX, w / 2, 2.72, 0.88, 0, 16)]
    if not lite():
        out += [tube([(x, 2.5, 1.72), (x * 1.02, 2.9, 0.9), (x * 1.04, 3.35, 0.05)], 0.006, Stuff((0.5, 0.45, 0.3), 0.9), 4, 2) for x in (-1.9, 1.9)]
        out.append(drape(w, 1.72, 2.5, 1.735, 2.22, 0.0, 16, 2, 0.0, 0.004, DYED, 2.0))
    return out


def parasol(x, y, z, r, a=DYED, b=CREAM_CLOTH, tall=2.3):
    """A street umbrella with coloured wedges."""
    out = [cyl(0.024, tall + 0.1, INOX, x, y, z, 7)]
    n = 8
    for k in range(n):
        t0, t1 = k / n * 2 * np.pi, (k + 1) / n * 2 * np.pi
        rows = 2 if lite() else 5
        grid = []
        for i in range(rows + 1):
            q = i / rows
            grid.append([(np.sin(t) * r * q * (1 - 0.045 * q * np.sin((t - t0) / (t1 - t0) * np.pi)), tall - 0.52 * (q ** 1.55) - 0.05 * q * np.sin((t - t0) / (t1 - t0) * np.pi), np.cos(t) * r * q * (1 - 0.045 * q * np.sin((t - t0) / (t1 - t0) * np.pi))) for t in np.linspace(t0, t1, 2 if lite() else 5)])
        grid.append([(px * 1.004, py - 0.16, pz * 1.004) for px, py, pz in grid[-1]])
        out.append(shell(np.array(grid) + [x, y, z], 0.006, a if k % 2 else b, 50))
        if not lite():
            out.append(bar(0.008, 0.008, r * 1.06, INOX, *(np.array([np.sin(t0), 0, np.cos(t0)]) * r / 2 + [x, y + tall - 0.24, z]), np.degrees(t0), 28.0))
    return out


def tyre_wheel(x, z, r=0.27):
    """A cart's spoked wheel, seen from the side of the cart."""
    out = [lathe([(r - 0.045, -0.02), (r, -0.015), (r, 0.015), (r - 0.045, 0.02)], BLACK, 18, axis="x", shut=True), lathe([(r - 0.05, -0.012), (r - 0.04, 0.012)], INOX, 18, axis="x", shut=True), lathe([(0, -0.05), (0.03, -0.05), (0.03, 0.05), (0, 0.05)], INOX, 8, axis="x")]
    if not lite():
        out += [bar(0.006, r * 1.8, 0.006, INOX, 0, 0, 0, 0, a) for a in range(0, 180, 30)]
    return [p.moved(x, r, z) for p in out]


def cart_bread(rng):
    """The stainless sandwich cart that waits on every corner, with stools round it."""
    out = [bar(1.65, 0.62, 0.72, INOX, 0, 0.72, 0), bar(1.72, 0.03, 0.8, INOX, 0, 1.04, 0), bar(1.6, 0.025, 0.7, INOX, 0, 1.62, 0)]
    out += [p for s in (1, -1) for z in (-0.28, 0.28) for p in tyre_wheel(s * 0.84, z)]
    out.append(patch("boards_print", 0.62, 0.52, Stuff((0.95, 0.95, 0.95), 1), (0.004, 0.504, 0.492, 0.492)).moved(-0.42, 0.45, 0.365))
    out.append(patch("boards_print", 0.55, 0.5, Stuff((0.95, 0.95, 0.95), 1), (0.004, 0.004, 0.492, 0.492)).moved(0.4, 0.46, 0.365))
    out += [bar(0.022, 0.58, 0.022, INOX, s * 0.8, 1.33, z) for s in (1, -1) for z in (0.34, -0.34)] + [bar(1.6, 0.02, 0.42, INOX, 0, 1.32, 0.1)]
    out += [loaf(rng, -0.62 + 0.09 * (k % 13), 1.085 + 0.066 * (k // 13), 0.14 + rng.uniform(-0.03, 0.03), 90 + rng.uniform(-10, 10)) for k in range(few(26))]
    tones = [(0.34, 0.12, 0.06), (0.10, 0.26, 0.05), (0.60, 0.24, 0.03), (0.45, 0.03, 0.02), (0.60, 0.50, 0.34)]
    out += [bar(0.2, 0.05, 0.3, INOX, -0.5 + 0.25 * k, 1.35, 0.1) for k in range(5)] + [bar(0.17, 0.02, 0.26, Stuff(c, 0.6), -0.5 + 0.25 * k, 1.38, 0.1) for k, c in enumerate(tones)]
    out += [cyl(0.03, 0.17, Stuff(c, 0.2), 0.3 + 0.08 * k, 1.635, 0.1, 7) for k, c in enumerate(((0.45, 0.02, 0.01), (0.05, 0.03, 0.02), (0.55, 0.35, 0.04)))] + [cyl(0.1, 0.2, INOX, -0.5, 1.635, 0, 11)]
    out += put("bag", -0.95, 0, 0.62, 30, 0.7) + parasol(0.55, 0.9, -0.2, 1.35)
    for x, z, k in ((-1.35, 0.62, 0), (-0.8, 1.0, 1), (0.35, 0.98, 2), (1.25, 0.55, 3), (1.45, -0.1, 4)):
        out += stool(PLASTICS[k % len(PLASTICS)], x, z, rng.uniform(-30, 30), 0.29)
    return out + lamp_tube(0, 1.6, 0.3, 1.1), [(0, 1.5, 0.3, 0.5), (0, 1.75, 0.5, 0.35)]


def cart_fruit(rng):
    """A bicycle cart piled with fruit under a tilted parasol."""
    out = [clad(bar(1.7, 0.05, 1.0, BARE, 0, 0.78, 0), "ply", 1.8, seed=2), clad(bar(1.7, 0.16, 0.03, BARE, 0, 0.86, 0.5), "boards", 1.8, seed=3), clad(bar(1.7, 0.16, 0.03, BARE, 0, 0.86, -0.5), "boards", 1.8, seed=4)]
    out += [clad(bar(0.03, 0.16, 1.0, BARE, s * 0.85, 0.86, 0), "boards", 1.8, seed=5) for s in (1, -1)] + [bar(1.7, 0.05, 0.05, IRON, 0, 0.72, z) for z in (0.42, -0.42)] + [bar(0.04, 0.45, 0.04, IRON, s * 0.6, 0.5, z) for s in (1, -1) for z in (0.42, -0.42)]
    out += [p for s in (1, -1) for p in tyre_wheel(s * 0.92, 0, 0.33)] + [bar(0.05, 0.75, 0.05, IRON, -0.7, 0.36, -0.45), bar(0.05, 0.75, 0.05, IRON, 0.7, 0.36, -0.45)]
    for k, (fruit, size, stuff) in enumerate((("round", 0.13, POMELOS), ("lychee", 0.05, BARE), ("round", 0.085, ORANGES), ("lime", 0.065, BARE), ("mango", 0.11, MANGOES), ("pear", 0.1, BARE))):
        x, z = -0.55 + 0.55 * (k % 3), 0.24 - 0.48 * (k // 3)
        out += nest(x, 0.805, z, 0.5, 0.42) + [p.moved(x, 0, z) for p in heap(rng, fruit, 0.44, 0.38, 0.86, 12 if size > 0.08 else 20, size, stuff)]
    out += [bar(0.02, 0.6, 0.02, IRON, 0.8, 1.2, -0.45), bar(0.3, 0.02, 0.02, IRON, 0.66, 1.48, -0.45), bar(0.22, 0.03, 0.18, INOX, 0.55, 1.22, -0.45)]
    out += parasol(-0.2, 0.75, -0.3, 1.45, YELLOW_P, Stuff((0.70, 0.12, 0.08), 0.9), 1.95) + put("basket", 1.2, 0, 0.4, 0, 1.4) + put("basket", 1.25, 0, -0.15, 40, 1.3) + stool(BLUE_P, -1.25, -0.2, 14, 0.29)
    out += [p.moved(1.2, 0, 0.4) for p in heap(rng, "lime", 0.34, 0.3, 0.28, 12, 0.06)]
    return out, [(0.0, 1.9, 0.2, 0.4)]


def seats(rng):
    """Low tables and stools set out on the pavement."""
    out = []
    for x, z in ((-0.75, 0.05), (0.8, -0.1)):
        tone = BLUE_P if x < 0 else RED_P
        out += [bar(0.56, 0.03, 0.56, tone, x, 0.44, z)] + [bar(0.035, 0.43, 0.035, tone, x + sx * 0.23, 0.215, z + sz * 0.23) for sx in (1, -1) for sz in (1, -1)]
        for a in (10, 100, 190, 285):
            t = np.radians(a + rng.uniform(-12, 12))
            out += stool(PLASTICS[int(rng.integers(6))], x + 0.5 * np.sin(t), z + 0.5 * np.cos(t), a, 0.29)
        if not lite():
            out += [cyl(0.034, 0.12, Stuff((0.10, 0.045, 0.02), 0.08), x + 0.1, 0.455, z + 0.05, 9, 0.038), cyl(0.034, 0.11, Stuff((0.42, 0.22, 0.08), 0.08), x - 0.12, 0.455, z - 0.04, 9, 0.038), cyl(0.05, 0.13, INOX, x + 0.02, 0.455, z - 0.16, 9)]
    return out


def pots(rng):
    """Plants in pots along the front of a house."""
    out = []
    for k, (name, size, pot) in enumerate((("plant_a", 0.95, False), ("broad", 0.95, True), ("striped", 1.4, True), ("plant_b", 0.9, False), ("bloom", 1.5, True), ("money_tree", 0.8, False))):
        x, z = -1.35 + 0.54 * k, rng.uniform(-0.08, 0.08)
        lift = 0.0
        if pot:
            glaze = [Stuff((0.95, 0.9, 0.85), 0.9), Stuff((0.45, 0.62, 0.8), 0.55), Stuff((0.75, 0.75, 0.75), 0.9)][k % 3]
            out += put("clay", x, 0, z, 0, 1.55, glaze)
            lift = 0.26
        out += put(name, x, lift, z, 73 * k, size)
    return out


def junk(rng):
    """A bin, crates and bags put out by a shop."""
    out = crate(3, -0.7, 0, 0, 5) + crate(1, -0.7, 0.29, 0.01, -4) + crate(0, -0.7, 0.58, 0.0, 3) + put("carton", 0.0, 0, 0.02, 12, 1.2) + put("carton", 0.02, 0.44, 0.0, -20, 0.95) + put("bag", 0.45, 0, 0.12, 40, 1.05) + put("bag", 0.55, 0, -0.22, 120, 0.9)
    bin_ = Stuff((0.03, 0.17, 0.08), 0.5)
    out += [loft([[(sx * w, y, sz * d) for sx, sz in ((1, 1), (-1, 1), (-1, -1), (1, -1))] for y, w, d in ((0.06, 0.2, 0.2), (0.9, 0.26, 0.29))], bin_, crease=20).moved(1.05, 0, 0), bar(0.56, 0.05, 0.64, bin_, 1.05, 0.94, 0.0, 0, 4), bar(0.5, 0.03, 0.03, bin_, 1.05, 0.95, -0.36)]
    out += [lathe([(0, -0.03), (0.1, -0.03), (0.1, 0.03), (0, 0.03)], BLACK, 12, axis="x").moved(1.05 + s * 0.22, 0.1, -0.2) for s in (1, -1)]
    return out + put("can", -1.2, 0, 0.1, 30) + put("broom", -1.3, 0, -0.2, 10)


def box(rng):
    """A telephone company's cabinet on its plinth."""
    return [clad(bar(0.95, 0.14, 0.5, BARE, 0, 0.07, 0), "concrete", 2.7, CEMENT, 1)] + put("cabinet", 0, 0.14, 0, 0, 1.15)


def car(rng):
    """A car asleep under its cover."""
    return put("car", 0, 0, 0, 90)


def tank(rng):
    """A stainless water tank lying on its stand on a roof."""
    r, long = 0.56, 1.5
    body = lathe([(0, -long / 2 - 0.12), (r * 0.55, -long / 2 - 0.09), (r * 0.9, -long / 2 - 0.02), (r, -long / 2 + 0.06), *[p for k in range(4) for p in ((r, -long / 2 + 0.2 + k * 0.32), (r + 0.014, -long / 2 + 0.24 + k * 0.32), (r, -long / 2 + 0.28 + k * 0.32))], (r, long / 2 - 0.06), (r * 0.9, long / 2 + 0.02), (r * 0.55, long / 2 + 0.09), (0, long / 2 + 0.12)], Stuff((0.66, 0.67, 0.68), 0.24, 1.0), few(26, 0.45), axis="x", crease=35)
    out = [body.moved(0, 1.2, 0), cyl(0.2, 0.09, INOX, 0, 1.74, 0, 14), cyl(0.03, 0.5, WHITE, 0.6, 0.2, 0.42, 6)]
    out += [bar(0.05, 0.75, 0.05, IRON, sx * 0.55, 0.375, sz * 0.42) for sx in (1, -1) for sz in (1, -1)] + [bar(1.35, 0.05, 0.05, IRON, 0, 0.74, sz * 0.42) for sz in (1, -1)] + [bar(0.05, 0.05, 0.9, IRON, sx * 0.55, 0.74, 0) for sx in (1, -1)]
    return out + ([] if lite() else [bar(0.035, 0.035, 1.35, IRON, sx * 0.55, 0.4, 0, 0, 38) for sx in (1, -1)] + [tube([(0.6, 0.75, 0.2), (0.6, 0.45, 0.42), (0.6, 0.02, 0.42)], 0.02, WHITE, 6, 2)])


def shed(rng):
    """A sheet-steel roof on posts over the terrace, with washing under it."""
    w, d = 3.7, 3.4
    tint = Stuff((0.50, 0.52, 0.54), 0.95, 0.45, 0.8)
    slope = 9
    top = wall("tin", w, d, 9, tint).turned(pitch=-90 + slope).moved(0, 2.2, 0.35)
    under = wall("old_tin", w, d, 9, Stuff((0.42, 0.40, 0.38), 1.0, 0.3)).turned(pitch=90 + slope).moved(0, 2.2 + np.sin(np.radians(slope)) * d - 0.012, 0.35 - np.cos(np.radians(slope)) * d)
    out = [top, under, bar(w, 0.06, 0.02, tint, 0, 2.2, 0.35)]
    out += [bar(0.06, 2.2 + 0.5 * k, 0.06, IRON, s * 1.75, 1.1 + 0.25 * k, 0.2 - 3.0 * k) for s in (1, -1) for k in (0, 1)] + [bar(w, 0.05, 0.05, IRON, 0, 2.15 + 0.48 * k, 0.2 - 3.0 * k) for k in (0, 1)]
    return out + washing(3.2, 1.85, 0.1, 6, rng) + put("chair", 1.0, 0, -0.9, 200)


def garden(rng):
    """Pots along the edge of a roof."""
    out = put("money_tree", -1.4, 0, 0, 0, 1.0) + put("plant_a", -0.75, 0, 0.05, 50, 0.95) + put("bloom", -0.15, 0.2, 0, 0, 1.6) + put("clay", -0.15, 0, 0, 0, 1.3) + put("broad", 0.45, 0.2, 0.05, 90, 1.1) + put("clay", 0.45, 0, 0.05, 0, 1.3) + put("plant_b", 1.1, 0, 0, 10, 1.0)
    return out + put("bloom", 1.6, 0.05, 0.12, 100, 1.5, Stuff((1.35, 0.72, 1.0), 1.0))


def festoon(rng):
    """A rope of silk lanterns across the road, along z from 0 to 12."""
    out, drop, long = [strand((0, 0, 0), (0, 0, 12), 1.0, 0.012 * (2 if lite() else 1), 5 if lite() else 12), *tied()], 1.0, 12.0
    lamps = []
    for k in range(7):
        q = (k + 0.7) / 7.4
        y = -drop * 4 * q * (1 - q)
        tone = (1.0, 2.6, 0.9) if k % 3 == 1 else (1.0, 1.0, 1.0)
        out += lantern(0.3, 0, y - 0.42, q * long, tone, 0.7, 0.86)
        out.append(bar(0.01, 0.16, 0.01, ROPE, 0, y - 0.08, q * long))
    return out, lamps


def flag(rng):
    """The national flag on a slanted stick over a door."""
    red, gold = Stuff((0.56, 0.008, 0.012), 0.85), Stuff((0.85, 0.52, 0.01), 0.8)
    cols, rows = (3, 2) if lite() else (12, 6)
    u, v = np.meshgrid(np.linspace(0, 1, cols + 1), np.linspace(0, 1, rows + 1))
    w, h = 1.05, 0.7
    deep = lambda a, b: 0.055 * np.sin(a * 7.5 + b * 2.2) * a + 0.03 * np.sin(a * 3 + 1)
    cloth = shell(np.stack([deep(u, v), (0.5 - v) * h - 0.22 * u ** 2, u * w], -1), 0.004, red, 80)
    out = [cloth]
    for side in (1, -1):
        a = np.arange(10) / 10 * 2 * np.pi
        r = np.where(np.arange(10) % 2 == 0, 0.2, 0.078)
        pu, pv = 0.5 + r * np.sin(a) / w, 0.5 - r * np.cos(a) / h
        rim = np.column_stack([deep(pu, pv) + side * 0.006, (0.5 - pv) * h - 0.22 * pu ** 2, pu * w])
        hub = np.array([[deep(0.5, 0.5) + side * 0.006, -0.055, 0.5 * w]])
        t = np.array([[10, k, (k + 1) % 10] for k in range(10)])
        out.append(Piece(np.vstack([rim, hub]), t if side > 0 else t[:, ::-1], gold))
    out = [p.moved(0, -h / 2 - 0.02, 0.0) for p in out]
    stick = bar(0.024, 0.024, 1.75, Stuff((0.42, 0.28, 0.14), 0.7), 0, 0, 0.45)
    return [p.turned(pitch=-38).moved(0, 2.75, 0.55) for p in (*out, stick)] + [bar(0.05, 0.12, 0.06, IRON, 0, 2.4, 0.05)]


def ramp(rng):
    """A jump that the street has built from old boards, drinks crates and bricks in the middle of the road; it rises from both ends along z."""
    run, top, wide, high, thick = 2.6, 0.6, 1.6, 0.6, 0.03
    lean, long = float(np.degrees(np.arctan2(high, run))), float(np.hypot(run, high))
    red, chalk, gold = Stuff((0.62, 0.03, 0.02), 0.75), Stuff((0.85, 0.83, 0.76), 0.8), Stuff((1.0, 0.56, 0.03), 0.8)
    wood = lambda: Stuff(tuple(np.array([1.0, 0.94, 0.84]) * rng.uniform(0.72, 1.0)), 0.95)
    lie = lambda piece, s: piece.turned(pitch=s * lean).moved(0, high, s * top / 2)
    board = lambda w, d: loft([[(x * d / 2, y * thick / 2, z) for x, y in ((1, 1), (-1, 1), (-1, -1), (1, -1))] for z in (-w / 2, 0.16 - w / 2, w / 2 - 0.16, w / 2)], BARE, crease=20)
    plank = lambda w, d, k: clad(board(w, d), "ply", 1.7, wood(), k).turned(yaw=90 + rng.uniform(-0.7, 0.7))
    out = [plank(wide, top / 3 - 0.008, k).moved(0, high - thick / 2, (k - 1) * top / 3) for k in range(3)]
    n, rail = few(12, 0.4), few(9, 0.5)
    for s in (1, -1):
        step = long / n
        out += [lie(plank(wide + rng.uniform(-0.05, 0.03), step - 0.01, 5 + k).moved(rng.uniform(-0.012, 0.012), -thick / 2 - rng.uniform(0, 0.004), s * (k + 0.5) * step), s) for k in range(n)]
        out += [lie(clad(bar(0.06, 0.08, long - 0.25, BARE, x, -thick - 0.04, s * long / 2), "boards", 2.7, Stuff((0.5, 0.42, 0.34), 1.0), 3), s) for x in (-0.68, 0, 0.68)]
        for side in (1, -1):
            out += [lie(bar(0.055, 0.06, long / rail - 0.004, red if k % 2 else chalk, side * (wide / 2 - 0.02), 0.028, s * (k + 0.5) * long / rail), s) for k in range(rail)]
        for down in (0.75, 1.45):
            out += [lie(bar(0.62, 0.004, 0.13, gold, side * 0.27, 0.003, s * (down + 0.16), side * s * -32), s) for side in (1, -1)]
        for x in (-0.55, 0.55):
            brick = lambda: Stuff(tuple(np.array([0.62, 0.24, 0.14]) * rng.uniform(0.7, 1.2)), 1.0)
            if lite():
                out.append(bar(0.24, 0.2, 0.24, Stuff((0.2, 0.08, 0.05), 0.9), x, 0.1, s * 1.45))
                continue
            for level in range(3):
                turn = 90 * (level % 2) + rng.uniform(-6, 6)
                out += [clad(bar(0.22, 0.063, 0.105, BARE), "concrete", 1.2, brick(), level * 2 + k).moved(0, 0, (k - 0.5) * 0.115).turned(yaw=turn).moved(x, 0.032 + level * 0.066, s * 1.45) for k in range(2)]
    for side in (1, -1):
        out += [bar(0.055, 0.06, top / 2 - 0.004, chalk if k else red, side * (wide / 2 - 0.02), high + 0.028, (k - 0.5) * top / 2) for k in range(2)]
    for k, x in enumerate((-0.5, 0.0, 0.5)):
        out += crate(k + 1, x, 0, 0.02, 90 + rng.uniform(-5, 5), 0.84) + crate(k, x + 0.02, 0.246, -0.01, 90 + rng.uniform(-5, 5), 0.84)
    cane, bulb = Stuff((0.50, 0.38, 0.17), 0.7), Stuff((1.0, 0.62, 0.22), 0.35, 0.0, 0.0, 1.0)
    for side in (1, -1):
        x = side * (wide / 2 + 0.05)
        out.append(cyl(0.017, 1.85, cane, x, 0, 0, 7, 0.013))
        flap = np.linspace(0, 1, 2 if lite() else 6)
        grid = np.array([[(x + side * (0.02 + 0.36 * a), 1.83 - 0.05 * a - (0.25 - 0.17 * a) * b - 0.04 * a * a, 0.035 * np.sin(a * 6 + side)) for a in flap] for b in (0.0, 0.5, 1.0)])
        out.append(shell(grid, 0.004, red, 80))
        out += [lathe([(0, 0), (0.035, 0.02), (0.042, 0.055), (0.025, 0.095), (0, 0.1)], bulb, few(10, 0.6), axis="y", crease=80).moved(x - side * 0.05, 1.12, 0.03), cyl(0.024, 0.05, BLACK, x - side * 0.05, 1.215, 0.03, 7)]
    return out, [(side * 0.72, 1.16, 0.03, 0.55) for side in (1, -1)]


OUTSIDE = {"pole": pole, "polebig": lambda rng: pole(rng, True), "cables": cables, "drops": drops, "lamp": lamp, "blind": awning_cloth, "canopy": awning_tin, "tarp": awning_tarp, "cartbread": cart_bread, "cartfruit": cart_fruit,
           "seats": seats, "pots": pots, "junk": junk, "box": box, "car": car, "tank": tank, "shed": shed, "garden": garden, "festoon": festoon, "flag": flag, "ramp": ramp}
