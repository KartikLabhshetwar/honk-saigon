"""Hats, helmets, masks, sandals and bags that no clothes pack has, built in metres around a finished body."""
from dataclasses import dataclass

import numpy as np
from scipy import ndimage
from scipy.interpolate import CubicSpline
from scipy.spatial import cKDTree

from human import BONES, Part, normals

TAU = np.pi * 2


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def one(bone, count):
    out = np.zeros((count, len(BONES)))
    out[:, BONES.index(bone)] = 1
    return out


def sheet(name, points, image, weights, closed=False, span=(1.0, 1.0), **looks):
    """A surface through a table of points, with its image laid from corner to corner."""
    rows, cols = points.shape[:2]
    wide = cols + (1 if closed else 0)
    u, v = np.meshgrid(np.linspace(0, span[0], wide), np.linspace(0, span[1], rows))
    faces = []
    for r in range(rows - 1):
        for c in range(wide - 1):
            ids = [(r, c), (r, c + 1), (r + 1, c + 1), (r + 1, c)]
            faces.append([(y * cols + x % cols, y * wide + x) for y, x in ids])
    flat = points.reshape(-1, 3)
    held = one(weights, len(flat)) if isinstance(weights, str) else weights
    return Part(name, flat, np.stack([u.ravel(), v.ravel()], -1), faces, held, image, **looks)


def face_out(part, centre=None, inward=False):
    """Turns a surface so that it is seen from outside, or from inside, a centre."""
    corners = part.points[[[f[k][0] for k in (0, 1, 2)] for f in part.faces]]
    normal = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
    away = corners.mean(1) - (part.points.mean(0) if centre is None else centre)
    if ((normal * away).sum() > 0) == inward:
        part.faces = [f[::-1] for f in part.faces]
    return part


def tube(name, path, radius, image, weights, sides=6, closed=False, **looks):
    """A round cord along a path; radius may change along it."""
    path = np.asarray(path, float)
    n = len(path)
    ahead = np.roll(path, -1, 0) - np.roll(path, 1, 0) if closed else np.gradient(path, axis=0)
    ahead = unit(ahead)
    side = np.cross(ahead[0], [0.31, 0.93, 0.2])
    rings = []
    for k in range(n):
        side = unit(side - ahead[k] * (side @ ahead[k]))
        up = np.cross(ahead[k], side)
        a = np.linspace(0, TAU, sides, endpoint=False)
        r = radius[k] if np.ndim(radius) else radius
        rings.append(path[k] + r * (np.cos(a)[:, None] * side + np.sin(a)[:, None] * up))
    if closed:
        rings.append(rings[0])
    around = sheet(name, np.array(rings), image, weights, closed=True, **looks)
    middle = np.repeat(np.concatenate([path, path[:1]]) if closed else path, sides, 0)
    f = around.faces[0]
    p = around.points[[c[0] for c in f]]
    if np.cross(p[1] - p[0], p[2] - p[0]) @ (p.mean(0) - middle[[c[0] for c in f]].mean(0)) < 0:
        around.faces = [q[::-1] for q in around.faces]
    return around


def plain(colour, noise=0.04, size=48, seed=1):
    """A small image of one colour with a little unevenness."""
    grain = 1 + (np.random.default_rng(seed).random((size, size, 1)) - 0.5) * noise * 2
    return np.clip(np.ones((size, size, 3)) * np.array(colour) * grain, 0, 1)


def smooth_noise(rng, height, width, scale):
    """Soft noise around 0 that repeats at its edges."""
    total = np.zeros((height, width))
    for octave in range(4):
        f = 2 ** octave
        rows, cols = max(2, int(height / scale[0] * f)), max(2, int(width / scale[1] * f))
        grid = rng.random((rows, cols)) - 0.5
        y, x = np.arange(height) * rows / height, np.arange(width) * cols / width
        y0, x0 = y.astype(int), x.astype(int)
        fy, fx = (y - y0)[:, None], (x - x0)[None]
        fy, fx = fy * fy * (3 - 2 * fy), fx * fx * (3 - 2 * fx)
        g = lambda dy, dx: grid[(y0 + dy) % rows][:, (x0 + dx) % cols]
        total += ((g(0, 0) * (1 - fx) + g(0, 1) * fx) * (1 - fy) + (g(1, 0) * (1 - fx) + g(1, 1) * fx) * fy) / f
    return total


@dataclass
class Skull:
    """The egg that a head's upper half fills, in metres."""

    centre: np.ndarray
    radii: np.ndarray
    eyes: float
    chin: np.ndarray

    def shell(self, around, up, grow=0.0):
        """A point on the egg: around is 0 at the face, up is 0 at the brow and a quarter turn at the crown."""
        r = self.radii + grow
        c = np.cos(up)
        return self.centre + np.stack([np.sin(around) * c * r[0], np.sin(up) * r[1], np.cos(around) * c * r[2]], -1)


def skull(points, spot):
    """Measures the head of a body given in metres."""
    eyes = spot("joint-l-eye")[1]
    near = points[(points[:, 1] > eyes + 0.028) & (np.abs(points[:, 0]) < 0.2)]
    top = near[:, 1].max()
    front, back = near[:, 2].max(), near[:, 2].min()
    centre = np.array([0, eyes + 0.028, (front + back) / 2])
    radii = np.array([np.abs(near[:, 0]).max(), top - centre[1], (front - back) / 2])
    lips = spot("joint-mouth")[1]
    face = points[(np.abs(points[:, 0]) < 0.012) & (points[:, 1] < lips - 0.012) & (points[:, 1] > lips - 0.075)]
    under = face[face[:, 2] > face[:, 2].max() - 0.028]
    return Skull(centre, radii, eyes, under[np.argmin(under[:, 1])])


def tuck(part, head, grow, above):
    """Presses hair flat under a hat: points above a height stay inside a thin shell round the head."""
    d = (part.points - head.centre) / (head.radii + grow)
    r = np.linalg.norm(d, axis=1)
    over = (r > 1) & (part.points[:, 1] > above(part.points))
    part.points[over] = head.centre + d[over] / r[over][:, None] * (head.radii + grow)
    return part


def rim_drop(around, front, side, back):
    """How far below the brow a rim runs, blended from front to side to back."""
    c = np.cos(around)
    return side + (front - side) * np.maximum(c, 0) ** 1.5 + (back - side) * np.maximum(-c, 0) ** 1.2


def helmet(head, image, visor=True, grow=0.024, drop=(-0.004, 0.024, 0.052)):
    """An open half helmet with a rubber edge, a lining, a short peak and a strap under the chin."""
    around = np.linspace(-np.pi, np.pi, 33)[:-1] + np.pi / 32
    low = -np.arcsin(np.clip(rim_drop(around, *drop) / (head.radii[1] + grow), -1, 1))
    rows = np.linspace(0, 1, 11)[:, None] ** 0.92
    up = low[None] + (np.pi / 2 - 0.02 - low[None]) * rows
    outer = head.shell(np.broadcast_to(around, up.shape), up, grow)
    shell = face_out(sheet("helmet", outer, image, "Head", closed=True, rough=0.22, density=1.1), head.centre)
    lip = [head.shell(around, low - 0.03, grow - 0.004), head.shell(around, low - 0.045, grow + 0.003), head.shell(around, low + 0.03, grow + 0.0035), head.shell(around, low + 0.05, grow)]
    edge = face_out(sheet("helmet_edge", np.array(lip), plain((0.05, 0.05, 0.055)), "Head", closed=True, rough=0.62, density=0.3), head.centre)
    inside = [head.shell(around, low - 0.03, grow - 0.004), head.shell(around, low + 0.02, grow - 0.018), head.shell(around, low + 0.35, grow - 0.02)]
    lining = face_out(sheet("helmet_lining", np.array(inside), plain((0.07, 0.07, 0.075)), "Head", closed=True, rough=0.95, density=0.3), head.centre, inward=True)
    out = [shell, edge, lining]
    if visor:
        a = np.linspace(-0.95, 0.95, 15)
        root = head.shell(a, np.full_like(a, 0.05), grow + 0.002)
        reach = np.cos(a / 0.95 * np.pi / 2) ** 0.6
        ahead = unit(np.stack([np.sin(a) * 0.6, np.full_like(a, -0.2), np.cos(a)], -1))
        tip = root + ahead * (0.048 * reach)[:, None]
        top = np.array([root + (tip - root) * k + np.array([0, 0.006 * np.sin(k * np.pi), 0]) for k in (0, 0.35, 0.7, 1)])
        under = top[::-1] - np.array([0, 0.0045, 0])
        out.append(face_out(sheet("visor", np.concatenate([top, under]), plain((0.06, 0.06, 0.065), 0.01), "Head", rough=0.3, density=0.4)))
    return out


def cap(head, cloth, ribbon, grow=0.011):
    """An officer's cap: a ribbon round the head, a wide crown that rises at the front, a black peak and a badge."""
    around = np.linspace(-np.pi, np.pi, 41)[:-1]
    front = (1 + np.cos(around)) / 2
    low = -np.arcsin(np.clip(rim_drop(around, -0.010, 0.004, 0.016) / (head.radii[1] + grow), -1, 1))
    ring = lambda up, out: head.shell(around, low + up, grow + out)
    ways = np.stack([np.sin(around), np.zeros_like(around), np.cos(around)], -1)
    brim = ring(0.36, 0.004)
    flare = [brim + ways * out + np.stack([0 * front, up + lift * front, 0 * front], -1) for out, up, lift in ((0.0, 0.0, 0.0), (0.016, 0.012, 0.012), (0.030, 0.026, 0.026), (0.034, 0.031, 0.031), (0.030, 0.036, 0.034))]
    middle = flare[-1].mean(0) + [0, 0.004, 0]
    crown = np.array([*flare, *(middle + (flare[-1] - middle) * k + [0, 0.003 * (1 - k), 0] for k in (0.8, 0.45, 0.02))])
    a = np.linspace(-1.02, 1.02, 17)
    root = head.shell(a, np.interp(a, around, low) + 0.05, grow + 0.003)
    tip = root + unit(np.stack([np.sin(a) * 0.45, np.full_like(a, -0.62), np.cos(a)], -1)) * (0.060 * np.cos(a / 1.02 * np.pi / 2) ** 0.55)[:, None]
    top = np.array([root + (tip - root) * k + [0, 0.007 * np.sin(k * np.pi), 0] for k in (0, 0.3, 0.65, 1)])
    badge = head.shell(np.zeros(1), low[20:21] + 0.40, grow + 0.012)[0]
    return [
        face_out(sheet("cap_ribbon", np.array([ring(-0.03, -0.006), ring(0, 0), ring(0.18, 0.003), brim]), ribbon, "Head", closed=True, rough=0.8, density=0.5), head.centre),
        face_out(sheet("cap", crown, cloth, "Head", closed=True, rough=0.85, density=0.8), head.centre),
        face_out(sheet("cap_peak", np.concatenate([top, top[::-1] - [0, 0.004, 0]]), plain((0.025, 0.025, 0.028), 0.01), "Head", rough=0.16, density=0.4)),
        ball("cap_badge", badge, 0.017, plain((0.86, 0.66, 0.24)), "Head", squash=(0.95, 1.1, 0.35), rough=0.3, metal=1.0, density=0.3),
    ]


def headband(head, image, grow=0.014):
    """A strip of cloth tied round the forehead, with its two ends behind."""
    around = np.linspace(-np.pi, np.pi, 33)[:-1]
    low = np.interp(np.abs(around), [0, np.pi], [0.20, -0.06])
    ring = lambda up, out: head.shell(around, low + up, grow + out)
    knot = head.shell(np.array([np.pi]), np.array([0.05]), grow + 0.004)[0]
    ends = []
    for s in (1, -1):
        line = np.array([knot, knot + [s * 0.012, -0.03, -0.018], knot + [s * 0.026, -0.085, -0.020], knot + [s * 0.030, -0.15, -0.012]])
        ends.append(sheet("headband_end", np.array([line - [0.012, 0, 0], line + [0.012, 0, 0]]), image, "Head", rough=0.8, density=0.5))
    return [face_out(sheet("headband", np.array([ring(-0.02, -0.006), ring(0, 0), ring(0.16, 0.002), ring(0.31, 0), ring(0.33, -0.006)]), image, "Head", closed=True, rough=0.8, density=0.7), head.centre), ball("headband_knot", knot, 0.014, image, "Head", squash=(1.2, 0.9, 0.8), rough=0.8, density=0.4), *ends]


def strap(points, head, image, z=0.016, width=0.006, grow=0.003, start=0.004):
    """A flat band from one temple under the chin to the other, lying on the skin."""
    lean = (head.chin[2] - 0.004 - head.centre[2] - z)
    height = head.centre[1] - head.chin[1]
    near = points[(points[:, 1] < head.centre[1] + 0.03) & (points[:, 1] > head.chin[1] - 0.012) & (np.abs(points[:, 0]) < head.radii[0] * 0.98)]
    slope = lambda y: head.centre[2] + z + lean * np.clip((head.centre[1] - y) / height, 0, 1) ** 1.25
    band = near[np.abs(near[:, 2] - slope(near[:, 1])) < 0.009]
    middle = np.array([0, (head.centre[1] + head.chin[1]) / 2])
    flat = band[:, :2] - middle
    angles = np.arctan2(flat[:, 0], -flat[:, 1])
    far = np.linalg.norm(flat, axis=1)
    reach = np.pi - np.arctan2(head.radii[0], head.centre[1] - start - middle[1])
    samples = np.linspace(-reach, reach, 25)
    radius = np.array([np.max(far[np.abs(angles - a) < 0.16], initial=0) for a in samples])
    radius = np.where(radius > 0, radius, np.median(radius[radius > 0]))
    radius = np.convolve(np.pad(radius, 2, "edge"), np.array([1, 2, 3, 2, 1]) / 9, "valid") + grow
    line = np.stack([middle[0] + np.sin(samples) * radius, middle[1] - np.cos(samples) * radius], -1)
    path = np.column_stack([line, slope(line[:, 1])])
    outward = unit(np.column_stack([np.sin(samples), -np.cos(samples), np.zeros_like(samples)]))
    across = np.array([0, 0, width])
    return face_out(sheet("strap", np.array([path - across, path + outward * 0.0012, path + across]), image, "Head", rough=0.8, density=0.3), middle.tolist() + [head.centre[2]])


def palm_leaf(rng, size=(256, 1024)):
    """The straw of a conical hat: leaf strips from the tip outward, crossed by stitched bamboo rings."""
    h, w = size
    strips = smooth_noise(rng, h, w, (400, 9)) * 0.34 + smooth_noise(rng, h, w, (90, 26)) * 0.16
    blades = np.abs((np.arange(w) * 44 / w) % 1 - 0.5)[None] * 2
    tone = 0.92 + strips + (np.clip(blades * 7, 0, 1) - 1) * 0.12
    down = np.linspace(0, 1, h)[:, None]
    ring = np.abs((down * 15) % 1 - 0.5) * 2
    tone = tone * (1 - 0.2 * np.exp(-((1 - ring) * 6) ** 2)) + 0.06 * np.exp(-((1 - ring - 0.24) * 8) ** 2)
    stitch = (np.sin(np.arange(w) * TAU * 180 / w) > 0.2)[None] * (ring > 0.93)
    tone = tone + stitch * 0.05
    colour = np.array([0.80, 0.70, 0.49]) * tone[..., None]
    age = smooth_noise(rng, h, w, (120, 160))[..., None]
    colour = colour * (1 - np.clip(age, 0, 1) * np.array([0.12, 0.2, 0.34]))
    colour[int(h * 0.965):] *= np.array([0.72, 0.62, 0.5])
    return np.clip(colour, 0, 1)


def cone_hat(head, skin, rng, hair, radius=0.208, height=0.158, tilt=-0.12, lift=0.042):
    """The leaf hat, with its shaded inside and rim; it sits as high as the head needs, and hair that would come through it is pressed down."""
    around = np.linspace(-np.pi, np.pi, 41)[:-1]
    down = np.array([0.012, 0.1, 0.25, 0.42, 0.6, 0.78, 0.92, 1.0])
    apex = np.array([0, head.centre[1] + head.radii[1] + lift, head.centre[2] - 0.004])
    c, s = np.cos(tilt), np.sin(tilt)
    lean = np.array([[1, 0, 0], [0, c, -s], [0, s, c]])

    def through(points, room):
        at = (points - apex) @ lean
        roof = -np.hypot(at[:, 0], at[:, 2]) / radius * height - room
        return at, np.where(roof > -height, at[:, 1] - roof, 0)

    apex[1] += max(0, through(skin, 0.02)[1].max()) / c
    at, over = through(hair.points, 0.016)
    at[:, 1] -= np.maximum(over, 0)
    hair.points[over > 0] = (apex + at @ lean.T)[over > 0]

    def cone(k, inset):
        r = (k * radius - inset)[:, None]
        y = -(k * height + 0.01 * np.sin(k * np.pi)) - inset * 1.2
        wave = 1 + 0.008 * np.sin(around * 5 + 1) * k[:, None]
        table = np.stack([np.sin(around) * r * wave, np.broadcast_to(y[:, None], (len(k), len(around))), np.cos(around) * r * wave], -1)
        return apex + table @ lean.T

    leaf = palm_leaf(rng)
    top = sheet("leaf_hat", cone(down, 0), leaf, "Head", closed=True, rough=0.78, density=0.8)
    under = sheet("leaf_hat_in", cone(down, 0.004), np.clip(leaf[::2, ::2] * np.array([0.8, 0.72, 0.6]), 0, 1), "Head", closed=True, rough=0.85, density=0.45)
    rim = np.stack([cone(np.array([1.0]), 0)[0], cone(np.array([1.02]), 0.002)[0], cone(np.array([1.0]), 0.004)[0]])
    below = apex - np.array([0, height, 0])
    return [face_out(top, below), face_out(under, below, inward=True), face_out(sheet("leaf_hat_rim", rim, plain((0.5, 0.38, 0.22)), "Head", closed=True, rough=0.8, density=0.25), below)]


def mask(body, head, image, grow=0.006):
    """A cloth face mask pressed onto the nose, cheeks and chin."""
    p = body.points
    top, low = head.eyes - 0.022, head.chin[1] - 0.004
    ys = np.linspace(0, 1, 13)
    xs = np.linspace(-1, 1, 21)
    ring = p[(p[:, 1] > low - 0.02) & (p[:, 1] < head.eyes + 0.01) & (p[:, 2] > head.centre[2] - 0.01)]
    tree = cKDTree(ring[:, :2])
    table = np.zeros((len(ys), len(xs), 3))
    half = head.radii[0] * 0.94
    for r, v in enumerate(ys):
        for c, u in enumerate(xs):
            edge = np.abs(u) ** 2.2
            y = top - (top - low) * v + edge * (0.014 * (0.5 - v) * -2)
            y = y - (0.016 * np.abs(u) * (1 - v) if v < 0.4 else 0)
            x = u * half * (1 - 0.1 * v ** 2)
            _, near = tree.query([x, y], k=6)
            close = ring[near]
            front = close[close[:, 2] >= close[:, 2].max() - 0.02]
            table[r, c] = (x, y, front[:, 2].mean())
    z = table[..., 2]
    for _ in range(9):
        wide = np.pad(z, 1, "edge")
        z = np.maximum(z, (wide[:-2, 1:-1] + wide[2:, 1:-1] + wide[1:-1, :-2] + wide[1:-1, 2:]) / 4)
    for _ in range(3):
        wide = np.pad(z, 1, "edge")
        z = (wide[:-2, 1:-1] + wide[2:, 1:-1] + wide[1:-1, :-2] + wide[1:-1, 2:]) / 4 * 0.6 + z * 0.4
    push = np.stack([np.broadcast_to(np.sin(xs * 1.2), z.shape), np.zeros_like(z), np.broadcast_to(np.cos(xs * 1.2), z.shape)], -1)
    table[..., 2] = z
    table += push * grow
    cloth = face_out(sheet("mask", table, image, "Head", rough=0.95, density=0.9), head.centre)
    loops = []
    for s, c in ((-1, 0), (1, -1)):
        ear = np.array([s * (head.radii[0] + 0.012), head.eyes - 0.008, head.centre[2] - 0.012])
        for corner in (table[1, c], table[-2, c]):
            middle = (corner + ear) / 2 + np.array([s * 0.006, 0, 0])
            loops.append(tube("mask_loop", [corner, middle, ear], 0.0016, plain((0.86, 0.86, 0.86)), "Head", sides=4, rough=0.9, density=0.2))
    return [cloth, *loops]


def sandals(skin_points, colour, strap_colour, thick=0.016):
    """Rubber flip-flops under bare feet; returns them with the height they add."""
    out = []
    for side, s in (("L", 1), ("R", -1)):
        foot = skin_points[(skin_points[:, 0] * s > 0) & (skin_points[:, 1] < 0.06)]
        heel, toe = foot[:, 2].min(), foot[:, 2].max()
        zs = np.linspace(heel - 0.008, toe + 0.01, 13)
        inner, outer = [], []
        for z in zs:
            near = foot[np.abs(foot[:, 2] - np.clip(z, heel + 0.012, toe - 0.012)) < 0.014]
            inner.append(near[:, 0].min() if s > 0 else near[:, 0].max())
            outer.append(near[:, 0].max() if s > 0 else near[:, 0].min())
        inner, outer = (np.convolve(np.pad(np.array(a), 1, "edge"), [0.25, 0.5, 0.25], "valid") for a in (inner, outer))
        end = np.array([0.5] + [1] * 11 + [0.55])
        mid = (inner + outer) / 2
        loop = np.concatenate([np.column_stack([mid + (inner - mid) * end - s * 0.004, zs]), np.column_stack([mid + (outer - mid) * end + s * 0.004, zs])[::-1]])
        ring = lambda y, k=1.0, loop=loop: np.column_stack([loop[:, 0].mean() + (loop[:, 0] - loop[:, 0].mean()) * k, np.full(len(loop), y), loop[:, 1].mean() + (loop[:, 1] - loop[:, 1].mean()) * k])
        table = np.array([ring(0.002, 0.02), ring(0.002, 0.97), ring(-0.002), ring(-thick + 0.002), ring(-thick, 0.97), ring(-thick, 0.02)])
        out.append(face_out(sheet("sole", table, plain(colour, 0.06), "Foot" + side, closed=True, rough=0.85, density=0.5)))
        front = foot[foot[:, 2] > toe - 0.07]
        big = front[(front[:, 0] - mid[-3]) * s < 0]
        fork = np.array([big[:, 0].max() if s > 0 else big[:, 0].min(), 0.004, toe - 0.05])
        skin = skin_points[(skin_points[:, 1] < 0.09) & (skin_points[:, 0] * s > 0)]
        tree = cKDTree(skin[:, [0, 2]])
        for edge in (inner, outer):
            anchor = np.array([edge[5], 0.0, zs[5]])
            path = []
            for k in np.linspace(0, 1, 7):
                at = fork + (anchor - fork) * k
                _, ids = tree.query(at[[0, 2]], k=5)
                path.append([at[0], max(at[1], skin[ids][:, 1].max() + 0.004) if 0.08 < k < 0.97 else at[1] + 0.004, at[2]])
            path = np.array(path)
            path[1:-1, 1] = np.convolve(path[:, 1], [0.25, 0.5, 0.25], "same")[1:-1]
            out.append(tube("thong", path, 0.0042, plain(strap_colour, 0.03), "Foot" + side, sides=5, rough=0.5, density=0.3))
    return out, thick


def nearest(part, points):
    """The weights of the closest points of another part."""
    _, ids = cKDTree(part.points).query(points)
    return part.weights[ids]


def bun(head, image, at=(0.0, 0.012, -0.012), size=(0.036, 0.032, 0.03)):
    """A knot of hair at the back of the head."""
    around, up = np.meshgrid(np.linspace(-np.pi, np.pi, 17)[:-1], np.linspace(-np.pi / 2 + 0.05, np.pi / 2 - 0.05, 9))
    centre = np.array([0, head.centre[1], head.centre[2] - head.radii[2]]) + np.array(at)
    twist = 1 + 0.07 * np.sin(around * 3 + up * 5)
    p = np.stack([np.sin(around) * np.cos(up) * size[0], np.sin(up) * size[1], np.cos(around) * np.cos(up) * size[2]], -1) * twist[..., None]
    return face_out(sheet("bun", centre + p, image, "Head", closed=True, rough=0.55, density=0.7))


def teeth(seam):
    """The upper row of teeth with its gum, on an arch that starts a little behind the seam of the lips."""
    around = np.linspace(-1.25, 1.25, 25)
    rows = [(0.016, -0.003), (0.0085, 0.0), (0.002, 0.0008), (-0.0025, 0.0)]
    table = np.array([np.column_stack([0.0245 * np.sin(around), np.full(len(around), seam[1] + y), seam[2] - 0.018 + z - 0.034 * (1 - np.cos(around))]) for y, z in rows])
    wide, tall = 512, 96
    x = np.linspace(-1.25, 1.25, wide)
    along = np.cumsum(np.hypot(0.0245 * np.cos(x), 0.034 * np.sin(x))) * (x[1] - x[0])
    along = np.abs(along - along[wide // 2])
    down = np.linspace(0, 1, tall)[:, None]
    gap = np.min([np.abs(along - edge) for edge in (0, 0.0085, 0.0152, 0.0228, 0.0298, 0.0368)], 0)
    groove = np.exp(-((gap / (0.0003 + 0.0005 * down ** 3)) ** 2)) * 0.45
    round_ = np.clip(gap / 0.0035, 0, 1) ** 0.5 * 0.08 + 0.92
    bone = np.array([0.88, 0.83, 0.74]) * ((1 - groove) * round_)[..., None]
    line = 0.42 - 0.07 * np.clip(gap / 0.0035, 0, 1)
    gum = np.clip((line - down) / 0.03, 0, 1)[..., None]
    image = (bone * (1 - gum) + np.array([0.52, 0.24, 0.23]) * gum) * np.clip(np.cos(x) * 1.25 - 0.12, 0.08, 1)[None, :, None]
    return face_out(sheet("teeth", table, np.clip(image[::-1], 0, 1), "Head", rough=0.28, density=1.6), np.array([0, seam[1], seam[2] - 0.06]))


def box(name, centre, size, image, weights, edge=0.02, **looks):
    """A soft-edged box, wrapped by one image."""
    a = np.linspace(-np.pi, np.pi, 25)[:-1] + np.pi / 24
    corner = lambda t, k: np.sign(t) * np.abs(t) ** k
    k = 0.28
    ring = np.stack([corner(np.sin(a), k), corner(np.cos(a), k)], -1)
    rows = [(-0.5, 0.03), (-0.5, 1 - edge * 3), (-0.5 + edge, 1), (0.5 - edge, 1), (0.5, 1 - edge * 3), (0.5, 0.03)]
    table = np.array([np.column_stack([ring[:, 0] * w * size[0] / 2, np.full(len(a), y * size[1]), ring[:, 1] * w * size[2] / 2]) for y, w in rows])
    return face_out(sheet(name, table + np.asarray(centre), image, weights, closed=True, **looks))


def ball(name, centre, radius, image, weights, squash=(1, 1, 1), detail=(10, 6), **looks):
    """A sphere, or an egg when squashed."""
    around, up = np.meshgrid(np.linspace(-np.pi, np.pi, detail[0] + 1)[:-1], np.linspace(-np.pi / 2 + 0.08, np.pi / 2 - 0.08, detail[1]))
    p = np.stack([np.sin(around) * np.cos(up), np.sin(up), np.cos(around) * np.cos(up)], -1) * radius * np.array(squash)
    return face_out(sheet(name, p + np.asarray(centre), image, weights, closed=True, **looks))


def turned(name, profile, centre, image, weights, sides=20, **looks):
    """A shape spun around an upright axis from (radius, height) pairs."""
    around = np.linspace(-np.pi, np.pi, sides + 1)[:-1]
    table = np.array([np.column_stack([np.sin(around) * r, np.full(sides, y), np.cos(around) * r]) for r, y in profile])
    return face_out(sheet(name, table + np.asarray(centre), image, weights, closed=True, **looks))


def leather(colour, seed=3, size=(128, 256)):
    rng = np.random.default_rng(seed)
    tone = 1 + smooth_noise(rng, *size, (7, 7)) * 0.16 + smooth_noise(rng, *size, (70, 90)) * 0.3
    return np.clip(np.array(colour) * tone[..., None], 0, 1)


def weave(colour, seed=4, size=(160, 480), rows=16, cols=48):
    """Flat bamboo strips going over and under each other."""
    rng = np.random.default_rng(seed)
    h, w = size
    y, x = np.mgrid[0:h, 0:w]
    r, c = y * rows / h, x * cols / w
    over = ((r.astype(int) + c.astype(int)) % 2).astype(float)
    dip = np.where(over > 0, np.sin((c % 1) * np.pi), np.sin((r % 1) * np.pi))
    edge = np.where(over > 0, np.abs((r % 1) - 0.5), np.abs((c % 1) - 0.5)) * 2
    tone = (0.5 + 0.55 * dip) * (1 - 0.4 * np.clip(edge * 5 - 4, 0, 1)) * (1 + smooth_noise(rng, h, w, (10, 60)) * 0.35)
    return np.clip(np.array(colour) * tone[..., None], 0, 1)


def netting(colour, size=(128, 256), step=16):
    """A knotted plastic net with open gaps."""
    y, x = np.mgrid[0:size[0], 0:size[1]]
    line = np.minimum(np.abs((x + y) % step - step / 2), np.abs((x - y) % step - step / 2))
    out = np.ones((*size, 4)) * np.array([*colour, 1.0])
    out[..., 3] = np.clip(2.6 - line, 0, 1)
    return out


def briefcase():
    """Everything carried hangs from a handle at the origin."""
    hide = leather((0.30, 0.16, 0.09))
    brass = plain((0.78, 0.6, 0.3), 0.02)
    hold = [np.array([0, -0.052, -0.06]), np.array([0, -0.012, -0.052]), np.array([0, 0, -0.03]), np.array([0, 0, 0.03]), np.array([0, -0.012, 0.052]), np.array([0, -0.052, 0.06])]
    return [
        box("case", (0, -0.2, 0), (0.095, 0.295, 0.42), hide, "HandL", 0.03, rough=0.5, density=0.8),
        box("case_band", (0, -0.115, 0), (0.1, 0.012, 0.424), leather((0.2, 0.1, 0.06)), "HandL", 0.2, rough=0.5, density=0.3),
        tube("case_handle", hold, 0.0095, leather((0.2, 0.1, 0.06)), "HandL", sides=8, rough=0.45, density=0.4),
        *[box("clasp", (0.049, -0.115, z), (0.008, 0.04, 0.03), brass, "HandL", 0.1, rough=0.3, metal=1.0, density=0.3) for z in (-0.12, 0.12)],
    ]


def basket():
    straw = weave((0.72, 0.5, 0.26))
    roll = leather((0.74, 0.44, 0.15), 8, (32, 64))
    arch = [np.array([0.142 * np.cos(a), -0.215 + 0.215 * np.sin(a), 0]) for a in np.linspace(0, np.pi, 13)]
    out = [
        turned("basket", [(0.02, -0.325), (0.108, -0.325), (0.122, -0.29), (0.138, -0.25), (0.148, -0.205), (0.142, -0.205), (0.126, -0.25), (0.02, -0.26)], (0, 0, 0), straw, "HandL", 22, rough=0.85, density=0.9),
        tube("basket_rim", [np.array([0.147 * np.sin(a), -0.204, 0.147 * np.cos(a)]) for a in np.linspace(0, TAU, 23)[:-1]], 0.0075, weave((0.6, 0.4, 0.2), rows=2, cols=60), "HandL", closed=True, rough=0.85, density=0.4),
        tube("basket_handle", arch, 0.0085, weave((0.6, 0.4, 0.2), rows=2, cols=30), "HandL", rough=0.85, density=0.4),
        turned("leaf", [(0.13, -0.222), (0.07, -0.214), (0.01, -0.213)], (0, 0, 0), leather((0.16, 0.3, 0.1), 5), "HandL", 14, rough=0.6, density=0.4),
    ]
    rng = np.random.default_rng(6)
    for k in range(11):
        x, z = rng.uniform(-0.075, 0.075), rng.uniform(-0.06, 0.06)
        a, y = rng.uniform(-0.6, 0.6), -0.202 + (k // 5) * 0.022
        half = np.array([np.cos(a), 0, np.sin(a)]) * 0.045
        c = np.array([x, y, z])
        out.append(tube("spring_roll", [c - half, c - half * 0.86, c, c + half * 0.86, c + half], [0.006, 0.0125, 0.0135, 0.0125, 0.006], roll, "HandL", sides=7, rough=0.5, density=0.35))
    return out


def oranges():
    peel = leather((0.93, 0.42, 0.06), 9, (32, 64))
    places = [(-0.045, -0.3, -0.035), (0.045, -0.3, -0.03), (0, -0.3, 0.05), (-0.04, -0.232, 0.018), (0.042, -0.23, 0.024), (0.0, -0.236, -0.05), (0.003, -0.172, 0.0)]
    net = netting((0.86, 0.2, 0.22))
    bag = turned("net", [(0.02, -0.348), (0.075, -0.338), (0.1, -0.3), (0.1, -0.25), (0.082, -0.19), (0.05, -0.13), (0.02, -0.075), (0.012, -0.03), (0.01, 0.0)], (0, 0, 0), net, "HandL", 16, rough=0.5, density=0.9)
    return [*[ball("orange", p, 0.041, peel, "HandL", rough=0.42, density=0.3) for p in places], bag]


def pot():
    steel = leather((0.78, 0.78, 0.8), 10)
    arch = [np.array([0.158 * np.cos(a), -0.165 + 0.165 * np.sin(a), 0]) for a in np.linspace(0, np.pi, 13)]
    metal = dict(rough=0.32, metal=1.0)
    return [
        turned("pot", [(0.02, -0.375), (0.145, -0.375), (0.155, -0.362), (0.157, -0.2), (0.163, -0.196), (0.163, -0.186), (0.15, -0.178), (0.09, -0.16), (0.03, -0.152), (0.01, -0.151)], (0, 0, 0), steel, "HandL", 26, density=0.8, **metal),
        turned("knob", [(0.008, -0.152), (0.02, -0.138), (0.018, -0.128), (0.003, -0.124)], (0, 0, 0), plain((0.05, 0.05, 0.05)), "HandL", 10, rough=0.4, density=0.3),
        tube("pot_handle", arch, 0.0048, steel, "HandL", density=0.3, **metal),
        tube("pot_grip", [np.array([x, 0, 0]) for x in (-0.05, 0, 0.05)], 0.011, leather((0.3, 0.17, 0.08)), "HandL", sides=8, rough=0.6, density=0.3),
    ]


def wrap(cloth, y0, y1, arc, image, rows=9, cols=19, gap=0.008, flare=0.0, name="apron", **looks):
    """A sheet hung round the front of the hips; arc is how far it reaches to each side."""
    p = np.concatenate([c.points for c in cloth])
    held = np.concatenate([c.weights for c in cloth])
    held = held[np.abs(p[:, 0]) < 0.25]
    p = p[np.abs(p[:, 0]) < 0.25]
    around = np.linspace(-arc, arc, cols)
    ways = np.stack([np.sin(around), np.cos(around)], -1)
    table, last = [], None
    for y in np.linspace(y0, y1, rows):
        band = p[np.abs(p[:, 1] - y) < 0.022]
        middle = np.array([0, (band[:, 2].max() + band[:, 2].min()) / 2])
        flat = band[:, [0, 2]] - middle
        reach = (flat @ ways.T).max(0)
        spot = np.array([max(0.0, np.max(r)) for r in reach[:, None]])
        spot = np.convolve(np.pad(spot, 1, "edge"), [0.25, 0.5, 0.25], "valid") * (0.97 if y < y0 - 0.1 else 0.94) + gap
        last = spot if last is None else np.maximum(spot, last * 0.985) + flare / rows
        table.append(np.column_stack([ways[:, 0] * last, np.full(cols, y), middle[1] + ways[:, 1] * last]))
    table = np.array(table)
    flat = table.reshape(-1, 3)
    for part in cloth:
        flat = resting(flat, part, gap / 2)
    away, ids = cKDTree(p).query(flat, k=24)
    k = 1 / (away + 0.02) ** 2
    weights = (held[ids] * k[..., None]).sum(1) / k.sum(1)[:, None]
    return face_out(sheet(name, flat.reshape(table.shape), image, weights, **looks), np.array([0, (y0 + y1) / 2, 0]))


def over(part):
    """Returns a measure of how high points stand over a part and which way leads off it."""
    out = normals(part.points, part.faces)
    used = np.unique([c[0] for f in part.faces for c in f])
    tree = cKDTree(part.points[used])

    def measure(points):
        near = used[tree.query(points, 4)[1]]
        return np.einsum("ijk,ijk->ij", points[:, None] - part.points[near], out[near]).min(1), unit(out[near].mean(1))

    return measure


def resting(points, part, gap=0.007):
    """Moves points that lie in or too close to a part out onto its surface."""
    high, out = over(part)(points)
    return points + out * np.maximum(gap - high, 0)[:, None]


def taut(line, part, gap=0.004, rounds=60):
    """Pulls a band tight over a part, with both ends where they are: it touches what bulges, spans what is hollow and never bends sharply."""
    measure = over(part)
    for k in range(rounds + 1):
        high, out = measure(line)
        pull = np.zeros_like(line)
        pull[1:-1] = (line[2:] + line[:-2]) / 2 - line[1:-1]
        move = np.maximum((pull * out).sum(1), gap - high) if k else gap - high
        move[[0, -1]] = 0
        line = line + out * move[:, None]
    line = ndimage.gaussian_filter1d(line, 1.3, axis=0, mode="nearest")
    high, out = measure(line)
    return line + out * np.maximum(gap * 0.75 - high, 0)[:, None]


def clinging(part, to, room=0.01):
    """Lets a part move with whatever of another part it lies on."""
    used = np.unique([c[0] for f in to.faces for c in f])
    away, ids = cKDTree(to.points[used]).query(part.points, 12)
    near = 1 / (away + room) ** 2
    part.weights = (to.weights[used[ids]] * near[..., None]).sum(1) / near.sum(1)[:, None]
    return part


@dataclass
class Sack:
    """A soft bag: flat towards the wearer, round at the top and deeper at the bottom. Around is 0 on the wearer's side, up runs from -1 at the floor to 1 at the top."""

    middle: np.ndarray
    size: tuple

    def at(self, around, up):
        power = lambda v: np.sign(v) * np.abs(v) ** (2 / 3.4)
        n = np.where(up < 0, 4.2, 2.7)
        wide, deep = np.maximum(1 - np.abs(up) ** n, 0) ** (1 / n), np.maximum(1 - np.abs(up) ** 3.2, 0) ** (1 / 3.2)
        shape = np.broadcast_arrays(wide * power(np.sin(around)), up, (1 - 0.14 * up) * (deep * power(np.cos(around)) - 1))
        return self.middle + np.stack(shape, -1) * np.array(self.size) / 2

    def skin(self, name, image, seed, sag=0.012, **looks):
        """The bag itself, a little uneven from what is in it."""
        up = np.array([-1, -0.985, -0.95, -0.88, -0.76, -0.55, -0.3, -0.05, 0.2, 0.42, 0.6, 0.75, 0.87, 0.95, 0.988, 1])
        table = self.at(np.linspace(-np.pi, np.pi, 29)[None, :-1], up[:, None])
        away = unit(table - self.middle + [0, 0, self.size[2] / 2])
        return face_out(sheet(name, table + away * smooth_noise(np.random.default_rng(seed), *table.shape[:2], (8, 7))[..., None] * sag, image, "Chest", closed=True, **looks))

    def seam(self, depth, start=-1.0, count=17):
        """Where a cut at one depth, from -1 outside to 1 at the wearer's back, meets the bag: from one side over the top to the other, and all round when it starts at -1."""
        top = (1 - abs(depth) ** 3.2) ** (1 / 3.2)
        up = top * np.sin(np.linspace(np.arcsin(max(start / top, -1)), np.pi / 2, count))
        deep = np.maximum(1 - np.abs(up) ** 3.2, 1e-9) ** (1 / 3.2)
        half = self.at(np.arccos(np.clip(np.sign(depth) * np.abs(depth / deep) ** 1.7, -1, 1)), up) - self.middle
        return self.middle + np.concatenate([half, half[-2::-1] * [-1, 1, 1]])


def nylon(colour, seed, size=(320, 640)):
    """Woven bag cloth: a fine grain, faded where it rubs."""
    rng = np.random.default_rng(seed)
    tone = 1 + (rng.random(size) - 0.5) * 0.16 + smooth_noise(rng, *size, (90, 120)) * 0.22
    return np.clip(np.array(colour) * tone[..., None], 0, 1)


def webbing(colour, size=(40, 640)):
    """A padded band with a bound edge and a row of stitches along it."""
    across = np.abs(np.linspace(-1, 1, size[0]))[:, None]
    tone = 1 + (np.random.default_rng(5).random(size) - 0.5) * 0.16 - 0.28 * (across > 0.82) + 0.5 * ((np.abs(across - 0.72) < 0.03) & (np.arange(size[1]) % 9 < 6))
    return np.clip(np.array(colour) * tone[..., None], 0, 1)


def zipper(size=(24, 512)):
    """A coil zip on its tape."""
    across = np.abs(np.linspace(-1, 1, size[0]))[:, None]
    tone = np.where(across < 0.42, 0.30 + 0.07 * np.sin(np.arange(size[1]) * 2.1)[None], 0.13)
    return np.clip(np.ones((*size, 3)) * tone[..., None], 0, 1)


def day_pack(middle, size, cloth, trim, bottle):
    """A nylon day pack: main bag, pocket, zips with their pulls, piped seams, a grip and a patch, and maybe a bottle at its side."""
    bag = Sack(np.asarray(middle, float), size)
    main = bag.skin("pack", cloth, 3, rough=0.8, density=0.85)
    out = [main]
    lower = Sack(bag.at(np.array(np.pi), np.array(-0.42)) + [0, 0, 0.022], (size[0] * 0.8, size[1] * 0.46, 0.075))
    pocket = lower.skin("pack_pocket", cloth[::2, ::2], 8, sag=0.008, rough=0.8, density=0.85)
    out.append(pocket)
    for sack, on, zip_at, start, edge in ((bag, main, -0.3, -0.35, -0.93), (lower, pocket, -0.25, 0.1, None)):
        half = 0.011 / sack.size[2]
        band = [resting(sack.seam(zip_at + k * half, start), on, rise) for k, rise in ((-1, 0.0012), (0, 0.0024), (1, 0.0012))]
        out.append(face_out(sheet("pack_zip", np.array(band), zipper(), "Chest", rough=0.55, density=0.6), sack.middle - [0, 0, sack.size[2] / 2]))
        for k in (12, 15):
            hang = band[1][k]
            fall = resting(hang + np.array([[0, 0.002, 0], [0.004, -0.012, 0], [0.006, -0.03, 0], [0.005, -0.044, 0]]), on, 0.004)
            out.append(tube("pack_pull", fall, [0.0018, 0.0022, 0.0034, 0.003], trim[:, :64], "Chest", sides=5, rough=0.6, density=0.4))
        if edge:
            out.append(tube("pack_piping", resting(sack.seam(edge)[:-1], on, 0.0008), 0.003, trim[:, :64], "Chest", sides=6, closed=True, rough=0.6, density=0.4))
    top = bag.at(np.array(0.0), np.array(0.97))
    out.append(tube("pack_grip", top + np.array([[-0.034, -0.014, -0.012], [-0.031, 0.012, -0.010], [-0.018, 0.026, -0.008], [0.018, 0.026, -0.008], [0.031, 0.012, -0.010], [0.034, -0.014, -0.012]]), 0.0055, trim[:, :64], "Chest", sides=6, rough=0.75, density=0.4))
    face = lower.at(np.array(np.pi), np.array(-0.3))
    patch = np.array([[face + [x, y, 0] for x in (-0.026, 0, 0.026)] for y in (0.013, 0, -0.013)])
    out.append(face_out(sheet("pack_patch", resting(patch.reshape(-1, 3), pocket, 0.002).reshape(patch.shape), leather((0.42, 0.27, 0.16), 6, (32, 64)), "Chest", rough=0.6, density=0.6), lower.middle))
    if bottle:
        base = bag.at(np.array(np.pi / 2), np.array(-0.86)) + [0.03, 0, 0]
        out.append(turned("bottle", [(0.004, 0.0), (0.03, 0.002), (0.033, 0.01), (0.033, 0.155), (0.027, 0.176), (0.017, 0.186), (0.017, 0.19), (0.019, 0.191), (0.019, 0.212), (0.004, 0.214)], base, bottle_paint(), "Chest", 14, rough=0.3, metal=0.5, density=0.6))
        out.append(turned("bottle_sleeve", [(0.004, -0.006), (0.034, -0.004), (0.038, 0.006), (0.039, 0.1), (0.0355, 0.104)], base, cloth[::4, ::4], "Chest", 14, rough=0.85, density=0.6))
    return out


def bottle_paint(size=(128, 64)):
    """A steel bottle with a black cap."""
    out = np.ones((*size, 3)) * np.array((0.60, 0.67, 0.70))
    out[int(size[0] * 0.66):] = 0.12
    return out


def backpack(shirt, joints, cloth, trim, size=(0.30, 0.42, 0.15), bottle=False):
    """A day pack on the back, held by padded bands over both shoulders."""
    trunk = shirt.weights[:, [BONES.index(b) for b in ("Hips", "Spine", "Chest")]].sum(1) > 0.6
    torso = shirt.keep(lambda ids: trunk[ids].all())
    p = torso.points[np.unique([c[0] for f in torso.faces for c in f])]
    high = joints["UpperArmL"][1]
    back = lambda y, x=0.0: p[(np.abs(p[:, 1] - y) < 0.03) & (np.abs(p[:, 0] - x) < 0.05)][:, 2].min()
    front = lambda y, x: p[(np.abs(p[:, 1] - y) < 0.03) & (np.abs(p[:, 0] - x) < 0.035)][:, 2].max()
    middle = high - 0.02 - size[1] / 2
    rear = min(back(middle + 0.1), back(middle), back(middle - 0.1))
    flank = np.abs(p[np.abs(p[:, 1] - middle + 0.1) < 0.03][:, 0]).max() + 0.006
    out = day_pack((0, middle, rear + 0.012), size, cloth, trim, bottle)
    for s in (1, -1):
        x = s * 0.095
        around = joints["UpperArmL"][2]
        rim = lambda y, ahead: (front(y, x) + 0.013) if ahead else (back(y, x) - 0.013)
        crown = p[(np.abs(p[:, 0] - x) < 0.03) & (np.abs(p[:, 2] - around) < 0.03)][:, 1].max() + 0.014
        path = [(x * 0.85, high - 0.075, rim(high - 0.075, False)), (x * 0.92, high - 0.02, rim(high - 0.02, False)), (x, crown - 0.012, around - 0.045), (x, crown, around), (x, crown - 0.012, around + 0.04)]
        path += [(x * (1 + 0.35 * (high - y) / 0.3), y, rim(y, True)) for y in np.linspace(high - 0.02, middle - 0.06, 6)]
        path += [(s * flank, middle - 0.1, joints["Chest"][2] + 0.02), (s * size[0] * 0.44, middle - size[1] * 0.38, rear - 0.004)]
        path = CubicSpline(np.arange(len(path)), np.array(path))(np.linspace(0, len(path) - 1, 64))
        along = np.linspace(0, 1, len(path))
        outside = unit(path - np.array([x * 0.55, middle + 0.05, joints["Chest"][2]]))
        side = unit(np.cross(unit(np.gradient(path, axis=0)), outside)) * np.interp(along, [0.68, 0.8], [0.024, 0.009])[:, None]
        side = np.where((side[:, :1] * s) < 0, -side, side)
        thick = np.interp(along, [0.68, 0.8], [1, 0.12])
        slack = np.interp(along, [0.62, 0.8, 0.96, 1], [0.0025, 0.0085, 0.0085, 0.0025])
        band = [taut(path + side * k, torso, slack + rise * thick) for k, rise in ((-1, 0.0), (-0.85, 0.007), (0, 0.0095), (0.85, 0.007), (1, 0.0))]
        strap = clinging(face_out(sheet("pack_strap", np.array(band), trim, "Chest", rough=0.85, density=0.6), np.array([0, middle, joints["Chest"][2]])), torso)
        tied = np.tile(np.interp(along, [0.92, 1], [0, 1]), len(band))[:, None]
        strap.weights = strap.weights * (1 - tied) + one("Chest", len(tied)) * tied
        out.append(strap)
    return out


def toque(head, image, tall=0.2):
    """A pleated chef's hat: a stiff band and a soft crown."""
    around = np.linspace(-np.pi, np.pi, 49)[:-1]
    r = head.radii[[0, 2]] + 0.011
    y = head.centre[1] + 0.012
    ripple = 1 + 0.03 * np.cos(around * 16)
    rows = [(0.0, 1.0, 0), (0.055, 1.02, 0), (0.06, 1.04, 0.3), (0.09, 1.2, 1), (0.125, 1.36, 1), (0.16, 1.4, 1), (0.185, 1.26, 1), (tall, 0.86, 0.8), (tall + 0.008, 0.4, 0.4), (tall + 0.011, 0.01, 0)]
    table = np.array([np.column_stack([np.sin(around) * r[0] * k * (1 + (ripple - 1) * p), np.full(len(around), y + h) - 0.012 * np.cos(around) * min(1, k), head.centre[2] + np.cos(around) * r[1] * k * (1 + (ripple - 1) * p)]) for h, k, p in rows])
    return face_out(sheet("toque", table, image, "Head", closed=True, rough=0.92, density=0.7), np.array([0, y + 0.08, head.centre[2]]))


def scarf(neck, collar, body, image, thick=0.0125):
    """A neckerchief rolled round the neck: it lies on the fold of a collar, moves with the neck and is knotted in front."""
    skin = body.points[np.unique([c[0] for f in body.faces for c in f])]
    middle = neck + [0, 0, 0.013]
    around = np.linspace(-np.pi, np.pi, 29)[:-1]
    ways = np.stack([np.sin(around), np.zeros_like(around), np.cos(around)], -1)

    def beside(points, k, wide=0.3):
        at = points - middle
        far = np.hypot(at[:, 0], at[:, 2])
        near = (np.abs((np.arctan2(at[:, 0], at[:, 2]) - around[k] + np.pi) % TAU - np.pi) < wide) & (far < 0.09) & (np.abs(at[:, 1]) < 0.06)
        return at[near, 1], far[near]

    calm = lambda v: (np.roll(v, 1) + 2 * v + np.roll(v, -1)) / 4
    high = calm(calm(np.array([max(beside(collar.points, k)[0].max(initial=-1), -0.050) for k in range(len(around))])))
    reach = []
    for k, y in enumerate(high):
        up, far = beside(skin, k)
        reach.append(far[np.abs(up - y) < 0.014].mean())
    path = middle + ways * (calm(np.array(reach)) + thick * 0.75)[:, None] + np.column_stack([0 * high, high + thick * 0.35, 0 * high])
    roll = tube("scarf", path, thick, image, "Chest", sides=12, closed=True, rough=0.9, density=0.6)
    rings, turns = roll.points.reshape(-1, 12, 3), np.linspace(0, TAU, 12, endpoint=False)
    twist = 0.13 * np.cos(3 * turns[None] + 9 * np.append(around, around[0])[:, None])
    heart = np.concatenate([path, path[:1]])[:, None]
    roll.points = (heart + (rings - heart) * (1 + twist)[..., None]).reshape(-1, 3)
    front = path[len(path) // 2]
    out = [roll, ball("scarf_knot", front + [0, -0.004, 0.008], 0.017, image, "Chest", (1.0, 0.85, 0.8), (12, 8), rough=0.9, density=0.5)]
    for s in (1, -1):
        rows = []
        for down, aside, wide, flat in ((0.006, 0.002, 0.006, 0.005), (0.022, 0.009, 0.010, 0.006), (0.045, 0.017, 0.016, 0.0055), (0.07, 0.026, 0.021, 0.004), (0.092, 0.033, 0.017, 0.002), (0.106, 0.038, 0.002, 0.001)):
            heart = resting(front[None] + [s * aside, -down, 0.008], collar, flat + 0.003)[0]
            rows.append(heart + np.stack([np.cos(turns) * wide, np.zeros(12), np.sin(turns) * flat], -1))
        out.append(face_out(sheet("scarf_end", np.array(rows), image, "Chest", closed=True, rough=0.9, density=0.5)))
    return [clinging(part, body) for part in out]


def panels(cloth, high, low, image, flare=0.05):
    """The long front and back of an ao dai, open at the sides from the waist down."""
    out = []
    for name, turn in (("front", 0.0), ("back", np.pi)):
        around = np.linspace(-1.32, 1.32, 15) + turn
        p = np.concatenate([c.points for c in cloth])
        held = np.concatenate([c.weights for c in cloth])
        ways = np.stack([np.sin(around), np.cos(around)], -1)
        table, last = [], None
        for y in np.linspace(high, low, 13):
            band = p[(np.abs(p[:, 1] - y) < 0.024) & (np.abs(p[:, 0]) < 0.24)]
            middle = np.array([0, (band[:, 2].max() + band[:, 2].min()) / 2])
            reach = ((band[:, [0, 2]] - middle) @ ways.T).max(0) + 0.007
            last = reach if last is None else np.maximum(reach, last * 0.992) + flare / 13
            table.append(np.column_stack([ways[:, 0] * last * 0.96, np.full(len(around), y), middle[1] + ways[:, 1] * last]))
        table = np.array(table)
        flat = table.reshape(-1, 3)
        away, ids = cKDTree(p).query(flat, k=30)
        k = 1 / (away + 0.03) ** 2
        weights = (held[ids] * k[..., None]).sum(1) / k.sum(1)[:, None]
        out.append(face_out(sheet("panel_" + name, table, image, weights, rough=0.7, density=0.8, dye=1.0), np.array([0, (high + low) / 2, 0])))
    return out
