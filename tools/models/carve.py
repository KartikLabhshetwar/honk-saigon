"""Sculpts shapes out of distances, thins them, and lays their surface flat so that it can be painted."""
import os
import subprocess
from dataclasses import dataclass

import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

from atlas import GAP, pack
from kit import curve
from scan import BLENDER, HERE, WORK, welded

WAYS = np.concatenate([np.eye(3), -np.eye(3)])


def lines(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def egg(p, at, size):
    """Distance to an ellipsoid, negative inside."""
    q = (p - np.array(at)) / size
    a, b = np.linalg.norm(q, axis=-1), np.linalg.norm(q / size, axis=-1)
    return a * (a - 1) / np.maximum(b, 1e-9)


def rope(p, path, radius, per=5):
    """Distance to a round cord along a smooth line; radius may be one number or one for each point."""
    r = np.broadcast_to(np.asarray(radius, float), len(path))
    s = curve(np.column_stack([path, r]), per)
    best = np.full(len(p), np.inf)
    for a, b in zip(s[:-1], s[1:]):
        way = b[:3] - a[:3]
        t = np.clip((p - a[:3]) @ way / max(way @ way, 1e-12), 0, 1)
        best = np.minimum(best, np.linalg.norm(p - a[:3] - t[:, None] * way, axis=1) - (a[3] + t * (b[3] - a[3])))
    return best


def melt(a, b, soft):
    """Joins two shapes with a soft crease."""
    h = np.clip(0.5 + 0.5 * (b - a) / soft, 0, 1)
    return b + (a - b) * h - soft * h * (1 - h)


def hollow(a, b, soft):
    """Takes the second shape out of the first."""
    return -melt(-a, b, soft)


def slope(field, p, step=8e-4):
    return np.stack([field(p + e) - field(p - e) for e in np.eye(3) * step], -1) / (2 * step)


def settled(field, p, rounds=5):
    """Moves points onto the surface."""
    for _ in range(rounds):
        g = slope(field, p)
        p = p - (field(p) / np.maximum((g ** 2).sum(1), 1e-6))[:, None] * g
    return p


def netted(field, low, high, step):
    """A net of triangles over the surface of a field."""
    low = np.asarray(low, float)
    axes = [np.arange(a, b + step, step) for a, b in zip(low, high)]
    grid = np.stack(np.meshgrid(*axes, indexing="ij"), -1)
    v = field(grid.reshape(-1, 3)).reshape(grid.shape[:3])
    inside = v < 0
    size = np.array(v.shape) - 1
    total, count = np.zeros((*size, 3)), np.zeros(size)
    for axis in range(3):
        one, two = [a for a in range(3) if a != axis]
        for b in (0, 1):
            for c in (0, 1):
                start = np.zeros(3, int)
                start[one], start[two] = b, c
                stop = start + np.eye(3, dtype=int)[axis]
                view = lambda o: tuple(slice(o[a], o[a] + size[a]) for a in range(3))
                v0, v1 = v[view(start)], v[view(stop)]
                cross = inside[view(start)] != inside[view(stop)]
                at = np.broadcast_to(start, (*size, 3)).astype(float).copy()
                at[..., axis] += np.where(cross, v0 / np.where(cross, v0 - v1, 1), 0)
                total += at * cross[..., None]
                count += cross
    used = count > 0
    ids = np.full(size, -1)
    ids[used] = np.arange(used.sum())
    points = low + (np.argwhere(used) + total[used] / count[used][:, None]) * step
    quads = []
    for axis in range(3):
        u, w = (axis + 1) % 3, (axis + 2) % 3
        a, b = np.moveaxis(inside, axis, 0)[:-1], np.moveaxis(inside, axis, 0)[1:]
        change = np.moveaxis(a != b, 0, axis)
        at = np.argwhere(change)
        at = at[(at[:, u] > 0) & (at[:, w] > 0) & (at[:, u] < size[u]) & (at[:, w] < size[w])]
        du, dw = np.eye(3, dtype=int)[u], np.eye(3, dtype=int)[w]
        q = np.stack([ids[tuple((at - du * i - dw * j).T)] for i, j in ((0, 0), (1, 0), (1, 1), (0, 1))], 1)
        quads.append(np.where(inside[tuple(at.T)][:, None], q, q[:, ::-1]))
    quads = np.concatenate(quads)
    return settled(field, points), np.concatenate([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]])


def cut(points, tris, keep):
    """Cuts away the part of a surface where a value is negative, and leaves a clean edge."""
    k = keep(points)
    good = k >= 0
    kept = good[tris].sum(1)
    out, fresh, start = [tris[kept == 3]], [points], len(points)
    for count in (1, 2):
        t = tris[kept == count]
        odd = good[t] if count == 1 else ~good[t]
        t = np.take_along_axis(t, (odd.argmax(1)[:, None] + np.arange(3)) % 3, 1)
        edge = []
        for a, b in ((t[:, 0], t[:, 1]), (t[:, 0], t[:, 2])):
            fresh.append(points[a] + (k[a] / (k[a] - k[b]))[:, None] * (points[b] - points[a]))
            edge.append(start + np.arange(len(t)))
            start += len(t)
        out += [np.column_stack([t[:, 0], *edge])] if count == 1 else [np.column_stack([edge[0], t[:, 1], t[:, 2]]), np.column_stack([edge[0], t[:, 2], edge[1]])]
    return tidy(*welded(np.concatenate(fresh), np.concatenate(out)))


def tidy(points, tris):
    """Drops flat triangles and points that nothing uses."""
    size = np.linalg.norm(np.cross(points[tris[:, 1]] - points[tris[:, 0]], points[tris[:, 2]] - points[tris[:, 0]]), axis=1)
    used, small = np.unique(tris[size > 1e-10], return_inverse=True)
    return points[used], small.reshape(-1, 3)


def thinned(parts, folder):
    """Lets Blender bring each surface down to about its number of triangles: name to points, triangles and count."""
    path = os.path.join(WORK, folder)
    os.makedirs(path, exist_ok=True)
    raw = {}
    for name, (points, tris, count) in parts.items():
        raw |= {f"{name}/points": points, f"{name}/tris": tris, f"{name}/uvs": np.zeros((len(tris), 3, 2)), f"{name}/values": np.zeros((len(points), 0)), f"{name}/keep": np.zeros(len(points)), f"{name}/counts": np.array([count, 0])}
    np.savez(os.path.join(path, "carved.raw.npz"), names=np.array(list(parts)), **raw)
    subprocess.run([BLENDER, "-b", "--factory-startup", "-P", os.path.join(HERE, "thin.py"), "--", path], check=True, stdout=subprocess.DEVNULL)
    with np.load(os.path.join(path, "carved.thin.npz")) as data:
        return {name: tidy(data[f"{name}/near/points"].astype(float), data[f"{name}/near/tris"].astype(np.int64)) for name in parts}


def islands(points, tris, least=10):
    """Splits a surface into patches that nearly lie flat: a number for each triangle, and which way each patch faces."""
    face = np.cross(points[tris[:, 1]] - points[tris[:, 0]], points[tris[:, 2]] - points[tris[:, 0]])
    n = lines(face)
    way = (n @ WAYS.T).argmax(1)
    edge = np.sort(tris[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2), 1)
    order = np.lexsort(edge.T)
    same = (edge[order][1:] == edge[order][:-1]).all(1)
    a, b = order[:-1][same] // 3, order[1:][same] // 3
    pairs = np.concatenate([np.stack([a, b], 1), np.stack([b, a], 1)])

    def votes(towards):
        count = np.zeros((len(tris), 6))
        np.add.at(count, (pairs[:, 0], towards[pairs[:, 1]]), 1)
        return np.where(n @ WAYS.T > 0.25, count, -1)

    for _ in range(6):
        v = votes(way)
        best = v.argmax(1)
        way = np.where(v.max(1) >= 2, best, way)
    for _ in range(8):
        alike = way[pairs[:, 0]] == way[pairs[:, 1]]
        _, label = connected_components(coo_matrix((np.ones(alike.sum()), pairs[alike].T), (len(tris), len(tris))), directed=False)
        small = np.bincount(label)[label] < least
        if not small.any():
            break
        v = votes(way)
        v[np.arange(len(tris)), way] = -1
        way = np.where(small & (v.max(1) > 0), v.argmax(1), way)
    facing = lines(np.stack([np.bincount(label, face[:, k]) for k in range(3)], 1))
    return label, facing


@dataclass
class Flat:
    """A surface laid flat: the texel under each corner of each triangle, and how many texels a metre takes."""

    points: np.ndarray
    tris: np.ndarray
    texels: np.ndarray
    scale: float
    side: int

    def spread_out(self, *values):
        """Paints values given for each point over the texels, and tells which texels show."""
        wide = np.concatenate([np.broadcast_to(v.reshape(len(self.points), -1), (len(self.points), v.size // len(self.points))) for v in values], 1)
        out, have = np.zeros((self.side, self.side, wide.shape[1])), np.zeros((self.side, self.side), bool)
        for (a, b, c), three in zip(self.texels, wide[self.tris]):
            lo = np.maximum(np.floor(np.minimum(np.minimum(a, b), c) - 1).astype(int), 0)
            hi = np.minimum(np.ceil(np.maximum(np.maximum(a, b), c) + 1).astype(int), self.side)
            area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
            if abs(area) < 1e-9:
                continue
            x, y = np.meshgrid(np.arange(lo[0], hi[0]) + 0.5, np.arange(lo[1], hi[1]) + 0.5)
            s = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / area
            t = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area
            slack = 1.0 / max(abs(area) ** 0.5, 1)
            inside = (s > -slack) & (t > -slack) & (s + t < 1 + slack)
            fresh = three[0] + s[inside][:, None] * (three[1] - three[0]) + t[inside][:, None] * (three[2] - three[0])
            view, seen = out[lo[1]:hi[1], lo[0]:hi[0]], have[lo[1]:hi[1], lo[0]:hi[0]]
            view[inside] = fresh
            seen |= inside
        return out, have


def flattened(points, tris, side, plain=None):
    """Lays the patches of a surface beside each other in a square, as large as they fit; patches of `plain` triangles get little room."""
    label, facing = islands(points, tris)
    corners = points[tris]
    flat = np.zeros((len(tris), 3, 2))
    boxes = []
    for k, out in enumerate(facing):
        mine = label == k
        up = np.array([0, 0, -1.0]) if abs(out[1]) > 0.8 else np.array([0, 1.0, 0])
        right = lines(np.cross(up, out))
        at = np.stack([corners[mine] @ right, -(corners[mine] @ np.cross(out, right))], -1) * (0.3 if plain is not None and plain[mine].mean() > 0.8 else 1)
        flat[mine] = at - at.min((0, 1))
        boxes.append(np.ptp(at, (0, 1)))
    boxes = np.array(boxes)
    low, high, best = 0.0, 6000.0, None
    for _ in range(24):
        k = (low + high) / 2
        sizes = [tuple(np.ceil(b * k).astype(int) + 2 * GAP) for b in boxes]
        spots = pack(sizes, side) if max(max(s) for s in sizes) <= side else None
        low, high, best = (k, high, spots) if spots else (low, k, best)
    return Flat(points, tris, flat * low + GAP + np.array(best)[label][:, None], low, side)


def bumped(rise, scale):
    """The bends of a surface whose height is given in metres, for `scale` texels to a metre."""
    dy, dx = np.gradient(rise * scale)
    up = np.sqrt(1 + dx ** 2 + dy ** 2)
    return np.dstack([-dx / up, dy / up]) * 0.5 + 0.5
