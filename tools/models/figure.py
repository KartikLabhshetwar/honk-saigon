"""Puts one person together: body, clothes, rest pose, a photographed head, then hats and bags."""
import os

import numpy as np

import heads
import human as h
from human import PACK, UNIT, Part
import things

SKINS = {
    "young_man": "skins/young_asian_male/young_lightskinned_male_diffuse3.png",
    "man": "skins/middleage_asian_male/middleage_lightskinned_male_diffuse2.png",
    "old_man": "skins/old_asian_male/old_lightskinned_male_diffuse2.png",
    "young_woman": "skins/young_asian_female/young_lightskinned_female_diffuse3.png",
    "woman": "skins/middleage_asian_female/middleage_lightskinned_female_diffuse2.png",
    "old_woman": "skins/old_asian_female/old_lightskinned_female_diffuse2.png",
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


class Figure:
    """One person: parts are in the shaped body's own units until settle() turns them into metres on the ground."""

    def __init__(self, shape, skin, curl=0.35, thumb=0.3, moody=False):
        self.flat = h.morph(h.base()[0], h.shape_moves(shape))
        self.moves, self.shape, self.moody = h.hand_moves(curl, thumb), shape, moody
        self.parts, self.prop = [h.body(self.flat, image=file(SKINS[skin]), rough=0.52)], []
        self.hidden = np.zeros(len(self.flat), bool)

    @property
    def body(self):
        return self.parts[0]

    def wear(self, folder, name=None, **looks):
        """Fits something from the packs."""
        looks = {**(pictures(folder) if "image" not in looks else {}), **looks}
        part = h.wear(self.flat, folder, name, **looks)
        self.parts.append(part)
        if len(part.refs.hides):
            self.hidden[part.refs.hides] = True
        return part

    def settle(self):
        """Closes the hands, stands the body on the ground and measures it."""
        names = h.rig_weights()[0]
        marks = self.flat
        for part in self.parts:
            part.points, marks = h.bend(part.points, self.flat, part.skin, names, self.moves)
        floor = self.flat[: len(h.base()[0])][self.used()][:, 1].min()
        for part in self.parts:
            part.points = (part.points - [0, floor, 0]) * UNIT
        self.marks = (marks - [0, floor, 0]) * UNIT
        self.joints = h.joints(self.marks / UNIT)
        self.waist = self.joints["Hips"][1] + 0.16
        self.head = things.skull(self.body.points[self.used()], lambda n: h.spot(self.marks, n))
        self.body.faces = [f for f in self.body.faces if not all(self.hidden[c[0]] for c in f)]
        return self

    def meet(self, name, tone, **looks):
        """Puts a photographed head on the body, brings the limbs to its colour and returns the hair that stands off it."""
        self.real = heads.Head(name, self.body, h.spot(self.marks, "joint-l-eye"), self.joints["Head"][1], tone, **looks)
        self.head.chin = self.real.chin
        self.body.paint = heads.limbs(tone)
        for part in self.real.parts:
            part.moods = part.moods if self.moody else {}
        self.parts += self.real.parts
        return self.parts[-1]

    @property
    def bare(self):
        """Points all over the skin that shows."""
        return np.concatenate([self.body.points[np.unique([c[0] for f in self.body.faces for c in f])], self.real.surface()])

    @property
    def neck(self):
        """Body and head as one surface."""
        body, head = self.body, self.real
        shift = len(body.points)
        return Part("neck", np.concatenate([body.points, head.points]), body.uvs, body.faces + [[(p + shift, 0) for p, _ in f] for f in head.face.faces + head.rest.faces], np.concatenate([body.weights, head.weights]))

    @staticmethod
    def used():
        return np.unique([c[0] for f in h.base()[2]["body"] for c in f])

    def add(self, *parts, keep=False):
        for part in parts:
            part.moods = {}
            part.keep_all = keep
            self.parts.append(part)
        return parts[0] if len(parts) == 1 else parts

    def raise_by(self, height):
        """Lifts everything, as soles do."""
        up = np.array([0, height, 0])
        lifted = {id(part.points): part.points + up for part in self.parts}
        for part in self.parts:
            part.points = lifted[id(part.points)]
        self.marks = self.marks + up
        self.joints = {k: v + up for k, v in self.joints.items()}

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
