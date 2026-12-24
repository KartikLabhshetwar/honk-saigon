"""The picture sheet, the scanned props and the small makers that shops, houses and street things share."""
import os
from dataclasses import replace

import numpy as np
from PIL import Image

import art
import petals
from kit import Piece, Stuff, block, lathe, loft
from scan import BARE, SOURCE, Scans, Sheet, Want
from scan import flat as scan_flat

WANTS = {
    "chair": Want("plastic_monobloc_chair_01", 320, 128),
    "crate_b": Want("plastic_crate_02", 480, 256),
    "plant_a": Want("potted_plant_01", 1300, 256, ("potted_plant_01_pot", "potted_plant_01_leaves", "potted_plant_01_stem"), True), "plant_b": Want("potted_plant_02", 900, 256, ("potted_plant_02_pot", "potted_plant_02_leaves"), True),
    "plant_c": Want("potted_plant_04", 240, 128), "money_tree": Want("pachira_aquatica_01", 1300, 256, ("pachira_aquatica_01_bark_c", "pachira_aquatica_01_leaves_c")),
    "broad": Want("anthurium_botany_01", 520, 256, ("anthurium_botany_01_a",), True), "striped": Want("calathea_orbifolia_01", 440, 256, ("calathea_orbifolia_01_a",), True), "bloom": Want("periwinkle_plant", 420, 256, ("periwinkle_plant_01_LOD0",), True),
    "basket": Want("wicker_basket_02", 300, 256, ("wicker_basket_02_base",)), "cabinet": Want("utility_box_02", 320, 512), "bag": Want("trashbag", 220, 256),
    "carton": Want("cardboard_box_01", 120, 256), "chest": Want("wooden_crate_01", 200, 256), "fan": Want("ceiling_fan", 260, 128), "gas": Want("small_lpg_tank", 240, 256), "tyre": Want("old_tyre", 200, 256),
    "car": Want("covered_car", 1800, 256), "bunch": Want("bananas", 240, 256, ("bananas_bunch",)), "apple": Want("food_apple_01", 40, 128, bright=0.17), "lime": Want("food_lime_01", 26, 128, bright=0.17), "pear": Want("food_pears_asian_01", 36, 128, ("food_pears_asian_01_b",), bright=0.36),
    "lychee": Want("food_lychee_01", 22, 128, bright=0.13), "round": Want("food_pomegranate_01", 44, 128, bright=0.62, grey=True), "mango": Want("food_avocado_01", 38, 128, bright=0.62, grey=True), "can": Want("plastic_jerrycan", 160, 128), "tools": Want("metal_tool_chest", 260, 256),
    "bread": Want("croissant", 12, 128, bright=0.27), "clay": Want("planter_pot_clay", 90, 128),
    "rim": Want("rusted_wheel_rim_01", 200, 256), "broom": Want("plastic_broom", 110, 128, ("plastic_broom",)), "tv": Want("Television_01", 140, 128), "clock": Want("wall_clock", 90, 128, ("wall_clock",)),
}
SKINS = {
    "beige": ("interior_tiles", 512, 1.9), "checks": ("floor_tiles_06", 512, 3.0), "terracotta": ("brown_floor_tiles", 512, 1.7), "terrazzo": ("terrazzo_tiles", 256, 2.0), "white": ("long_white_tiles", 512, 1.27),
    "wall": ("painted_plaster_wall", 512, 2.0), "shutter": ("painted_metal_shutter", 512, 2.0), "rusty": ("rusted_shutter", 512, 1.8), "tin": ("corrugated_iron_02", 512, 2.7), "old_tin": ("rusty_corrugated_iron", 256, 2.0),
    "table": ("wood_table_worn", 256, 0.55), "ply": ("plywood", 256, 0.5), "boards": ("wood_cabinet_worn_long", 256, 1.0), "damask": ("floral_jacquard", 256, 0.25), "plaid": ("fabric_pattern_05", 256, 0.5), "gingham": ("fabric_pattern_07", 128, 0.4),
    "satin": ("quatrefoil_jacquard_fabric", 128, 0.28), "weave": ("book_pattern", 128, 0.3), "concrete": ("concrete_wall_008", 512, 2.7), "bamboo": ("bamboo_wall", 256, 1.0), "paper": ("decrepit_wallpaper", 256, 2.5),
}
DRAWN = {"labels": (art.labels, 512), "curtains": (art.curtains, 512), "boards_print": (art.boards, 512), "silk": (art.silk, 256), "murals": (art.murals, 512), "bills": (art.bills, 512), "match": (art.match, 256), "new_year": (art.new_year, 256), "champions": (art.champions, 256),
         "heads": (petals.heads, 256), "apricot": (petals.apricot, 256), "peach": (petals.peach, 256)}
GREY = {"damask", "satin", "wall", "shutter", "tin", "weave"}


def skin(name, size):
    """A photographed surface; the ones that shops tint keep only their shades."""
    source = SKINS[name][0]
    get = lambda part: Image.open(os.path.join(SOURCE, "skins", f"{source}_{part}.jpg")).convert("RGB").resize((size, size), Image.LANCZOS)
    colour = np.asarray(get("colour")).astype(float)
    shape = np.full((size, size, 3), 128, np.uint8)
    shape[..., :2] = np.asarray(get("bend"))[..., :2]
    arm = np.asarray(get("arm")).astype(float)
    shape[..., 2] = arm[..., 1]
    if name in GREY:
        light = (colour / 255) ** 2.2
        grey = light @ [0.21, 0.72, 0.07]
        colour = np.repeat((np.clip(grey / grey.mean() * 0.62, 0, 1) ** (1 / 2.2) * 255)[..., None], 3, -1)
    return (colour * (0.5 + 0.5 * arm[..., :1] / 255)).clip(0, 255).astype(np.uint8), shape


class Yard:
    """Everything the makers need to know about the shared pictures."""

    def __init__(self, twigs):
        self.sheet = Sheet()
        for name, (_, size, _) in SKINS.items():
            self.sheet.want(name, size, lambda s, name=name: skin(name, s))
        for name, (draw, size) in DRAWN.items():
            self.sheet.want(name, size, draw)
        for name, (picture, bend) in twigs.items():
            size = picture.shape[0]
            self.sheet.want(name, size, lambda _, picture=picture, bend=bend: (picture, bend))
        self.sheet.want("blank", 64, lambda size: scan_flat(size, (255, 255, 255)))
        self.scans = Scans(WANTS, self.sheet)
        self.full = self.sheet.pack()
        self.mean = {name: self.shade(name) for name in self.sheet.cells}

    def shade(self, name):
        x, y, w, h = self.sheet.cells[name]
        part = self.sheet.colour[int(y * 2048):int((y + h) * 2048), int(x * 4096):int((x + w) * 4096)].reshape(-1, 4) / 255
        solid = part[:, 3] > 0.5
        return tuple(((part[solid, :3] if solid.any() else part[:, :3]) ** 2.2).mean(0))

    def light(self):
        """Drops the pictures, so that helpers can be started quickly."""
        self.sheet.colour = self.sheet.shape = None
        self.sheet.wanted = {}
        return self


here = {"yard": None, "lite": False}


def lite():
    return here["lite"]


def few(count, share=0.3):
    """Fewer small things in the copy for far away."""
    return max(1, int(round(count * share))) if lite() else count


def patch(cell, w, h, stuff=BARE, part=(0.0, 0.0, 1.0, 1.0)):
    """A flat picture that stands on the ground and looks forward; part is a corner and size inside the picture, from its top left."""
    points = np.array([[-w / 2, 0, 0], [w / 2, 0, 0], [w / 2, h, 0], [-w / 2, h, 0]], float)
    tris = np.array([[0, 1, 2], [0, 2, 3]])
    x, y, pw, ph = part
    at = np.array([[x, y + ph], [x + pw, y + ph], [x + pw, y], [x, y]])
    return Piece(points, tris, stuff, here["yard"].sheet.at(cell, at[tris]))


def wall(cell, w, h, step=0.0, stuff=BARE, start=(0.0, 0.0)):
    """A flat surface covered with a repeating photograph, cut finely enough to carry light and shade."""
    size = SKINS[cell][2]
    step = 9.0 if lite() else step or 9.0

    def cuts(length, first):
        k = np.arange(1, int((length + first) / size) + 1) * size - first
        n = max(1, int(np.ceil(length / step)))
        return np.unique(np.round(np.concatenate([np.linspace(0, length, n + 1), k[(k > 0.001) & (k < length - 0.001)]]), 4))

    xs, ys = cuts(w, start[0]), cuts(h, start[1])
    points, tris, uvs = [], [], []
    for x0, x1 in zip(xs[:-1], xs[1:]):
        for y0, y1 in zip(ys[:-1], ys[1:]):
            n = len(points)
            points += [[x0 - w / 2, y0, 0], [x1 - w / 2, y0, 0], [x1 - w / 2, y1, 0], [x0 - w / 2, y1, 0]]
            u, v = ((x0 + start[0]) / size) % 1, ((y0 + start[1]) / size) % 1
            u, v = (0 if u > 0.9999 else u), (0 if v > 0.9999 else v)
            du, dv = (x1 - x0) / size, (y1 - y0) / size
            corner = np.array([[u, 1 - v], [u + du, 1 - v], [u + du, 1 - v - dv], [u, 1 - v - dv]])
            for t in ([0, 1, 2], [0, 2, 3]):
                tris.append([n + i for i in t])
                uvs.append(corner[t])
    return Piece(np.array(points, float), np.array(tris), stuff, here["yard"].sheet.at(cell, np.array(uvs)))


def flat(cell, w, d, step=0.0, stuff=BARE, down=False):
    """A floor that runs back from its front edge, or a ceiling when it looks down."""
    p = wall(cell, w, d, step, stuff)
    return p.turned(pitch=90).moved(z=-d) if down else p.turned(pitch=-90)


def clad(piece, cell, metres=None, stuff=None, seed=0):
    """Wraps a solid in a photograph, each side seen straight on."""
    if lite():
        s = stuff or BARE
        return replace(piece, stuff=replace(s, colour=tuple(np.multiply(s.colour, here["yard"].mean[cell]))))
    p = piece.points[piece.tris]
    n = np.abs(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]))
    axis = n.argmax(1)
    pick = np.array([[2, 1], [0, 2], [0, 1]])[axis]
    at = np.take_along_axis(p, pick[:, None, :].repeat(3, 1), 2)
    low = piece.points.min(0)[pick][:, None]
    size = max(metres or SKINS[cell][2], np.ptp(piece.points, 0).max() * 1.001)
    at = (at - low) / size
    shift = np.random.default_rng(seed).random(2) * (1 - at.reshape(-1, 2).max(0))
    at = at + shift
    at[..., 1] = 1 - at[..., 1]
    return replace(piece, stuff=stuff or BARE, uvs=here["yard"].sheet.at(cell, at))


def bar(w, h, d, stuff, x=0.0, y=0.0, z=0.0, yaw=0.0, pitch=0.0, roll=0.0):
    """A plain box around a point: the cheapest solid."""
    s = np.array([[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]) * [w / 2, h / 2, d / 2]
    t = np.array([[4, 5, 6], [4, 6, 7], [1, 0, 3], [1, 3, 2], [0, 4, 7], [0, 7, 3], [5, 1, 2], [5, 2, 6], [3, 7, 6], [3, 6, 2], [0, 1, 5], [0, 5, 4]])
    p = Piece(s, t, stuff)
    return (p.turned(pitch, yaw, roll) if yaw or pitch or roll else p).moved(x, y, z)


def put(name, x=0.0, y=0.0, z=0.0, yaw=0.0, size=1.0, stuff=BARE, pitch=0.0, roll=0.0):
    """A scanned prop set down at a point; far away it is only a block of its own colour."""
    pieces = here["yard"].scans.get(name, stuff)
    if lite():
        p = np.concatenate([q.points for q in pieces])
        low, high = p.min(0), p.max(0)
        if (high - low).max() * size < 0.3:
            return []
        key = here["yard"].scans.parts[name][-1]
        tone = here["yard"].mean.get(key, (0.3, 0.3, 0.3))
        pieces = [bar(*((high - low) * [0.92, 1, 0.92]), Stuff(tuple(np.multiply(tone, stuff.colour)), 0.8), *((low + high) / 2))]
    return [p.sized(size, size, size).turned(pitch, yaw, roll).moved(x, y, z) for p in pieces]


def cyl(r, h, stuff, x=0.0, y=0.0, z=0.0, sides=12, top=None, cap=True):
    """An upright cylinder standing on a point."""
    top = r if top is None else top
    profile = [(0, 0), (r, 0), (top, h), (0, h)] if cap else [(r, 0), (top, h)]
    return lathe(profile, stuff, few(sides, 0.6), axis="y").moved(x, y, z)


INOX = Stuff((0.60, 0.61, 0.62), 0.32, 1.0)
IRON = Stuff((0.045, 0.045, 0.05), 0.55, 0.3)
ALLOY = Stuff((0.52, 0.53, 0.54), 0.42, 0.9)
STONE = Stuff((0.50, 0.47, 0.42), 0.86)
CREAM = Stuff((0.64, 0.60, 0.50), 0.72)
BLACK = Stuff((0.02, 0.02, 0.022), 0.6)
WHITE = Stuff((0.72, 0.72, 0.70), 0.5)
TUBE = Stuff((1.0, 1.0, 0.98), 0.4, 0.0, 0.0, 1.0)
ROPE = Stuff((0.012, 0.012, 0.013), 0.7)
RED_P, BLUE_P, GREEN_P, YELLOW_P, TEAL_P = (Stuff(c, 0.46) for c in ((0.34, 0.016, 0.016), (0.018, 0.075, 0.27), (0.025, 0.17, 0.08), (0.55, 0.31, 0.03), (0.04, 0.23, 0.25)))
ORANGES, POMELOS, MANGOES, GUAVAS = (Stuff(c, 1.0) for c in ((0.98, 0.34, 0.02), (0.42, 0.50, 0.10), (0.96, 0.50, 0.05), (0.30, 0.46, 0.12)))
PLASTICS = (RED_P, BLUE_P, RED_P, GREEN_P, YELLOW_P, TEAL_P)


def stool(stuff, x=0.0, z=0.0, yaw=0.0, tall=0.29, y=0.0):
    """The low plastic stool of every pavement here."""
    if lite():
        return [bar(0.27, tall, 0.27, stuff, x, y + tall / 2, z, yaw)]
    ring = lambda r, h: np.array([[sx * r, h, sz * r] for sx, sz in ((1, 0.55), (0.55, 1), (-0.55, 1), (-1, 0.55), (-1, -0.55), (-0.55, -1), (0.55, -1), (1, -0.55))])
    out = [loft([ring(0.125, tall - 0.008), ring(0.138, tall - 0.012), ring(0.143, tall - 0.05), ring(0.137, tall - 0.052)], stuff, (True, False), 30)]
    for sx in (1, -1):
        for sz in (1, -1):
            top, foot = np.array([sx * 0.108, tall - 0.03, sz * 0.108]), np.array([sx * 0.15, 0, sz * 0.15])
            square = lambda c, r: np.array([[c[0] + a * r, c[1], c[2] + b * r] for a, b in ((1, 1), (-1, 1), (-1, -1), (1, -1))])
            out.append(loft([square(top, 0.027), square(foot, 0.02)], stuff, crease=20))
    for a in (0, 90):
        out.append(bar(0.26, 0.022, 0.012, stuff, 0, tall * 0.42, 0.122).turned(yaw=a))
        out.append(bar(0.26, 0.022, 0.012, stuff, 0, tall * 0.42, -0.122).turned(yaw=a))
    return [p.turned(yaw=yaw).moved(x, y, z) for p in out]


def table(w, d, h, x=0.0, z=0.0, yaw=0.0, top="steel", y=0.0):
    """A shop table on thin legs."""
    plate = bar(w, 0.03, d, INOX if top == "steel" else BARE, 0, h - 0.015, 0) if lite() else block(w, 0.03, d, INOX, 0.006, 0.012).moved(y=h - 0.015)
    out = [plate if top == "steel" else clad(plate, top)]
    for sx in (1, -1):
        for sz in (1, -1):
            out.append(bar(0.028, h - 0.03, 0.028, INOX if top == "steel" else IRON, sx * (w / 2 - 0.05), (h - 0.03) / 2, sz * (d / 2 - 0.05)))
    if not lite():
        out += [bar(w - 0.1, 0.02, 0.02, INOX if top == "steel" else IRON, 0, 0.16, sz * (d / 2 - 0.05)) for sz in (1, -1)]
    return [p.turned(yaw=yaw).moved(x, y, z) for p in out]


def packet(k, w, h, d, x, y, z, yaw=0.0):
    """A printed box of goods."""
    u, v = (k % 8) / 8, (k // 8 % 8) / 8
    e = 0.008
    front = (u + e, v + e, 0.125 - 2 * e, 0.125 - 2 * e)
    side = (u + e, v + 0.088, 0.02, 0.026)
    stuff = Stuff((0.92, 0.92, 0.92), 0.9)
    out = [patch("labels", w, h, stuff, front).moved(z=d / 2), patch("labels", d, h, stuff, side).turned(yaw=90).moved(x=w / 2), patch("labels", d, h, stuff, side).turned(yaw=-90).moved(x=-w / 2), patch("labels", w, d, stuff, side).turned(pitch=-90).moved(y=h, z=d / 2)]
    return [p.turned(yaw=yaw).moved(x, y, z) for p in out]


def stocked(rng, x0, x1, y, z, deep=0.22, room=0.3):
    """A shelf's length of packets, tins and jars."""
    out, x = [], x0
    while x < x1 - 0.06:
        w = rng.uniform(0.09, 0.2) * (3 if lite() else 1)
        w = min(w, x1 - x)
        h = rng.uniform(0.55, 0.95) * room
        k = int(rng.integers(64))
        if rng.random() < 0.25 and not lite():
            tone = [(0.42, 0.05, 0.03), (0.55, 0.32, 0.05), (0.10, 0.22, 0.08), (0.5, 0.5, 0.46), (0.06, 0.12, 0.3)][int(rng.integers(5))]
            r = min(w, 0.1) / 2 * 0.92
            out.append(lathe([(r, 0), (r, h * 0.7), (r * 0.5, h * 0.86), (r * 0.5, h), (0, h)], Stuff(tone, 0.2), 7, axis="y", crease=50).moved(x + r, y, z))
            w = r * 2 + 0.008
        else:
            out += packet(k, w - 0.006, h, deep * rng.uniform(0.7, 1.0), x + w / 2, y, z + rng.uniform(-0.01, 0.01), rng.uniform(-4, 4))
        x += w
    return out


def shelves(rng, w, tiers, x=0.0, z=0.0, yaw=0.0, deep=0.32, first=0.32, gap=0.4, frame="boards", fill=True, y=0.0):
    """A rack of shelves full of goods."""
    out = []
    height = first + gap * tiers
    for sx in (-1, 1):
        out.append(clad(bar(0.035, height, deep, BARE, sx * w / 2, height / 2, 0), frame, seed=3))
    if not lite():
        out.append(clad(bar(w, height, 0.012, BARE, 0, height / 2, -deep / 2), frame, seed=4))
    for k in range(tiers):
        level = first + gap * k
        out.append(clad(bar(w, 0.026, deep, BARE, 0, level - 0.013, 0), frame, seed=k))
        if fill:
            out += stocked(rng, -w / 2 + 0.03, w / 2 - 0.03, level, 0.02, deep * 0.72, gap - 0.08)
    return [p.turned(yaw=yaw).moved(x, y, z) for p in out]


def loaf(rng, x, y, z, yaw=0.0, pitch=0.0, long=0.25):
    """A crusty small baguette."""
    r = long * 0.155
    p = lathe([(0, -long / 2), (r * 0.62, -long * 0.42), (r, -long * 0.16), (r, long * 0.16), (r * 0.62, long * 0.42), (0, long / 2)], BARE, few(6, 0.8), axis="x", crease=80).sized(y=0.84)
    p = clad(p, here["yard"].scans.parts["bread"][0], 0.26, Stuff((1.0, 0.86, 0.66), 0.9), int(rng.integers(99)))
    return p.turned(pitch, yaw).moved(x, y, z)


def lamp_tube(x, y, z, long=1.2, yaw=0.0):
    """A bare fluorescent lamp in its white holder."""
    out = [bar(long + 0.06, 0.035, 0.05, WHITE, 0, 0.03, 0)] if not lite() else []
    out.append(lathe([(0.0, -long / 2), (0.014, -long / 2), (0.014, long / 2), (0.0, long / 2)], TUBE, 6, axis="x"))
    return [p.turned(yaw=yaw).moved(x, y, z) for p in out]


def fridge(rng, x, z, yaw=0.0, y=0.06):
    """A tall drinks fridge with a lit row of bottles behind its door."""
    shell = Stuff((0.42, 0.42, 0.42), 0.35)
    head = [RED_P, BLUE_P, GREEN_P][int(rng.integers(3))]
    out = [bar(0.66, 1.85, 0.03, shell, 0, 0.98, -0.3), bar(0.03, 1.85, 0.6, shell, 0.32, 0.98, 0), bar(0.03, 1.85, 0.6, shell, -0.32, 0.98, 0), bar(0.66, 0.24, 0.62, shell, 0, 0.14, 0), bar(0.66, 0.26, 0.63, head, 0, 1.86, 0)]
    out += [bar(0.05, 1.42, 0.03, BLACK, s * 0.285, 0.99, 0.3) for s in (1, -1)] + [bar(0.62, 0.05, 0.03, BLACK, 0, h, 0.3) for h in (0.3, 1.69)]
    out.append(bar(0.6, 1.4, 0.01, Stuff((0.75, 0.78, 0.80), 0.5, 0, 0, 0.42), 0, 0.98, -0.27))
    tones = [(0.42, 0.02, 0.02), (0.08, 0.30, 0.05), (0.62, 0.32, 0.02), (0.02, 0.02, 0.02), (0.55, 0.60, 0.62), (0.03, 0.12, 0.40), (0.60, 0.50, 0.10)]
    for row in range(5):
        out.append(bar(0.6, 0.012, 0.44, WHITE, 0, 0.33 + row * 0.27, 0.0))
        for k in range(few(8, 0.4)):
            n = few(8, 0.4)
            tone = tones[int(rng.integers(len(tones)))]
            stuff = Stuff(tone, 0.15, 0, 0, 0.34)
            px = -0.25 + 0.5 * (k + 0.5) / n
            wide = 0.026 * 8 / n
            out.append(lathe([(wide, 0), (wide, 0.12), (wide * 0.45, 0.17), (wide * 0.45, 0.205)], stuff, few(6, 0.6), axis="y", crease=50).moved(px, 0.336 + row * 0.27, 0.16))
    return [p.turned(yaw=yaw).moved(x, y, z) for p in out]


def crate(k, x, y, z, yaw=0.0, size=1.0):
    """A plastic drinks crate in one of its usual colours."""
    return put("crate_b", x, y, z, yaw, size, (Stuff((0.95, 0.16, 0.12), 1.0), Stuff((0.20, 0.38, 0.92), 1.0), Stuff((1.0, 0.72, 0.16), 1.0), BARE)[k % 4])


def nest(x, y, z, w=0.46, d=0.36, h=0.1):
    """A shallow woven basket."""
    n = few(12, 0.6)
    a = np.arange(n) / n * 2 * np.pi
    ring = lambda k, level: np.column_stack([np.cos(a) * w / 2 * k, np.full(n, level), np.sin(a) * d / 2 * k])
    body = loft([ring(0.8, 0.0), ring(0.96, h * 0.6), ring(1.0, h), ring(0.92, h), ring(0.86, h * 0.35)], BARE, (False, True), 50)
    return [clad(body, "bamboo", 0.5, Stuff((0.80, 0.66, 0.46), 1.0), int(x * 91) % 50).moved(x, y, z)]


def heap(rng, fruit, w, d, y, count, size, stuff=BARE):
    """A mound of fruit in a box of w by d."""
    out = []
    n = few(count, 0.4)
    for k in range(n):
        a, r = k * 2.39996, np.sqrt((k + 0.5) / n)
        px, pz = np.cos(a) * r * w * 0.42, np.sin(a) * r * d * 0.42
        out += here_scan(fruit, stuff, size * (1.6 if lite() else 1), px, y + (1 - r ** 2) * size * 1.1, pz, rng)
    return out


def here_scan(name, stuff, size, x, y, z, rng):
    """A small scanned thing sized by its own width and turned any way."""
    pieces = here["yard"].scans.get(name, stuff)
    p = np.concatenate([q.points for q in pieces])
    low, high = p.min(0), p.max(0)
    k = size / (high - low)[[0, 2]].max()
    middle = (low + high) / 2
    turn = rng.uniform(0, 360, 3)
    return [q.moved(*-middle).sized(k, k, k).turned(turn[0], turn[1], turn[2]).moved(x, y + size * 0.4, z) for q in pieces]


def lantern(r, x, y, z, tone=(1.0, 1.0, 1.0), glow=0.42, tall=0.82):
    """A round cloth lantern with a wooden cap and a tassel; y is its middle."""
    n = few(11, 0.6)
    t = np.linspace(0.2, np.pi - 0.2, few(6, 0.8))
    ball = lathe([(r * np.sin(a), -r * tall * np.cos(a)) for a in t], Stuff(tone, 0.6, 0, 0, glow), n, axis="y", crease=85)
    ring = np.arctan2(ball.points[:, 0], ball.points[:, 2])
    u = (ring / (2 * np.pi)) % 1
    v = 0.5 - ball.points[:, 1] / (2 * r * tall)
    at = np.column_stack([u, v])[ball.tris]
    wrap = (at[..., 0].max(1) - at[..., 0].min(1)) > 0.5
    at[wrap, :, 0] = np.where(at[wrap, :, 0] < 0.5, at[wrap, :, 0] + 1, at[wrap, :, 0])
    at[..., 0] = np.clip(at[..., 0], 0, 1)
    out = [replace(ball, uvs=here["yard"].sheet.at("silk", at))]
    gold = Stuff((0.42, 0.22, 0.04), 0.5)
    out += [cyl(r * 0.36, r * 0.12, gold, 0, r * tall * 0.95, 0, 7), cyl(r * 0.36, r * 0.12, gold, 0, -r * tall * 1.05, 0, 7), cyl(r * 0.13, r * 0.9, Stuff((0.5, 0.05, 0.02), 0.8), 0, -r * tall * 1.05 - r * 0.9, 0, 5, r * 0.06)]
    return [p.moved(x, y, z) for p in out]


def shrine(x, z, yaw=0.0, y=0.06):
    """The small red altar on the floor of nearly every shop."""
    lac = Stuff((0.26, 0.012, 0.01), 0.3)
    gold = Stuff((0.62, 0.36, 0.06), 0.35, 0.6)
    out = [bar(0.42, 0.03, 0.34, lac, 0, 0.02, 0), bar(0.42, 0.44, 0.02, lac, 0, 0.23, -0.16), bar(0.02, 0.44, 0.3, lac, 0.2, 0.23, -0.02), bar(0.02, 0.44, 0.3, lac, -0.2, 0.23, -0.02), bar(0.48, 0.05, 0.38, lac, 0, 0.47, 0), bar(0.44, 0.04, 0.02, gold, 0, 0.43, 0.16)]
    if not lite():
        out += [cyl(0.05, 0.13, Stuff((0.66, 0.40, 0.30), 0.4), -0.07, 0.035, -0.06, 8, 0.03), cyl(0.05, 0.13, Stuff((0.6, 0.12, 0.05), 0.4), 0.07, 0.035, -0.06, 8, 0.03), cyl(0.035, 0.06, gold, 0, 0.035, 0.05, 8)]
        out += [lathe([(0, 0), (0.014, 0.012), (0, 0.04)], Stuff((1.0, 0.16, 0.06), 0.4, 0, 0, 0.95), 6, axis="y").moved(s * 0.15, 0.10, 0.08) for s in (1, -1)]
    return [p.turned(yaw=yaw).moved(x, y, z) for p in out]
