"""Gathers the simple shapes of all finished models in one small file, with which the game starts: python3 tools/models/first.py"""
import glob
import gzip
import json
import os
import struct

import numpy as np

from glb import KINDS, SHAPES, Writer

MODELS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "public", "models")
TYPES = {number: kind for kind, number in KINDS.items()}
WIDTHS = {name: width for width, name in SHAPES.items()}


class Model:
    """A finished file, opened again."""

    def __init__(self, path):
        whole = gzip.open(path).read()
        split = 20 + struct.unpack("<I", whole[12:16])[0]
        self.doc, self.blob = json.loads(whole[20:split]), whole[split + 8:]
        self.extras = self.doc["scenes"][0]["extras"]
        self.nodes = {n["name"]: n for n in self.doc["nodes"]}

    def array(self, i):
        a = self.doc["accessors"][i]
        view = self.doc["bufferViews"][a["bufferView"]]
        kind, width = np.dtype(TYPES[a["componentType"]]), WIDTHS[a["type"]]
        step = view.get("byteStride", kind.itemsize * width)
        rows = np.frombuffer(self.blob, np.uint8, step * a["count"], view["byteOffset"]).reshape(a["count"], step)
        return rows[:, :kind.itemsize * width].copy().view(kind).reshape(a["count"], width)

    def shape(self, name):
        return self.doc["meshes"][self.nodes[name]["mesh"]]["primitives"][0]

    def room(self, name):
        """How many points and corners a shape has."""
        return [self.doc["accessors"][i]["count"] for i in (self.shape(name)["attributes"]["POSITION"], self.shape(name)["indices"])]

    def places(self):
        """Where every joint is."""
        out = {}

        def walk(i, start):
            node = self.doc["nodes"][i]
            out[node["name"]] = start + np.array(node.get("translation", [0, 0, 0]))
            for child in node.get("children", []):
                walk(child, out[node["name"]])
        walk(self.doc["scenes"][0]["nodes"][0], np.zeros(3))
        return {name: at.round(5).tolist() for name, at in out.items()}


def main():
    out, nodes, meshes, extras = Writer(), [], [], {}

    def keep(model, name, called):
        shape = model.shape(name)
        attributes = {}
        for key, i in shape["attributes"].items():
            data = model.array(i)
            attributes[key] = out.add(data, data.dtype.type, model.doc["accessors"][i].get("normalized", False), bounds=key == "POSITION")
        corners = model.array(shape["indices"]).reshape(-1)
        meshes.append({"name": called, "primitives": [{"attributes": attributes, "indices": out.add(corners, corners.dtype.type, target=34963)}]})
        nodes.append({"name": called, "mesh": len(meshes) - 1})

    street = Model(os.path.join(MODELS, "street.glb.gz"))
    for name in street.nodes:
        if "_far" in name:
            keep(street, name, name)
    extras["street"] = {**street.extras, "near": {name: street.room(name) for name in street.nodes if "_near" in name}}
    bike = Model(os.path.join(MODELS, "cub.glb.gz"))
    extras["bike"] = {name: bike.room(name) for name in bike.nodes}
    extras["people"] = {}
    for path in sorted(glob.glob(os.path.join(MODELS, "people", "*.glb.gz"))):
        model, who = Model(path), os.path.basename(path)[:-len(".glb.gz")]
        for part in ("Far", "Prop"):
            if part in model.nodes:
                keep(model, part, f"{who}_{part}")
        extras["people"][who] = {**{k: model.extras[k] for k in ("low", "size", "grips")}, "joints": model.places(), "skin": model.room("Skin")}
    print(f"first {out.save(os.path.join(MODELS, 'first.glb.gz'), nodes, meshes, extras) / 1e6:.2f} MB")


if __name__ == "__main__":
    main()
