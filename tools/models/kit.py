"""Rounded solids for vehicles and street things, in metres: y is up, z is forward and x is to the left."""
from dataclasses import dataclass, replace

import numpy as np

TAU = 2 * np.pi
Q = {"detail": 1.0, "least": 8, "blank": (0.03, 0.03)}


def fine(count, least=5):
    """A segment count scaled to the detail that is being built."""
    return max(least, int(round(count * Q["detail"])))


@dataclass(frozen=True)
class Stuff:
    """A surface: linear colour, roughness, metalness, how much it takes the owner's paint, and how much it shines at night."""

    colour: tuple
    rough: float = 0.6
    metal: float = 0.0
    paint: float = 0.0
    glow: float = 0.0


PAINT = Stuff((0.9, 0.9, 0.9), 0.13, 0.0, 1.0)
CREAM = Stuff((0.68, 0.62, 0.49), 0.24)
CHROME = Stuff((0.78, 0.78, 0.80), 0.1, 1.0)
STEEL = Stuff((0.46, 0.46, 0.47), 0.36, 1.0)
CAST = Stuff((0.36, 0.36, 0.37), 0.48, 0.92)
DARK = Stuff((0.03, 0.03, 0.032), 0.42, 0.4)
PLASTIC = Stuff((0.018, 0.018, 0.019), 0.5)
RUBBER = Stuff((0.016, 0.016, 0.016), 0.88)
VINYL = Stuff((0.017, 0.015, 0.014), 0.42)
RED = Stuff((0.42, 0.012, 0.01), 0.12, 0.0, 0.0, 0.55)
AMBER = Stuff((0.66, 0.19, 0.012), 0.14)
LENS = Stuff((0.62, 0.64, 0.64), 0.07, 0.35, 0.0, 1.0)
MIRROR = Stuff((0.75, 0.80, 0.84), 0.03, 1.0)
PRINT = Stuff((1.0, 1.0, 1.0), 0.45)


@dataclass
class Piece:
    points: np.ndarray
    tris: np.ndarray
    stuff: Stuff
    uvs: np.ndarray | None = None
    crease: float = 42.0
    leaf: bool = False

    def moved(self, x=0.0, y=0.0, z=0.0):
        return replace(self, points=self.points + [x, y, z])

    def turned(self, pitch=0.0, yaw=0.0, roll=0.0):
        """Turned about the origin: pitch about x, then yaw about y, then roll about z, in degrees."""
        p = self.points
        for angle, (a, b) in ((pitch, (1, 2)), (yaw, (2, 0)), (roll, (0, 1))):
            if angle:
                c, s = np.cos(np.radians(angle)), np.sin(np.radians(angle))
                p = p.copy()
                p[:, a], p[:, b] = p[:, a] * c - p[:, b] * s, p[:, a] * s + p[:, b] * c
        return replace(self, points=p)

    def sized(self, x=1.0, y=1.0, z=1.0):
        return replace(self, points=self.points * [x, y, z])

    def made_of(self, stuff):
        return replace(self, stuff=stuff)


def outward(points, tris):
    """Turns a closed shape's triangles so that they face away from its inside."""
    centre = points.mean(0)
    a, b, c = (points[tris[:, k]] - centre for k in range(3))
    return tris if np.einsum("ij,ij->i", a, np.cross(b, c)).sum() > 0 else tris[:, ::-1]


def solid(points, tris, stuff, crease=42.0):
    points = np.asarray(points, float)
    return Piece(points, outward(points, np.asarray(tris)), stuff, None, crease)


def both(*pieces):
    """The pieces and their mirror images on the other side."""
    return [q for p in pieces for q in (p, replace(p, points=p.points * [-1, 1, 1], tris=p.tris[:, ::-1], uvs=None if p.uvs is None else p.uvs[:, ::-1]))]


def curve(points, per=6, closed=False):
    """A smooth line through points of any width, so radii can ride along with positions."""
    p = np.asarray(points, float)
    per = max(1, int(round(per * min(1.0, Q["detail"] * 1.15))))
    n = len(p)
    if closed:
        ids = np.arange(n)
        get = lambda k: p[(ids + k) % n]
    else:
        ids = np.arange(n - 1)
        get = lambda k: p[np.clip(ids + k, 0, n - 1)]
    a, b, c, d = get(-1), get(0), get(1), get(2)
    if not closed:
        a[0], d[-1] = 2 * p[0] - p[1], 2 * p[-1] - p[-2]
    t = (np.arange(per) / per)[None, :, None]
    a, b, c, d = (v[:, None] for v in (a, b, c, d))
    out = (0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3)).reshape(-1, p.shape[1])
    return out if closed else np.vstack([out, p[-1]])


def lattice(rows, cols, wrap):
    """Triangles between neighbouring rows of a grid of points; wrap joins the last column to the first."""
    c = np.arange(cols if wrap else cols - 1)
    d = (c + 1) % cols
    r = np.arange(rows - 1)[:, None] * cols
    a, b, e, f = r + c, r + d, r + cols + d, r + cols + c
    return np.concatenate([np.stack([a, b, e], -1).reshape(-1, 3), np.stack([a, e, f], -1).reshape(-1, 3)])


def loft(rings, stuff, caps=(True, True), crease=42.0):
    """A closed skin over a row of rings that all have the same number of points."""
    rings = np.asarray(rings, float)
    k, n = rings.shape[:2]
    points, tris = [rings.reshape(-1, 3)], [lattice(k, n, True)]
    for end, wanted in zip((0, k - 1), caps):
        if wanted:
            hub = k * n + len(points) - 1
            points.append(rings[end].mean(0)[None])
            ids = end * n + np.arange(n)
            ring = np.stack([np.full(n, hub), ids, end * n + (np.arange(n) + 1) % n], -1)
            tris.append(ring if end else ring[:, ::-1])
    return solid(np.concatenate(points), np.concatenate(tris), stuff, crease)


def oval(w, h, square=2.0, count=24):
    """An ellipse that turns into a rounded rectangle as `square` grows."""
    t = np.arange(count) / count * TAU
    c, s = np.cos(t), np.sin(t)
    return np.column_stack([w * np.sign(c) * np.abs(c) ** (2 / square), h * np.sign(s) * np.abs(s) ** (2 / square)])


def spine(stations, stuff, square=2.4, count=22, per=5, caps=(True, True), crease=42.0, shape=None):
    """A body along a line in the side view: each station is z, y, half width and half height."""
    s = curve(stations, per)
    t = np.gradient(s[:, :2], axis=0)
    t /= np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-9)
    n = fine(count, 8)
    rings = []
    for (z, y, w, h), (tz, ty) in zip(s[:, :4], t):
        flat = oval(w, h, square, n) if shape is None else shape(w, h, n)
        rings.append(np.column_stack([flat[:, 0], y - flat[:, 1] * tz, z + flat[:, 1] * ty]))
    return loft(rings, stuff, caps, crease)


def tube(path, radius, stuff, sides=9, per=6, caps=(True, True), flat=1.0, closed=False, crease=60.0):
    """A pipe along a line in space; radius may be one number or one for each point."""
    path = np.asarray(path, float)
    r = np.full(len(path), radius) if np.isscalar(radius) else np.asarray(radius, float)
    s = curve(np.column_stack([path, r]), per, closed)
    p, r = s[:, :3], s[:, 3]
    t = np.roll(p, -1, 0) - np.roll(p, 1, 0) if closed else np.gradient(p, axis=0)
    t /= np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-9)
    side = np.cross(t[0], [0, 1, 0] if abs(t[0, 1]) < 0.9 else [1, 0, 0])
    n = fine(sides, 4 if sides < 7 else 5)
    a = np.arange(n) / n * TAU
    rings = []
    for q, d, rad in zip(p, t, r):
        side = side - d * (side @ d)
        side /= np.linalg.norm(side)
        up = np.cross(d, side)
        rings.append(q + rad * (np.cos(a)[:, None] * side + np.sin(a)[:, None] * up * flat))
    if closed:
        rings.append(rings[0])
        return loft(rings, stuff, (False, False), crease)
    return loft(rings, stuff, caps, crease)


def lathe(profile, stuff, sides=32, per=1, axis="x", crease=42.0, shut=False):
    """A shape turned about an axis: the profile lists radius and distance along the axis; shut joins its end to its start."""
    f = curve(profile, per, shut) if per > 1 else np.asarray(profile, float)
    if shut:
        f = np.vstack([f, f[:1]])
    n = fine(sides, Q["least"])
    a = np.arange(n) / n * TAU
    ring = lambda r, d: np.column_stack({"x": (np.full(n, d), r * np.cos(a), r * np.sin(a)), "y": (r * np.sin(a), np.full(n, d), r * np.cos(a)), "z": (r * np.cos(a), r * np.sin(a), np.full(n, d))}[axis])
    ends = (not shut and f[0, 0] > 1e-4, not shut and f[-1, 0] > 1e-4)
    return loft([ring(max(r, 1e-5), d) for r, d in f], stuff, ends, crease)


def inset(line, by):
    """Moves a closed line in a plane toward its inside."""
    ahead, back = np.roll(line, -1, 0) - line, line - np.roll(line, 1, 0)
    normal = lambda d: np.column_stack([-d[:, 1], d[:, 0]]) / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)
    n = normal(ahead) + normal(back)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    area = 0.5 * np.sum(line[:, 0] * np.roll(line[:, 1], -1) - np.roll(line[:, 0], -1) * line[:, 1])
    return line + n * by * np.sign(area)


def slab(outline, x0, x1, stuff, soft=0.008, per=5, steps=3, bulge=0.0, crease=42.0):
    """A plate cut from a smooth outline in the side view (z, y) between x0 and x1, with rounded edges; bulge domes the outer face."""
    line = curve(outline, per, True) if per > 1 else np.asarray(outline, float)
    rings = []
    middle = line.mean(0)
    k = max(2, fine(steps, 2))
    for end, sign in ((x0, 1), (x1, -1)):
        side = []
        for i in range(k + 1):
            a = i / k * np.pi / 2
            flat = inset(line, soft * (1 - np.sin(a)))
            side.append(np.column_stack([np.full(len(flat), end + np.sign(x1 - x0) * sign * soft * (1 - np.cos(a))), flat[:, 1], flat[:, 0]]))
        if end == x1 and bulge:
            inner = [np.column_stack([np.full(len(line), x1 + np.sign(x1 - x0) * bulge * (1 - q ** 2)), middle[1] + (inset(line, soft)[:, 1] - middle[1]) * q, middle[0] + (inset(line, soft)[:, 0] - middle[0]) * q]) for q in (0.25, 0.55, 0.8)]
            side = inner + side
        rings += side if sign > 0 else side[::-1]
    return loft(rings, stuff, crease=crease)


def rounded(w, h, r, per=4):
    """A rectangle with round corners as an outline."""
    k = max(1, fine(per, 1))
    out = []
    for cx, cy, start in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 1), (-w / 2 + r, -h / 2 + r, 2), (w / 2 - r, -h / 2 + r, 3)):
        a = (start + np.arange(k + 1) / k) * np.pi / 2
        out.append(np.column_stack([cx + r * np.cos(a), cy + r * np.sin(a)]))
    return np.concatenate(out)


def block(x, y, z, stuff, soft=0.006, corner=None):
    """A box with soft edges around the origin."""
    corner = min(z, y) * 0.49 if corner is None else corner
    return slab(rounded(z, y, min(corner, min(z, y) * 0.49)), -x / 2, x / 2, stuff, min(soft, x * 0.45), per=1)


def shell(grid, thick, stuff, crease=42.0):
    """A sheet with thickness over a grid of points (rows, columns, 3)."""
    grid = np.asarray(grid, float)
    rows, cols = grid.shape[:2]
    du, dv = np.gradient(grid, axis=1), np.gradient(grid, axis=0)
    n = np.cross(du, dv)
    n /= np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-9)
    front, back = (grid + n * thick / 2).reshape(-1, 3), (grid - n * thick / 2).reshape(-1, 3)
    face = lattice(rows, cols, False)
    rim = np.concatenate([np.arange(cols), np.arange(1, rows) * cols + cols - 1, (rows - 1) * cols + np.arange(cols - 2, -1, -1), np.arange(rows - 2, 0, -1) * cols])
    after = np.roll(rim, -1)
    m = rows * cols
    edge = np.concatenate([np.stack([rim, after + m, after], -1), np.stack([rim, rim + m, after + m], -1)])
    return solid(np.concatenate([front, back]), np.concatenate([face, face[:, ::-1] + m, edge]), stuff, crease)


def fender(centre, radius, half, depth, start, stop, stuff, thick=0.004, flare=0.0, steps=26, lip=0.35):
    """A mudguard round a wheel: angles run in degrees from straight ahead, over the top, to the back."""
    a = np.radians(np.linspace(start, stop, fine(steps, 8)))
    v = np.linspace(-1, 1, fine(13, 7))
    across = np.sign(v) * np.minimum(1, np.abs(v) * 1.55) ** 0.9
    down = np.clip((np.abs(v) - 0.42) / 0.58, 0, 1) ** 1.25
    grid = np.zeros((len(a), len(v), 3))
    for i, t in enumerate(a):
        k = np.sin((i / (len(a) - 1)) * np.pi) ** lip
        tip = flare * max(0, 1 - i / (len(a) * 0.18)) ** 2
        r = radius + tip - down * depth * (0.35 + 0.65 * k) - np.abs(across) ** 3 * 0.012
        grid[i] = np.column_stack([across * half * (0.82 + 0.18 * k), centre[1] + r * np.sin(t), centre[0] + r * np.cos(t)])
    return shell(grid, thick, stuff, 50)


def wheel(radius, width, rim, hub, spokes=36, alloy=0, drum=0.055):
    """A wheel round the origin with its axle along x: wire spokes, or thick cast ones when alloy is set."""
    w = width / 2
    out = [lathe([(rim - 0.004, -w * 0.62), (rim + 0.006, -w * 0.86), ((rim + radius) / 2, -w), (radius - 0.012, -w * 0.86), (radius - 0.002, -w * 0.42), (radius, 0), (radius - 0.002, w * 0.42), (radius - 0.012, w * 0.86), ((rim + radius) / 2, w), (rim + 0.006, w * 0.86), (rim - 0.004, w * 0.62)], RUBBER, 48, 2, crease=60, shut=True)]
    metal = STEEL if alloy else CHROME
    out.append(lathe([(rim + 0.003, -w * 0.7), (rim - 0.004, -w * 0.72), (rim - 0.010, -w * 0.52), (rim - 0.016, -w * 0.2), (rim - 0.016, w * 0.2), (rim - 0.010, w * 0.52), (rim - 0.004, w * 0.72), (rim + 0.003, w * 0.7)], metal, 48, shut=True))
    out.append(lathe([(0.012, -hub), (drum * 0.72, -hub), (drum, -hub * 0.82), (drum, -hub * 0.4), (drum * 0.86, -hub * 0.3), (drum * 0.86, hub * 0.3), (drum, hub * 0.4), (drum, hub * 0.82), (drum * 0.72, hub), (0.012, hub)], CAST, 28))
    out.append(lathe([(0.009, -hub - 0.02), (0.009, hub + 0.02)], CHROME, 8))
    if alloy:
        for k in range(alloy):
            arm = curve([(0, drum * 0.7, 0.0, 0.017, 0.022), (0, (drum + rim) / 2, 0.014, 0.012, 0.015), (0, rim - 0.008, 0.0, 0.014, 0.022)], 4)
            rings = [np.column_stack([o[:, 0], np.full(len(o), y), z + o[:, 1]]) for _, y, z, a, b in arm for o in [oval(a, b, 3, fine(10, 6))]]
            out.append(loft(rings, CAST).turned(pitch=360 / alloy * k))
        return out
    n = fine(spokes, 14)
    for k in range(n):
        side = 1 if k % 2 else -1
        lean = 0.32 * (1 if k % 4 < 2 else -1)
        a, b = k / n * TAU, k / n * TAU + lean
        out.append(tube([(side * hub * 0.55, drum * 0.9 * np.cos(b), drum * 0.9 * np.sin(b)), (side * w * 0.12, (rim - 0.014) * np.cos(a), (rim - 0.014) * np.sin(a))], 0.0016, CHROME, 3, 1, (False, False)))
    return out


CELLS = {"plate": (0.5, 0.0, 0.5, 0.125), "dial": (0.0, 0.5, 0.25, 0.25), "lens": (0.25, 0.5, 0.25, 0.25)}


def picture(cell, wide, tall, stuff=PRINT, bend=0.0):
    """A small flat card that faces forward and shows one cell of the vehicles' picture sheet."""
    u, v, w, h = CELLS[cell]
    n = fine(8, 3)
    x = np.linspace(-0.5, 0.5, n)
    y = np.linspace(-0.5, 0.5, n)
    gx, gy = np.meshgrid(x, y)
    points = np.column_stack([gx.ravel() * wide, gy.ravel() * tall, bend * (1 - 4 * np.minimum(0.25, gx.ravel() ** 2 + gy.ravel() ** 2))])
    tris = lattice(n, n, False)
    at = np.column_stack([u + (0.5 + gx.ravel()) * w, v + (0.5 - gy.ravel()) * h])
    return Piece(points, tris, stuff, at[tris])


def shaded(points, tris, crease):
    """A normal for every corner, smooth across edges that bend less than each triangle's crease angle."""
    flat = np.cross(points[tris[:, 1]] - points[tris[:, 0]], points[tris[:, 2]] - points[tris[:, 0]])
    size = np.linalg.norm(flat, axis=1, keepdims=True)
    unit = flat / np.maximum(size, 1e-15)
    _, same = np.unique(np.round(points / 1e-5).astype(np.int64), axis=0, return_inverse=True)
    corner = same.ravel()[tris].ravel()
    owner = np.repeat(np.arange(len(tris)), 3)
    order = np.argsort(corner, kind="stable")
    _, first, count = np.unique(corner[order], return_index=True, return_counts=True)
    out = np.zeros((len(corner), 3))
    for k in np.unique(count):
        rows = first[count == k][:, None] + np.arange(k)
        mine = order[rows]
        who = owner[mine]
        near = np.einsum("aik,ajk->aij", unit[who], unit[who]) >= np.cos(np.radians(crease[who]))[:, :, None] - 1e-6
        out[mine] = np.einsum("aij,ajk->aik", near.astype(float), flat[who])
    length = np.linalg.norm(out, axis=1, keepdims=True)
    return np.where(length > 1e-14, out / np.maximum(length, 1e-14), np.repeat(unit, 3, 0))


NEAR = (0.022, 0.034, 0.05, 0.072, 0.1, 0.14, 0.19, 0.26)


def grid_of(blockers, cell):
    """A box of cells, filled where there is something solid, and its low corner."""
    low = blockers.min(0) - 0.05
    full = np.zeros(np.ceil((blockers.max(0) + 0.05 - low) / cell).astype(int) + 1, bool)
    full[tuple(((blockers - low) / cell).astype(int).T)] = True
    return full, low


def darkness(points, normals, blockers, cell=0.014, rays=40, reach=NEAR, fade=2.2):
    """How open to the sky each point is, from 0 to 1, by marching rays through a grid of filled cells."""
    full, low = grid_of(blockers, cell)
    shape = np.array(full.shape)
    k = np.arange(rays) + 0.5
    up, turn = 1 - k / rays, np.pi * (1 + 5 ** 0.5) * k
    flat = np.sqrt(1 - up ** 2)
    local = np.column_stack([flat * np.cos(turn), flat * np.sin(turn), up])
    side = np.cross(normals, np.where(np.abs(normals[:, 1:2]) < 0.9, [[0, 1, 0]], [[1, 0, 0]]))
    side /= np.linalg.norm(side, axis=1, keepdims=True)
    other = np.cross(normals, side)
    total = np.zeros(len(points))
    for a, b, c in local:
        d = side * a + other * b + normals * c
        hit = np.zeros(len(points))
        for far in reach:
            at = ((points + normals * cell * 1.1 + d * far - low) / cell).astype(int)
            ok = ((at >= 0) & (at < shape)).all(1)
            seen = np.zeros(len(points), bool)
            seen[ok] = full[tuple(at[ok].T)]
            hit = np.where((hit == 0) & seen, 1 - far * fade, hit)
        total += hit * c
    return np.clip(1 - total / local[:, 2].sum(), 0, 1)


def scatter(points, tris, step=0.009, most=60):
    """Points spread over triangles closely enough to fill a grid."""
    a, b, c = (points[tris[:, k]] for k in range(3))
    n = np.ceil(np.maximum(np.linalg.norm(b - a, axis=1), np.linalg.norm(c - a, axis=1)) / step).astype(int).clip(1, most)
    out = [points]
    for k in np.unique(n):
        i, j = np.meshgrid(np.arange(k + 1), np.arange(k + 1))
        keep = i + j <= k
        u, v = (i[keep] / k)[None, :, None], (j[keep] / k)[None, :, None]
        m = n == k
        out.append((a[m][:, None] + (b - a)[m][:, None] * u + (c - a)[m][:, None] * v).reshape(-1, 3))
    return np.concatenate(out)


def gathered(pieces):
    """Joins pieces into one mesh with a normal for every corner; colour and look come from each piece's stuff."""
    points, tris, looks, uvs, crease, start = [], [], [], [], [], 0
    for p in pieces:
        s = p.stuff
        points.append(p.points)
        tris.append(p.tris + start)
        looks.append(np.tile([*s.colour, s.rough, s.metal, s.paint, s.glow], (len(p.tris), 1)))
        uvs.append(np.tile(Q["blank"], (len(p.tris), 3, 1)) if p.uvs is None else p.uvs)
        crease.append(np.full(len(p.tris), p.crease))
        start += len(p.points)
    points, tris, looks, uvs, crease = (np.concatenate(v) for v in (points, tris, looks, uvs, crease))
    area = np.linalg.norm(np.cross(points[tris[:, 1]] - points[tris[:, 0]], points[tris[:, 2]] - points[tris[:, 0]]), axis=1)
    keep = area > 1e-9
    tris, looks, uvs, crease = tris[keep], looks[keep], uvs[keep], crease[keep]
    normals = shaded(points, tris, crease)
    row = np.concatenate([np.round(points[tris.ravel()], 5), np.round(normals, 2), np.repeat(np.round(looks, 3), 3, 0), np.round(uvs.reshape(-1, 2), 5)], 1)
    _, first, back = np.unique(row, axis=0, return_index=True, return_inverse=True)
    look = np.repeat(looks, 3, 0)[first]
    return {"points": points[tris.ravel()[first]], "normals": normals[first], "uvs": uvs.reshape(-1, 2)[first], "colours": look[:, :3], "looks": look[:, 3:], "triangles": back.reshape(-1, 3)}


def assemble(groups):
    """Turns named lists of pieces into meshes; every piece is darkened where the whole vehicle is close to it."""
    blockers = np.concatenate([scatter(p.points + at, p.tris) for pieces, at in groups.values() for p in pieces])
    out = {}
    for name, (pieces, at) in groups.items():
        m = gathered(pieces)
        m["colours"] = np.column_stack([m["colours"], darkness(m["points"] + at, m["normals"], blockers)])
        out[name] = {**m, "at": np.asarray(at, float)}
    return out
