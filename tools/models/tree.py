"""Rebuilds one scanned tree as a light trunk and a crown of twig pictures taken from the scan itself."""
import os
import subprocess
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image
from scipy.ndimage import binary_dilation, gaussian_filter, label as numbered
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

from scan import BLENDER, HERE, WORK, filled, opened, pictures

SOURCE = "tree_small_02"
SPRIGS = 6
TRIED = 30
CLUMP = 0.36
OVER = 3
LIMBS = 44
CRISP = 1.0
DOME = np.array([[x, y] for y in (0, 0.5, 1) for x in (0, 0.5, 1)])
DOME_TRIS = np.array([[k, k + 1, k + 4, k, k + 4, k + 3] for k in (0, 1, 3, 4)]).reshape(-1, 3)


def lines(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def spread(points, count, rng):
    """Picks places that cover a cloud of points evenly."""
    chosen = [int(rng.integers(len(points)))]
    far = np.linalg.norm(points - points[chosen[0]], axis=1)
    for _ in range(count - 1):
        k = int(far.argmax())
        chosen.append(k)
        far = np.minimum(far, np.linalg.norm(points - points[k], axis=1))
    return np.array(chosen)


def leaves_apart(tris, count):
    """Gives every triangle the number of the leaf it belongs to."""
    link = np.concatenate([tris[:, [0, 1]], tris[:, [1, 2]]])
    _, label = connected_components(coo_matrix((np.ones(len(link), bool), link.T), (count, count)), directed=False)
    return label[tris[:, 0]]


def limbs(points, tris, uvs, count):
    """The largest separate tubes of a mesh, each with its own points joined."""
    label = np.unique(leaves_apart(tris, len(points)), return_inverse=True)[1]
    area = np.bincount(label, np.linalg.norm(np.cross(points[tris[:, 1]] - points[tris[:, 0]], points[tris[:, 2]] - points[tris[:, 0]]), axis=1))
    keep = np.isin(label, np.argsort(-area)[:count])
    tris, uvs, label = tris[keep], uvs[keep], label[keep]
    _, first, back = np.unique(np.column_stack([np.repeat(label, 3), np.round(points[tris.ravel()], 5)]), axis=0, return_index=True, return_inverse=True)
    return points[tris.ravel()[first]], back.reshape(-1, 3), uvs


def drawn(layers, centre, away, size):
    """Draws triangles seen from outside the crown as colour with alpha, how each leaf faces, and how many metres the picture shows."""
    big = size * OVER
    side = lines(np.cross([0, 1, 0], away))
    frame = np.stack([side, np.cross(away, side), away], 1)
    leaf = (layers[0][0][layers[0][1]].reshape(-1, 3) - centre) @ frame
    low, high = leaf[:, :2].min(0), leaf[:, :2].max(0)
    span = (high - low).max() * 1.02
    middle, scale = (low + high) / 2, big / span
    keys, tones, turns = [], [], []
    for points, tris, uvs, picture in layers:
        p = (points[tris] - centre) @ frame - [*middle, 0]
        facing = lines(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]))
        facing *= np.where(facing[:, 2:] < 0, -1, 1)
        flat = p[..., :2] * scale
        reach = np.ceil(np.maximum(np.linalg.norm(flat[:, 1] - flat[:, 0], axis=1), np.linalg.norm(flat[:, 2] - flat[:, 0], axis=1)) * 1.5).astype(int).clip(1, 420)
        tall, wide = picture.shape[:2]
        for n in np.unique(reach):
            i, j = np.meshgrid(np.arange(n + 1), np.arange(n + 1))
            keep = i + j <= n
            a, b = (i[keep] / n)[None, :, None], (j[keep] / n)[None, :, None]
            m = np.nonzero(reach == n)[0]
            for part in np.array_split(m, max(1, len(m) * keep.sum() // 4_000_000)):
                mix = lambda v: (v[part, 0][:, None] * (1 - a - b) + v[part, 1][:, None] * a + v[part, 2][:, None] * b).reshape(-1, v.shape[-1])
                where, uv = mix(p), mix(uvs) % 1.0
                tone = picture[(uv[:, 1] * (tall - 1)).astype(int), (uv[:, 0] * (wide - 1)).astype(int)]
                x, y = (where[:, 0] * scale + big / 2).astype(int), (big / 2 - where[:, 1] * scale).astype(int)
                ok = (x >= 0) & (y >= 0) & (x < big) & (y < big) & (tone[:, 3] > 120)
                keys.append(np.stack([y[ok] * big + x[ok], where[ok, 2]], 1))
                tones.append(tone[ok, :3])
                turns.append(facing[np.repeat(part, keep.sum())[ok]])
    key, tone, turn = np.concatenate(keys), np.concatenate(tones), np.concatenate(turns)
    order = np.argsort(key[:, 1], kind="stable")
    at = key[order, 0].astype(np.int64)
    colour, bend, seen, deep = np.zeros((big * big, 3)), np.zeros((big * big, 3)), np.zeros(big * big), np.zeros(big * big)
    colour[at], bend[at], seen[at], deep[at] = tone[order], turn[order], 1, key[order, 1]
    colour *= np.clip(0.85 + deep / CLUMP * 0.75, 0.32, 1.3)[:, None]
    small = lambda v: v.reshape(size, OVER, size, OVER, -1).mean((1, 3))
    cover = small(seen)
    sure = np.maximum(cover, 1e-3)
    tone = filled(small(colour) / sure, cover[..., 0] > 0.02)
    tone += (tone - gaussian_filter(tone, (5, 5, 0))) * CRISP
    return np.dstack([np.clip(tone, 0, 255), cover * 255]).round().astype(np.uint8), np.dstack([128 + (small(bend) / sure)[..., :2] * 60, np.full(cover.shape[:2], 190)]).clip(0, 255).astype(np.uint8), span


def whole(picture):
    """Wipes twigs that hang loose beside the main one."""
    piece = numbered(binary_dilation(picture[..., 3] > 90, iterations=2))[0]
    main = np.bincount(piece.ravel())[1:].argmax() + 1
    return np.dstack([picture[..., :3], np.where(piece == main, picture[..., 3], 0)])


def dissect(size=512):
    """Takes the scan apart once and keeps what the street needs in the work folder."""
    path = os.path.join(WORK, "tree.npz")
    if not os.path.exists(path):
        doc, folder, parts = opened(SOURCE)
        names = [m["name"] for m in doc["materials"]]
        by = {n.rsplit("_", 1)[1]: next(p for p in parts if p[1] == i) for i, n in enumerate(names)}
        image = {k: pictures(doc, folder, p[1])[0] for k, p in by.items()}
        _, _, points, tris, uvs = by["leaves"]
        rng = np.random.default_rng(4)
        middle = points[tris].mean(1)
        cloud = middle[rng.choice(len(middle), 60000, replace=False)]
        heart = cloud.mean(0)
        label = leaves_apart(tris, len(points))
        count = np.bincount(label)
        centre = np.stack([np.bincount(label, middle[:, k]) / np.maximum(count, 1) for k in range(3)], 1)
        density = cKDTree(cloud).query_ball_point(cloud, CLUMP, return_length=True)
        rim = np.linalg.norm((cloud - heart) * [1, 1.5, 1], axis=1)
        good = cloud[(rim > np.quantile(rim, 0.6)) & (density > np.quantile(density, 0.45)) & (cloud[:, 1] > heart[1] - 0.3)]
        out = {"cloud": cloud, "heart": heart}
        leafy, woody = (np.asarray(image[k].convert("RGBA")).astype(np.float32) for k in ("leaves", "branches"))
        leafy = np.dstack([filled(leafy[..., :3], binary_dilation(leafy[..., :3].max(-1) < 62, iterations=3) == 0), leafy[..., 3]])
        _, _, bp, bt, buv = by["branches"]
        jobs = []
        for k, place in enumerate(good[spread(good, TRIED, rng)]):
            ragged = CLUMP * (0.82 + 0.18 * np.sin(centre @ rng.normal(0, 6, 3) + k))
            chosen = (np.linalg.norm(centre - place, axis=1) < ragged)[label]
            near = np.linalg.norm(bp[bt].mean(1) - place, axis=1) < CLUMP * 0.62
            jobs.append(([(points, tris[chosen], uvs[chosen], leafy), (bp, bt[near], buv[near], woody)], place, lines(lines(place - heart) + rng.normal(0, 0.25, 3) + [0, 0.7, 0]), size))
        with ProcessPoolExecutor(10) as pool:
            tries = list(pool.map(drawn, *zip(*[([(p[(ids := np.unique(t, return_inverse=True))[0]], ids[1].reshape(-1, 3), u, i) for p, t, u, i in layers], *rest) for layers, *rest in jobs])))
        tries = [(whole(picture), bend, span) for picture, bend, span in tries]
        tries.sort(key=lambda t: -(t[0][..., 3] > 128).mean())
        for k, (picture, bend, _) in enumerate(tries[:SPRIGS]):
            out[f"sprig_{k}"], out[f"bend_{k}"] = picture, bend
        out["spans"] = np.array([span for *_, span in tries[:SPRIGS]])
        for name in ("trunk", "branches"):
            _, _, p, t, uv = by[name]
            out[f"{name}/points"], out[f"{name}/tris"], out[f"{name}/uvs"] = limbs(p, t, uv, LIMBS)
            out[f"{name}/image"] = np.asarray(image[name].convert("RGB").resize((size, size), Image.LANCZOS))
        np.savez(path, **out)
    with np.load(path) as data:
        return {k: data[k] for k in data.files}


def wood(parts):
    """The trunk and the thick branches, simplified inside Blender."""
    path = os.path.join(WORK, "wood")
    done = os.path.join(path, "tree.thin.npz")
    if not os.path.exists(done):
        os.makedirs(path, exist_ok=True)
        raw = {}
        for name, source, most, near, far in (("trunk", "trunk", LIMBS, 800, 90), ("branches", "branches", LIMBS, 2300, 0), ("boughs", "branches", 9, 0, 240)):
            points, tris, uvs = limbs(*(parts[f"{source}/{k}"] for k in ("points", "tris", "uvs")), most)
            raw.update({f"{name}/points": points, f"{name}/tris": tris, f"{name}/uvs": uvs, f"{name}/values": np.zeros((len(points), 0)), f"{name}/keep": np.zeros(len(points)), f"{name}/counts": np.array([near, far])})
        np.savez(os.path.join(path, "tree.raw.npz"), names=np.array(["trunk", "branches", "boughs"]), **raw)
        subprocess.run([BLENDER, "-b", "--factory-startup", "-P", os.path.join(HERE, "thin.py"), "--", path], check=True, stdout=subprocess.DEVNULL)
    with np.load(done) as data:
        return {k: data[k] for k in data.files}


def crown(parts, count, seed, big=1.0):
    """Cards of twigs set where the scan's own leaves are, each a small dome turned roughly outward: place, points around it, picture, mirrored or not, and how open to the sky it hangs."""
    rng = np.random.default_rng(seed)
    cloud, heart = parts["cloud"], parts["heart"]
    places = cloud[rng.choice(len(cloud), 9000, replace=False)]
    places = places[spread(places, count, rng)]
    above = cKDTree(cloud).query_ball_point(places + [0, 0.55, 0], 0.6, return_length=True)
    crowd = above / max(1, np.quantile(above, 0.9))
    out = []
    for place, dark in zip(places, crowd):
        k = int(rng.integers(SPRIGS))
        away = lines(lines(place - heart) + rng.normal(0, 0.65, 3))
        side = lines(np.cross([0, 1, 0] + rng.normal(0, 0.5, 3), away))
        s = parts["spans"][k] / 2 * rng.uniform(0.85, 1.25) * big
        x, y = DOME.T[:, :, None] * 2 - 1
        up = 0.32 - 0.3 * (x ** 2 + y ** 2)
        out.append((place, (x * side + y * np.cross(away, side) + up * away) * s, k, rng.random() < 0.5, 1 - 0.62 * min(1.0, dark)))
    return out
