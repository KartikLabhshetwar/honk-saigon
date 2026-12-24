"""Packs the parts of a texture that a person really shows into one small image."""
from collections import Counter
from dataclasses import dataclass, field
from functools import cached_property

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

GAP = 3
SEAM = 0.025


@dataclass
class Chart:
    """A rectangle of one source image with the faces that use it."""

    part: object
    faces: list
    box: np.ndarray
    metres: float
    at: np.ndarray
    facing: np.ndarray
    size: tuple = (0, 0)
    spot: tuple = (0, 0)
    gap: int = GAP
    rough: float = 0.8
    metal: float = 0.0
    dye: float = 0.0
    colour: np.ndarray = field(default_factory=lambda: np.zeros(3))
    sewn: list = field(default_factory=list)

    @cached_property
    def rim(self):
        """How far each pixel lies from a seam with the next piece: 0 on it, 1 from SEAM metres on."""
        mask = Image.new("L", self.size, 1)
        draw, flat = ImageDraw.Draw(mask), self.corners(self.part.uvs)
        for a, b in self.sewn:
            draw.line([*flat[a], *flat[b]], fill=0)
        far = np.clip(ndimage.distance_transform_edt(np.asarray(mask)) * self.pixel / SEAM, 0, 1) if self.sewn else np.ones(self.size[::-1])
        return far * far * (3 - 2 * far)

    @property
    def pixel(self):
        """How many metres of cloth or skin one pixel covers."""
        return max((self.box[2] - self.box[0]) * self.metres / max(self.size[0], 1), 1e-5)

    def corners(self, uv):
        """Pixels inside this chart for corners of the source texture."""
        (w, h), (u0, v0, u1, v1), gap = self.size, self.box, self.gap
        return np.stack([
            gap + (uv[:, 0] - u0) / max(u1 - u0, 1e-9) * (w - 2 * gap),
            gap + (v1 - uv[:, 1]) / max(v1 - v0, 1e-9) * (h - 2 * gap),
        ], -1)

    def spread_out(self, values):
        """Paints values given for each point of the part over the chart, and bleeds them past its edges."""
        w, h = self.size
        out, have = np.zeros((h, w, values.shape[1])), np.zeros((h, w), bool)
        flat = self.corners(self.part.uvs)
        for f in self.faces:
            for k in range(1, len(f) - 1):
                tri = [f[0], f[k], f[k + 1]]
                a, b, c = flat[[t[1] for t in tri]]
                lo = np.maximum(np.floor(np.minimum(np.minimum(a, b), c) - 1).astype(int), 0)
                hi = np.minimum(np.ceil(np.maximum(np.maximum(a, b), c) + 1).astype(int), (w, h))
                area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
                if abs(area) < 1e-9 or (hi <= lo).any():
                    continue
                x, y = np.meshgrid(np.arange(lo[0], hi[0]) + 0.5, np.arange(lo[1], hi[1]) + 0.5)
                s = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / area
                t = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area
                slack = 1.0 / max(abs(area) ** 0.5, 1)
                inside = (s > -slack) & (t > -slack) & (s + t < 1 + slack)
                va, vb, vc = values[[q[0] for q in tri]]
                block = va + s[..., None] * (vb - va) + t[..., None] * (vc - va)
                view = out[lo[1]:hi[1], lo[0]:hi[0]]
                view[inside] = block[inside]
                have[lo[1]:hi[1], lo[0]:hi[0]] |= inside
        return spread(out, have) if have.any() else out


def islands(part):
    """Groups faces that touch in the texture, then joins groups whose rectangles overlap."""
    parent = np.arange(len(part.uvs))

    def root(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for f in part.faces:
        a = root(f[0][1])
        for c in f[1:]:
            parent[root(c[1])] = a
    groups = {}
    for f in part.faces:
        groups.setdefault(root(f[0][1]), []).append(f)
    boxes = []
    for faces in groups.values():
        uv = part.uvs[[c[1] for f in faces for c in f]]
        boxes.append([np.concatenate([uv.min(0), uv.max(0)]), faces])
    joined = True
    while joined:
        joined = False
        out = []
        for box, faces in boxes:
            for other in out:
                o = other[0]
                if box[0] < o[2] and o[0] < box[2] and box[1] < o[3] and o[1] < box[3]:
                    other[0] = np.array([*np.minimum(box[:2], o[:2]), *np.maximum(box[2:], o[2:])])
                    other[1] = other[1] + faces
                    joined = True
                    break
            else:
                out.append([box, faces])
        boxes = out
    return boxes


def areas(part, faces):
    """Surface in square metres and in texture space, with the mean place and facing."""
    solid = flat = 0.0
    middle, normal = np.zeros(3), np.zeros(3)
    for f in faces:
        p = part.points[[c[0] for c in f]]
        t = part.uvs[[c[1] for c in f]]
        for k in range(1, len(f) - 1):
            n = np.cross(p[k] - p[0], p[k + 1] - p[0]) / 2
            a = np.linalg.norm(n)
            d = t[[k, k + 1]] - t[0]
            solid += a
            flat += abs(d[0, 0] * d[1, 1] - d[0, 1] * d[1, 0]) / 2
            middle += (p[0] + p[k] + p[k + 1]) / 3 * a
            normal += n
    return solid, max(flat, 1e-9), middle / max(solid, 1e-9), normal / max(np.linalg.norm(normal), 1e-9)


def seams(part):
    """Edges of the texture where faces that touch each other lie apart."""
    edges = [tuple(zip(a, b)) for f in part.faces for a, b in zip(f, [*f[1:], f[0]])]
    solid, flat = (Counter(frozenset(e[k]) for e in edges) for k in (0, 1))
    return {e[1] for e in edges if solid[frozenset(e[0])] > 1 and flat[frozenset(e[1])] == 1}


def charts(parts):
    out = []
    for part in parts:
        apart = seams(part)
        for box, faces in islands(part):
            solid, flat, at, facing = areas(part, faces)
            sewn = [(a[1], b[1]) for f in faces for a, b in zip(f, [*f[1:], f[0]]) if (a[1], b[1]) in apart]
            out.append(Chart(part, faces, box, np.sqrt(solid / flat), at, facing, rough=part.rough, metal=part.metal, dye=part.dye, sewn=sewn))
    return out


def pack(sizes, side):
    """Lays rectangles on a skyline, tallest first; returns their corners or nothing when they do not fit."""
    order = sorted(range(len(sizes)), key=lambda i: (-sizes[i][1], -sizes[i][0]))
    line = [(0, 0, side)]
    spots = [None] * len(sizes)
    for i in order:
        w, h = sizes[i]
        best = None
        for k in range(len(line)):
            x, top, left, j = line[k][0], 0, w, k
            if x + w > side:
                break
            while left > 0:
                top = max(top, line[j][1])
                left -= line[j][2]
                j += 1
            if top + h <= side and (best is None or (top, x) < best[:2]):
                best = (top, x)
        if best is None:
            return None
        y, x = best
        spots[i] = (x, y)
        fresh = [(x, y + h, w)]
        for sx, sy, sw in line:
            if sx + sw <= x or sx >= x + w:
                fresh.append((sx, sy, sw))
                continue
            if sx < x:
                fresh.append((sx, sy, x - sx))
            if sx + sw > x + w:
                fresh.append((x + w, sy, sx + sw - x - w))
        line = sorted(fresh)
    return spots


_images = {}


def picture(source, mode="RGBA"):
    if isinstance(source, Image.Image):
        return source.convert(mode)
    if isinstance(source, np.ndarray):
        return Image.fromarray((np.clip(source, 0, 1) * 255).astype(np.uint8), "RGBA" if source.shape[2] == 4 else "RGB").convert(mode)
    if (source, mode) not in _images:
        _images[source, mode] = Image.open(source).convert(mode)
    return _images[source, mode]


def spread(values, mask, soft=0):
    """Fills everything outside a mask with the nearest values inside it, blurred by soft pixels."""
    if mask.all():
        return values.copy()
    _, (y, x) = ndimage.distance_transform_edt(~mask, return_indices=True)
    out = values[y, x]
    if soft:
        smooth = ndimage.gaussian_filter(out, (soft, soft, 0))
        out = np.where(mask[..., None], values, smooth)
    return out


def crop(source, chart, alpha=True):
    """Cuts a chart out of its image at its size in the atlas, bleeding its colours past its edges."""
    image = picture(source)
    w, h = image.size
    cw, ch = chart.size
    u0, v0, u1, v1 = chart.box
    pad = chart.gap
    sx, sy = (u1 - u0) * w / max(cw - 2 * pad, 1), (v1 - v0) * h / max(ch - 2 * pad, 1)
    x0, y0 = u0 * w - pad * sx, (1 - v1) * h - pad * sy
    wide = Image.new("RGBA", (int(np.ceil(cw * sx)) + 4, int(np.ceil(ch * sy)) + 4))
    ix, iy = int(np.floor(x0)), int(np.floor(y0))
    wide.paste(image.crop((ix, iy, ix + wide.width, iy + wide.height)), (0, 0))
    full = np.asarray(wide, np.float32) / 255
    full[..., :3] *= full[..., 3:] if alpha else 1
    layers = [Image.fromarray(full[..., k], "F").resize((cw, ch), Image.LANCZOS if max(sx, sy) > 1 else Image.BICUBIC, box=(x0 - ix, y0 - iy, x0 - ix + cw * sx, y0 - iy + ch * sy)) for k in range(4)]
    out = np.clip(np.stack([np.asarray(layer) for layer in layers], -1), 0, 1)
    if alpha:
        out[..., :3] /= np.maximum(out[..., 3:], 1e-3)
    mask = Image.new("L", (cw * 4, ch * 4))
    draw = ImageDraw.Draw(mask)
    flat = chart.corners(chart.part.uvs) * 4
    for f in chart.faces:
        draw.polygon([tuple(flat[c[1]]) for c in f], fill=255)
    inside = np.asarray(mask.resize((cw, ch), Image.BOX)) > 200
    if not inside.any():
        inside = np.ones_like(inside)
    solid = inside & (out[..., 3] > 0.5) if alpha else inside
    if not solid.any():
        solid = np.ones_like(inside)
    out[..., :3] = spread(np.clip(out[..., :3], 0, 1), solid)
    return out, inside


def lay_out(parts, side, fine=1, limit=1.3):
    """Finds the largest scale at which every chart fits, and gives each its place on a sheet that will be shrunk `fine` times."""
    found, gap = charts(parts), GAP * fine
    span = np.array([[c.box[2] - c.box[0], c.box[3] - c.box[1]] for c in found])
    density = np.array([c.metres * c.part.density for c in found])
    most = np.array([picture(c.part.image).size for c in found])
    low, high, best = 0.0, 6000.0, None
    for _ in range(22):
        k = (low + high) / 2
        sizes = np.minimum(span * density[:, None] * k, span * most * limit * fine)
        sizes = [(int(np.ceil(w)) + 2 * gap, int(np.ceil(h)) + 2 * gap) for w, h in np.maximum(sizes, 2)]
        spots = pack(sizes, side) if max(max(s) for s in sizes) <= side else None
        if spots:
            low, best = k, (sizes, spots)
        else:
            high = k
    for c, size, spot in zip(found, *best):
        c.size, c.spot, c.gap = size, spot, gap
    return found, low


def paint(found, side):
    """Draws the atlas; each part may repaint its own charts, and the new colours then replace the old ones past the edges too."""
    colour = np.zeros((side, side, 4), np.float32)
    colour[..., :3] = 0.4
    bump = np.zeros((side, side, 3), np.float32)
    bump[:] = (0.5, 0.5, 1)
    for c in found:
        (x, y), (w, h) = c.spot, c.size
        rgba, inside = crop(c.part.image, c)
        c.colour = rgba[..., :3][inside].mean(0)
        normal = crop(c.part.bump, c, False)[0][..., :3] if c.part.bump else None
        if c.part.paint:
            painted = c.part.paint(c, rgba, inside, normal)
            rgba, normal = painted if isinstance(painted, tuple) else (painted, normal)
            rgba = np.dstack([spread(rgba[..., :3], inside), rgba[..., 3:]])
            normal = None if normal is None else spread(normal, inside)
        colour[y:y + h, x:x + w] = rgba
        if normal is not None:
            bump[y:y + h, x:x + w] = normal
    return colour, bump


def shrunk(image, times):
    """Averages blocks of pixels, which leaves every edge that was painted on them smooth."""
    h, w, deep = image.shape
    return image.reshape(h // times, times, w // times, times, deep).mean((1, 3))


def place(chart, uv, side):
    """Moves texture corners from the source image to the atlas, with v counted from the top."""
    return (chart.corners(uv) + np.array(chart.spot)) / side
