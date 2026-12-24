"""Runs inside Blender: keeps the head, the hair and the expressions of each Rocketbox person as plain arrays."""
import os
import sys

import bpy
import numpy as np

EXPRESSIONS = (
    "BrowDown", "BrowInnerUp", "BrowOuterUp", "CheekSquint", "EyeBlink", "EyeSquint", "EyeWide", "JawOpen", "MouthDimple", "MouthFrown",
    "MouthPress", "MouthSmile", "MouthStretch", "MouthUpperUp", "MouthLowerDown", "NoseSneer",
)
upright = lambda p: np.stack([p[..., 0], p[..., 2], -p[..., 1]], -1)


def read(collection, key, width, kind=np.float32):
    out = np.empty(len(collection) * width, kind)
    collection.foreach_get(key, out)
    return out.reshape(-1, width) if width > 1 else out


def head_of(path):
    """One person's head in metres round the middle of the eyes, looking along z."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=path)
    rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    thing = next(o for o in bpy.data.objects if o.type == "MESH")
    bone = {b.name.removeprefix("Bip01 "): np.array(rig.matrix_world @ b.head_local) for b in rig.data.bones}
    mesh, world = thing.data, np.array(thing.matrix_world)
    middle = (bone["LEye"] + bone["REye"]) / 2
    place = lambda p: upright(p @ world[:3, :3].T + world[:3, 3] - middle)
    points = read(mesh.vertices, "co", 3)
    mesh.calc_loop_triangles()
    tris, loops, look = (read(mesh.loop_triangles, k, n, np.int32) for k, n in (("vertices", 3), ("loops", 3), ("material_index", 1)))
    names = [slot.material.name for slot in thing.material_slots]
    kind = np.array([1 if n.endswith("_head") else 2 if n.endswith("_opacity") else 0 for n in names])[look]
    used, back = np.unique(tris[kind > 0], return_inverse=True)
    eyes = [thing.vertex_groups[n].index for n in ("Bip01 LEye", "Bip01 REye")]
    seeing = np.zeros(len(points), bool)
    for v in mesh.vertices:
        seeing[v.index] = any(g.group in eyes and g.weight > 0.5 for g in v.groups)
    out = {
        "points": place(points)[used], "tris": back.reshape(-1, 3), "uvs": read(mesh.uv_layers[0].data, "uv", 2)[loops[kind > 0]], "card": kind[kind > 0] == 2,
        "eye": seeing[used], "gap": (bone["LEye"] - bone["REye"])[0] / 2, "neck": upright(bone["Neck"] - middle),
    }
    for key in mesh.shape_keys.key_blocks:
        name = key.name.split("_")[-1]
        if key.name.startswith("AK_") and name.startswith(EXPRESSIONS):
            out["move/" + name] = place(read(key.data, "co", 3))[used] - out["points"]
    return out


for folder in sys.argv[sys.argv.index("--") + 1:]:
    path = next(os.path.join(folder, f) for f in os.listdir(folder) if f.endswith("_facial.fbx"))
    data = head_of(path)
    np.savez_compressed(os.path.join(folder, "head.npz"), **data)
    print("took apart", os.path.basename(folder), len(data["tris"]), "triangles,", sum(k.startswith("move/") for k in data), "expressions", flush=True)
