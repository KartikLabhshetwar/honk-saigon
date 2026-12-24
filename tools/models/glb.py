"""Writes models as small binary glTF files with whole-number vertex data, squeezed with gzip."""
import gzip
import json
import struct

import numpy as np

from human import BONES

PARENT = {
    "Spine": "Hips", "Chest": "Spine", "Head": "Chest", "Tail": "Head",
    "UpperArmL": "Chest", "ForearmL": "UpperArmL", "HandL": "ForearmL", "UpperArmR": "Chest", "ForearmR": "UpperArmR", "HandR": "ForearmR",
    "ThighL": "Hips", "ShinL": "ThighL", "FootL": "ShinL", "ThighR": "Hips", "ShinR": "ThighR", "FootR": "ShinR",
}
KINDS = {np.int8: 5120, np.uint8: 5121, np.int16: 5122, np.uint16: 5123, np.uint32: 5125, np.float32: 5126}
SHAPES = {1: "SCALAR", 2: "VEC2", 3: "VEC3", 4: "VEC4", 16: "MAT4"}


class Writer:
    def __init__(self):
        self.blob = bytearray()
        self.views, self.accessors = [], []

    def add(self, array, kind, normalized=False, target=34962, bounds=False):
        data = np.ascontiguousarray(array.astype(kind))
        width = 1 if data.ndim == 1 else data.shape[1]
        step = data.itemsize * width
        stride = (step + 3) // 4 * 4 if target == 34962 else step
        while len(self.blob) % 4:
            self.blob.append(0)
        view = {"buffer": 0, "byteOffset": len(self.blob), "byteLength": stride * len(data), "target": target}
        if target == 34962:
            view["byteStride"] = stride
        if target is None:
            del view["target"]
        rows = data.reshape(len(data), -1).view(np.uint8).reshape(len(data), step)
        self.blob += np.pad(rows, ((0, 0), (0, stride - step))).tobytes()
        self.views.append(view)
        accessor = {"bufferView": len(self.views) - 1, "componentType": KINDS[kind], "count": len(data), "type": SHAPES[width]}
        if normalized:
            accessor["normalized"] = True
        if bounds:
            accessor["min"], accessor["max"] = data.min(0).tolist(), data.max(0).tolist()
        self.accessors.append(accessor)
        return len(self.accessors) - 1

    def save(self, path, nodes, meshes, extras, roots=None):
        """Writes the file and tells its size."""
        doc = {
            "asset": {"version": "2.0", "generator": "honk-saigon"}, "extensionsUsed": ["KHR_mesh_quantization"], "extensionsRequired": ["KHR_mesh_quantization"],
            "scene": 0, "scenes": [{"nodes": roots or list(range(len(nodes))), "extras": extras}],
            "nodes": nodes, "meshes": meshes, "accessors": self.accessors, "bufferViews": self.views, "buffers": [{"byteLength": len(self.blob)}],
        }
        text = json.dumps(doc, separators=(",", ":")).encode()
        text += b" " * (-len(text) % 4)
        body = bytes(self.blob) + b"\0" * (-len(self.blob) % 4)
        whole = struct.pack("<4sIIII", b"glTF", 2, 28 + len(text) + len(body), len(text), 0x4E4F534A) + text + struct.pack("<II", len(body), 0x004E4942) + body
        packed = gzip.compress(whole, 9, mtime=0)
        with open(path, "wb") as f:
            f.write(packed)
        return len(packed)


def whole_weights(weights):
    """Keeps the four strongest bones and shares 255 between them."""
    order = np.argsort(-weights, 1)[:, :4]
    top = np.take_along_axis(weights, order, 1)
    top = top / np.maximum(top.sum(1, keepdims=True), 1e-9) * 255
    low = np.floor(top)
    short = (255 - low.sum(1)).astype(int)
    rank = np.argsort(np.argsort(-(top - low), 1), 1)
    share = low + (rank < short[:, None])
    order[share == 0] = 0
    return order, share


REACH = 0.04


def write(path, joints, grips, meshes, moods):
    """Skin holds the near body, Far a simple copy for crowds and Prop what is carried; moods move only the first points of Skin."""
    out = Writer()
    everything = np.concatenate([m["points"] for m in meshes.values()])
    low, size = everything.min(0), np.ptp(everything, 0)
    nodes = [{"name": b, "translation": (joints[b] - (joints[PARENT[b]] if b in PARENT else 0)).tolist()} for b in BONES]
    for child, parent in PARENT.items():
        nodes[BONES.index(parent)].setdefault("children", []).append(BONES.index(child))
    built = []
    for name, m in meshes.items():
        order, share = whole_weights(m["weights"])
        attributes = {
            "POSITION": out.add(np.round((m["points"] - low) / size * 65535 - 32768), np.int16, True, bounds=True),
            "NORMAL": out.add(np.round(m["normals"] * 127), np.int8, True),
            "TEXCOORD_0": out.add(np.round(np.clip(m["uvs"], 0, 1) * 65535), np.uint16, True),
            "_LOOK": out.add(np.round(np.clip(m["looks"], 0, 1) * 255), np.uint8, True),
        }
        if name != "Prop":
            attributes["JOINTS_0"] = out.add(order, np.uint8)
            attributes["WEIGHTS_0"] = out.add(share, np.uint8, True)
        kind = np.uint16 if len(m["points"]) < 65536 else np.uint32
        built.append({"name": name, "primitives": [{"attributes": attributes, "indices": out.add(m["triangles"].reshape(-1), kind, target=34963)}]})
        nodes.append({"name": name, "mesh": len(built) - 1})
    extras = {"low": low.tolist(), "size": size.tolist(), "grips": {k: np.round(v, 5).tolist() for k, v in grips.items()}}
    moves = meshes["Skin"]["moves"]
    if len(moves):
        extras["reach"] = REACH
        extras["moods"] = {mood: [
            out.add(np.round(np.clip(moves[:, k, 0] / REACH, -1, 1) * 127), np.int8, True, target=None),
            out.add(np.round(np.clip(moves[:, k, 1] / 2, -1, 1) * 127), np.int8, True, target=None),
        ] for k, mood in enumerate(moods)}
    return out.save(path, nodes, built, extras, [0, *range(len(BONES), len(nodes))])
