"""The band that walks behind the lions, and what the police set up at a checkpoint. Everything faces +z and stands on y 0."""
import numpy as np
from PIL import Image, ImageDraw

import art
from kit import CHROME, DARK, RUBBER, STEEL, TAU, Piece, Stuff, block, both, lathe, lattice, rounded, slab, tube
from lion import INK, PALE, SKIN, TRIM, Board, noisy, whole

BRASS = Stuff((0.80, 0.55, 0.20), 0.24, 1.0)
WOOD = Stuff((0.42, 0.24, 0.11), 0.6)
PIPE = Stuff((0.30, 0.31, 0.32), 0.42, 0.85)
ORANGE = Stuff((0.80, 0.105, 0.012), 0.5)
FOIL = Stuff((0.78, 0.79, 0.80), 0.34, 0.0, 0.0, 0.10)
PLATE = Stuff((1.0, 1.0, 1.0), 1.0, 0.0, 0.0, 0.06)
LAMP = Stuff((1.0, 1.0, 1.0), 0.12, 0.0, 0.0, 1.0)
DRUM_TOP = 1.06
FLAG_ROOT, FLAG_SIDE = 0.85, 1.05


def drum_picture(size):
    """Red lacquer with gold clouds and two rows of nails: round the drum from left to right, from its top edge down."""
    b = Board(size, 1.0)
    x, y = b.x, b.y
    for k in range(4):
        for j, (up, r) in enumerate(((0.12, 0.10), (-0.13, 0.085))):
            cx = ((k + 0.5 * j) / 4 + 0.125 + 0.5) % 1 - 0.5
            dx = (x - cx + 0.5) % 1 - 0.5
            far, turn = np.hypot(dx, y - up), np.arctan2(y - up, dx)
            step = r / 1.8
            line = ((turn / TAU + 1.8 * far / r) % 1 - 0.5) * step
            b.cord(line, step * 0.4, TRIM, 0.004, far < r)
            b.cord(far - r, 0.011, TRIM, 0.004)
            tail = np.abs(y - up + r * np.cos(np.clip((dx - r) / 0.13, 0, 1) * np.pi / 2) * 0.9) - 0.007 * np.clip((r + 0.13 - dx) / 0.13, 0, 1)
            b.fill(b.inside(tail) * (dx > 0) * (dx < r + 0.13), TRIM, 0.3)
    for edge in (0.5, -0.5):
        b.fill(b.inside(np.abs(y - edge) - 0.10), INK, 0.3)
        b.stud(np.hypot((x % 0.05) - 0.025, y - edge * 0.90), 0.014, TRIM)
        b.stud(np.hypot(((x + 0.025) % 0.05) - 0.025, y - edge * 0.82), 0.014, TRIM)
    return b.stored(11)


def hide_picture(size):
    """The skin of the drum, grey where the sticks land."""
    b = Board(size, 1.0)
    r = np.hypot(b.x, b.y)
    n = noisy(np.random.default_rng(4), size, 9).ravel()
    b.fill(np.ones(len(r)), PALE * 0.62, 0.62)
    b.fill(np.clip(1 - r / 0.26 + n * 0.12, 0, 1) * 0.6, PALE * 0.26)
    b.fill(b.inside(0.445 - r), INK, 0.4)
    b.stud(np.hypot(((np.arctan2(b.y, b.x) / TAU * 40) % 1 - 0.5) * TAU * 0.468 / 40, r - 0.468), 0.014, TRIM)
    return b.stored(12)


def cloth_picture(size):
    """Red satin for the cart: a banner with the troupe's name above, a plain skirt below, both with a gold hem."""
    b = Board(size, 1.0)
    x, y = b.x, (b.y % 0.5) - 0.25
    fold = np.sin(x * 74 + 1.7 * np.sin(x * 13)) + 0.5 * np.sin(x * 121 + 2)
    b.rise = 0.0022 * fold * np.clip((0.22 - y) / 0.2, 0.25, 1)
    b.tone *= (0.86 + 0.09 * fold)[:, None]
    words = Image.new("L", (size, size // 2))
    d = ImageDraw.Draw(words)
    art.centred(d, size / 2, size * 0.15, "ĐOÀN LÂN SƯ RỒNG", art.fitted("tight", "ĐOÀN LÂN SƯ RỒNG", size * 0.72, size * 0.068), fill=255)
    art.centred(d, size / 2, size * 0.27, "SÀI GÒN", art.fitted("wide", "SÀI GÒN", size * 0.5, size * 0.085), fill=255)
    ink = np.concatenate([np.asarray(words, float).ravel() / 255, np.zeros(size * size // 2)])
    b.fill(ink, TRIM, 0.3)
    b.fill(b.inside(np.abs(y + 0.168) - 0.006), TRIM, 0.3)
    b.fill(b.inside(y + 0.195), TRIM * (0.5 + 0.5 * np.abs(np.sin(x * 420)))[:, None], 0.5)
    return b.stored(13)


def flag_picture(size):
    """The five-coloured flag of village feasts, with flames for an edge."""
    big = size * 4
    im, cut = Image.new("RGB", (big, big), (36, 120, 60)), Image.new("L", (big, big))
    d, c = ImageDraw.Draw(im), ImageDraw.Draw(cut)
    m = big * 0.09
    c.rectangle((0, m, big - m, big - m), fill=255)
    teeth = 11
    for k in range(teeth):
        a, b = m + (big - 2 * m) * k / teeth, m + (big - 2 * m) * (k + 1) / teeth
        mid = (a + b) / 2
        c.polygon([(big - m - 2, a), (big - 2, mid + m * 0.3), (big - m - 2, b)], fill=255)
        for low, tip in ((m + 2, 2), (big - m - 2, big - 2)):
            c.polygon([(a - m, low), (mid - m + m * 0.5, tip), (b - m, low)], fill=255)
    for k, tone in enumerate(((238, 234, 224), (30, 74, 160), (240, 190, 40), (196, 26, 30))):
        e = big * (0.17 + 0.085 * k)
        d.rectangle((e, e, big - e, big - e), fill=tone)
    colour = np.asarray(im.resize((size, size), Image.LANCZOS), float)
    rng = np.random.default_rng(3)
    weave = 1 + 0.05 * noisy(rng, size, 6) + 0.03 * np.sin(np.arange(size) * 2.2)[:, None]
    alpha = np.asarray(cut.resize((size, size), Image.LANCZOS))
    return np.dstack([np.clip(colour * weave[..., None], 0, 255), alpha]).round().astype(np.uint8), art.rough(size, 150)


def warn_picture(size):
    """The triangle that says to go slowly, and the board of the checkpoint under it."""
    big = size * 4
    im, cut = Image.new("RGB", (big, big), (196, 22, 26)), Image.new("L", (big, big))
    d, c = ImageDraw.Draw(im), ImageDraw.Draw(cut)
    tall = big * 0.66
    ring = lambda e: [(big / 2, e * 2), (big - 8 - e * 1.73, tall - e), (8 + e * 1.73, tall - e)]
    c.polygon(ring(4), fill=255)
    d.polygon(ring(big * 0.045), fill=(250, 200, 24))
    art.centred(d, big / 2, tall * 0.56, "ĐI", art.fitted("tight", "ĐI", big * 0.2, tall * 0.17), fill=(16, 16, 18))
    art.centred(d, big / 2, tall * 0.80, "CHẬM", art.fitted("tight", "CHẬM", big * 0.44, tall * 0.19), fill=(16, 16, 18))
    c.rounded_rectangle((big * 0.04, big * 0.72, big * 0.96, big * 0.97), big * 0.02, fill=255)
    d.rectangle((0, big * 0.70, big, big), fill=(20, 62, 148))
    d.rounded_rectangle((big * 0.055, big * 0.735, big * 0.945, big * 0.955), big * 0.015, outline=(240, 240, 238), width=int(big * 0.009))
    art.centred(d, big / 2, big * 0.845, "CHỐT KIỂM SOÁT", art.fitted("tight", "CHỐT KIỂM SOÁT", big * 0.80, big * 0.10), fill=(246, 246, 244))
    colour = np.asarray(art.aged(im.resize((size, size), Image.LANCZOS), np.random.default_rng(6), 0.05))
    return np.dstack([colour, np.asarray(cut.resize((size, size), Image.LANCZOS))]), art.rough(size, 95)


def fence_picture(size):
    """Warning stripes above, the name of the traffic police below."""
    big = size * 4
    im = Image.new("RGB", (big, big), (236, 236, 232))
    d = ImageDraw.Draw(im)
    for k in range(-1, 5):
        x = k * big / 4
        d.polygon([(x, big * 0.48), (x + big / 8, big * 0.48), (x + big / 4, 0), (x + big / 8, 0)], fill=(198, 24, 26))
    d.rectangle((0, big * 0.5, big, big), fill=(18, 58, 140))
    art.centred(d, big / 2, big * 0.66, "CẢNH SÁT", art.fitted("tight", "CẢNH SÁT", big * 0.7, big * 0.16), fill=(248, 248, 246))
    art.centred(d, big / 2, big * 0.87, "GIAO THÔNG", art.fitted("tight", "GIAO THÔNG", big * 0.84, big * 0.15), fill=(248, 214, 40))
    return np.asarray(art.aged(im.resize((size, size), Image.LANCZOS), np.random.default_rng(7), 0.06)), art.rough(size, 100)


def line_picture(size):
    """White road paint that tyres have worn."""
    rng = np.random.default_rng(9)
    wear = 0.6 * noisy(rng, size, size / 14) + 0.8 * noisy(rng, size, 2) + 0.4 * noisy(rng, size, 0.8)
    edge = np.minimum(np.arange(size), np.arange(size)[::-1])[:, None] / size
    alpha = np.clip((1.55 - wear) * 2, 0, 1) * np.clip(edge * 40, 0, 1)
    tone = 190 + 9 * noisy(rng, size, 5)[..., None] * [1, 1, 0.94]
    return np.dstack([np.clip(tone, 0, 255), alpha * 255]).round().astype(np.uint8), art.rough(size, 170)


def pictures(sheet):
    sheet.want("cloth", 512, cloth_picture)
    for name, picture in (("drum", drum_picture), ("flag", flag_picture), ("warn", warn_picture), ("fence", fence_picture)):
        sheet.want(name, 256, picture)
    for name, picture in (("hide", hide_picture), ("line", line_picture)):
        sheet.want(name, 128, picture)


def card(sheet, cell, w, h, part=(0.0, 0.0, 1.0, 1.0), stuff=PLATE, back=False):
    """A flat picture round the origin that looks forward; part is a corner and size inside the picture, from its top left."""
    points = np.array([[-w / 2, -h / 2, 0], [w / 2, -h / 2, 0], [w / 2, h / 2, 0], [-w / 2, h / 2, 0]], float)
    tris = np.array([[0, 1, 2], [0, 2, 3]])
    x, y, pw, ph = part
    at = np.array([[x, y + ph], [x + pw, y + ph], [x + pw, y], [x, y]])
    p = Piece(points, tris, stuff, sheet.at(cell, at[tris]))
    return p.turned(yaw=180) if back else p


def drum(sheet):
    """The big drum and the red cloth round its cart, in the troupe's colours."""
    n = 40
    turn = np.linspace(0, TAU, n + 1)
    level = np.linspace(0, 1, 9)
    wide = 0.345 + 0.075 * np.sin(level * np.pi)
    side = np.stack([np.column_stack([np.sin(turn) * w, np.full(n + 1, DRUM_TOP - k * 0.60), np.cos(turn) * w]) for k, w in zip(level, wide)])
    tris = lattice(9, n + 1, False)
    u, v = np.meshgrid(turn / TAU * 2 % 1.0000001, level)
    u[:, n // 2], u[:, n] = 1.0, 1.0
    left = tris[(tris % (n + 1)).max(1) <= n // 2]
    right = tris[(tris % (n + 1)).min(1) >= n // 2]
    u2 = u.copy()
    u2[:, n // 2] = 0.0
    made = [Piece(side.reshape(-1, 3), t, SKIN, sheet.at("drum", np.stack([w.ravel(), v.ravel()], -1))[t], 80) for t, w in ((left, u), (right, u2))]
    top = np.vstack([[0, DRUM_TOP + 0.004, 0], np.column_stack([np.sin(turn[:-1]) * 0.35, np.full(n, DRUM_TOP + 0.002), np.cos(turn[:-1]) * 0.35])])
    fan = np.array([[0, k + 1, (k + 1) % n + 1] for k in range(n)])
    made.append(Piece(top, fan, SKIN, sheet.at("hide", 0.5 + top[:, [0, 2]] / 0.70 * 0.98)[fan]))
    for w, yaw, away, row in ((1.0, 0, 0.53, 0), (1.0, 180, 0.53, 0), (1.04, 90, 0.51, 1), (1.04, -90, 0.51, 1)):
        gu, gv = np.meshgrid(np.linspace(0, 1, 21), np.linspace(0, 1, 5))
        sway = 0.014 * np.sin(gu * 24 + 1.2 * row) * (0.25 + gv) + 0.03 * gv
        cloth = np.stack([(gu - 0.5) * w * (1 + 0.04 * gv), 0.485 - 0.36 * gv, away + sway], -1).reshape(-1, 3)
        t = lattice(5, 21, False)[:, ::-1]
        at = np.stack([gu.ravel(), (row + gv.ravel() * 0.98 + 0.01) / 2], -1)
        made.append(Piece(cloth, t, SKIN, sheet.at("cloth", at)[t], 80).turned(yaw=yaw))
    return made


def cart(sheet):
    """What carries the drum: a board on an axle, with a rail at the back to push it."""
    metal = [tube([(-0.36, DRUM_TOP - 0.1, 0.0), (-0.43, DRUM_TOP - 0.12, 0.0), (-0.44, DRUM_TOP - 0.2, 0.0), (-0.40, DRUM_TOP - 0.22, 0.0)], 0.012, BRASS, 7).turned(yaw=a) for a in (45, 135, 225, 315)]
    frame = [block(0.98, 0.05, 1.02, PIPE, 0.008, 0.02).moved(0, 0.44, 0)]
    frame += both(tube([(0.46, 0.44, -0.46), (0.46, 0.80, -0.62), (0.46, 0.98, -0.74), (0.40, 1.0, -0.78), (0.0, 1.0, -0.78)], 0.016, PIPE, 8), block(0.04, 0.32, 0.04, PIPE, 0.004).moved(0.42, 0.28, 0.44))
    frame += [tube([(-0.64, 0.31, 0), (0.64, 0.31, 0)], 0.014, STEEL, 8, 1)]
    frame += both(lathe([(0, -0.02), (0.05, -0.02), (0.05, 0.02), (0, 0.02)], RUBBER, 14).moved(0.42, 0.07, 0.44))
    return whole(sheet, "one", *metal, *frame)


def cart_wheel(sheet):
    """One spoked wheel round its axle."""
    r = 0.31
    out = [lathe([(r - 0.05, -0.02), (r - 0.01, -0.024), (r, 0), (r - 0.01, 0.024), (r - 0.05, 0.02)], RUBBER, 30, shut=True), lathe([(r - 0.055, -0.014), (r - 0.044, 0), (r - 0.055, 0.014)], CHROME, 30, shut=True), lathe([(0, -0.05), (0.028, -0.05), (0.028, 0.05), (0, 0.05)], STEEL, 10)]
    out += [tube([(0.02 * (-1) ** k, 0, 0), (0, (r - 0.05) * np.cos(a), (r - 0.05) * np.sin(a))], 0.0035, CHROME, 4, 1, (False, False)) for k, a in enumerate(np.linspace(0, TAU, 17)[:-1])]
    return whole(sheet, "one", *out)


def stick(sheet):
    """A drumstick held near its thick end; it points up."""
    return whole(sheet, "one", lathe([(0, -0.09), (0.015, -0.088), (0.0145, 0.05), (0.011, 0.26), (0.0115, 0.275), (0.006, 0.292), (0, 0.293)], WOOD, 9, axis="y", crease=60))


def cymbal(sheet):
    """A brass cymbal that looks to +z, with the knot of red cloth that a fist holds behind it."""
    disc = lathe([(0.004, -0.032), (0.03, -0.031), (0.05, -0.020), (0.062, -0.006), (0.12, -0.002), (0.172, 0.006), (0.172, 0.0085), (0.12, 0.001), (0.063, -0.002), (0.048, -0.016), (0.03, -0.027), (0.004, -0.028)], BRASS, 40, axis="z", crease=40, shut=True)
    return whole(sheet, "one", disc) + whole(sheet, "main", lathe([(0, -0.10), (0.022, -0.095), (0.026, -0.06), (0.012, -0.04), (0, -0.03)], Stuff((0.8, 0.8, 0.8), 0.9), 9, axis="z", crease=80))


def banner(sheet):
    """A flag on its pole, held at the origin; it flies toward -z."""
    pole = lathe([(0, -0.75), (0.014, -0.75), (0.014, FLAG_ROOT + FLAG_SIDE), (0, FLAG_ROOT + FLAG_SIDE + 0.01)], Stuff((0.62, 0.42, 0.12), 0.4), 8, axis="y")
    tip = lathe([(0.004, 0), (0.02, 0.02), (0.012, 0.045), (0.028, 0.09), (0.0, 0.17)], BRASS, 10, axis="y", crease=50).moved(0, FLAG_ROOT + FLAG_SIDE, 0)
    k = 13
    gu, gv = np.meshgrid(np.linspace(0, 1, k), np.linspace(0, 1, k))
    cloth = np.stack([0.05 * np.sin(gu * 5) * gu, FLAG_ROOT + FLAG_SIDE * (1 - gv) - 0.14 * gu ** 2, -0.014 - gu * FLAG_SIDE * 0.97], -1).reshape(-1, 3)
    t = lattice(k, k, False)
    sail = Piece(cloth, t, Stuff((1.0, 1.0, 1.0), 1.0, 0.0, 1.0), sheet.at("flag", np.stack([gu.ravel(), gv.ravel()], -1))[t], 80)
    return whole(sheet, "one", pole, tip) + [sail]


def cone(sheet):
    """A traffic cone."""
    at = lambda y: 0.135 - (y - 0.03) / 0.69 * 0.108
    ring = lambda a, b, stuff, out=0.0: lathe([(at(a) + out, a), (at(b) + out, b)], stuff, 22, axis="y", crease=50)
    body = lathe([(0.15, 0.028), (at(0.05), 0.05), (at(0.70), 0.70), (0.018, 0.712), (0, 0.712)], ORANGE, 22, axis="y", crease=50)
    base = slab(rounded(0.37, 0.37, 0.06), 0, 0.032, Stuff((0.05, 0.045, 0.045), 0.8), 0.008, per=1).turned(roll=90)
    return whole(sheet, "one", base, body, ring(0.29, 0.42, FOIL, 0.002), ring(0.49, 0.575, FOIL, 0.002))


def fence(sheet):
    """A folding barrier of the traffic police."""
    legs = both(*[tube([(0.70, 0.02, s * 0.27), (0.70, 1.0, s * 0.02)], 0.014, PIPE, 7, 1) for s in (1, -1)])
    rails = [tube([(-0.80, y, 0.03 * s), (0.80, y, 0.03 * s)], 0.012, PIPE, 7, 1) for y, s in ((1.02, 0), (0.42, 3.8), (0.42, -3.8))]
    boards = [block(1.62, 0.24, 0.016, FOIL, 0.004, 0.006).moved(0, 0.89, 0.0), block(1.0, 0.36, 0.016, FOIL, 0.004, 0.006).moved(0, 0.56, 0.0)]
    prints = []
    for back in (False, True):
        s = -1 if back else 1
        prints += [card(sheet, "fence", 0.80, 0.235, (0, 0.004, 1, 0.47), PLATE, back).moved(x, 0.89, s * 0.0095) for x in (0.40, -0.40)]
        prints.append(card(sheet, "fence", 0.985, 0.35, (0, 0.504, 1, 0.492), PLATE, back).moved(0, 0.56, s * 0.0095))
    return whole(sheet, "one", *legs, *rails, *boards) + prints


def beacon(sheet, cell):
    """One lamp of the pair on a barrier."""
    side = 0.085 if cell == "main" else -0.085
    foot = lathe([(0, 0), (0.05, 0), (0.05, 0.03), (0, 0.03)], DARK, 16, axis="y").moved(side, 1.03, 0)
    dome = lathe([(0.044, 0.03), (0.044, 0.09), (0.034, 0.115), (0.0, 0.125)], LAMP, 16, axis="y", crease=70).moved(side, 1.03, 0)
    return whole(sheet, "ink", foot) + whole(sheet, cell, dome)


def warning(sheet):
    """The warning on its three legs."""
    legs = [tube([(0, 0.95, -0.06), (x, 0.0, z)], 0.012, PIPE, 7, 1) for x, z in ((0.34, 0.06), (-0.34, 0.06), (0.0, -0.46))]
    plate = Stuff((0.45, 0.46, 0.47), 0.4, 0.8)
    face = card(sheet, "warn", 0.84, 0.84, (0, 0, 1, 1))
    rear = card(sheet, "warn", 0.84, 0.84, (0, 0, 1, 1), plate, True)
    rear = Piece(rear.points * [-1, 1, 1], rear.tris[:, ::-1], plate, rear.uvs[:, ::-1])
    return whole(sheet, "one", *legs) + [face.moved(0, 1.10, 0.004), rear.moved(0, 1.10, -0.004)]


def stripe(sheet):
    """A line of road paint across the street."""
    n = 6
    return [card(sheet, "line", 11.5 / n, 0.45, (0, 0, 1, 1) if k % 2 else (1, 0, -1, 1), Stuff((1.0, 1.0, 1.0), 1.0)).turned(pitch=-90).moved((k - (n - 1) / 2) * 11.5 / n, 0, 0) for k in range(n)]


def baton(sheet):
    """The striped stick of a traffic officer; it points up."""
    out = []
    for k in range(6):
        a, b = -0.10 + k * 0.085, -0.10 + (k + 1) * 0.085
        r = 0.0165 + 0.002 * (k > 1)
        out.append(lathe([(0 if k == 0 else r, a), (r, a), (r, b), (0 if k == 5 else r, b)], Stuff((0.02, 0.02, 0.02), 0.35) if k % 2 == 0 else Stuff((0.80, 0.80, 0.78), 0.35, 0, 0, 0.12), 12, axis="y"))
    return whole(sheet, "one", *out)


def parts(sheet):
    """Everything by name."""
    return {
        "Cart": cart(sheet), "Drum": drum(sheet), "Wheel": cart_wheel(sheet), "Stick": stick(sheet), "Cymbal": cymbal(sheet), "Flag": banner(sheet),
        "Cone": cone(sheet), "Fence": fence(sheet), "Red": beacon(sheet, "main"), "Blue": beacon(sheet, "pale"), "Warning": warning(sheet), "Line": stripe(sheet), "Baton": baton(sheet),
    }
