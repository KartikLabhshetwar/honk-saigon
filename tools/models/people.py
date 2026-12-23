"""Builds the game's people: python3 tools/models/people.py [name ...]. Needs the files that fetch.py downloads."""
import os
import shutil
import subprocess
import sys
import tempfile
from concurrent.futures import ProcessPoolExecutor
from dataclasses import replace

import numpy as np
from PIL import Image
from scipy.spatial import cKDTree

import atlas
import glb
from cast import CAST
from figure import MOODS
from human import BONES, normals

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BLENDER = os.environ.get("BLENDER", "/Applications/Blender.app/Contents/MacOS/Blender")


def face_of(figure):
    """Which points of the skin make up the face, from the brow to the chin."""
    p, head = figure.body.points, figure.head
    return (p[:, 2] > head.centre[2] + 0.028) & (p[:, 1] < head.eyes + 0.062) & (p[:, 1] > head.chin[1] - 0.012) & (normals(p, figure.body.faces)[:, 2] > -0.3)


def regions(figure):
    """Gives the face most of the texture, then the hands, and the scalp under the hair the least; a mouth that never opens stays apart, so that simplifying cannot pull it out between the lips."""
    body, front = figure.body, face_of(figure)
    share = {"face": 4.6, "head": 1.0, "mouth": 1.0, "hand": 1.1, "limb": 0.8}
    up, hand = body.weights[:, BONES.index("Head")], body.weights[:, BONES.index("HandL")] + body.weights[:, BONES.index("HandR")]
    lips = body.points - figure.mouth
    closed = (np.abs(lips[:, 0]) < 0.045) & (np.abs(lips[:, 1]) < 0.035) & (lips[:, 2] > -0.09) & (not figure.moods)

    def kind(f):
        mine = [c[0] for c in f]
        if up[mine].mean() > 0.25:
            return "face" if front[mine].all() else "mouth" if closed[mine].all() else "head"
        return "hand" if hand[mine].mean() > 0.6 else "limb"

    kinds = [kind(f) for f in body.faces]
    return [replace(body, faces=[f for f, k in zip(body.faces, kinds) if k == name], density=body.density * d, points=body.points.copy() if name == "mouth" else body.points) for name, d in share.items() if name in kinds]


def sleek(points, normal, reach=0.012):
    """Lets every point of the hair share its normal with the locks round it, so that light runs over the head and not over single strips."""
    out = normal.copy()
    for i, near in enumerate(cKDTree(points).query_ball_point(points, reach * 2.5)):
        weight = np.exp(-((points[near] - points[i]) ** 2).sum(1) / (2 * reach ** 2)) * np.maximum(normal[near] @ normal[i], 0)
        out[i] = weight @ normal[near]
    return out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-9)


def limbs(part):
    """How finely arms and legs keep their shape, most of all where they bend; without this the hands and the face would take nearly every triangle."""
    of = {b: part.weights[:, k] for k, b in enumerate(BONES)}
    bend = sum(4 * of[a + side] * of[b + side] for a, b in (("UpperArm", "Forearm"), ("Thigh", "Shin")) for side in "LR")
    return 0.3 + 0.25 * np.clip(bend, 0, 1)


def looseness(part, normal, joints):
    """How freely each point of a top flaps in the wind: the back and hem, not the limbs."""
    trunk = part.weights[:, [BONES.index(b) for b in ("Hips", "Spine", "Chest")]].sum(1)
    hem, collar = joints["Hips"][1] - 0.06, joints["UpperArmL"][1]
    y = part.points[:, 1]
    back = np.clip(0.55 - normal[:, 2], 0, 1)
    down = np.clip((collar - y) / (collar - hem), 0, 1)
    return np.where((y > hem) & (y < collar), back * np.sin(np.pi * np.minimum(1, down * 0.72)), 0) * np.clip(trunk * 4 - 3, 0, 1)


def solid(name, pieces, figure, side):
    """Joins parts that are simplified together into plain arrays; the regions of the skin stay sewn to each other."""
    points, tris, uvs, values, keep, start = [], [], [], [], [], 0
    sewn = {}
    for part, charts in pieces:
        sewn.setdefault(id(part.points), []).append((part, charts))
    for shared in sewn.values():
        part, faces = shared[0][0], [f for p, _ in shared for f in p.faces]
        used = np.unique([c[0] for f in faces for c in f])
        new = np.full(len(part.points), -1)
        new[used] = np.arange(len(used)) + start
        own = normals(part.points, faces)
        n = own.copy()
        if part.sleek:
            n[used] = sleek(part.points[used], own[used])
        look = np.zeros((len(part.points), 6))
        look[:, 0], look[:, 1], look[:, 2] = part.rough, part.metal, part.dye
        look[:, 3] = looseness(part, n, figure.joints) if part.flaps else 0
        moved = []
        for mood in MOODS:
            d = part.moods.get(mood)
            if d is None:
                moved += [np.zeros((len(used), 6))]
                continue
            turned = normals(part.points + d, faces) - own
            moved += [d[used], turned[used]]
        points.append(part.points[used])
        values.append(np.concatenate([n[used], np.pad(part.weights[used], ((0, 0), (0, 1))), look[used], *moved], 1))
        care = np.zeros((len(part.points), 2))
        if part.name == "body":
            hands = part.weights[:, BONES.index("HandL")] + part.weights[:, BONES.index("HandR")]
            rest = part.weights[:, BONES.index("Head")] * 0.45 + hands * 0.7
            lips = np.abs(part.points - figure.mouth)
            still = (lips[:, 0] < 0.034) & (lips[:, 1] < 0.022) & (lips[:, 2] < 0.04)
            much = np.where(face_of(figure), 0.97, np.clip(rest + figure.ears * 0.5, 0, 0.97)) if figure.moods else np.where(face_of(figure), np.where(still, 1, 0.95), np.clip(rest, 0, 1))
            care = np.column_stack([np.maximum(much, limbs(part)), np.minimum(much, 0.95)])
        keep.append(care[used])
        for p, charts in shared:
            for chart in charts:
                flat = atlas.place(chart, p.uvs, side)
                for f in chart.faces:
                    for k in range(1, len(f) - 1):
                        tri = [f[0], f[k], f[k + 1]]
                        tris.append([new[c[0]] for c in tri])
                        uvs.append(flat[[c[1] for c in tri]])
        start += len(used)
    return {"points": np.concatenate(points), "tris": np.array(tris), "uvs": np.array(uvs), "values": np.concatenate(values), "keep": np.concatenate(keep)}


def raw(name, work):
    """Shapes, dresses and paints one person, and leaves arrays for Blender to simplify."""
    figure = CAST[name]()
    fine = 1 if figure.side > 1024 else 2
    side = figure.side * fine
    parts = [*regions(figure), *figure.parts[1:], *figure.prop]
    found, scale = atlas.lay_out(parts, side, fine)
    colour, bump = (atlas.shrunk(image, fine) for image in atlas.paint(found, side))
    Image.fromarray((np.clip(colour, 0, 1) * 255).astype(np.uint8), "RGBA").save(os.path.join(work, name + ".png"))
    Image.fromarray((np.clip(bump, 0, 1) * 255).astype(np.uint8), "RGB").save(os.path.join(work, name + "_n.png"))
    groups = {}
    for part in parts:
        mine = [c for c in found if c.part is part]
        kind = "prop" if any(part is p for p in figure.prop) else "skin" if part.name == "body" else "small" if part.keep_all else part.name
        groups.setdefault(kind, []).append((part, mine))
    data = {kind: solid(kind, pieces, figure, side) for kind, pieces in groups.items()}
    near, far = figure.budget(data)
    out = {"names": np.array(list(data)), "relief": np.array(figure.relief), "joints": np.array([figure.joints[b] for b in BONES])}
    for hand, grip in figure.grips().items():
        out["grip/" + hand] = np.array([grip["at"], grip["across"], grip["along"]])
    for kind, arrays in data.items():
        for key, value in arrays.items():
            out[f"{kind}/{key}"] = value
        out[f"{kind}/counts"] = np.array([near[kind], far.get(kind, 0)])
    np.savez(os.path.join(work, name + ".raw.npz"), **out)
    print(f"{name}: {scale / fine:.0f} px/m; " + ", ".join(f"{k} {len(d['tris'])}>{near[k]}>{far.get(k, 0)}" for k, d in data.items()), flush=True)


def joined(thin, names, level):
    """One vertex per corner that differs, ordered so that points moved by a mood come first."""
    points, uvs, values, tris, start = [], [], [], [], 0
    for name in names:
        if f"{name}/{level}/points" not in thin:
            continue
        p, t, uv, v = (thin[f"{name}/{level}/{k}"] for k in ("points", "tris", "uvs", "values"))
        corner = np.column_stack([t.reshape(-1), np.round(uv.reshape(-1, 2) * 65535)]).astype(np.int64)
        one, back = np.unique(corner, axis=0, return_inverse=True)
        points.append(p[one[:, 0]])
        values.append(v[one[:, 0]])
        uvs.append(one[:, 1:] / 65535)
        tris.append(back.reshape(-1, 3) + start)
        start += len(one)
    points, uvs, values, tris = (np.concatenate(a) for a in (points, uvs, values, tris))
    moves = values[:, 27:].reshape(len(points), len(MOODS), 2, 3)
    still = np.abs(moves[:, :, 0]).max((1, 2)) < 1e-4
    order = np.argsort(still, kind="stable")
    place = np.empty(len(order), int)
    place[order] = np.arange(len(order))
    normal = values[:, :3] / np.maximum(np.linalg.norm(values[:, :3], axis=1, keepdims=True), 1e-9)
    tris = place[tris]
    area = np.linalg.norm(np.cross(points[order][tris[:, 1]] - points[order][tris[:, 0]], points[order][tris[:, 2]] - points[order][tris[:, 0]]), axis=1)
    return {"points": points[order], "normals": normal[order], "uvs": uvs[order], "weights": np.maximum(values[order, 3:20], 0), "looks": values[order, 21:25], "triangles": tris[area > 1e-10], "moves": moves[order][: int((~still).sum())]}


def finish(name, work, models, art):
    """Writes the model and its two images."""
    with np.load(os.path.join(work, name + ".raw.npz")) as data:
        names = [str(n) for n in data["names"]]
        joints = dict(zip(BONES, data["joints"]))
        shrink = int(data["relief"])
        grips = {k.split("/")[1]: data[k] for k in data.files if k.startswith("grip/")}
    with np.load(os.path.join(work, name + ".thin.npz")) as data:
        thin = {k: data[k] for k in data.files}
    body = [n for n in names if n != "prop"]
    meshes = {"Skin": joined(thin, body, "near"), "Far": joined(thin, body, "far")}
    if "prop" in names:
        meshes["Prop"] = joined(thin, ["prop"], "near")
    os.makedirs(models, exist_ok=True)
    os.makedirs(art, exist_ok=True)
    size = glb.write(os.path.join(models, name + ".glb.gz"), joints, grips, meshes, list(MOODS))
    bytes_ = [size]
    for suffix, quality in (("", 84), ("_n", 78)):
        image = Image.open(os.path.join(work, name + suffix + ".png"))
        if suffix and shrink > 1:
            image = image.resize((image.width // shrink, image.height // shrink), Image.LANCZOS)
        path = os.path.join(art, name + suffix + ".webp")
        image.save(path, quality=quality, method=6, exact=False)
        bytes_.append(os.path.getsize(path))
    print(f"{name}: {len(meshes['Skin']['triangles'])} + {len(meshes['Far']['triangles'])} triangles, {' + '.join(f'{b / 1024:.0f}' for b in bytes_)} KB")


def main(names):
    work = os.environ.get("PEOPLE_WORK") or tempfile.mkdtemp(prefix="people-")
    os.makedirs(work, exist_ok=True)
    for old in os.listdir(work):
        if old.endswith(".npz"):
            os.remove(os.path.join(work, old))
    with ProcessPoolExecutor(max_workers=min(8, len(names))) as pool:
        list(pool.map(raw, names, [work] * len(names)))
    done = subprocess.run([BLENDER, "--background", "--factory-startup", "--python-exit-code", "1", "--python", os.path.join(os.path.dirname(os.path.abspath(__file__)), "thin.py"), "--", work], capture_output=True, text=True)
    if done.returncode:
        sys.exit(done.stdout[-3000:] + done.stderr[-3000:])
    for name in names:
        finish(name, work, os.path.join(ROOT, "public", "models", "people"), os.path.join(ROOT, "public", "art", "people"))
    if "PEOPLE_WORK" not in os.environ:
        shutil.rmtree(work)


if __name__ == "__main__":
    main(sys.argv[1:] or list(CAST))
