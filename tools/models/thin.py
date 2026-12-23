"""Runs inside Blender: simplifies every object of every person to its near and far triangle counts."""
import os
import sys

import bpy
import numpy as np


def hold(thing, keep):
    """Marks how much of the detail round each point has to stay; 1 keeps all of it."""
    group = thing.vertex_groups.get("keep") or thing.vertex_groups.new(name="keep")
    for level in np.unique(np.round(keep, 2)):
        group.add([int(i) for i in np.nonzero(np.round(keep, 2) == level)[0]], float(level), "REPLACE")


def mesh_of(name, points, tris, uvs, values):
    mesh = bpy.data.meshes.new(name)
    mesh.vertices.add(len(points))
    mesh.vertices.foreach_set("co", points.astype(np.float32).ravel())
    mesh.loops.add(tris.size)
    mesh.loops.foreach_set("vertex_index", tris.astype(np.int32).ravel())
    mesh.polygons.add(len(tris))
    mesh.polygons.foreach_set("loop_start", np.arange(0, tris.size, 3, dtype=np.int32))
    mesh.uv_layers.new(name="uv").data.foreach_set("uv", uvs.astype(np.float32).ravel())
    for k in range(values.shape[1] // 3):
        mesh.attributes.new(f"v{k}", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", values[:, k * 3:k * 3 + 3].astype(np.float32).ravel())
    mesh.update(calc_edges=True)
    mesh.validate()
    thing = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(thing)
    return thing


def thinned(thing, count, wide):
    """Reads a copy of an object after it was collapsed to about count triangles."""
    now = len(thing.data.polygons)
    thing.modifiers.clear()
    if count < now:
        m = thing.modifiers.new("thin", "DECIMATE")
        m.decimate_type = "COLLAPSE"
        m.ratio = count / now
        m.use_collapse_triangulate = True
        m.vertex_group = "keep"
        m.invert_vertex_group = True
        m.vertex_group_factor = 1.0
    shown = thing.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = shown.to_mesh()
    mesh.calc_loop_triangles()
    n = len(mesh.vertices)
    points = np.empty(n * 3, np.float32)
    mesh.vertices.foreach_get("co", points)
    corners = np.empty(len(mesh.loop_triangles) * 3, np.int32)
    mesh.loop_triangles.foreach_get("loops", corners)
    owner = np.empty(len(mesh.loops), np.int32)
    mesh.loops.foreach_get("vertex_index", owner)
    uv = np.empty(len(mesh.loops) * 2, np.float32)
    mesh.uv_layers["uv"].data.foreach_get("uv", uv)
    values = np.empty((n, wide), np.float32)
    for k in range(wide // 3):
        block = np.empty(n * 3, np.float32)
        mesh.attributes[f"v{k}"].data.foreach_get("vector", block)
        values[:, k * 3:k * 3 + 3] = block.reshape(-1, 3)
    out = points.reshape(-1, 3), owner[corners].reshape(-1, 3), uv.reshape(-1, 2)[corners].reshape(-1, 3, 2), values
    shown.to_mesh_clear()
    return out


def main(folder):
    for file in sorted(os.listdir(folder)):
        if not file.endswith(".raw.npz"):
            continue
        with np.load(os.path.join(folder, file)) as data:
            raw = {k: data[k] for k in data.files}
        out = {}
        for name in raw["names"]:
            get = lambda key, name=name: raw[f"{name}/{key}"]
            wide = get("values").shape[1]
            thing = mesh_of(str(name), get("points"), get("tris"), get("uvs"), get("values"))
            for level, count, most in zip(("near", "far"), get("counts"), (1, 0.95)):
                if count > 0:
                    hold(thing, np.minimum(get("keep"), most))
                    for key, value in zip(("points", "tris", "uvs", "values"), thinned(thing, int(count), wide)):
                        out[f"{name}/{level}/{key}"] = value
            bpy.data.objects.remove(thing)
        np.savez(os.path.join(folder, file.replace(".raw", ".thin")), **out)
        print("thinned", file)


main(sys.argv[sys.argv.index("--") + 1])
