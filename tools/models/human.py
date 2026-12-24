"""Shapes, dresses and poses a MakeHuman body, and hands its parts over with weights for the game's skeleton."""
import gzip
import json
import os
from dataclasses import dataclass, field, replace
from functools import cache
from itertools import product

import numpy as np

SOURCE = os.environ.get("MODEL_SOURCE", os.path.join(os.path.dirname(os.path.abspath(__file__)), "source"))
DATA = os.path.join(SOURCE, "mpfb")
PACK = os.path.join(SOURCE, "packs")
UNIT = 0.1

BONES = [
    "Hips", "Spine", "Chest", "Head", "Tail",
    "UpperArmL", "ForearmL", "HandL", "UpperArmR", "ForearmR", "HandR",
    "ThighL", "ShinL", "FootL", "ThighR", "ShinR", "FootR",
]
JOINTS = {
    "Hips": "joint-pelvis", "Spine": "joint-spine-3", "Chest": "joint-spine-2", "Head": "joint-neck",
    "UpperArm": "joint-{}-shoulder", "Forearm": "joint-{}-elbow", "Hand": "joint-{}-hand",
    "Thigh": "joint-{}-upper-leg", "Shin": "joint-{}-knee", "Foot": "joint-{}-ankle",
}
TRUNK = {
    "root": {"Hips": 1}, "pelvis": {"Hips": 1}, "spine05": {"Hips": 1}, "spine04": {"Hips": 0.5, "Spine": 0.5}, "spine03": {"Spine": 1},
    "spine02": {"Spine": 0.35, "Chest": 0.65}, "neck01": {"Chest": 0.7, "Head": 0.3}, "neck02": {"Chest": 0.3, "Head": 0.7},
}
LIMBS = {"upperarm": "UpperArm", "lowerarm": "Forearm", "wrist": "Hand", "metacarpal": "Hand", "finger": "Hand", "upperleg": "Thigh", "lowerleg": "Shin", "foot": "Foot", "toe": "Foot"}
CHEST = ("spine01", "clavicle", "shoulder", "breast")


@dataclass
class Part:
    """One piece of a person: corners index into points and into uvs, weights are over BONES."""

    name: str
    points: np.ndarray
    uvs: np.ndarray
    faces: list
    weights: np.ndarray
    image: str = ""
    bump: str = ""
    rough: float = 0.85
    metal: float = 0.0
    dye: float = 0.0
    density: float = 1.0
    paint: object = None
    refs: object = None
    skin: np.ndarray | None = None
    lean: np.ndarray | None = None
    moods: dict = field(default_factory=dict)
    keep_all: bool = False
    flaps: bool = False
    sleek: bool = False
    near: int = 0
    far: int = 0

    def keep(self, wanted):
        """The same part with only the faces that a test on their point indices lets through."""
        return replace(self, faces=[f for f in self.faces if wanted([c[0] for c in f])])


@dataclass
class Shape:
    """Who someone is, from 0 to 1 where 0.5 is average; age 0.5 is 25 years and 1 is 90."""

    gender: float
    age: float
    muscle: float = 0.5
    weight: float = 0.5
    height: float = 0.5
    proportions: float = 0.5
    asian: float = 1.0
    african: float = 0.0
    extra: dict = field(default_factory=dict)


def read_obj(path):
    """Points, uvs and faces by group of an OBJ file."""
    points, uvs, groups, name = [], [], {}, "all"
    with open(path) as f:
        for line in f:
            head, _, rest = line.partition(" ")
            if head == "v":
                points.append([float(n) for n in rest.split()[:3]])
            elif head == "vt":
                uvs.append([float(n) for n in rest.split()[:2]])
            elif head == "g":
                name = rest.strip()
            elif head == "f":
                corners = [c.split("/") for c in rest.split()]
                groups.setdefault(name, []).append([(int(c[0]) - 1, int(c[1]) - 1 if len(c) > 1 and c[1] else 0) for c in corners])
    return np.array(points), np.array(uvs or [[0, 0]]), groups


@cache
def base():
    return read_obj(os.path.join(DATA, "3dobjs", "base.obj"))


@cache
def target(path):
    file = os.path.join(DATA, "targets", path + ".target.gz")
    if not os.path.exists(file):
        raise FileNotFoundError(file)
    rows = [line.split() for line in gzip.open(file, "rt") if line.strip() and not line.startswith("#")]
    if not rows:
        return np.zeros(0, int), np.zeros((0, 3))
    return np.array([int(r[0]) for r in rows]), np.array([[float(n) for n in r[1:4]] for r in rows])


def blend(value, names):
    """How much of each named extreme a value between 0 and 1 holds."""
    low, mid, high = names
    if value < 0.5:
        return {low: 1 - value * 2, mid: value * 2}
    return {mid: 2 - value * 2, high: value * 2 - 1}


def morph(points, moves):
    """Moves points by a mix of targets."""
    out = points.copy()
    for path, amount in moves.items():
        if abs(amount) < 1e-4:
            continue
        index, delta = target(path)
        out[index] += delta * amount
    return out


def shape_moves(s):
    """The mix of targets that turns the base mesh into a shape."""
    gender = {"male": s.gender, "female": 1 - s.gender}
    age = blend(s.age, ("child", "young", "old"))
    muscle = blend(s.muscle, ("minmuscle", "averagemuscle", "maxmuscle"))
    weight = blend(s.weight, ("minweight", "averageweight", "maxweight"))
    race = {"asian": s.asian, "african": s.african, "caucasian": max(0, 1 - s.asian - s.african)}
    moves = {}
    for (r, kr), (g, kg), (a, ka) in product(race.items(), gender.items(), age.items()):
        moves[f"macrodetails/{r}-{g}-{a}"] = kr * kg * ka
    for (g, kg), (a, ka), (m, km), (w, kw) in product(gender.items(), age.items(), muscle.items(), weight.items()):
        k = kg * ka * km * kw
        moves[f"macrodetails/universal-{g}-{a}-{m}-{w}"] = k
        for folder, value, low, high in (("height", s.height, "minheight", "maxheight"), ("proportions", s.proportions, "uncommonproportions", "idealproportions")):
            moves[f"macrodetails/{folder}/{g}-{a}-{m}-{w}-{high if value > 0.5 else low}"] = k * abs(value - 0.5) * 2
    moves = {path: k for path, k in moves.items() if k > 1e-4}
    moves.update(s.extra)
    return moves


@cache
def rig_weights():
    """Every vertex's weight on each MakeHuman bone."""
    with open(os.path.join(DATA, "rigs", "standard", "weights.default.json")) as f:
        table = json.load(f)["weights"]
    names = list(table)
    out = np.zeros((len(base()[0]), len(names)))
    for k, name in enumerate(names):
        for i, w in table[name]:
            out[i, k] = w
    return names, out / np.maximum(out.sum(1, keepdims=True), 1e-9)


def role(bone):
    """Which game bones carry a MakeHuman bone."""
    stem, _, side = bone.partition(".")
    if stem in TRUNK:
        return TRUNK[stem]
    for start, limb in LIMBS.items():
        if stem.startswith(start):
            return {limb + side: 1}
    return {"Chest": 1} if stem.startswith(CHEST) else {"Head": 1}


@cache
def merged_weights():
    names, full = rig_weights()
    out = np.zeros((len(full), len(BONES)))
    for k, name in enumerate(names):
        for bone, share in role(name).items():
            out[:, BONES.index(bone)] += full[:, k] * share
    return out


@cache
def cubes():
    """The vertices of every joint marker."""
    return {name: sorted({c[0] for f in faces for c in f}) for name, faces in base()[2].items() if name.startswith("joint-")}


def spot(points, name):
    return points[cubes()[name]].mean(0)


def joints(points):
    """Where the game's joints lie in a body, in metres."""
    out = {}
    for name, marker in JOINTS.items():
        if "{}" not in marker:
            out[name] = spot(points, marker)
            continue
        for side in "LR":
            out[name + side] = spot(points, marker.format(side.lower()))
    out["Tail"] = out["Head"] + (spot(points, "joint-head-2") - out["Head"]) * 0.5 + np.array([0, 0, -0.8])
    return {b: out[b] * UNIT for b in BONES}


def turn(axis, angle):
    x, y, z = axis / np.linalg.norm(axis)
    c, s = np.cos(angle), np.sin(angle)
    k = 1 - c
    return np.array([[c + x * x * k, x * y * k - z * s, x * z * k + y * s], [y * x * k + z * s, c + y * y * k, y * z * k - x * s], [z * x * k - y * s, z * y * k + x * s, c + z * z * k]])


def bend(points, joint_points, weights, names, moves):
    """Turns chains of bones: each move is (bones that follow, pivot, axis, angle), applied from the root out."""
    out, pivots = points.copy(), joint_points.copy()
    for follow, pivot, axis, angle in moves:
        at = spot(pivots, pivot)
        around = axis(pivots) if callable(axis) else axis
        m = turn(around, angle)
        share = weights[:, [names.index(n) for n in follow]].sum(1)[:, None]
        out += share * ((out - at) @ m.T + at - out)
        full = rig_weights()[1][:, [names.index(n) for n in follow]].sum(1)[:, None]
        markers = np.array([i for ids in cubes().values() for i in ids])
        pivots[markers] += (full[markers] > 0.5) * ((pivots[markers] - at) @ m.T + at - pivots[markers])
    return out, pivots


def finger_chain(side, finger, first):
    return [f"finger{finger}-{n}.{side}" for n in range(first, 4)]


def hand_moves(curl, thumb=0.35, twist=0.0):
    """Closes the hands by an angle for each finger joint and turns the palms."""
    moves = []
    for side in "LR":
        s = side.lower()
        sign = 1 if side == "L" else -1
        hand = [n for n in rig_weights()[0] if n.endswith("." + side) and n.startswith(("wrist", "metacarpal", "finger"))]
        at = lambda p, name, s=s: spot(p, f"joint-{s}-{name}")
        knuckles = lambda p, at=at: at(p, "finger-5-1") - at(p, "finger-2-1")
        palm = lambda p, at=at: np.cross(at(p, "finger-5-1") - at(p, "finger-2-1"), at(p, "finger-3-1") - at(p, "hand"))
        along = lambda p, at=at: at(p, "hand") - at(p, "elbow")
        if twist:
            moves.append(([f"lowerarm02.{side}"] + hand, f"joint-{s}-elbow", along, twist * sign * 0.5))
            moves.append((hand, f"joint-{s}-hand", along, twist * sign * 0.5))
        for finger in range(2, 6):
            for n, share in ((1, 0.85), (2, 1.1), (3, 0.7)):
                moves.append((finger_chain(side, finger, n), f"joint-{s}-finger-{finger}-{n}", knuckles, sign * curl * share * (1 + (finger - 3.5) * 0.05)))
        for n in (2, 3):
            moves.append((finger_chain(side, 1, n), f"joint-{s}-finger-1-{n}", palm, sign * thumb))
    return moves


@dataclass
class Fit:
    """How a garment hangs on the body: three vertices, their shares and an offset for each of its points."""

    obj: str
    refs: np.ndarray
    shares: np.ndarray
    offsets: np.ndarray
    scales: list
    hides: np.ndarray


@cache
def fitting(path):
    """Reads a .mhclo file."""
    rows, scales, hides, mode, obj = [], {}, [], "", ""
    for line in open(path, encoding="utf-8", errors="replace"):
        words = line.split()
        if not words or line.startswith("#"):
            continue
        if words[0] == "obj_file":
            obj = os.path.join(os.path.dirname(path), words[1])
        elif words[0].endswith("_scale"):
            scales[words[0][0]] = (int(words[1]), int(words[2]), float(words[3]))
        elif words[0] in ("verts", "weights", "delete_verts"):
            mode = words[0]
        elif mode == "verts" and words[0].isdigit():
            n = [float(w) for w in words]
            rows.append(n if len(n) == 9 else [n[0]] * 3 + [1, 0, 0, 0, 0, 0])
        elif mode == "delete_verts" and words[0].isdigit():
            hides += words
    gone, k = [], 0
    while k < len(hides):
        if k + 2 < len(hides) and hides[k + 1] == "-":
            gone += range(int(hides[k]), int(hides[k + 2]) + 1)
            k += 3
        else:
            gone.append(int(hides[k]))
            k += 1
    rows = np.array(rows)
    return Fit(obj, rows[:, :3].astype(int), rows[:, 3:6], rows[:, 6:9], [scales.get(a) for a in "xyz"], np.array(gone, int))


def wear(points, folder, name=None, **looks):
    """Fits a garment from a pack folder to a shaped body."""
    stem = name or os.path.basename(folder)
    fit = fitting(os.path.join(PACK, folder, stem + ".mhclo"))
    size = [abs(points[s[0], a] - points[s[1], a]) / s[2] if s else 1 for a, s in enumerate(fit.scales)]
    at = (points[fit.refs] * fit.shares[:, :, None]).sum(1) + fit.offsets * size
    _, uvs, groups = read_obj(fit.obj)
    weights = (merged_weights()[fit.refs] * fit.shares[:, :, None]).sum(1)
    weights = np.maximum(weights, 0)
    part = Part(stem, at, uvs, [f for g in groups.values() for f in g], weights / weights.sum(1, keepdims=True), **looks)
    part.refs = fit
    names, full = rig_weights()
    skin = np.maximum((full[fit.refs] * fit.shares[:, :, None]).sum(1), 0)
    part.skin = skin / skin.sum(1, keepdims=True)
    return part


def body(points, **looks):
    """The skin of the whole body."""
    _, uvs, groups = base()
    part = Part("body", points, uvs, groups["body"], merged_weights(), **looks)
    part.skin = rig_weights()[1]
    return part


def normals(points, faces):
    """Smooth normals; points that lie on top of each other share one."""
    tris = np.array([[f[0][0], f[k][0], f[k + 1][0]] for f in faces for k in range(1, len(f) - 1)])
    n = np.cross(points[tris[:, 1]] - points[tris[:, 0]], points[tris[:, 2]] - points[tris[:, 0]])
    _, same = np.unique(np.round(points / 2e-5), axis=0, return_inverse=True)
    same = same.ravel()
    total = np.zeros((same.max() + 1, 3))
    for k in range(3):
        np.add.at(total, same[tris[:, k]], n)
    out = total[same]
    return out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-12)
