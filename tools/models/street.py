"""Builds everything that stands along the street, near and far, and the pictures it shares: python3 tools/models/street.py [name ...]."""
import os
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np

import art
import tree
from fronts import FRONTS
from glb import Writer
from kit import Q, darkness, gathered, grid_of, scatter
from market import MARKET
from outside import OUTSIDE, pit, wood_of
from park import PARK
from scan import WORK, flat
from shops import SHOPS
from sides import SIDES
from yard import Yard, here

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
FINE, WIDE = 0.03, 0.09
SKYWARD = np.arange(0.35, 4.6, WIDE)
LIT = 0.55
THIN = 0.3
TREES = {"treeround": (1.62, 1.75, 1.57, 1250, 280), "treetall": (1.45, 2.2, -1.2, 1180, 265)}
HUNG = {"cables", "drops", "festoon", "pennants", "newyear", "champions", "laundry", "pendant", "falls"}
DETAIL = {"near": 0.8, "far": 0.45}


def plane(x, y, z):
    """Points that fill a flat piece of ground or wall between two values on each axis."""
    axes = [np.arange(a, b + 1e-6, FINE * 0.9) if b > a else np.array([a]) for a, b in (x, y, z)]
    return np.stack(np.meshgrid(*axes, indexing="ij"), -1).reshape(-1, 3)


GROUND = lambda: plane((-2.6, 2.6), (-0.02, -0.02), (-1.6, 2.4))
AROUND = {"shop": lambda: plane((-2.2, 2.2), (-0.02, -0.02), (0.03, 2.4)), "front": lambda: plane((-2.2, 2.2), (-0.2, 3.6), (-0.02, -0.02)),
          "side": lambda: np.concatenate([plane((-2.2, 2.2), (-0.02, 4.1), (-0.02, -0.02)), plane((-2.2, 2.2), (-0.02, -0.02), (0.03, 1.6))]), "outside": GROUND}


def seen(points, normals, lamp, full, low):
    """Which points a lamp reaches without anything solid between them."""
    way = lamp - points
    far = np.linalg.norm(way, axis=1, keepdims=True)
    clear = np.ones(len(points), bool)
    shape = np.array(full.shape)
    for k in np.linspace(0, 1, 44):
        reach = 0.14 + (np.maximum(far - 0.34, 0.14) - 0.14) * k
        at = ((points + normals * WIDE * 0.9 + way / far * reach - low) / WIDE).astype(int)
        ok = ((at >= 0) & (at < shape)).all(1)
        clear[ok] &= ~full[tuple(at[ok].T)]
    return clear


def lamplight(points, normals, lamps, blockers):
    """How much light from the lamps falls on each point."""
    total = np.zeros(len(points))
    if not lamps:
        return total
    full, low = grid_of(blockers, WIDE)
    for x, y, z, power in lamps:
        places = (-0.4, 0.0, 0.4) if power > 0.9 else (0.0,)
        for shift in places:
            lamp = np.array([x + shift, y, z])
            way = lamp - points
            far = np.linalg.norm(way, axis=1)
            falls = np.clip((way * normals).sum(1) / np.maximum(far, 1e-6), 0, 1) / (far ** 2 + 0.22)
            total += power / len(places) * falls * seen(points, normals, lamp, full, low)
        total += power * 0.055 * np.clip(1.4 - (points[:, 2] - min(z, 0)) / 1.6, 0, 1)
    return total


def baked(pieces, lamps, around):
    """Joins pieces into meshes for solid things and for leaves, with daylight and lamp light stored at every corner. Light comes through leaves and petals, so they never get quite dark."""
    points = np.concatenate([p.points for p in pieces])
    start = np.cumsum([0] + [len(p.points) for p in pieces])
    tris = np.concatenate([p.tris + s for p, s in zip(pieces, start)])
    fine = np.concatenate([scatter(points, tris, FINE * 0.8, 180), around])
    rough = np.concatenate([scatter(points, tris, WIDE * 0.7, 90), around])
    out = {}
    for name, mine in (("", [p for p in pieces if not p.leaf]), ("leaf", [p for p in pieces if p.leaf])):
        if not mine:
            continue
        m = gathered(mine)
        near = darkness(m["points"], m["normals"], fine, FINE)
        sky = darkness(m["points"], m["normals"], rough, WIDE, 40, SKYWARD, 0.0)
        lit = np.sqrt(np.clip(lamplight(m["points"], m["normals"], lamps, rough) * (0.35 + 0.65 * near) * LIT, 0, 1))
        m["looks"] = np.column_stack([m["looks"][:, :3], np.maximum(m["looks"][:, 3], lit)])
        shade = near * (0.1 + 0.9 * sky)
        m["colours"] = np.column_stack([m["colours"], THIN + (1 - THIN) * shade if name else shade])
        out[name] = m
    return out


def swollen(points, tris, low, amount):
    """Thickens a joined surface by an amount that changes with height. Every point moves one way only, so that nothing tears."""
    face = np.cross(points[tris[:, 1]] - points[tris[:, 0]], points[tris[:, 2]] - points[tris[:, 0]])
    out = np.stack([np.bincount(tris.ravel(), np.repeat(face[:, k], 3), len(points)) for k in range(3)], 1)
    return points + tree.lines(out) * np.interp(points[:, 1], low, amount)[:, None]


def grown(parts, name, far):
    """A street tree: the scan pressed into the room between house and road, with its crown leaning over the road."""
    wide, tall, turn, near_count, far_count = TREES[name]
    c, s = np.cos(turn), np.sin(turn)
    root = np.array([0.0, parts["trunk/points"][:, 1].min(), 0.0])
    foot = parts["trunk/points"][parts["trunk/points"][:, 1] < root[1] + 0.2].mean(0)
    lean = (parts["heart"] - foot) * [1, 0, 1] / (parts["heart"][1] - root[1])

    def pressed(p):
        q = p - [foot[0], root[1], foot[2]]
        q = q - lean * q[:, 1:2]
        q = np.column_stack([q[:, 0] * c - q[:, 2] * s, q[:, 1], q[:, 0] * s + q[:, 2] * c]) * [wide, tall, wide]
        lift = np.clip((q[:, 1] - 1.8) / 4.5, 0, 1)
        q[:, 2] = np.where(q[:, 2] < 0, q[:, 2] * 0.55, q[:, 2] * 1.05) + 1.15 * lift ** 1.4
        return q

    wood = [p.__class__(swollen(pressed(p.points), p.tris, [0, 1.2, 4.5], [0.085, 0.06, 0.008]), p.tris, p.stuff, p.uvs, 80) for p in wood_of(parts)]
    stem = gathered(wood)
    square = gathered(pit())
    trunk = {k: np.concatenate([stem[k], square[k] + (len(stem["points"]) if k == "triangles" else 0)]) for k in stem}
    cards = tree.crown(parts, far_count if far else near_count, 11 if name == "treeround" else 23, 2.3 if far else 1.45)
    heart = pressed(parts["heart"][None])[0] - [0, 0.8, 0]
    height = trunk["points"][:, 1]
    shade = np.interp(np.linalg.norm((trunk["points"] - heart) * [1, 1.3, 1], axis=1), [0, 2.0, 4.5], [0.3, 0.5, 0.95])
    trunk["colours"] = np.column_stack([trunk["colours"], np.where(height < 0.2, np.minimum(shade, 0.7), shade)])
    rng = np.random.default_rng(5)
    points, normals, uvs, tones, tris = [], [], [], [], []
    size = len(tree.CARD)
    for place, around, k, flip, open_ in cards:
        q = pressed(place[None]) + around
        at = np.column_stack([1 - tree.CARD[:, 0] if flip else tree.CARD[:, 0], 1 - tree.CARD[:, 1]])
        tris.append(tree.CARD_TRIS + len(points) * size)
        points.append(q)
        away = (q - heart) * [1, 1.2, 1]
        normals.append(tree.lines(tree.lines(away) + [0, 0.25, 0]))
        uvs.append(here["yard"].sheet.at(f"sprig_{k}", at))
        tint = rng.uniform(0.72, 1.16) * np.array([rng.uniform(0.9, 1.12), 1.0, rng.uniform(0.8, 1.0)])
        deep = np.clip(np.linalg.norm(away, axis=1) / 3.6, 0.35, 1)
        tones.append(np.column_stack([np.tile(np.clip(tint * 0.88, 0, 1), (size, 1)), open_ * deep]))
    points = np.concatenate(points)
    n = len(points)
    sway = np.clip((points[:, 1] - 2.5) / 6, 0.1, 1)
    leaves = {"points": points, "normals": np.concatenate(normals), "uvs": np.concatenate(uvs), "colours": np.concatenate(tones), "looks": np.column_stack([np.full(n, 0.62), np.ones(n), sway, np.zeros(n)]), "triangles": np.concatenate(tris)}
    return {"": trunk, "leaf": leaves}


def share(yard):
    """Gives a helper process the shared pictures' layout."""
    here["yard"] = yard
    Q["least"] = 5
    Q["blank"] = tuple(yard.sheet.at("blank", np.array([0.5, 0.5])))


def make(job):
    """Builds one thing at one distance."""
    name, level = job
    here["lite"], Q["detail"] = level == "far", DETAIL[level]
    rng = np.random.default_rng(sum(map(ord, name)))
    if name in TREES:
        return name, level, grown(tree.dissect(), name, level == "far")
    kind, maker = next((k, table[name]) for k, table in (("shop", SHOPS), ("front", FRONTS), ("side", SIDES), ("outside", OUTSIDE | MARKET | PARK)) if name in table)
    made = maker(rng)
    pieces, lamps = made if isinstance(made, tuple) else (made, [])
    meshes = baked(pieces, lamps, AROUND[kind]() if name not in HUNG else np.zeros((1, 3)))
    if name == "grass":
        meshes["leaf"]["normals"][:] = [0, 1, 0]
    return name, level, meshes


def write(path, meshes):
    """Saves all meshes as one binary glTF file; colours are stored as square roots so that dark ones stay smooth."""
    out = Writer()
    everything = np.concatenate([m["points"] for m in meshes.values()])
    low, size = everything.min(0), np.ptp(everything, 0)
    nodes, built = [], []
    for name, m in meshes.items():
        attributes = {
            "POSITION": out.add(np.round((m["points"] - low) / size * 65535 - 32768), np.int16, True, bounds=True),
            "NORMAL": out.add(np.round(m["normals"] * 127), np.int8, True),
            "TEXCOORD_0": out.add(np.round(m["uvs"] * 65535), np.uint16, True),
            "COLOR_0": out.add(np.round(np.sqrt(np.clip(m["colours"], 0, 1)) * 255), np.uint8, True),
            "_LOOK": out.add(np.round(np.clip(m["looks"], 0, 1) * 255), np.uint8, True),
        }
        kind = np.uint16 if len(m["points"]) < 65536 else np.uint32
        built.append({"name": name, "primitives": [{"attributes": attributes, "indices": out.add(m["triangles"].reshape(-1), kind, target=34963)}]})
        nodes.append({"name": name, "mesh": len(built) - 1})
    return out.save(path, nodes, built, {"low": low.tolist(), "size": size.tolist()})


def yard():
    """Draws the shared pictures, with the twigs and bark of the scanned tree among them."""
    parts = tree.dissect()
    twigs = {f"sprig_{k}": (parts[f"sprig_{k}"], parts[f"bend_{k}"]) for k in range(tree.SPRIGS)}
    twigs |= {cell: (parts[f"{name}/image"][::2, ::2], flat(256, (0, 0, 0), 0.9)[1]) for cell, name in (("bark", "trunk"), ("branch", "branches"))}
    return Yard(twigs)


def main(names):
    models, pictures = os.path.join(ROOT, "public", "models"), os.path.join(ROOT, "public", "art")
    here["yard"] = yard()
    print(f"the sheet is {here['yard'].full:.0%} full")
    if not names:
        here["yard"].sheet.save(pictures)
        art.signs(os.path.join(pictures, "signs.webp"))
    here["yard"].light()
    tree.wood(tree.dissect())
    kinds = [*SHOPS, *FRONTS, *SIDES, *OUTSIDE, *MARKET, *PARK, *TREES]
    keep = os.path.join(WORK, "built")
    os.makedirs(keep, exist_ok=True)
    jobs = [(name, level) for name in names or kinds for level in ("near", "far")]
    with ProcessPoolExecutor(10, initializer=share, initargs=(here["yard"],)) as pool:
        for name, level, meshes in pool.map(make, jobs):
            np.savez(os.path.join(keep, f"{name}.{level}.npz"), **{f"{part}/{k}": v for part, m in meshes.items() for k, v in m.items()})
            print(f"{name} {level}: " + " + ".join(f"{len(m['triangles'])}" for m in meshes.values()))
    everything = {}
    for name in kinds:
        for level in ("near", "far"):
            path = os.path.join(keep, f"{name}.{level}.npz")
            if os.path.exists(path):
                with np.load(path) as data:
                    for key in data.files:
                        part, field = key.split("/")
                        everything.setdefault(f"{name}_{level}{'_leaf' if part else ''}", {})[field] = data[key]
    size = write(os.path.join(models, "street.glb.gz"), everything)
    print(f"street {size / 1e6:.1f} MB, {sum(len(m['triangles']) for m in everything.values())} triangles, {sum(len(m['points']) for m in everything.values())} points")


if __name__ == "__main__":
    main(sys.argv[1:])
