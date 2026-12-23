"""The lion of a lion dance: a painted head with fur, a jaw, lids and ears that move, and the silk of its body."""
from functools import partial

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter

from atlas import spread
from carve import bumped, cut, egg, flattened, hollow, lines, melt, netted, rope, settled, slope, thinned
from kit import TAU, Piece, Stuff, both, curve, lathe, lattice, shell, tube

MAIN, TRIM, PALE, INK = np.eye(3)[0], np.eye(3)[1], np.eye(3)[2], np.full(3, 0.004)
SKIN = Stuff((1.0, 1.0, 1.0), 1.0, 0.55)
MIRROR = Stuff((0.9, 0.93, 0.95), 0.03, 1.0)
EYE = np.array([0.165, 0.12, 0.27])
BALL = 0.104
JAW = np.array([0, -0.20, -0.02])
EAR = np.array([0.335, 0.20, -0.04])
BACK, BELOW, ROLL = -0.30, -0.23, 0.022
BROW = [(0.045, 0.215, 0.315), (0.10, 0.26, 0.31), (0.19, 0.275, 0.265), (0.285, 0.215, 0.165), (0.325, 0.13, 0.09)]
LIP = [(0.335, -0.215, 0.03), (0.325, -0.20, 0.13), (0.27, -0.165, 0.27), (0.16, -0.14, 0.385), (0.05, -0.128, 0.428), (0, -0.127, 0.43)]
HORN = [(0, 0.38, -0.03), (0, 0.50, -0.06), (0, 0.585, -0.02), (0, 0.62, 0.05)]


def folded(p):
    return np.column_stack([np.abs(p[:, 0]), p[:, 1:]])


def mask(p):
    """The head as it would be without holes for the eyes and the mouth."""
    q = folded(p)
    d = egg(q, (0, 0.06, -0.08), (0.36, 0.33, 0.36))
    d = melt(d, egg(q, (0, 0.27, 0.10), (0.25, 0.19, 0.21)), 0.10)
    d = melt(d, egg(q, (0.25, -0.06, 0.13), (0.15, 0.14, 0.17)), 0.07)
    d = melt(d, egg(q, (0, 0.04, 0.27), (0.11, 0.15, 0.13)), 0.06)
    d = melt(d, egg(q, (0, -0.02, 0.42), (0.085, 0.07, 0.08)), 0.035)
    d = melt(d, egg(q, (0.088, -0.045, 0.385), (0.055, 0.048, 0.06)), 0.022)
    d = melt(d, rope(q, BROW, 0.027), 0.03)
    d = melt(d, rope(q, LIP, 0.044), 0.03)
    return melt(d, rope(q, HORN, (0.075, 0.055, 0.04, 0.026)), 0.035)


def head(p):
    q = folded(p)
    d = hollow(mask(p), egg(q, EYE, np.full(3, 0.114)), 0.012)
    return hollow(d, egg(q, (0, -0.29, 0.16), (0.285, 0.145, 0.335)), 0.02)


def carved():
    """The left half of the head as a thin shell, open behind, below and inside the mouth."""
    points, tris = netted(head, (-0.02, -0.34, -0.38), (0.46, 0.70, 0.54), 0.0085)
    for keep in (lambda p: p[:, 0], lambda p: p[:, 2] - BACK, lambda p: p[:, 1] - BELOW, lambda p: mask(p) + ROLL):
        points, tris = cut(points, tris, keep)
    points, tris = thinned({"head": (points, tris, 3400)}, "lion")["head"]
    points[np.abs(points[:, 0]) < 2e-3, 0] = 0
    return points, tris


class Brush:
    """Paints a surface by the place of each of its texels: shares of the three dyes, height and gloss."""

    def __init__(self, p, n, scale):
        self.p, self.n, self.soft = folded(p), n, 0.7 / scale
        self.tone, self.rise, self.rough = np.tile(MAIN, (len(p), 1)), np.zeros(len(p)), np.full(len(p), 0.3)

    def inside(self, d):
        return np.clip(0.5 - d / (2 * self.soft), 0, 1)

    def fill(self, k, tone, rough=None):
        self.tone += (tone - self.tone) * k[:, None]
        if rough is not None:
            self.rough += (rough - self.rough) * k

    def cord(self, d, wide, tone, high=0.004, where=1.0):
        """A raised line where a distance is zero."""
        k = self.inside(np.abs(d) - wide / 2) * where
        self.fill(k, tone, 0.34)
        self.rise = np.maximum(self.rise, high * np.sqrt(np.clip(1 - (2 * d / wide) ** 2, 0, 1)) * where)

    def about(self, at):
        """How far each texel is from a place, and at which angle around it."""
        at = settled(mask, np.array(at, float)[None])[0]
        out = lines(slope(mask, at[None]))[0]
        side = lines(np.cross([0, 1, 0], out))
        q = self.p - at
        return np.linalg.norm(q, axis=1), np.arctan2(q @ np.cross(out, side), q @ side)

    def curl(self, at, size, turns=2.0, hand=1, start=0.0, ground=INK, line=TRIM, rim=PALE):
        """A cloud that rolls up into a spiral."""
        far, turn = self.about(at)
        k = turn / TAU * hand + start + turns * far / size
        step = size / turns
        self.fill(self.inside(far - size), ground, 0.22)
        self.cord((k % 1 - 0.5) * step, step * 0.52, line, 0.003, (far < size * 0.98) * np.clip(far / size * 6, 0, 1))
        self.cord(far - size, 0.011, rim)

    def flame(self, root, tip, wide, bend=0.0, tone=TRIM, rim=PALE, core=None):
        """A tongue of fire that runs over the surface from its root to its tip."""
        a, b = settled(mask, np.array([root, tip], float))
        long = np.linalg.norm(b - a)
        way = (b - a) / long
        out = lines(slope(mask, ((a + b) / 2)[None]))[0]
        side = lines(np.cross(out, way))
        q = self.p - a
        u = np.clip((q @ way) / long, -0.2, 1.2)
        v = q @ side - bend * long * np.sin(np.clip(u, 0, 1) ** 1.4 * np.pi) * (1 - 0.3 * u)
        t = np.clip(u, 0, 1)
        half = wide * np.minimum(1, (t / 0.3) ** 0.5) * np.clip((1 - t) / 0.72, 0, 1) ** 0.9
        near = np.where(np.abs(q @ out) < 0.09 + long * 0.2, 1.0, 0.0)
        d = np.maximum(np.abs(v) - half, np.maximum(-u, u - 1) * long)
        self.fill(self.inside(d - 0.006) * near, rim, 0.3)
        self.fill(self.inside(d) * near, tone, 0.26)
        if core is not None:
            self.fill(self.inside(np.abs(v) - half * 0.42) * (d < 0) * near, core, 0.26)
        self.rise = np.maximum(self.rise, 0.003 * np.clip(1 - np.abs(d - 0.003) / 0.004, 0, 1) * near)

    def beads(self, at, ring, count, size, tone=PALE):
        """A ring of small round studs."""
        far, turn = self.about(at)
        off = np.hypot(((turn / TAU * count) % 1 - 0.5) * TAU * ring / count, far - ring)
        self.stud(off, size, tone)

    def stud(self, off, size, tone=PALE):
        self.fill(self.inside(off - size), tone, 0.16)
        self.rise = np.maximum(self.rise, 0.6 * np.sqrt(np.clip(size ** 2 - off ** 2, 0, None)))


def face_paint(p, n, scale):
    """The painted face of the lion."""
    b = Brush(p, n, scale)
    x, y, z = b.p.T
    deep = mask(p)
    for k in range(5):
        root = np.array([0.055 + k * 0.052, 0.335 - k * k * 0.0065, 0.285 - k * 0.042])
        b.flame(root, root + [0.012 + k * 0.006, 0.15 - k * 0.012, -0.19 + k * 0.012], 0.034 - k * 0.002, 0.16, INK if k % 2 else TRIM, PALE, TRIM if k % 2 else INK)
    b.flame((0, 0.385, 0.27), (0, 0.50, 0.02), 0.032, 0, INK, PALE, TRIM)
    for k in range(5):
        a = np.radians(-62 + k * 27)
        root = np.array([0.30, 0.10 + 0.13 * np.sin(a), 0.09])
        b.flame(root, root + [0.03, 0.045 * np.sin(a) + 0.02, -0.24], 0.034, -0.14 if k > 2 else 0.14, INK if k % 2 else TRIM, PALE, TRIM if k % 2 else INK)
    far, turn = b.about(EYE)
    tooth = np.abs((turn / TAU * 13 + far * 9) % 1 - 0.5) * 2
    b.fill(b.inside(far - (0.158 + 0.045 * tooth ** 1.6)), PALE)
    b.fill(b.inside(far - (0.150 + 0.045 * tooth ** 1.6)), INK, 0.22)
    b.fill(b.inside(far - 0.150), TRIM)
    b.cord(far - 0.152, 0.012, PALE)
    b.beads(EYE, 0.1405, 34, 0.0052, PALE)
    b.fill(b.inside(far - 0.131), INK, 0.2)
    b.cord(far - 0.127, 0.012, TRIM)
    b.curl((0.30, -0.075, 0.235), 0.088, 2.2, 1, 0.1)
    b.curl((0.335, -0.17, 0.02), 0.062, 1.7, -1, 0.3, MAIN, PALE, TRIM)
    b.curl((0.20, 0.375, 0.02), 0.058, 1.7, 1, 0.2, INK, TRIM)
    b.curl((0.33, 0.265, -0.13), 0.062, 1.8, -1, 0.5, INK, TRIM)
    b.curl((0.10, 0.375, -0.20), 0.062, 1.8, 1, 0.5, MAIN, PALE, TRIM)
    bridge = (x < 0.10) & (z > 0.30) & (y > 0.02) & (y < 0.27) & (far > 0.158)
    ridge = ((y + x * 0.9) % 0.036) - 0.018
    b.fill(bridge * b.inside(np.abs(ridge) - 0.0105), INK, 0.22)
    b.cord(ridge, 0.0085, TRIM, 0.0035, bridge * 1.0)
    nose = np.sqrt((x / 0.10) ** 2 + ((y + 0.02) / 0.075) ** 2)
    b.fill(b.inside((nose - 1) * 0.08) * (z > 0.42), TRIM, 0.2)
    b.fill(b.inside((nose - 0.55) * 0.08) * (z > 0.45), PALE, 0.12)
    b.curl((0.098, -0.05, 0.435), 0.046, 1.5, -1, 0.0, INK, TRIM)
    lip = rope(b.p, LIP, 0.0)
    b.fill(b.inside(lip - 0.057), PALE)
    b.fill(b.inside(lip - 0.049), TRIM, 0.24)
    along = np.arctan2(x, z - 0.02) * 0.33
    b.stud(np.hypot((along % 0.034) - 0.017, np.abs(lip - 0.0455)), 0.0062)
    brow = b.inside(rope(b.p, BROW, 0.0) - 0.033) * (far > 0.135)
    b.fill(brow, TRIM, 0.3)
    b.fill(brow * b.inside(np.abs((x * 1.2 + y) % 0.036 - 0.018) - 0.008), INK, 0.3)
    b.stud(np.hypot(((np.arctan2(x, y - 0.06) * 0.3) % 0.045) - 0.0225, z - BACK - 0.030), 0.008)
    b.cord(z - BACK - 0.05, 0.013, TRIM)
    horn = (y > 0.45) & (np.hypot(x, z + 0.04) < 0.10)
    b.fill(horn * 1.0, TRIM, 0.24)
    b.fill(horn * b.inside(np.abs((y % 0.045) - 0.0225) - 0.008), INK, 0.2)
    b.fill((deep < -0.012) * 1.0, INK * 3, 0.8)
    return b


def noisy(rng, side, soft):
    n = gaussian_filter(rng.standard_normal((side, side)), soft)
    return n / n.std()


def stored(tone, rise, rough, scale, alpha=None):
    """Turns shares, heights and roughness into the two pictures of the sheet."""
    colour = np.clip(tone, 0, 1) ** (1 / 2.2)
    image = colour if alpha is None else np.dstack([colour, alpha])
    return (image * 255).round().astype(np.uint8), (np.dstack([bumped(rise, scale), rough]).clip(0, 1) * 255).round().astype(np.uint8)


def painted(flat, paint, side):
    """Paints a laid-out surface, bleeds the paint past its edges and lets it age a little."""
    normals = np.zeros_like(flat.points)
    corners = flat.points[flat.tris]
    np.add.at(normals, flat.tris.ravel(), np.repeat(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]), 3, 0))
    place, have = flat.spread_out(flat.points, lines(normals))
    b = paint(place[have][:, :3], place[have][:, 3:], flat.scale)
    full = np.zeros((side, side, 5))
    full[have] = np.column_stack([b.tone, b.rise, b.rough])
    full = spread(full, have)
    rng = np.random.default_rng(3)
    wash, grain = noisy(rng, side, 9), noisy(rng, side, 1.1)
    tone = full[..., :3] * (0.93 + 0.05 * wash + 0.025 * grain)[..., None]
    return stored(tone, full[..., 3] + wash * 0.00035 + grain * 0.00004, full[..., 4] + 0.04 * wash, flat.scale)


def strands(size, count, tone, seed, loose=0.05, short=0.66, root=0.5):
    """A lock of hair that grows down the picture from its top edge."""
    rng = np.random.default_rng(seed)
    big = size * 4
    shade, alpha = Image.new("L", (big, big)), Image.new("L", (big, big))
    ds, da = ImageDraw.Draw(shade), ImageDraw.Draw(alpha)
    clump = rng.uniform(0, 1, 26)
    for k in range(count):
        x0 = rng.uniform(-0.04, 1.04)
        near = clump[np.abs(clump - x0).argmin()]
        long = short + (0.985 - short) * rng.random() ** 0.7
        pull, bend = (near - x0) * rng.uniform(0.3, 0.9), rng.normal(0, loose)
        light = rng.uniform(0.55, 1.0) * (0.62 + 0.38 * k / count) * (0.82 + 0.18 * np.sin(near * 61))
        t = np.linspace(0, 1, 9)
        x = x0 + pull * t ** 1.5 + bend * t ** 2 + 0.006 * np.sin(t * 9 + k)
        y = t * long
        for i in range(8):
            wide = max(1, int(round((6.5 - 3.6 * t[i]) * big / 1024)))
            line = [(x[i] * big, y[i] * big - 2), (x[i + 1] * big, y[i + 1] * big)]
            ds.line(line, fill=int(255 * light * (root + (1 - root) * t[i] ** 0.7)), width=wide)
            da.line(line, fill=255, width=wide)
    small = lambda im: np.asarray(im.resize((size, size), Image.BOX), float) / 255
    a = small(alpha)
    s = small(shade) / np.maximum(a, 1e-3)
    s = spread(s[..., None], a > 0.05)[..., 0]
    dy, dx = np.gradient(gaussian_filter(s, 0.7))
    colour = (np.clip(s[..., None] ** 1.6 * tone, 0, 1) ** (1 / 2.2) * 255).round().astype(np.uint8)
    bend = np.dstack([0.5 - np.clip(dx * 2.2, -0.4, 0.4), np.full(s.shape, 0.5), np.full(s.shape, 0.72)])
    return np.dstack([colour, (np.clip(a * 1.35, 0, 1) * 255).round().astype(np.uint8)]), (bend * 255).round().astype(np.uint8)


def plane(size, wide):
    """Places of a square picture in metres from its middle, and how many texels a metre takes."""
    a = (np.arange(size) + 0.5) / size - 0.5
    x, y = np.meshgrid(a * wide, -a * wide)
    return x, y, size / wide


class Board(Brush):
    """A flat picture to paint on."""

    def __init__(self, size, wide):
        self.x, self.y, self.scale = plane(size, wide)
        self.shape = self.x.shape
        super().__init__(np.column_stack([self.x.ravel(), self.y.ravel(), np.zeros(size * size)]), None, self.scale)
        self.x, self.y = self.x.ravel(), self.y.ravel()

    def stored(self, seed=1, wear=1.0):
        side = self.shape[0]
        rng = np.random.default_rng(seed)
        wash, grain = noisy(rng, side, side / 60), noisy(rng, side, 1)
        square = lambda v: v.reshape(*self.shape, -1).squeeze()
        return stored(square(self.tone) * (0.94 + (0.04 * wash + 0.02 * grain) * wear)[..., None], square(self.rise), square(self.rough) + 0.03 * wash, self.scale)


def eye_picture(size):
    b = Board(size, 0.22)
    r = np.hypot(b.x, b.y)
    b.fill(np.ones(len(r)), PALE, 0.08)
    b.fill(b.inside(r - 0.066), TRIM, 0.08)
    b.fill(b.inside(r - 0.058), INK, 0.05)
    return b.stored(2, 0.4)


def lid_picture(size):
    """The lid from its rim, at the bottom, to where it slides under the brow."""
    b = Board(size, 0.3)
    up = b.y + 0.15
    for k in range(9):
        off = np.abs(b.x - (k - 4) * 0.034)
        b.fill(b.inside(off - 0.013 * np.clip((0.21 - up) / 0.12, 0, 1)) * (up > 0.05), INK if k % 2 else TRIM, 0.25)
    b.fill(b.inside(up - 0.062), PALE)
    b.fill(b.inside(up - 0.052), INK, 0.24)
    b.cord(up - 0.036, 0.012, TRIM)
    b.stud(np.hypot((b.x % 0.022) - 0.011, up - 0.052), 0.005)
    return b.stored(3)


def ear_picture(size):
    """An ear from its root, at the bottom, to its tip."""
    b = Board(size, 1.0)
    up = b.y + 0.5
    leaf = 0.40 * np.sin(np.clip(up, 0, 1) ** 0.75 * np.pi) ** 0.75
    d = np.abs(b.x) - leaf
    b.fill(b.inside(d + 0.05), PALE)
    b.fill(b.inside(d + 0.085), INK, 0.24)
    b.fill(b.inside(d + 0.15), TRIM, 0.24)
    b.fill(b.inside(d + 0.24), MAIN, 0.24)
    for k in range(7):
        b.stud(np.hypot(b.x, up - 0.18 - k * 0.09), 0.02)
    b.rise *= 0.06
    return b.stored(4)


def jaw_picture(size):
    """The outside of the jaw, seen from below: a circle whose bottom edge is the chin."""
    b = Board(size, 2.2)
    r, turn = np.hypot(b.x, b.y), np.arctan2(b.x, -b.y)
    tooth = np.abs((turn / TAU * 15) % 1 - 0.5) * 2
    b.fill(b.inside(0.62 + 0.2 * tooth - r), PALE)
    b.fill(b.inside(0.67 + 0.2 * tooth - r), INK, 0.24)
    b.fill(b.inside(0.86 - r), TRIM, 0.24)
    b.stud(np.hypot(((turn / TAU * 34) % 1 - 0.5) * TAU * 0.92 / 34, r - 0.92), 0.045)
    b.rise *= 0.12
    return b.stored(5)


def silk_picture(size):
    """Two rows of scales of the body's silk: across runs from the back, at the left, to the hem; along runs down."""
    b = Board(size, 0.88)
    across, along = b.x + 0.44, b.y + 0.44
    row = 0.22
    for k in range(5):
        for j in range(5):
            cx, cy = (j + (0.5 if k % 2 else 0)) * 0.176 + 0.02, k * row
            q = np.hypot((across - cx) / 0.094, (along - cy) / 0.20)
            here = along <= cy + 0.004
            b.fill(b.inside((q - 1.0) * 0.12) * here, PALE, 0.36)
            b.fill(b.inside((q - 0.93) * 0.12) * here, INK, 0.36)
            b.fill(b.inside((q - 0.84) * 0.12) * here, TRIM, 0.30)
            b.fill(b.inside((q - 0.66) * 0.12) * here, MAIN, 0.34)
            b.fill(b.inside((q - 0.30) * 0.12) * here, TRIM, 0.30)
            ring = np.abs((np.arctan2(across - cx, cy - along) / TAU * 26) % 1 - 0.5) * TAU * 0.09 / 26
            b.stud(np.where(here, np.hypot(ring, (q - 0.75) * 0.12), 1), 0.0042)
    b.fill(b.inside(across - 0.052), PALE, 0.4)
    b.fill(b.inside(across - 0.045), INK, 0.36)
    b.fill(b.inside(np.abs(across + np.abs((along % 0.11) - 0.055) * 0.8 - 0.03) - 0.009), TRIM, 0.3)
    b.fill(b.inside(0.795 - across), PALE, 0.4)
    b.fill(b.inside(0.803 - across), INK, 0.36)
    b.cord(across - 0.822, 0.012, TRIM)
    b.stud(np.hypot((along % 0.044) - 0.022, across - 0.852), 0.012, TRIM)
    weave = 0.5 + 0.5 * np.sin(b.x * 2200) * np.sin(b.y * 2200)
    b.tone *= (0.9 + 0.1 * weave)[:, None]
    b.rise = b.rise * 0.5 + 0.0009 * np.sin(b.y * 46 + 2.1 * np.sin(b.x * 9)) + 0.00005 * weave
    return b.stored(6)


def hairs(path, way, long, cell, sheet, rng, open_=1.0, wide=0.8, layers=((-34, 1.0), (-8, 0.96), (20, 0.86)), droop=0.0, core=(0, 0.1, 0), tint=1.0):
    """Cards of hair along a line: `way` is where the hair points at each place of the line, or one direction for all of it. Normals of hair are half as long, which tells the game to light both faces alike."""
    path = np.asarray(path, float)
    far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    cards = max(1, int(round(far[-1] / (long * wide))))
    way = lines(np.broadcast_to(np.asarray(way, float), path.shape))
    place = lambda table, at: np.stack([np.interp(at, far, table[:, a]) for a in range(3)], 1)
    out = {k: [] for k in ("points", "normals", "uvs", "colours", "looks", "triangles")}
    down = np.array([0, 0.4, 0.75, 1.0])
    cell_at = lambda u: np.stack([np.repeat(u[None], 4, 0).ravel(), np.repeat(0.01 + down * 0.97, 2)], -1)
    for k, (tilt, size) in enumerate(layers):
        shift = 0.5 * (k % 2)
        for c in range(cards + (k % 2)):
            at = np.clip(np.array([c - shift - 0.1, c - shift + 1.1]) / cards, 0, 1) * far[-1]
            if at[1] - at[0] < 1e-4:
                continue
            base, grow = place(path, at), lines(place(way, at))
            run = lines(base[1] - base[0])
            a = np.radians(tilt + rng.normal(0, 5))
            grow = lines(grow * np.cos(a) + np.cross(run, grow) * np.sin(a) + np.outer(grow @ run, run) * (1 - np.cos(a)) + run * rng.normal(0, 0.06))
            reach = long * size * rng.uniform(0.92, 1.08)
            q = np.concatenate([base + grow * reach * d + np.array([0, -1.0, 0]) * droop * reach * d * d for d in down])
            u = np.array([0.01, 0.99])[::1 if rng.random() < 0.5 else -1] * min(1.0, (at[1] - at[0]) / (long * wide))
            out["triangles"].append(lattice(4, 2, False) + 8 * len(out["points"]))
            out["points"].append(q)
            out["normals"].append(0.5 * lines(lines(q - core) * 0.8 + np.tile(grow, (4, 1)) * 0.3 + [0, 0.2, 0]))
            out["uvs"].append(sheet.at(cell, cell_at(u)))
            out["colours"].append(np.column_stack([np.full((8, 3), rng.uniform(0.9, 1.0) * tint), np.full(8, open_)]))
            out["looks"].append(np.column_stack([np.ones(8), np.zeros(8), np.repeat(down ** 1.5, 2) * 0.5, np.zeros(8)]))
    return {k: np.concatenate(v) for k, v in out.items()}


def flipped(mesh):
    """The same mesh on the other side of the body."""
    side = np.array([-1, 1, 1])
    return {**mesh, "points": mesh["points"] * side, "normals": mesh["normals"] * side, "triangles": mesh["triangles"][:, ::-1]}


def merged(*meshes):
    start = np.cumsum([0] + [len(m["points"]) for m in meshes])
    return {k: np.concatenate([m[k] + s if k == "triangles" else m[k] for m, s in zip(meshes, start)]) for k in ("points", "normals", "uvs", "colours", "looks", "triangles")}


def shifted(mesh, by):
    return {**mesh, "points": mesh["points"] + by}


def whole(sheet, cell, *pieces):
    """Gives plain pieces the one colour of a cell."""
    spot = sheet.at(cell, np.array([0.5, 0.5]))
    return [Piece(p.points, p.tris, p.stuff, np.tile(spot, (len(p.tris), 3, 1)), p.crease) for p in pieces]


def ball(sheet, at, size, rng):
    """A pompom on a spring."""
    a = np.linspace(-np.pi / 2, np.pi / 2, 7)
    core = whole(sheet, "main", lathe([(np.cos(t) * size * 0.6, np.sin(t) * size * 0.6) for t in a], Stuff((0.55, 0.55, 0.55), 1.0), 8, axis="y", crease=180).moved(*at))
    tufts = []
    for _ in range(8):
        axis = lines(rng.normal(size=3))
        side = lines(np.cross(axis, [0.3, 0.9, 0.2]))
        other = np.cross(axis, side)
        square = np.array([side + other, other - side, -side - other, side - other]) * size * 1.18 + at
        tufts.append({"points": square, "normals": 0.5 * lines(lines(square - at) + [0, 0.4, 0]), "uvs": sheet.at("fuzz", np.array([[1, 0], [0, 0], [0, 1], [1, 1.0]])), "colours": np.ones((4, 4)), "looks": np.tile([1, 0, 1.0, 0], (4, 1)), "triangles": np.array([[0, 1, 2], [0, 2, 3]])})
    return core, merged(*tufts)


def fuzz_picture(size):
    """A ball of wool as it looks against the light."""
    rng = np.random.default_rng(8)
    big = size * 4
    alpha, shade = Image.new("L", (big, big)), Image.new("L", (big, big))
    da, ds = ImageDraw.Draw(alpha), ImageDraw.Draw(shade)
    for _ in range(1500):
        a, r0, r1 = rng.uniform(0, TAU), rng.uniform(0, 0.3), rng.uniform(0.32, 0.48)
        b = a + rng.normal(0, 0.22)
        line = [(big * (0.5 + r0 * np.cos(a)), big * (0.5 + r0 * np.sin(a))), (big * (0.5 + r1 * np.cos(b)), big * (0.5 + r1 * np.sin(b)))]
        da.line(line, fill=255, width=3)
        ds.line(line, fill=int(rng.uniform(120, 255)), width=3)
    small = lambda im: np.asarray(im.resize((size, size), Image.BOX), float) / 255
    a, s = small(alpha), small(shade)
    s = spread((s / np.maximum(a, 1e-3))[..., None], a > 0.05)
    shape = np.full((size, size, 3), 128, np.uint8)
    shape[..., 2] = 220
    return np.dstack([(s ** 2.2 * MAIN) ** (1 / 2.2), np.clip(a * 1.4, 0, 1)[..., None]]).__mul__(255).round().astype(np.uint8), shape


def pictures(sheet):
    """Asks the sheet for every picture of the lion, and lays its head out."""
    points, tris = carved()
    flat = flattened(points, tris, 1024, mask(points[tris].mean(1)) < -0.010)
    sheet.want("head", 1024, lambda size: painted(flat, face_paint, size))
    sheet.want("silk", 512, silk_picture)
    sheet.want("fur", 256, partial(strands, count=1700, tone=PALE, seed=4))
    sheet.want("fringe", 256, partial(strands, count=1000, tone=TRIM, seed=5, loose=0.02, short=0.93, root=0.6))
    for name, picture in (("eye", eye_picture), ("lid", lid_picture), ("ear", ear_picture), ("jaw", jaw_picture), ("fuzz", fuzz_picture)):
        sheet.want(name, 128, picture)
    return flat


def on_skin(path, out=0.0, per=5):
    """A smooth line laid on the head, and the way out of the surface along it."""
    p = settled(mask, curve(path, per))
    n = lines(slope(mask, p))
    return p + n * out, n


def rim(count=40, z=BACK, sweep=128):
    """The back edge of the head, from low on the left over the top to low on the right."""
    a = np.radians(np.linspace(sweep, -sweep, count))
    low, high = np.zeros(count), np.full(count, 0.8)
    at = lambda r: np.column_stack([r * np.sin(a), 0.06 + r * np.cos(a), np.full(count, z)])
    for _ in range(30):
        mid = (low + high) / 2
        inner = mask(at(mid)) < 0
        low, high = np.where(inner, mid, low), np.where(inner, high, mid)
    return at(low)


def grid_piece(points, cell, sheet, stuff=SKIN, u=(0, 1), v=(1, 0), crease=80):
    """A sheet of cloth or paper over a table of points, with a picture from corner to corner."""
    rows, cols = points.shape[:2]
    tris = lattice(rows, cols, False)
    gu, gv = np.meshgrid(np.linspace(*u, cols), np.linspace(*v, rows))
    at = sheet.at(cell, np.stack([gu.ravel(), gv.ravel()], -1))
    return Piece(points.reshape(-1, 3), tris, stuff, at[tris], crease)


COLS, ROWS, REPEAT = 15, 25, 8


def silk(sheet):
    """The body's silk as a pattern for the game to hang: place holds column, row (both in tenths) and metres above the cloth; normal holds metres toward the tail and metres past the hem. Hair is told apart by how freely it swings."""
    parts = []
    middle = COLS // 2

    def add(place, reach, cell, u, v, tris, loose):
        n = len(place)
        place = np.asarray(place, float)
        open_ = 1 - 0.55 * np.abs(place[:, 0] - middle) / middle
        parts.append({"points": place * [0.1, 0.1, 1], "normals": np.column_stack([reach, np.zeros(n)]), "uvs": sheet.at(cell, np.column_stack([u, v])), "colours": np.column_stack([np.ones((n, 3)), open_]), "looks": np.column_stack([np.full(n, 1.5), np.full(n, 0.0 if loose else 0.35), np.full(n, loose), np.zeros(n)]), "triangles": tris})

    for side in (-1, 1):
        for first in range(0, ROWS - 1, REPEAT):
            r, c = np.meshgrid(np.arange(REPEAT + 1), np.arange(middle + 1), indexing="ij")
            tris = lattice(REPEAT + 1, middle + 1, False)
            place = np.column_stack([(middle + side * c).ravel(), (first + r).ravel(), np.zeros(r.size)])
            add(place, np.zeros((r.size, 2)), "silk", c.ravel() * 0.125 / 0.88, r.ravel() / REPEAT, tris[:, ::-1] if side > 0 else tris, 0.0)

    def strip(ends, lift, reach, cell, u=1.0, tint=1.0):
        """A card of hair between two points of the grid."""
        place = [(*ends[0], 0.004), (*ends[1], 0.004), (*ends[0], lift), (*ends[1], lift)]
        add(place, np.array([[0, 0], [0, 0], reach, reach]), cell, np.array([0, u, 0, u]), np.array([0.01, 0.01, 0.98, 0.98]), np.array([[0, 1, 3], [0, 3, 2]]), 0.5)

    for r in range(4, ROWS, 4):
        for c in range(COLS - 1):
            for lift, back in ((0.075, 0.02), (0.055, 0.06), (0.02, 0.085)):
                strip(((c, r), (c + 1, r)), lift, (back, 0), "fur")
    for c in (0, COLS - 1):
        for r in range(ROWS - 1):
            strip(((c, r), (c, r + 1)), 0.006, (0, 0.15), "fringe")
            strip(((c, r), (c, r + 1)), 0.03, (0, 0.05), "fur")
            strip(((c, r), (c, r + 1)), 0.045, (0, 0.01), "fur")
    for c in range(COLS - 1):
        strip(((c, ROWS - 1), (c + 1, ROWS - 1)), 0.006, (0.15, 0), "fringe")
    return merged(*parts)


def cuff(sheet, rng):
    """The fur that hides a dancer's shin, around the origin at the ankle."""
    a = np.linspace(0, TAU, 17)
    out = []
    for level, wide, long in ((0.30, 0.062, 0.12), (0.21, 0.068, 0.12), (0.12, 0.074, 0.11)):
        ring = np.column_stack([np.sin(a) * wide, np.full(17, level), np.cos(a) * wide * 1.08])
        out.append(hairs(ring, ring * [1, 0, 1] * 5.5 + [0, -0.75, 0], long, "fur", sheet, rng, core=(0, level, 0), wide=0.55, layers=((-14, 1.0), (10, 0.9))))
    return merged(*out)


def parts(sheet, flat):
    """The moving parts of the head by name: solid pieces, hair, and the point each turns about."""
    rng = np.random.default_rng(6)
    up = np.array([0, 1.0, 0])
    face = Piece(flat.points, flat.tris, SKIN, sheet.at("head", flat.texels / 1024), 75)
    eye = lathe([(max(np.cos(t), 0) * BALL, np.sin(t) * BALL) for t in np.radians(np.linspace(-20, 90, 10))], SKIN, 24, axis="z", crease=180)
    away = np.arctan2(np.hypot(eye.points[:, 0], eye.points[:, 1]), eye.points[:, 2])
    seen = lines(eye.points[:, :2]) * (away * BALL)[:, None] * 0.8
    eye = Piece(eye.points + EYE, eye.tris, SKIN, sheet.at("eye", np.stack([0.5 + seen[:, 0] / 0.22, 0.5 - seen[:, 1] / 0.22], -1))[eye.tris], 180)
    solid = both(face, eye)
    edge = rim()
    solid += whole(sheet, "trim", tube(edge, 0.013, SKIN, 7, 1, crease=90))
    spot = settled(mask, np.array([[0, 0.345, 0.32]]))[0]
    lean = np.degrees(np.arctan2(*lines(slope(mask, spot[None]))[0][[1, 2]]))
    glass = lathe([(0.0, 0.006), (0.030, 0.006), (0.046, 0.003)], MIRROR, 24, axis="z")
    ring = lathe([(0.044, 0.0), (0.046, 0.010), (0.054, 0.012), (0.060, 0.006), (0.061, -0.004)], SKIN, 24, axis="z", crease=60)
    solid += [p.turned(pitch=-lean).moved(*spot) for p in (*whole(sheet, "pale", glass), *whole(sheet, "trim", ring))]
    hair = []

    def furry(path, way, long, cell="fur", mirror=True, **more):
        tuft = hairs(path, way, long, cell, sheet, rng, **more)
        hair.append(tuft)
        if mirror:
            hair.append(flipped(tuft))

    line, n = on_skin(np.add(BROW, [0, 0.03, 0.02]), -0.004)
    furry(line, n * 0.8 + up * 0.8 + [0.2, 0, 0.1], 0.068, layers=((-40, 1.0), (-12, 1.0), (16, 0.95), (46, 0.8)))
    line, n = on_skin([(x * 1.06, y + 0.045, z + 0.025) for x, y, z in LIP], -0.006)
    furry(line, n * 0.6 + [0.1, -0.55, 0.25], 0.062, layers=((-26, 1.0), (8, 0.9), (38, 0.7)))
    line, n = on_skin([(0.345, -0.18, 0.02), (0.365, -0.08, -0.03), (0.37, 0.04, -0.04), (0.35, 0.15, -0.02)], -0.004)
    furry(line, n + [0.1, 0, -0.75], 0.075)
    away = lines(edge - [0, 0.06, BACK])
    furry(edge, away + [0, 0, -0.45], 0.10, mirror=False, layers=((-38, 1.0), (-8, 1.05), (22, 0.9), (48, 0.8)))
    crest = settled(mask, curve([(0.0, 0.47, -0.13), (0.0, 0.43, -0.20), (0.0, 0.37, -0.27)], 4))
    furry(crest, [0, 1.0, -0.5], 0.06, mirror=False)
    for at, long, size in (((0.115, 0.44, 0.10), 0.06, 0.030), ((0.235, 0.37, 0.05), 0.06, 0.028), ((0.33, 0.27, 0.02), 0.055, 0.028), ((0.0, 0.47, 0.12), 0.05, 0.030), ((0.045, 0.04, 0.42), 0.045, 0.022), ((0.36, -0.02, 0.07), 0.05, 0.026)):
        foot = settled(mask, np.array([at], float))[0]
        out = lines(slope(mask, foot[None]))[0]
        for s in ((1,) if at[0] == 0 else (1, -1)):
            turn = np.array([s, 1, 1])
            core, tuft = ball(sheet, (foot + out * long) * turn, size, rng)
            solid += core + whole(sheet, "trim", tube([foot * turn, (foot + out * long) * turn], 0.003, SKIN, 4, 1))
            hair.append(tuft)
    tip = np.array(HORN[-1]) + [0, 0.012, 0.03]
    core, tuft = ball(sheet, tip, 0.036, rng)
    solid += core
    hair.append(tuft)

    a, e = np.radians(np.linspace(-84, 84, 13)), np.radians(np.linspace(24, 150, 10))
    r = 0.1115
    lid = np.stack([np.stack([r * np.sin(a), np.full(len(a), 1.0) * r * np.cos(a) * np.sin(t), r * np.cos(a) * np.cos(t)], -1) for t in e])
    lids = both(grid_piece(lid + [EYE[0], 0, 0], "lid", sheet))
    lash = hairs(lid[0] * 1.01 + [EYE[0], 0, 0], lines(lid[0]) + [0, 0.35, 0.2], 0.05, "fur", sheet, rng, core=(EYE[0], -0.1, 0), layers=((-24, 1.0), (4, 0.95), (30, 0.8)))

    around, down = np.radians(np.linspace(-112, 112, 25)), np.radians(np.linspace(0, 90, 7))
    bowl_at, bowl = np.array([0, -0.255, 0.14]) - JAW, np.array([0.285, 0.105, 0.30])
    dish = lambda grow, c, s: bowl_at + np.stack([(bowl[0] + grow) * c * np.sin(around), 0.062 * np.clip(np.cos(around), 0, 1) ** 2 * c ** 2 - (bowl[1] + grow) * s, (bowl[2] + grow) * c * np.cos(around)], -1)
    outer, inner = (np.stack([dish(g, np.cos(t), np.sin(t)) for t in down]) for g in (0.0, -0.014))
    under = lambda q: np.stack([0.5 + (q[..., 0] - bowl_at[0]) / bowl[0] / 2.2, 0.5 + (q[..., 2] - bowl_at[2]) / bowl[2] / 2.2], -1)
    tris = lattice(7, 25, False)
    jaw = [Piece(outer.reshape(-1, 3), tris[:, ::-1], SKIN, sheet.at("jaw", under(outer).reshape(-1, 2))[tris[:, ::-1]], 80)]
    jaw += whole(sheet, "ink", Piece(inner.reshape(-1, 3), tris, SKIN, None, 80))
    lip = dish(0.0, 1.0, 0.0)
    jaw += whole(sheet, "trim", tube(lip + [0, 0.004, 0], 0.017, SKIN, 8, 1, crease=90))
    tongue = np.stack([np.stack([np.linspace(-1, 1, 9) * w, 0.018 * (1 - np.linspace(-1, 1, 9) ** 2) - 0.012 * np.exp(-(np.linspace(-1, 1, 9) / 0.2) ** 2) + y, np.full(9, z)], -1) for z, y, w in ((0.0, -0.075, 0.10), (0.12, -0.045, 0.115), (0.24, -0.005, 0.11), (0.33, 0.018, 0.085), (0.385, 0.018, 0.05), (0.40, 0.008, 0.02))])
    jaw += whole(sheet, "main", shell(tongue, 0.014, Stuff((1.0, 0.42, 0.42), 0.35), 80))
    beard = [hairs(lip * [1, 1, 1] + [0, -0.004, 0], lines(lip - bowl_at) + [0, -0.35, 0], 0.06, "fur", sheet, rng, core=bowl_at, layers=((-24, 1.0), (14, 0.9), (44, 0.75)))]
    chin = np.stack([dish(0.004, np.cos(t), np.sin(t))[8:17] for t in np.radians([14, 40])])
    for row, long in zip(chin, (0.30, 0.26)):
        beard.append(hairs(row, lines(row - bowl_at) * [1, 0, 1] * 0.45 + [0, -1.0, 0.1], long, "fur", sheet, rng, core=bowl_at + [0, 0.1, -0.1], wide=0.4, layers=((-14, 1.0), (2, 0.92), (16, 0.84)), droop=0.2))

    t, s = np.linspace(0, 1, 10), np.linspace(-1, 1, 7)
    half = 0.40 * np.sin(t ** 0.75 * np.pi) ** 0.75
    leaf = np.stack([np.stack([s * max(h, 0.03) * 0.21, np.full(7, k * 0.235), 0.030 * (s * h / 0.4) ** 2 - 0.05 * k * k], -1) for k, h in zip(t, half)])
    leaf_uv = np.stack([np.stack([0.5 + s * max(h, 0.03), np.full(7, 1 - k)], -1) for k, h in zip(t, half)])
    tris = lattice(10, 7, False)
    lean = lambda p: Piece(p, tris, SKIN).turned(pitch=16, yaw=42).turned(roll=-58).points
    front = lean(leaf.reshape(-1, 3))
    ear = Piece(front, tris, SKIN, sheet.at("ear", leaf_uv.reshape(-1, 2))[tris], 80)
    border = np.concatenate([front.reshape(10, 7, 3)[:, 0], front.reshape(10, 7, 3)[-2::-1, -1]])
    middle = front.reshape(10, 7, 3)[4, 3]
    trim = hairs(border, lines(border - middle), 0.05, "fur", sheet, rng, core=middle - [0.1, 0, 0.1], layers=((-24, 1.0), (22, 0.9)))
    mirrored = both(ear)
    return {
        "Head": (solid, hair, np.zeros(3)), "Lids": (lids, [lash, flipped(lash)], EYE * [0, 1, 1]), "Jaw": (jaw, beard, JAW),
        "EarL": (mirrored[:1], [trim], EAR), "EarR": (mirrored[1:], [flipped(trim)], EAR * [-1, 1, 1]),
    }
