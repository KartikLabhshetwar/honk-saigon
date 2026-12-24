"""Photographed heads: takes them from Microsoft's Rocketbox people and sews them onto the shaped bodies."""
import os
from dataclasses import dataclass
from functools import cache

import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.interpolate import LinearNDInterpolator, NearestNDInterpolator
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components, dijkstra
from scipy.spatial import cKDTree

from human import BONES, SOURCE, Part, normals
from things import skull, smooth_noise

AVATARS = os.path.join(SOURCE, "rocketbox")
FACE = (0.325, 0.485, 0.675, 0.86)
LIPS = (0.5, 0.597)
OLD, DARK = "Business_Male_07", "Male_Adult_10"
LASH = (0.056, 0.014, 0.027)
CHEEKS = ((0.395, 0.43, 0.60, 0.65), (0.57, 0.605, 0.60, 0.65))
SEAM = 0.055
LUMA = np.array([0.3, 0.59, 0.11])
both = lambda **moves: {name + side: much for name, much in moves.items() for side in ("Left", "Right")}
MOODS = {
    "happy": both(MouthSmile=1.7, CheekSquint=0.9, EyeSquint=0.2, BrowOuterUp=0.2),
    "scared": {"BrowInnerUp": 0.9, "JawOpen": 0.32, **both(EyeWide=0.8, MouthStretch=0.4, BrowOuterUp=0.4)},
    "angry": both(BrowDown=0.95, NoseSneer=0.5, MouthFrown=0.5, MouthPress=0.35, EyeSquint=0.3),
    "blink": both(EyeBlink=1.0),
}
ease = lambda x: np.clip(x, 0, 1) ** 2 * (3 - 2 * np.clip(x, 0, 1))


@dataclass
class Avatar:
    """A head in metres round the middle of its eyes: corners are (point, texture corner) pairs."""

    points: np.ndarray
    uvs: np.ndarray
    faces: np.ndarray
    card: np.ndarray
    eye: np.ndarray
    gap: float
    moves: dict
    folder: str

    def file(self, ending):
        return next((os.path.join(self.folder, f) for f in sorted(os.listdir(self.folder)) if f.endswith(ending)), None)


@cache
def avatar(name):
    folder = os.path.join(AVATARS, name)
    with np.load(os.path.join(folder, "head.npz")) as data:
        uvs, corner = np.unique(np.round(data["uvs"].reshape(-1, 2), 6), axis=0, return_inverse=True)
        moves = {k.split("/")[1]: data[k] for k in data.files if k.startswith("move/")}
        return Avatar(data["points"], uvs, np.stack([data["tris"], corner.reshape(-1, 3)], -1), data["card"], data["eye"], float(data["gap"]), moves, folder)


@cache
def photo(name, ending, side=2048):
    """One of the pictures of a head."""
    image = Image.open(avatar(name).file(ending)).convert("RGB")
    return np.asarray(image if image.width == side else image.resize((side, side), Image.LANCZOS), np.float32) / 255


def cheeks(rgb):
    """The colour of the cheeks, which lie at the same place in every picture."""
    k = len(rgb)
    return np.median(np.concatenate([rgb[int((1 - d) * k):int((1 - c) * k), int(a * k):int(b * k)].reshape(-1, 3) for a, b, c, d in CHEEKS]), 0)


def oval(side, wide, tall, middle=(0.5, 0.665), soft=0.35):
    """1 inside an egg in the picture of a head, 0 outside it."""
    v, u = np.mgrid[0:side, 0:side].astype(np.float32) / side
    far = np.hypot((u - middle[0]) / wide, (1 - v - middle[1]) / tall)
    return ease((1 - far) / soft)[..., None]


def features(side):
    """1 on the eyes and the lips."""
    return np.maximum(sum(oval(side, 0.062, 0.034, (0.5 + s * 0.069, 0.716), 0.4) for s in (1, -1)), oval(side, 0.075, 0.034, LIPS, 0.4))


def alike(name, other, share):
    """How far each point of a head moves to look more like another one's; the eyes stay where they are."""
    one, two = avatar(name), avatar(other)
    places = []
    for raw in (one, two):
        corners = raw.faces[sheet_of(raw, LIPS) & ~raw.card & ~raw.eye[raw.faces[..., 0]].any(1)].reshape(-1, 2)
        i, k = np.unique(corners[:, 0], return_index=True)
        places.append((i, raw.uvs[corners[k, 1]]))
    (i, at), (j, there) = places
    find = lambda way: way(there, two.points[j] * one.gap / two.gap)(at)
    goal = find(LinearNDInterpolator)
    goal = np.where(np.isnan(goal), find(NearestNDInterpolator), goal)
    move = (goal - one.points[i]) * share
    p = one.points[i]
    free = np.min([np.linalg.norm(p - [s * one.gap, 0, 0], axis=1) for s in (1, -1)], 0)
    face = oval_at(at, 0.30, 0.27)
    move *= (ease((free - 0.014) / 0.02) * face)[:, None]
    away, near = cKDTree(p).query(one.points, 3)
    k = 1 / (away + 1e-4) ** 2
    out = (move[near] * k[..., None]).sum(1) / k.sum(1)[:, None]
    out[one.eye] = 0
    return out


def oval_at(uv, wide, tall, middle=(0.5, 0.665), soft=0.35):
    return ease((1 - np.hypot((uv[:, 0] - middle[0]) / wide, (uv[:, 1] - middle[1]) / tall)) / soft)


def dyed(rgb, colour, where):
    """Gives hair another colour and keeps its strands."""
    tone = rgb @ LUMA
    middle = max(0.03, float((tone * where).sum() / max(where.sum(), 1)))
    return np.clip(np.array(colour) * (np.clip(tone / middle, 0.25, 2.6) ** 0.7)[..., None], 0, 1)


def strands(rgba, colour):
    """Loose hair in the colour of the hair on the scalp, with the relief of its strands."""
    tone, clear = rgba[..., :3] @ LUMA, rgba[..., 3]
    drawn = (clear > 0.4) & (tone > 0.018)
    local = lambda wide: ndimage.gaussian_filter(tone * drawn, wide) / np.maximum(ndimage.gaussian_filter(drawn * 1.0, wide), 1e-3)
    fine, broad = local(len(tone) * 0.0006), local(len(tone) * 0.02)
    light = np.where(drawn, np.clip(fine / np.maximum(broad, 0.02), 0.35, 2.4), 1)
    dy, dx = np.gradient(light * 0.9)
    up = np.sqrt(1 + dx ** 2 + dy ** 2)
    return np.dstack([np.clip(np.array(colour) * light[..., None] ** 0.9, 0, 1), clear]), Image.fromarray(((np.dstack([-dx / up, dy / up, 1 / up]) * 0.5 + 0.5) * 255).astype(np.uint8), "RGB")


def pictures(name, tone, mix=None, old=0.0, hair=None, lips=0.0):
    """The colour and the relief of a head: `mix` blends in another face, `old` lends it an old man's wrinkles, `hair` dyes it."""
    own = photo(name, "_head_color.tga")
    side, tone = len(own), np.array(tone)
    rgb, bump = own * tone / cheeks(own), photo(name, "_head_normal.tga")
    face = oval(side, 0.17, 0.185)
    if mix:
        other = photo(mix[0], "_head_color.tga")
        rgb = rgb + (other * tone / cheeks(other) - rgb) * face * mix[1]
        bump = bump + (photo(mix[0], "_head_normal.tga") - bump) * face * mix[1]
    if old:
        worn = photo(OLD, "_head_color.tga")
        blur = ndimage.gaussian_filter(worn, (side * 0.016, side * 0.016, 0))
        much = face * (1 - features(side)) * old
        rgb = rgb * (1 + (np.clip(worn / np.maximum(blur, 0.05), 0.5, 1.4).mean(-1, keepdims=True) - 1) * much)
        bump = bump + (photo(OLD, "_head_normal.tga") - bump) * much
    if hair is not None:
        dark = ease((0.62 - (rgb @ LUMA) / (tone @ LUMA)) / 0.3)
        brow = sum(oval(side, 0.075, 0.03, (0.5 + s * 0.085, 0.757), 0.5) for s in (1, -1))[..., 0]
        where = dark * np.maximum(1 - oval(side, 0.150, 0.150, (0.5, 0.64))[..., 0], brow * 0.7)
        where[int(side * 0.62):, :int(side * 0.36)] = 0
        rgb = rgb + (dyed(rgb, hair, where) - rgb) * where[..., None]
    if lips:
        rgb = rgb * (1 - oval(side, 0.06, 0.022, LIPS, 0.4) * np.array([0.02, 0.22, 0.16]) * lips)
    whole = lambda v: Image.fromarray((np.clip(v, 0, 1) * 255).astype(np.uint8), "RGB")
    return whole(rgb), whole(bump)


@dataclass
class Skin:
    """Points spread over a surface, with the way it faces and any values its corners hold."""

    points: np.ndarray
    out: np.ndarray
    held: np.ndarray

    def near(self, points):
        far, i = cKDTree(self.points).query(points)
        return far, self.points[i], self.out[i], self.held[i]


def skin(points, tris, held, step=0.002):
    """Covers triangles with evenly spread points."""
    out = normals(points, [[(i, 0) for i in t] for t in tris])
    a, b, c = (points[tris[:, k]] for k in range(3))
    count = np.ceil(np.linalg.norm(np.cross(b - a, c - a), axis=1) / step ** 2).astype(int)
    pick = np.repeat(np.arange(len(tris)), count)
    u, v = np.random.default_rng(2).random((2, len(pick), 1))
    u, v = np.where(u + v > 1, 1 - u, u), np.where(u + v > 1, 1 - v, v)
    mix = lambda q: q[tris[pick, 0]] * (1 - u - v) + q[tris[pick, 1]] * u + q[tris[pick, 2]] * v
    facing = mix(out)
    return Skin(mix(points), facing / np.linalg.norm(facing, axis=1, keepdims=True), mix(held))


def triangles(faces):
    return np.array([[f[0][0], f[k][0], f[k + 1][0]] for f in faces for k in range(1, len(f) - 1)])


def from_rim(points, tris):
    """How far each point of a head lies from the edge at its collar, along its surface."""
    edges = np.sort(np.concatenate([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]]), 1)
    one, count = np.unique(edges, axis=0, return_counts=True)
    rim = np.unique(one[count == 1])
    rim = rim[points[rim, 1] < -0.115]
    long = np.linalg.norm(points[one[:, 0]] - points[one[:, 1]], axis=1)
    paths = coo_matrix((long, (one[:, 0], one[:, 1])), (len(points), len(points)))
    return np.minimum(dijkstra(paths, directed=False, indices=rim, min_only=True), 9.0)


def evened(rgb, inside, wide):
    """The colour of a chart without anything finer than `wide` pixels."""
    blur = lambda v: ndimage.gaussian_filter(v, (wide, wide, 0))
    return np.maximum(blur(rgb * inside[..., None]) / np.maximum(blur(inside[..., None] * 1.0), 1e-3), 0.02)


def limbs(tone):
    """Brings arms, hands and legs to one skin colour, with a fine grain."""
    tone = np.array(tone)

    def go(c, rgba, inside, normal):
        rgb = rgba[..., :3]
        rgb = rgb * np.clip(tone / evened(rgb, inside, 0.016 / c.pixel), 0.45, 2.2)
        shown = rgb @ LUMA
        rise = (shown - ndimage.gaussian_filter(shown, 0.0022 / c.pixel)) * 0.0018 + smooth_noise(np.random.default_rng(8), *(max(16, n) for n in shown.shape), (3, 3))[:shown.shape[0], :shown.shape[1]] * 0.00008
        dy, dx = np.gradient(rise / c.pixel)
        up = np.sqrt(1 + dx ** 2 + dy ** 2)
        return np.dstack([np.clip(rgb, 0, 1), np.ones(rgb.shape[:2])]), np.dstack([-dx / up, dy / up, 1 / up]) * 0.5 + 0.5

    return go


def sheet_of(raw, uv):
    """Which triangles hang together in the picture with the one at a place: face, scalp and neck are one piece, the mouth behind the lips is others."""
    corner = raw.faces[..., 1]
    links = np.concatenate([corner[:, :2], corner[:, 1:]])
    piece = connected_components(coo_matrix((np.ones(len(links)), links.T), (len(raw.uvs),) * 2), directed=False)[1][corner[:, 0]]
    away = np.linalg.norm(raw.uvs[corner].mean(1) - uv, axis=1)
    return piece == piece[np.argmin(np.where(raw.card, 9, away))]


class Head:
    """One photographed head on one body: its skin, its eyes and the hair that was photographed with it."""

    def __init__(self, name, body, eyes, base, tone, mix=None, hair=None, sight=DARK, **looks):
        """The body is in metres; eyes is where its left eye is, base how high its neck begins. `mix` names another face and how much of it to blend in, `sight` whose eyes it has."""
        self.raw = raw = avatar(name)
        self.size, self.tone = eyes[0] / raw.gap, np.array(tone)
        middle = np.array([0, eyes[1], eyes[2]])
        self.points = (raw.points + (alike(name, *mix) if mix else 0)) * self.size + middle
        self.moods = {mood: sum(raw.moves[k] * much for k, much in mix.items()) * self.size for mood, mix in MOODS.items()}
        tris = raw.faces[..., 0]
        bare = ~raw.card & ~raw.eye[tris].any(1)
        at = raw.uvs[raw.faces[..., 1]]
        outside = bare & sheet_of(raw, LIPS)
        self.rim, self.sight = from_rim(raw.points, tris[outside]) * self.size, np.array(eyes)
        self.outside, self.shown = tris[outside], np.unique(tris[outside])
        self.lips = self.where(LIPS)
        self.chin = self.points[self.front(0.012, self.lips[1] - 0.075, self.lips[1] - 0.012)]
        self.chin = self.chin[self.chin[:, 2] > self.chin[:, 2].max() - 0.028]
        self.chin = self.chin[np.argmin(self.chin[:, 1])]
        self.sew(body, tris[outside], base)
        inside = (at[..., 0].min(1) > FACE[0]) & (at[..., 0].max(1) < FACE[2]) & (at[..., 1].min(1) > FACE[1]) & (at[..., 1].max(1) < FACE[3])
        colour, bump = pictures(name, tone, mix, hair=hair, **looks)
        self.look = dict(image=colour, bump=bump, rough=0.52)
        self.face = self.part("head", bare & inside, density=4.6, paint=self.flesh, **self.look)
        self.rest = self.part("head", bare & ~inside, density=1.0, paint=self.flesh, **self.look)
        self.rest.points, self.rest.moods, self.rest.lean = self.face.points, self.face.moods, self.face.lean
        self.care = np.isin(np.arange(len(self.points)), tris[bare & inside]) * 0.8
        eyes = self.part("eyes", raw.eye[tris].all(1), density=3.0, image=avatar(sight).file("_head_color.tga"), rough=0.12, keep_all=True)
        self.parts = [self.face, self.rest, eyes, *self.hair(colour, hair is not None)]

    def hair(self, colour, grey):
        """Lashes, and the hair that stands off the scalp: it takes the scalp's colour and faces the way the scalp does."""
        raw = self.raw
        loose = raw.file("_opacity_color.tga")
        rgba = np.asarray(Image.open(loose).convert("RGBA"), np.float32) / 255 if loose else np.zeros((8, 8, 4), np.float32)
        lash = raw.card & (np.abs(raw.points[raw.faces[..., 0]]) < LASH).all((1, 2))
        roots = np.unique(raw.faces[raw.card & ~lash][..., 0])
        scalp = skin(self.points, self.outside, np.zeros((len(self.points), 1)))
        shade = self.tone
        if len(roots):
            flat = raw.uvs[raw.faces[~raw.card][..., 1]].mean(1)
            middle = self.points[raw.faces[~raw.card][..., 0]].mean(1)
            found = flat[np.unique(cKDTree(middle).query(self.points[roots], 3)[1])]
            seen = np.asarray(colour, np.float32)[((1 - found[:, 1]) * colour.height).astype(int) % colour.height, (found[:, 0] * colour.width).astype(int) % colour.width] / 255
            dark = seen @ LUMA < self.tone @ LUMA * 0.7
            shade = np.median(seen[dark] if dark.mean() > 0.4 and not grey else seen, 0)
            own = (rgba[..., :3] * rgba[..., 3:]).sum((0, 1)) / rgba[..., 3].sum()
            shade = shade if grey else max(shade, own, key=lambda c: c @ LUMA)
        image, bump = strands(rgba, shade)
        far, _, out, _ = scalp.near(self.points)
        locks = self.part("locks", self.outward(raw.card & ~lash, out), image=image, bump=bump, rough=0.52)
        locks.lean = np.column_stack([out, np.interp(far, [0.02, 0.06], [0.9, 0.6])])
        return [self.part("lashes", self.outward(lash, out), image=rgba, rough=0.7), locks]

    def outward(self, which, out):
        """Hair is modelled once for each side; this keeps the side that faces away from the head."""
        rows = np.nonzero(which)[0]
        if not len(rows):
            return which
        tris = self.raw.faces[rows][..., 0]
        a, b, c = (self.points[tris[:, k]] for k in range(3))
        facing = (np.cross(b - a, c - a) * out[tris].sum(1)).sum(1)
        corners = np.round(self.raw.points[tris] * 2e4).astype(int)
        order = np.lexsort(corners.transpose(2, 0, 1), axis=-1)
        same = np.unique(np.take_along_axis(corners, order[..., None], 1).reshape(len(rows), -1), axis=0, return_inverse=True)[1].ravel()
        rank = np.lexsort((-facing, same))
        first = rank[np.unique(same[rank], return_index=True)[1]]
        kept = np.zeros_like(which)
        kept[rows[first]] = True
        return kept

    def surface(self):
        """Closely spread points of the skin."""
        return skin(self.points, self.outside, self.rim[:, None]).points

    def egg(self):
        """How large the head is with the hair on it."""
        return skull(self.points[self.shown], lambda n: self.sight if n == "joint-l-eye" else self.lips)

    def front(self, wide, low, high):
        """Which points lie in the middle of the face between two heights."""
        x, y, z = self.points.T
        return (np.abs(x) < wide) & (y > low) & (y < high) & (z > self.points[self.raw.eye][:, 2].mean())

    def where(self, uv):
        """The point of the skin that a place in the picture shows."""
        flat = self.raw.uvs[self.raw.faces[~self.raw.card][..., 1]]
        a, b, c = flat[:, 0], flat[:, 1], flat[:, 2]
        cross = lambda p, q: p[:, 0] * q[:, 1] - p[:, 1] * q[:, 0]
        area = cross(b - a, c - a)
        area = np.where(np.abs(area) < 1e-12, 1e-12, area)
        s, t = cross(uv - a, c - a) / area, cross(b - a, uv - a) / area
        k = np.argmax(np.minimum(np.minimum(s, t), 1 - s - t))
        return np.array([1 - s[k] - t[k], s[k], t[k]]) @ self.points[self.raw.faces[~self.raw.card][k, :, 0]]

    def sew(self, body, tris, base):
        """Presses the neck, and all that lies below its base, onto the body's own and takes away the body's head."""
        below = self.chin[1] - 0.012
        own = triangles(body.faces)
        own = own[(body.points[own][..., 1].max(1) < below) & (body.points[own][..., 1].min(1) > self.points[:, 1].min() - 0.06) & (np.abs(body.points[own][..., 0]).max(1) < 0.2)]
        neck = skin(body.points, own, body.weights)
        far, at, out, weights = neck.near(self.points)
        near = np.maximum(ease(1 - self.rim / SEAM), ease((base + 0.028 - self.points[:, 1]) / 0.03) * (self.rim < 1)) * (far < 0.05)
        near[self.raw.eye] = 0
        moved = out * (((at - self.points) * out).sum(1) + 0.0007)[:, None] * near[:, None]
        hair = np.unique(self.raw.faces[self.raw.card][..., 0])
        if len(hair):
            stuck = np.setdiff1d(np.unique(tris), hair)
            away, i = cKDTree(self.points[stuck]).query(self.points[hair], 4)
            share = 1 / (away + 0.003)
            moved[hair] = (moved[stuck][i] * share[..., None]).sum(1) / share.sum(1)[:, None]
        self.points = self.points + moved
        low = ease((self.chin[1] - 0.005 - self.points[:, 1]) / 0.045)[:, None]
        self.weights = weights * low + np.eye(len(BONES))[BONES.index("Head")] * (1 - low)
        self.lean = np.column_stack([out, near ** 2])
        collar = skin(self.points, tris[self.points[tris][..., 1].min(1) < below], self.rim[:, None])
        far, at, _, rim = collar.near(body.points)
        edge = self.points[self.rim == 0]
        round_neck = lambda p: np.arctan2(p[:, 0], p[:, 2] - edge[:, 2].mean())
        turn = np.argsort(round_neck(edge))
        over = body.points[:, 1] - np.interp(round_neck(body.points), round_neck(edge)[turn], edge[turn, 1], period=2 * np.pi)
        covered = (far < 0.03) & (rim[:, 0] > 0.007) | (over > 0.02) & (np.abs(body.points[:, 0]) < 0.12) & (cKDTree(edge).query(body.points)[0] > 0.024)
        body.faces = [f for f in body.faces if not all(covered[c[0]] for c in f)]
        deep = covered * np.clip(rim[:, 0] / 0.012, 0, 1) * (far < 0.03)
        body.points = body.points - normals(body.points, body.faces) * (deep * 0.004)[:, None]

    def part(self, name, which, **looks):
        out = Part(name, self.points, self.raw.uvs, [[tuple(c) for c in f] for f in self.raw.faces[which]], self.weights, **looks)
        out.moods, out.lean = dict(self.moods), self.lean
        return out

    def flesh(self, c, rgba, inside, normal):
        """Gives the photograph this person's skin colour and lets it run into the body's towards the collar."""
        rgb = rgba[..., :3]
        near = ease(1 - c.spread_out(self.rim[:, None]) / SEAM)
        rgb = rgb * (1 + (self.tone / evened(rgb, inside, 0.012 / c.pixel) - 1) * near)
        return np.dstack([np.clip(rgb, 0, 1), np.ones(rgb.shape[:2])]), normal
