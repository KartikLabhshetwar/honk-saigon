"""Puts one person together: body, clothes, rest pose, then hats and bags."""
import os
from functools import cache

import numpy as np
from PIL import Image
from scipy import ndimage

import human as h
from human import PACK, UNIT
import things

SKINS = {
    "young_man": "skins/young_asian_male/young_lightskinned_male_diffuse3.png",
    "man": "skins/middleage_asian_male/middleage_lightskinned_male_diffuse2.png",
    "old_man": "skins/old_asian_male/old_lightskinned_male_diffuse2.png",
    "young_woman": "skins/young_asian_female/young_lightskinned_female_diffuse3.png",
    "woman": "skins/middleage_asian_female/middleage_lightskinned_female_diffuse2.png",
    "old_woman": "skins/old_asian_female/old_lightskinned_female_diffuse2.png",
}
UNITS = "expression/units/asian/"
LIPS = ("mouth/mouth-upperlip-volume-incr", "mouth/mouth-lowerlip-volume-incr")
EARS = ("ears/l-ear-scale-incr", "ears/r-ear-scale-incr")
SEAM = [474, 520]
EVEN = 0.35
both = lambda name: {UNITS + name.format("left"): 1.0, UNITS + name.format("right"): 1.0}
OPEN = {f"eyes/{side}-eye-height{k}-incr": much for side in "lr" for k, much in ((1, 0.3), (2, 0.6), (3, 0.35))}
MOODS = {
    "happy": {UNITS + "mouth-corner-puller": 0.72, UNITS + "mouth-upward-retraction": 0.3, UNITS + "mouth-retraction": 0.21, **{f"cheek/{side}-cheek-trans-up": 0.3 for side in "lr"}, **{k: 0.26 for k in both("eye-{}-slit")}, **{k: 0.17 for k in both("eyebrows-{}-up")}},
    "scared": {UNITS + "mouth-open": 0.34, UNITS + "mouth-retraction": 0.2, **{k: 0.9 for k in both("eyebrows-{}-inner-up")}, **{k: 0.5 for k in both("eyebrows-{}-up")}, **{k: 0.7 for k in both("eye-{}-opened-up")}},
    "angry": {UNITS + "mouth-compression": 0.42, UNITS + "mouth-depression": 0.44, **{k: 0.8 for k in both("eyebrows-{}-down")}, **{k: 0.36 for k in both("nose-{}-elevation")}, **{k: 0.28 for k in both("eye-{}-slit")}},
    "blink": {k: 1.0 for k in both("eye-{}-closure")},
}


def file(*path):
    return os.path.join(PACK, *path)


def pictures(folder):
    """The colour and normal images that come with a garment."""
    found = {}
    for name in sorted(os.listdir(file(folder))):
        if name.endswith("_diffuse.png"):
            found["image"] = file(folder, name)
        elif name.endswith("_normal.png"):
            found["bump"] = file(folder, name)
    return found


@cache
def evened(path):
    """A picture of hair without the light that was painted into it: its strands stay, and a little of how its locks differ. Even hair is EVEN bright."""
    rgba = np.asarray(Image.open(path).convert("RGBA"), np.float32) / 255
    tone, cover = rgba[..., :3].mean(-1) + 0.03, np.maximum(rgba[..., 3], 1e-3)
    blur = lambda v, size: ndimage.gaussian_filter(v * cover, size) / ndimage.gaussian_filter(cover, size)
    lock, broad = blur(tone, 12), blur(tone, 60)
    even = np.clip(tone / lock, 0.4, 2) * np.clip(lock / broad, 0.4, 2) ** 0.5 * EVEN
    return Image.fromarray((np.clip(np.dstack([even, even, even, rgba[..., 3]]), 0, 1) * 255).astype(np.uint8), "RGBA")


def gaze(c, rgba, inside, normal):
    """Dark brown eyes in the shade of the upper lid, with a spark of sky in each."""
    at = c.spread_out(c.part.points)
    tone = rgba[..., :3].mean(-1)
    out = tone[..., None] * np.array([0.84, 0.80, 0.77])
    for side in (1, -1):
        mine = at[..., 0] * side > 0
        if not (mine & inside & (tone < 0.05)).any():
            continue
        pupil = at[mine & inside & (tone < 0.05)].mean(0)
        far = np.linalg.norm(at - pupil, axis=-1)
        iris = np.clip((0.0061 - far) / 0.0007, 0, 1)[..., None]
        threads = np.clip(tone / np.median(tone[mine & (far < 0.005)]), 0.5, 1.6)[..., None]
        brown = np.array([0.185, 0.115, 0.08]) * threads * np.clip((0.0066 - far) / 0.0024, 0.25, 1)[..., None] * np.clip((far - 0.0016) / 0.0006, 0.04, 1)[..., None]
        spark = np.clip((0.0011 - np.linalg.norm(at - pupil - [-0.0017, 0.0019, 0], axis=-1)) / 0.0004, 0, 1)[..., None]
        shade = 1 - 0.55 * np.clip((at[..., 1:2] - pupil[1] - 0.0005) / 0.0045, 0, 1)
        shown = (out * (1 - iris) + brown * iris) * shade
        out = np.where(mine[..., None], shown * (1 - spark) + 0.92 * spark, out)
    return np.dstack([np.clip(out, 0, 1), np.ones(tone.shape)])


class Figure:
    """One person: parts are in the shaped body's own units until settle() turns them into metres on the ground."""

    def __init__(self, shape, skin, curl=0.35, thumb=0.3, eyes="brown", moody=False):
        self.flat = h.morph(h.base()[0], {**h.shape_moves(shape), **{k: v * shape.asian for k, v in OPEN.items()}, "mouth/mouth-angles-up": 0.3, UNITS + "mouth-parling": -0.3})
        self.moods = {name: h.morph(self.flat, moves) for name, moves in MOODS.items()} if moody else {}
        self.moves, self.shape = h.hand_moves(curl, thumb), shape
        self.skin = file(SKINS[skin])
        self.parts, self.prop = [], []
        self.hidden = np.zeros(len(self.flat), bool)
        self.lift = 0.0
        eye = file("eyes", "materials", eyes + "_eye.png")
        self.put(h.body(self.flat, image=self.skin, rough=0.52), lambda p: h.body(p))
        self.wear("eyes/low-poly", image=eye, rough=0.12, density=2.4, keep=True).paint = gaze

    @property
    def body(self):
        return self.parts[0]

    def put(self, part, again):
        """Adds a part and records how each mood moves it."""
        part.moods = {name: again(points).points - part.points for name, points in self.moods.items()}
        self.parts.append(part)
        return part

    def wear(self, folder, name=None, keep=False, **looks):
        """Fits something from the packs; keep marks things too small to be simplified."""
        looks = {**(pictures(folder) if "image" not in looks else {}), **looks}
        part = self.put(h.wear(self.flat, folder, name, **looks), lambda p: h.wear(p, folder, name))
        part.keep_all = keep
        if part.refs is not None and len(part.refs.hides):
            self.hidden[part.refs.hides] = True
        return part

    def grow(self, style):
        """Fits a head of hair, which catches the light as one body."""
        hair = self.wear("hair/" + style, rough=0.6, sleek=True)
        hair.image = evened(hair.image)
        return hair

    def face(self, hair=(0.07, 0.055, 0.05), lift=0.0178, full=1.0):
        """Remembers how brows grow, fuller and straighter on men, and where the lashes are; both are drawn on the skin, because cards look cut out."""
        man = self.shape.gender
        self.ink, self.brow = np.array(hair), (lift, 0.0064 + 0.0022 * man, 0.003 - 0.0014 * man, full * (0.9 + 0.35 * man))
        self.lashes = h.wear(self.flat, "eyelashes/eyelashes01")
        return self

    def settle(self):
        """Closes the hands, stands the body on the ground and measures it."""
        names = h.rig_weights()[0]
        marks = self.flat
        for part in [*self.parts, self.lashes]:
            part.points, marks = h.bend(part.points, self.flat, part.skin, names, self.moves)
        self.marks = marks
        floor = self.flat[: len(h.base()[0])][self.used()][:, 1].min()
        for part in [*self.parts, self.lashes]:
            part.points = (part.points - [0, floor, 0]) * UNIT
            part.moods = {k: d * UNIT for k, d in part.moods.items()}
        self.marks = (self.marks - [0, floor, 0]) * UNIT
        joints = h.joints(self.marks / UNIT)
        self.joints = joints
        whole = self.body
        whole.faces = [f for f in whole.faces if not all(self.hidden[c[0]] for c in f)]
        self.waist = joints["Hips"][1] + 0.16
        self.lips, self.ears = self.moved(LIPS), self.moved(EARS)
        self.head = things.skull(whole.points[self.used()], lambda n: h.spot(self.marks, n))
        if self.moods:
            teeth = self.add(things.teeth(whole.points[SEAM].mean(0)), keep=True)
            teeth.moods = {name: np.zeros_like(teeth.points) + [0, 0, {"happy": 0.0106, "scared": 0.0125}.get(name, 0)] for name in self.moods}
        return self

    def moved(self, targets):
        """How strongly the targets move each point of the skin, from 0 to 1."""
        far = np.linalg.norm(h.morph(self.flat, dict.fromkeys(targets, 1.0)) - self.flat, axis=1)[: len(self.body.points)]
        return np.clip(far / far.max() * 2.5, 0, 1)

    @property
    def mouth(self):
        """The middle of the upper lip's top edge."""
        p = self.body.points[(self.lips > 0.5) & (np.abs(self.body.points[:, 0]) < 0.006)]
        return p[np.argmax(p[:, 1])]

    @property
    def bare(self):
        """The points of the skin alone, without the base mesh's helpers."""
        return self.body.points[self.used()]

    def cheeks(self):
        """The colour of the cheeks in the skin's own texture; the mouth and eye sockets behind them are left out."""
        p = self.body.points
        lips = h.spot(self.marks, "joint-mouth")[1]
        x, y = np.abs(p[:, 0]), p[:, 1] - lips - (self.head.eyes - lips) * 0.3
        near = (np.abs(x - 0.038) < 0.01) & (np.abs(y) < 0.011) & (p[:, 2] > self.head.centre[2])
        ids = np.intersect1d(np.nonzero(near)[0], self.used())
        tree = things.cKDTree(p[ids][:, :2])
        front = np.array([p[ids[tree.query_ball_point(p[i, :2], 0.008)], 2].max() - p[i, 2] < 0.009 for i in ids])
        where = np.zeros(len(p), bool)
        where[ids[front]] = True
        image = np.asarray(Image.open(self.skin).convert("RGB"), np.float32) / 255
        at = np.array([self.body.uvs[c[1]] for f in self.body.faces for c in f if where[c[0]]])
        tall, wide = image.shape[:2]
        return np.median(image[np.clip(((1 - at[:, 1]) * tall).astype(int), 0, tall - 1), np.clip((at[:, 0] * wide).astype(int), 0, wide - 1)], 0)

    @staticmethod
    def used():
        ids = np.unique([c[0] for f in h.base()[2]["body"] for c in f])
        return ids

    def add(self, *parts, keep=False):
        for part in parts:
            part.moods = {}
            part.keep_all = keep
            self.parts.append(part)
        return parts[0] if len(parts) == 1 else parts

    def raise_by(self, height):
        """Lifts everything, as soles do."""
        up = np.array([0, height, 0])
        for part in [*self.parts, self.lashes]:
            part.points = part.points + up
        self.marks = self.marks + up
        self.joints = {k: v + up for k, v in self.joints.items()}
        self.head.centre = self.head.centre + up
        self.head.chin = self.head.chin + up
        self.head.eyes += height

    def grips(self):
        """Where a fist closes round something and which way the knuckles run, for each hand."""
        out = {}
        for side in "lr":
            at = lambda n: h.spot(self.marks, f"joint-{side}-{n}")
            knuckles = (at("finger-3-1") + at("finger-4-1")) / 2
            tips = (at("finger-3-2") + at("finger-4-2") + at("finger-3-3") + at("finger-4-3")) / 4
            across = things.unit(at("finger-5-1") - at("finger-2-1"))
            along = things.unit((knuckles - at("hand")) - across * ((knuckles - at("hand")) @ across))
            palm = np.cross(across, along) * (1 if side == "l" else -1)
            palm = palm * np.sign(palm @ (tips - knuckles)) if abs(palm @ (tips - knuckles)) > 1e-4 else palm
            out["Hand" + side.upper()] = {"at": knuckles * 0.72 + at("hand") * 0.28 + palm * 0.026, "across": across, "along": along}
        return out
