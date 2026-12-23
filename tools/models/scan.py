"""Reads photo-scanned props, simplifies them and packs their pictures on the street's shared sheet."""
import json
import os
import subprocess
from dataclasses import dataclass

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt

from kit import Piece, Stuff

HERE = os.path.dirname(os.path.abspath(__file__))
SOURCE = os.environ.get("MODEL_SOURCE", os.path.join(HERE, "source"))
WORK = os.environ.get("MODEL_WORK", os.path.join(SOURCE, "work"))
BLENDER = os.environ.get("BLENDER", "/Applications/Blender.app/Contents/MacOS/Blender")
KINDS = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDE = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
BARE = Stuff((1.0, 1.0, 1.0), 1.0)


@dataclass(frozen=True)
class Want:
    """How one prop is taken from its source: triangles to keep, picture size, the parts by name, whether its leaves are cut out, how bright its picture becomes, and whether it loses its own colour."""

    source: str
    count: int
    size: int = 512
    parts: tuple = ()
    cut: bool = False
    bright: float = 0.0
    grey: bool = False


def turned(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def opened(source):
    """Every part of a glTF file in world space: name, material, points, triangles and a texture place for each corner."""
    folder = os.path.join(SOURCE, "props", source)
    with open(os.path.join(folder, source + ".gltf")) as f:
        doc = json.load(f)
    blobs = [np.fromfile(os.path.join(folder, os.path.basename(b["uri"])), np.uint8) for b in doc["buffers"]]

    def read(k):
        a = doc["accessors"][k]
        v = doc["bufferViews"][a["bufferView"]]
        kind, wide = np.dtype(KINDS[a["componentType"]]), WIDE[a["type"]]
        start = v.get("byteOffset", 0) + a.get("byteOffset", 0)
        step = v.get("byteStride", kind.itemsize * wide)
        raw = blobs[v["buffer"]][start:start + step * (a["count"] - 1) + kind.itemsize * wide]
        if step == kind.itemsize * wide:
            return raw.view(kind).reshape(a["count"], wide)
        rows = np.lib.stride_tricks.as_strided(raw, (a["count"], kind.itemsize * wide), (step, 1))
        return np.ascontiguousarray(rows).view(kind).reshape(a["count"], wide)

    out = []

    def walk(k, turn, at):
        node = doc["nodes"][k]
        here = turned(node.get("rotation", (0, 0, 0, 1))) * np.array(node.get("scale", (1, 1, 1)))
        at = turn @ np.array(node.get("translation", (0, 0, 0)), float) + at
        turn = turn @ here
        if "mesh" in node:
            for q in doc["meshes"][node["mesh"]]["primitives"]:
                points = read(q["attributes"]["POSITION"]).astype(float) @ turn.T + at
                tris = read(q["indices"]).reshape(-1, 3).astype(np.int64)
                uvs = read(q["attributes"]["TEXCOORD_0"]).astype(float)
                out.append((node.get("name", ""), q.get("material", 0), points, tris, uvs[tris]))
        for child in node.get("children", []):
            walk(child, turn, at)

    for root in doc["scenes"][doc.get("scene", 0)]["nodes"]:
        walk(root, np.eye(3), np.zeros(3))
    return doc, folder, out


def welded(points, tris):
    """Joins points that share a place, so that a surface can be simplified without cracks."""
    _, first, back = np.unique(np.round(points, 5), axis=0, return_index=True, return_inverse=True)
    return points[first], back.reshape(-1)[tris]


def pictures(doc, folder, material):
    """The colour, alpha, normal and roughness-metal pictures of a material."""
    m = doc["materials"][material]
    base = m.get("pbrMetallicRoughness", {})
    get = lambda slot: Image.open(os.path.join(folder, doc["images"][doc["textures"][slot["index"]]["source"]]["uri"])) if slot else None
    return get(base.get("baseColorTexture")), get(m.get("normalTexture")), get(base.get("metallicRoughnessTexture"))


class Sheet:
    """Two pictures shared by everything on the street: colour with cut-out, and bends with roughness."""

    WIDE, TALL = 4096, 2048

    def __init__(self):
        self.colour = np.full((self.TALL, self.WIDE, 4), 255, np.uint8)
        self.shape = np.full((self.TALL, self.WIDE, 3), 255, np.uint8)
        self.shape[..., :2] = 128
        self.wanted = {}
        self.cells = {}

    def want(self, name, size, picture):
        """Asks for a square of `size` pixels that `picture(size)` fills with colour and shape."""
        self.wanted[name] = (size, picture)

    def pack(self):
        """Places the squares from large to small along a Z-shaped path, which leaves no gaps."""
        at = 0
        for name, (size, picture) in sorted(self.wanted.items(), key=lambda kv: (-kv[1][0], kv[0])):
            k = at // 256
            x = sum(((k >> (2 * b)) & 1) << b for b in range(8)) * 16
            y = sum(((k >> (2 * b + 1)) & 1) << b for b in range(8)) * 16
            if at >= 2048 * 2048:
                k = (at - 2048 * 2048) // 256
                x = 2048 + sum(((k >> (2 * b)) & 1) << b for b in range(8)) * 16
                y = sum(((k >> (2 * b + 1)) & 1) << b for b in range(8)) * 16
            if at + size * size > self.WIDE * self.TALL:
                raise SystemExit(f"the street sheet is full at {name}")
            colour, shape = picture(size)
            self.colour[y:y + size, x:x + size, :colour.shape[2]] = colour
            self.shape[y:y + size, x:x + size] = shape
            self.cells[name] = (x / self.WIDE, y / self.TALL, size / self.WIDE, size / self.TALL)
            at += size * size
        return at / (self.WIDE * self.TALL)

    def at(self, name, uvs):
        """Moves texture places from 0..1 into the square of `name`, a little inside its edge."""
        x, y, w, h = self.cells[name]
        return np.clip(uvs, 0.002, 0.998) * [w, h] + [x, y]

    def save(self, folder):
        Image.fromarray(self.colour, "RGBA").save(os.path.join(folder, "street.webp"), quality=80, method=6, alpha_quality=80)
        Image.fromarray(self.shape).save(os.path.join(folder, "street_n.webp"), quality=80, method=6)


def flat(size, colour, rough=1.0):
    """A plain square."""
    image = np.empty((size, size, 3), np.uint8)
    image[:] = np.asarray(colour)
    shape = np.full((size, size, 3), 128, np.uint8)
    shape[..., 2] = int(rough * 255)
    return image, shape


def filled(colour, known):
    """Spreads known colour over the pixels around it, so that cut-out edges get no dark rim."""
    at = distance_transform_edt(~known, return_distances=False, return_indices=True)
    return colour[tuple(at)]


def cut_out(image):
    """Colour and alpha of leaves that were photographed on black."""
    colour = np.asarray(image.convert("RGB")).astype(np.float32)
    bright = colour.max(-1)
    return np.dstack([filled(colour, bright > 62), np.clip((bright - 16) / 26, 0, 1) * 255])


def photographed(images, cut, size, want):
    colour, bump, rough = images
    alpha = None
    if cut:
        whole = Image.fromarray(cut_out(colour).round().astype(np.uint8))
        alpha = np.asarray(whole.getchannel("A").resize((size, size), Image.LANCZOS))
        colour = whole.convert("RGB")
    out = np.asarray(colour.convert("RGB").resize((size, size), Image.LANCZOS)).astype(float)
    shape = np.full((size, size, 3), 128, np.uint8)
    shape[..., 2] = 200
    if bump is not None:
        shape[..., :2] = np.asarray(bump.convert("RGB").resize((size, size), Image.LANCZOS))[..., :2]
    if rough is not None:
        arm = np.asarray(rough.convert("RGB").resize((size, size), Image.LANCZOS)).astype(float)
        shape[..., 2] = arm[..., 1]
        out *= 0.45 + 0.55 * arm[..., :1] / 255
    if want.bright:
        light = (out / 255) ** 2.2
        light = np.repeat((light @ [0.3, 0.5, 0.2])[..., None], 3, -1) if want.grey else light
        used = light.max(-1) > 0.004
        out = np.clip(light * want.bright / light[used].mean(), 0, 1) ** (1 / 2.2) * 255
    out = np.clip(out, 0, 255).astype(np.uint8)
    return (out if alpha is None else np.dstack([out, alpha])), shape


class Scans:
    """Simplified props by name, each a list of pieces that stand on the ground around the origin."""

    def __init__(self, wants, sheet):
        self.sheet = sheet
        self.parts = {}
        raw, names, self.metal, self.leaf = {}, [], {}, set()
        for name, want in wants.items():
            doc, folder, parts = opened(want.source)
            if want.parts:
                parts = [p for p in parts if any(p[0] == w or (w.endswith("*") and p[0].startswith(w[:-1])) for w in want.parts)]
            total = sum(len(p[3]) for p in parts)
            low, high = np.min([p[2].min(0) for p in parts], 0), np.max([p[2].max(0) for p in parts], 0)
            foot = np.array([(low[0] + high[0]) / 2, low[1], (low[2] + high[2]) / 2])
            keys = []
            for material in sorted({p[1] for p in parts}):
                images = pictures(doc, folder, material)
                if images[0] is None:
                    continue
                mine = [p for p in parts if p[1] == material]
                start = np.cumsum([0] + [len(p[2]) for p in mine])
                points, tris = welded(np.concatenate([p[2] for p in mine]) - foot, np.concatenate([p[3] + s for p, s in zip(mine, start)]))
                key = f"{name}.{material}"
                share = max(12, int(want.count * len(tris) / total))
                raw.update({f"{key}/points": points, f"{key}/tris": tris, f"{key}/uvs": np.concatenate([p[4] for p in mine]) % 1.0000001 * [1, 1], f"{key}/values": np.zeros((len(points), 0)), f"{key}/keep": np.zeros(len(points)), f"{key}/counts": np.array([share, 0])})
                names.append(key)
                keys.append(key)
                cut = want.cut and doc["materials"][material].get("alphaMode", "OPAQUE") != "OPAQUE"
                if cut:
                    self.leaf.add(key)
                self.metal[key] = float(np.asarray(images[2].convert("RGB"))[..., 2].mean() / 255) if images[2] is not None else 0.0
                small = sum(len(p[3]) for p in mine) < total * 0.02
                sheet.want(key, want.size // 2 if small else want.size, lambda size, images=images, cut=cut, want=want: photographed(images, cut, size, want))
            self.parts[name] = keys
        os.makedirs(WORK, exist_ok=True)
        path = os.path.join(WORK, "scans.raw.npz")
        mark = json.dumps({n: [w.source, w.count, list(w.parts)] for n, w in wants.items()}, sort_keys=True)
        note = os.path.join(WORK, "scans.json")
        if not os.path.exists(path.replace(".raw", ".thin")) or not os.path.exists(note) or open(note).read() != mark:
            np.savez(path, names=np.array(names), **raw)
            subprocess.run([BLENDER, "-b", "--factory-startup", "-P", os.path.join(HERE, "thin.py"), "--", WORK], check=True, stdout=subprocess.DEVNULL)
            with open(note, "w") as f:
                f.write(mark)
        with np.load(path.replace(".raw", ".thin")) as data:
            self.thin = {k: data[k] for k in data.files}

    def get(self, name, stuff=BARE):
        """Fresh pieces of a prop, coloured by its photographs."""
        out = []
        for key in self.parts[name]:
            get = lambda field, key=key: self.thin[f"{key}/near/{field}"]
            metal = self.metal.get(key, 0)
            own = Stuff(stuff.colour, stuff.rough, metal if metal > 0.5 else 0.0, stuff.paint, stuff.glow)
            uvs = self.sheet.at(key, get("uvs").astype(float)) if key in self.sheet.cells else None
            out.append(Piece(get("points").astype(float), get("tris").astype(np.int64), own, uvs, 66.0, key in self.leaf))
        return out
