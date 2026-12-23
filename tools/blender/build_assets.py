"""Builds the Honk Saigon low-poly GLB models."""

import math
import os
import re

import bmesh
import bpy
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
MODELS = os.path.join(ROOT, "public", "models")
TO_BLENDER = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
POLE_TO_Y = Matrix.Rotation(-math.pi / 2, 4, "X")
UP = Vector((0, 1, 0))
BONE_AXIS = Vector((0, -1, 0))

BONES = {
    "Hips": None,
    "Spine": "Hips",
    "Chest": "Spine",
    "Head": "Chest",
    "Tail": "Head",
    "UpperArmL": "Chest",
    "ForearmL": "UpperArmL",
    "HandL": "ForearmL",
    "UpperArmR": "Chest",
    "ForearmR": "UpperArmR",
    "HandR": "ForearmR",
    "ThighL": "Hips",
    "ShinL": "ThighL",
    "FootL": "ShinL",
    "ThighR": "Hips",
    "ShinR": "ThighR",
    "FootR": "ShinR",
}
GROUPS = list(BONES)

INK = 0x1a1410
WHITE = 0xfbf8f2
MOUTH = 0x7a2e2e
CHROME = 0xcfd3d8
TIRE = 0x1b1b1b
SEAT = 0x1e1e20
FRAME = 0x2a2d31
ENGINE = 0x8d9298
LAMP = 0xfff2c0
RED_LAMP = 0xd02a2a

STYLE = {
    "aunty": dict(face="aunty", hair="bob", sleeves="short", female=True, extras=["flowers", "collar", "basket"], shoes=0xb07a38, footwear="sandal", rolled=True, belly=1.28, depth=0.84, wide=1.07, jaw=0.12, limb=1.1, scale=0.93, earring=True),
    "student": dict(face="student", hair="spiky", sleeves="short", extras=["collar", "buttons", "backpack"], pack=0xa8283a, scrolls=True, shoes=0x2f7fc0, sole=0xfff1d6, footwear="sneaker", rolled=True, belly=0.86, shoulder=0.9, wide=0.95, jaw=0.27, limb=0.84),
    "business": dict(face="business", hair="swept", sleeves="rolled", extras=["collar", "tie", "belt", "briefcase"], shoes=0x6b3a22, belly=0.94, shoulder=1.12, wide=0.98, jaw=0.14, limb=1.05, watch=True, scale=1.05),
    "grandma": dict(face="grandma", hair="bun", sleeves="long", female=True, extras=["collar", "buttons", "oranges"], lean=0.1, shoes=0x5a3a30, belly=1.16, depth=0.82, wide=1.04, jaw=0.16, scale=0.88, earring=True),
    "tourist": dict(face="tourist", hair="braid", sleeves="short", legs="shorts", female=True, extras=["backpack", "camera", "belt"], pack=0x2f8f72, mat=True, shoes=0xf4efe2, sole=0xe2574c, footwear="sneaker", belly=0.95, jaw=0.2),
    "chef": dict(face="chef", hair="short", sleeves="rolled", extras=["neckerchief", "apron", "pot"], shoes=0x2a2430, belly=1.5, shoulder=1.1, depth=0.98, wide=1.1, jaw=0.08, limb=1.2),
}

DRIVER = dict(skin=0xC6865A, shirt=0x3C8F70, pants=0x3D3746, hair=0x1C1826, hat="helmet", hatColor=0xF2A81E, glasses=False)
DRIVER_STYLE = dict(face="tuan", hair="fringe", sleeves="rolled", extras=["tee"], shoes=0xE9DFC8, sole=0xB98F5A, footwear="sneaker", rolled=True, shoulder=1.04, belly=0.94, jaw=0.18)

PEDESTRIANS = [
    (dict(skin=0xc68a5e, shirt=0xffffff, pants=0x3a3a46, hair=0x1d1a18, hat="conical", hatColor=0xe9d8a1, glasses=False), dict(hair="bob", sleeves="long", female=True, blush=True, shoes=0x5a4636)),
    (dict(skin=0xd9a77a, shirt=0xffffff, pants=0x2b3a55, hair=0x15120f, hat="cap", hatColor=0x1d5fa8, glasses=False), dict(hair="short", sleeves="short", shoes=0xe8e8e8)),
    (dict(skin=0xc99568, shirt=0xffffff, pants=0x7a3a5a, hair=0x15120f, hat="none", hatColor=0, glasses=False), dict(hair="long", sleeves="short", female=True, blush=True, legs="skirt", shoes=0x8a5a3a)),
    (dict(skin=0xb88058, shirt=0xffffff, pants=0x4a4030, hair=0xd0ccc4, hat="none", hatColor=0, glasses=True), dict(hair="short", sleeves="short", lean=0.08, mustache=True, shoes=0x3a3028)),
]

RIDERS = [
    (dict(skin=0xc68a5e, shirt=0xe98aa8, pants=0x2d3140, hair=0x1d1a18, hat="helmet", hatColor=0xd8433b, glasses=False), dict(hair="bob", sleeves="long", female=True, mask=0x8fc4e8, shoes=0x5a4636)),
    (dict(skin=0xd9a77a, shirt=0x6b7a8f, pants=0x2a2d33, hair=0x15120f, hat="helmet", hatColor=0xf4f4f4, glasses=False), dict(hair="short", sleeves="long", mask=0x2a2c30, visor=True, shoes=0x1a1a1a)),
    (dict(skin=0xb88058, shirt=0xe6a82e, pants=0x3a3a46, hair=0x15120f, hat="helmet", hatColor=0x1d5fa8, glasses=True), dict(hair="short", sleeves="long", shades=True, visor=True, shoes=0x3a3028, smile=1.2)),
]

CYCLIST = (dict(skin=0xb88058, shirt=0xd9d2c0, pants=0x4c6b3c, hair=0x1d1a18, hat="conical", hatColor=0xe9d8a1, glasses=False), dict(hair="short", sleeves="short", shoes=0x3a3028))
FARE = (dict(skin=0xd9a77a, shirt=0x9cc3e6, pants=0x2b3a55, hair=0x15120f, hat="none", hatColor=0, glasses=False), dict(hair="long", sleeves="short", female=True, blush=True, shoes=0xe8e8e8))


def srgb(c):
    """Converts one sRGB channel in 0..1 to linear."""
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def shade(color, f):
    """Scales an 0xRRGGBB color by f."""
    return sum(min(255, int(((color >> s) & 255) * f)) << s for s in (16, 8, 0))


def mix(a, b, t):
    """Blends two 0xRRGGBB colors."""
    return sum(int(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s for s in (16, 8, 0))


MATERIALS = {}


def material(color):
    """Returns a cached flat-color material."""
    if color not in MATERIALS:
        m = bpy.data.materials.new(f"c{color:06x}")
        rgb = tuple(srgb(((color >> s) & 255) / 255) for s in (16, 8, 0))
        bsdf = m.node_tree.nodes["Principled BSDF"]
        bsdf.inputs["Base Color"].default_value = (*rgb, 1)
        bsdf.inputs["Roughness"].default_value = 0.65
        m.diffuse_color = (*rgb, 1)
        MATERIALS[color] = m
    return MATERIALS[color]


def rot(r):
    """Builds a rotation matrix from game-space euler angles or passes a matrix through."""
    if isinstance(r, Matrix):
        return r.to_4x4()
    return Matrix.Rotation(r[1], 4, "Y") @ Matrix.Rotation(r[0], 4, "X") @ Matrix.Rotation(r[2], 4, "Z")


def align(direction):
    """Rotation taking +Y onto the given direction."""
    return UP.rotation_difference(Vector(direction).normalized()).to_matrix().to_4x4()


def lerp(a, b, t):
    return a + (b - a) * t


def smooth(lo, hi, x):
    """Smoothstep from 0 at lo to 1 at hi."""
    t = max(0.0, min(1.0, (x - lo) / (hi - lo)))
    return t * t * (3 - 2 * t)


def rigid(bone):
    """Weight function that ties everything to one bone."""
    return lambda _: {bone: 1.0}


def chain(root, hinge, end, upper, lower, tip):
    """Weight function for a limb that bends softly at the hinge and keeps its tip rigid."""
    axis = (end - root).normalized()
    a, b = (hinge - root).dot(axis), (end - root).dot(axis)

    def fn(co):
        t = (co - root).dot(axis)
        low = smooth(a - 0.055, a + 0.055, t)
        far = smooth(b - 0.03, b + 0.01, t)
        return {upper: 1 - low, lower: low * (1 - far), tip: low * far}

    return fn


class Mesh:
    """Collects colored primitives, in game space (Y up, +Z forward), into one bmesh."""

    def __init__(self, detail=1.0):
        self.detail = detail
        self.bm = bmesh.new()
        self.deform = self.bm.verts.layers.deform.verify()
        self.done = self.bm.faces.layers.int.new("done")
        self.colors = []
        self.weigh = None

    def claim(self, color, smooth=True, flat_axis=None):
        if color not in self.colors:
            self.colors.append(color)
        index = self.colors.index(color)
        fresh = [f for f in self.bm.faces if not f[self.done]]
        for f in fresh:
            f[self.done] = 1
            f.material_index = index
            f.normal_update()
            f.smooth = smooth and not (flat_axis is not None and abs(f.normal.dot(flat_axis)) > 0.98)
        if self.weigh:
            for v in {v for f in fresh for v in f.verts}:
                for bone, w in self.weigh(v.co).items():
                    if w > 0.002:
                        v[self.deform][GROUPS.index(bone)] = w
        return fresh

    def box(self, color, size, pos, r=(0, 0, 0), bevel=0.0):
        m = Matrix.Translation(pos) @ rot(r) @ Matrix.Diagonal((*size, 1))
        verts = bmesh.ops.create_cube(self.bm, size=1, matrix=m)["verts"]
        if bevel:
            edges = list({e for v in verts for e in v.link_edges})
            bmesh.ops.bevel(self.bm, geom=edges, offset=bevel, segments=2 if self.detail > 0.4 else 1, profile=0.5, affect="EDGES", clamp_overlap=True)
        self.claim(color, False)

    def n(self, count, low=3):
        return max(low, round(count * self.detail))

    def ball(self, color, r, pos, s=(1, 1, 1), seg=12, ring=8, rr=(0, 0, 0)):
        seg, ring = self.n(seg, 4), self.n(ring, 3)
        m = Matrix.Translation(pos) @ rot(rr) @ Matrix.Diagonal((r * s[0], r * s[1], r * s[2], 1)) @ POLE_TO_Y
        bmesh.ops.create_uvsphere(self.bm, u_segments=seg, v_segments=ring, radius=1, matrix=m)
        self.claim(color)

    def cyl(self, color, r1, r2, h, pos, rr=(0, 0, 0), seg=12, s=(1, 1)):
        seg = self.n(seg, 5)
        m = Matrix.Translation(pos) @ rot(rr) @ Matrix.Diagonal((s[0], 1, s[1], 1)) @ POLE_TO_Y
        bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r1, radius2=r2, depth=h, matrix=m)
        self.claim(color, True, (rot(rr) @ UP.to_4d()).to_3d().normalized())

    def tube(self, color, pts, r, seg=8, closed=False, xf=None):
        seg = self.n(seg, 3)
        pts = [Vector(p) for p in pts]
        n = len(pts)
        radii = r if isinstance(r, (list, tuple)) else [r] * n
        rings = []
        normal = None
        for i, p in enumerate(pts):
            if closed:
                t = (pts[(i + 1) % n] - pts[i - 1]).normalized()
            else:
                t = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized()
            if normal is None:
                ref = UP if abs(t.dot(UP)) < 0.9 else Vector((1, 0, 0))
                normal = t.cross(ref).normalized()
            else:
                normal = (normal - t * normal.dot(t)).normalized()
            binormal = t.cross(normal)
            rings.append([self.bm.verts.new(p + (normal * math.cos(a) + binormal * math.sin(a)) * radii[i]) for a in (2 * math.pi * k / seg for k in range(seg))])
        new = []
        for i in range(n if closed else n - 1):
            a, b = rings[i], rings[(i + 1) % n]
            for k in range(seg):
                new.append(self.bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k])))
        caps = [] if closed else [self.bm.faces.new(rings[0]), self.bm.faces.new(rings[-1])]
        if xf is not None:
            bmesh.ops.transform(self.bm, matrix=xf, verts=[v for ring in rings for v in ring])
        bmesh.ops.recalc_face_normals(self.bm, faces=new + caps)
        self.claim(color)
        for f in caps:
            f.smooth = False

    def sheet(self, color, fn, nu, nv, thick, smooth=True):
        outer = [[None] * (nv + 1) for _ in range(nu + 1)]
        inner = [[None] * (nv + 1) for _ in range(nu + 1)]
        for i in range(nu + 1):
            for j in range(nv + 1):
                p, nrm = fn(i / nu, j / nv)
                outer[i][j] = self.bm.verts.new(p + nrm * thick / 2)
                inner[i][j] = self.bm.verts.new(p - nrm * thick / 2)
        faces = []
        for i in range(nu):
            for j in range(nv):
                faces.append(self.bm.faces.new((outer[i][j], outer[i + 1][j], outer[i + 1][j + 1], outer[i][j + 1])))
                faces.append(self.bm.faces.new((inner[i][j + 1], inner[i + 1][j + 1], inner[i + 1][j], inner[i][j])))
        for i in range(nu):
            for j in (0, nv):
                faces.append(self.bm.faces.new((outer[i][j], inner[i][j], inner[i + 1][j], outer[i + 1][j])))
        for j in range(nv):
            for i in (0, nu):
                faces.append(self.bm.faces.new((outer[i][j], outer[i][j + 1], inner[i][j + 1], inner[i][j])))
        bmesh.ops.recalc_face_normals(self.bm, faces=faces)
        self.claim(color, smooth)

    def shell(self, color, grow, H, planes, st, seg=26, ring=18, thick=0.014):
        """Head-shaped surface scaled by grow and trimmed by (normal, offset) planes in unit space."""
        seg, ring = self.n(seg, 8), self.n(ring, 6)
        bmesh.ops.create_uvsphere(self.bm, u_segments=seg, v_segments=ring, radius=1, matrix=POLE_TO_Y)
        for normal, offset in planes:
            n = Vector(normal)
            fresh = [f for f in self.bm.faces if not f[self.done]]
            geom = list({v for f in fresh for v in f.verts}) + list({e for f in fresh for e in f.edges}) + fresh
            bmesh.ops.bisect_plane(self.bm, geom=geom, plane_co=n * (offset / n.length_squared), plane_no=n, clear_inner=True)
        fresh = [f for f in self.bm.faces if not f[self.done]]
        for v in {v for f in fresh for v in f.verts}:
            v.co = H + skull(v.co, st) * grow
        if thick:
            bmesh.ops.solidify(self.bm, geom=fresh, thickness=thick)
        self.claim(color)


def obj(mesh, name, pivot=(0, 0, 0)):
    """Turns a Mesh into a Blender object whose origin sits at pivot (game space)."""
    bm = mesh.bm
    bm.faces.layers.int.remove(mesh.done)
    bmesh.ops.translate(bm, vec=-Vector(pivot), verts=bm.verts)
    bmesh.ops.transform(bm, matrix=TO_BLENDER, verts=bm.verts)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for c in mesh.colors:
        me.materials.append(material(c))
    o = bpy.data.objects.new(name, me)
    o.location = (TO_BLENDER @ Vector(pivot).to_4d()).to_3d()
    bpy.context.scene.collection.objects.link(o)
    return o


def tris(objs):
    total = 0
    for o in (o for o in objs if o.type == "MESH"):
        o.data.calc_loop_triangles()
        total += len(o.data.loop_triangles)
    return total


def skeleton(joints):
    """Builds an armature whose bones all rest unrotated in game space."""
    arm = bpy.data.armatures.new("Rig")
    o = bpy.data.objects.new("Rig", arm)
    bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode="EDIT")
    for name, parent in BONES.items():
        bone = arm.edit_bones.new(name)
        bone.head = (TO_BLENDER @ Vector(joints[name]).to_4d()).to_3d()
        bone.tail = bone.head + Vector((0, 0, 0.08))
        bone.align_roll(BONE_AXIS)
        if parent:
            bone.parent = arm.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    return o


def skin(o, rig):
    """Binds an object made from a weighted Mesh to the armature."""
    for name in GROUPS:
        o.vertex_groups.new(name=name)
    o.modifiers.new("Rig", "ARMATURE").object = rig
    o.parent = rig
    return o


REPORT = []


def export(name, objs):
    """Exports objects as public/models/<name>.glb and removes them from the scene."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    path = os.path.join(MODELS, f"{name}.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_apply=True, export_texcoords=True, export_animations=False, export_extras=False)
    REPORT.append((name, tris(objs), os.path.getsize(path)))
    clear(objs)


def clear(objs):
    for o in objs:
        bpy.data.objects.remove(o, do_unlink=True)


def ik(a, b, l1, l2, bend):
    """Places the middle joint of a two-bone limb from a to b, bending toward bend."""
    a, b = Vector(a), Vector(b)
    d = b - a
    dist = min(d.length, l1 + l2 - 1e-4)
    dn = d.normalized()
    x = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist)
    h = math.sqrt(max(l1 * l1 - x * x, 0))
    p = Vector(bend)
    p = (p - dn * p.dot(dn)).normalized()
    return a + dn * x + p * h


HEAD_R = 0.2
FACE_SPAN = 0.4
EYE_LINE = 0.02
CAST = ("aunty", "student", "business", "grandma", "tourist", "chef", "tuan")
MOODS = ("neutral", "happy", "scared", "angry")


def skull(u, st):
    """Maps a unit-sphere direction onto the head shape: a rounded cranium that tapers into a jaw."""
    jaw = max(0.0, -u.y)
    wide = 0.94 * st.get("wide", 1.0) * (1 - st.get("jaw", 0.2) * jaw ** 1.5)
    return Vector((u.x * HEAD_R * wide, u.y * HEAD_R * 1.07, u.z * HEAD_R * (0.96 + 0.05 * jaw)))


def surface(H, st, x, y, lift=0.0):
    """Point on the front of the head at offset x, y from its center H."""
    uy = max(-0.98, min(0.98, y / (HEAD_R * 1.07)))
    ux = x / (HEAD_R * 0.94 * st.get("wide", 1.0) * (1 - st.get("jaw", 0.2) * max(0.0, -uy) ** 1.5))
    uz = math.sqrt(max(0.0, 1 - ux * ux - uy * uy))
    return H + Vector((x, y, HEAD_R * 0.96 * uz + lift))


def face_patches(H, look, st):
    """One textured face per mood, mapped to a cell of public/art/faces.webp and toggled by the game."""
    column = CAST.index(st["face"])
    size = 24
    out = []
    for row, mood in enumerate(MOODS):
        bm = bmesh.new()
        uv = bm.loops.layers.uv.new("UVMap")
        grid = {}
        for i in range(size + 1):
            for j in range(size + 1):
                x, y = lerp(-0.9, 0.9, i / size), lerp(-0.93, 0.72, j / size)
                flat = x * x + y * y
                if flat > 0.95:
                    continue
                u = Vector((x, y, math.sqrt(1 - flat)))
                p = skull(u, st) + u * 0.003
                p.z += 0.024 * math.exp(-((p.x / 0.018) ** 2) - ((p.y + 0.036) / 0.022) ** 2)
                grid[i, j] = bm.verts.new(H + p), p
        for i in range(size):
            for j in range(size):
                corners = [grid.get(k) for k in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))]
                if None in corners:
                    continue
                f = bm.faces.new([v for v, _ in corners])
                f.smooth = True
                for loop, (_, p) in zip(f.loops, corners):
                    s = max(0.01, min(0.99, p.x / FACE_SPAN + 0.5))
                    t = max(0.01, min(0.99, 108 / 256 + (EYE_LINE - p.y) / FACE_SPAN))
                    loop[uv].uv = ((column + s) / len(CAST), 1 - (row + t) / len(MOODS))
        out.append((f"Face_{mood}", bm))
    return out


def plain_face(m, H, look, st):
    """Simple modelled face for riders and pedestrians."""
    for sx in (-1, 1):
        m.ball(WHITE, 0.034, surface(H, st, sx * 0.066, 0.012, -0.018), (1, 1.2, 0.6), seg=8, ring=6)
        m.ball(INK, 0.022, surface(H, st, sx * 0.064, 0.01, -0.002), (0.9, 1.2, 0.6), seg=8, ring=5)
        m.box(shade(look["hair"], 0.8), (0.07, 0.016, 0.02), surface(H, st, sx * 0.068, 0.072, 0.0), (0, 0, -sx * 0.1))
    if st.get("mask"):
        m.shell(st["mask"], 1.04, H, [((0, 0, 1), 0.1), ((0, -1, 0), 0.04), ((0, 1, 0), -0.88)], st)
        return
    m.ball(shade(look["skin"], 0.9), 0.026, surface(H, st, 0, -0.03, 0.0), (0.8, 1, 1), seg=8, ring=5)
    m.tube(MOUTH, [surface(H, st, 0.05 * t, -0.1 + 0.018 * t * t, 0.002) for t in (-1, -0.5, 0, 0.5, 1)], 0.009, seg=5)
    if look["glasses"]:
        for sx in (-1, 1):
            c = surface(H, st, sx * 0.068, 0.01, 0.02)
            m.tube(0x222222, [c + Vector((math.cos(a) * 0.05, math.sin(a) * 0.042, 0)) for a in (2 * math.pi * k / 12 for k in range(12))], 0.008, seg=5, closed=True)
            if st.get("shades"):
                m.ball(0x15181c, 0.047, c, (1, 0.85, 0.2), seg=10, ring=6)


def lock(m, color, H, pts, r):
    """Tapered strand of hair through head-relative points."""
    path = smooth_path(pts) if m.detail >= 0.6 else [Vector(p) for p in pts]
    m.tube(color, [H + p for p in path], [r * math.sin(math.pi * (0.24 + 0.74 * k / (len(path) - 1))) for k in range(len(path))], seg=7)


def smooth_path(pts):
    """Catmull-Rom subdivision with three steps per span."""
    p = [Vector(q) for q in pts]
    p = [p[0] * 2 - p[1]] + p + [p[-1] * 2 - p[-2]]
    out = []
    for i in range(1, len(p) - 2):
        for k in range(3):
            t = k / 3
            out.append(0.5 * (2 * p[i] + (p[i + 1] - p[i - 1]) * t + (2 * p[i - 1] - 5 * p[i] + 4 * p[i + 1] - p[i + 2]) * t * t + (3 * p[i] - p[i - 1] - 3 * p[i + 1] + p[i + 2]) * t ** 3))
    return out + [p[-2]]


def hairline(back, front):
    """Cutting plane that runs from the nape height to the forehead height (unit sphere)."""
    return [((0, 1, -(front - back) / 2), (front + back) / 2)]


def hair(m, H, look, st):
    c = look["hair"]
    dark = shade(c, 0.72)
    style = st.get("hair", "short")
    if style == "short":
        m.shell(c, 1.07, H, hairline(-0.5, 0.5), st)
        for sx in (-1, 1):
            m.box(c, (0.02, 0.075, 0.05), H + Vector((sx * 0.178, 0.0, 0.035)), bevel=0.008)
    if style == "swept":
        m.shell(c, 1.08, H, hairline(-0.55, 0.5), st)
        for k in range(6):
            x = -0.125 + k * 0.045
            lock(m, c if k % 2 else dark, H, [(x - 0.035, 0.105 + 0.012 * (k > 2), 0.16), (x + 0.02, 0.17, 0.14), (x + 0.045, 0.2, 0.02), (x * 0.8 + 0.03, 0.165, -0.12)], 0.044)
        for sx in (-1, 1):
            m.box(c, (0.02, 0.09, 0.055), H + Vector((sx * 0.182, 0.005, 0.03)), bevel=0.008)
    if style == "spiky":
        m.shell(c, 1.07, H, hairline(-0.5, 0.46), st)
        for k in range(26):
            a = k * 2.399
            tilt = 0.18 + 1.15 * math.sqrt(k / 26)
            d = Vector((math.sin(a) * math.sin(tilt), math.cos(tilt), math.cos(a) * math.sin(tilt) - 0.06))
            if d.z > 0.72 and d.y < 0.55:
                continue
            sweep = Vector((0.05 * math.sin(k * 1.7), 0.06, 0.03 * math.cos(k * 2.3)))
            base = Vector((d.x * 0.17, d.y * 0.18, d.z * 0.17))
            lock(m, c if k % 3 else dark, H, [base, base + d * 0.07 + sweep * 0.3, base + d * (0.125 + 0.03 * (k % 3)) + sweep], 0.052)
    if style == "bob":
        m.shell(c, 1.08, H, hairline(-0.95, 0.52), st)
        m.ball(c, 0.19, H + Vector((0, -0.05, -0.055)), (1.02, 0.95, 0.75), seg=14, ring=10)
        for sx in (-1, 1):
            lock(m, c, H, [(sx * 0.06, 0.15, 0.15), (sx * 0.155, 0.08, 0.12), (sx * 0.185, -0.04, 0.06), (sx * 0.15, -0.15, 0.05)], 0.05)
            lock(m, dark, H, [(sx * 0.02, 0.165, 0.15), (sx * 0.12, 0.125, 0.145), (sx * 0.175, 0.03, 0.09)], 0.04)
    if style == "long":
        m.shell(c, 1.08, H, hairline(-1.0, 0.52), st)
        m.ball(c, 0.19, H + Vector((0, -0.17, -0.09)), (0.95, 1.4, 0.5), seg=12, ring=8)
    if style == "bun":
        m.shell(c, 1.09, H, hairline(-0.6, 0.55), st)
        for k in range(7):
            x = -0.15 + k * 0.05
            lock(m, c if k % 2 else shade(c, 0.86), H, [(x, 0.1 - abs(x) * 0.5, 0.16 - abs(x) * 0.45), (x * 1.05, 0.2 - abs(x) * 0.5, 0.1), (x * 0.6, 0.225, -0.04)], 0.045)
        m.ball(c, 0.105, H + Vector((0, 0.235, -0.1)), (1.05, 0.92, 1), seg=14, ring=10)
        m.tube(shade(c, 0.82), [H + Vector((math.cos(a) * 0.085, 0.2, -0.09 + math.sin(a) * 0.085)) for a in (2 * math.pi * k / 14 for k in range(14))], 0.02, seg=6, closed=True)
        m.tube(0x8a3b2a, [H + Vector((-0.15, 0.17, -0.12)), H + Vector((0.16, 0.32, -0.08))], 0.009, seg=6)
        m.ball(0xc8202f, 0.02, H + Vector((0.165, 0.325, -0.08)), seg=8, ring=6)
    if style == "braid":
        m.shell(c, 1.07, H, hairline(-0.8, 0.5), st)
        for sx in (-1, 1):
            lock(m, c, H, [(sx * 0.08, 0.12, 0.155), (sx * 0.165, 0.05, 0.1), (sx * 0.18, -0.06, 0.06), (sx * 0.165, -0.14, 0.075)], 0.034)
        path = smooth_path([(0.0, -0.02, -0.19), (0.05, -0.14, -0.27), (0.1, -0.3, -0.3), (0.12, -0.47, -0.27), (0.12, -0.6, -0.24)])
        for k, p in enumerate(path):
            sx = 0.02 if k % 2 else -0.02
            m.ball(c if k % 2 else dark, 0.05 - 0.0018 * k, H + p + Vector((sx, 0, 0)), (0.95, 0.9, 0.85), seg=8, ring=6)
        m.cyl(0xc8202f, 0.026, 0.026, 0.03, H + path[-1] + Vector((0, -0.035, 0)), seg=8)
        lock(m, c, H, [path[-1] + Vector((0, -0.03, 0)), path[-1] + Vector((0.01, -0.08, 0.01)), path[-1] + Vector((0.0, -0.13, 0.02))], 0.03)
    if style == "fringe":
        m.shell(c, 1.06, H, hairline(-0.85, 0.4), st)
        for k in range(8):
            x = -0.13 + k * 0.037
            drop = 0.062 + 0.018 * ((k * 5) % 3)
            lock(m, c if k % 2 else dark, H, [(x * 0.8, 0.16, 0.135), (x * 1.05 + 0.012, 0.13, 0.185 - abs(x) * 0.35), (x * 1.3 + 0.03, 0.13 - drop, 0.186 - abs(x) * 0.5)], 0.034)
        for k in range(7):
            x = -0.12 + k * 0.04
            lock(m, c, H, [(x, -0.08, -0.15), (x * 1.15, -0.16, -0.185), (x * 1.3, -0.215, -0.2 - 0.02 * (k % 2))], 0.034)


def hat(m, H, look, st):
    c = look["hatColor"]
    kind = look["hat"]
    at = lambda x, y, z: H + Vector((x, y, z))
    circle = lambda r, y, n=24, z=0.0: [at(math.cos(a) * r, y, math.sin(a) * r + z) for a in (2 * math.pi * k / n for k in range(n))]
    if kind == "toque":
        m.cyl(c, 0.182, 0.195, 0.13, at(0, 0.175, -0.012), seg=22)
        m.tube(shade(c, 0.88), circle(0.186, 0.12, z=-0.012), 0.012, seg=5, closed=True)
        for k in range(6):
            a = 2 * math.pi * k / 6 + 0.3
            m.ball(c, 0.115, at(math.cos(a) * 0.115, 0.285 + 0.012 * (k % 2), math.sin(a) * 0.115 - 0.012), (1, 0.85, 1), seg=12, ring=9)
        m.ball(c, 0.15, at(0, 0.32, -0.012), (1, 0.7, 1), seg=14, ring=9)
    elif kind == "conical":
        m.cyl(c, 0.43, 0.012, 0.27, at(0, 0.245, -0.01), seg=30)
        for k in range(1, 6):
            f = k / 6
            if m.detail < 0.6 and k % 2:
                continue
            m.tube(shade(c, 0.82), circle(lerp(0.012, 0.43, f) + 0.002, 0.38 - 0.27 * f, z=-0.01), 0.005, seg=4, closed=True)
        m.tube(shade(c, 0.7), circle(0.43, 0.112, 30, -0.01), 0.011, seg=5, closed=True)
        m.tube(0xc8202f, [at(-0.18, 0.1, 0.02), at(-0.165, -0.08, 0.07), at(-0.07, -0.225, 0.085), at(0.07, -0.225, 0.085), at(0.165, -0.08, 0.07), at(0.18, 0.1, 0.02)], 0.009, seg=5)
    elif kind == "cap":
        m.shell(c, 1.15, H + Vector((0, 0.012, -0.006)), [((0, 1, 0), 0.32)], st, thick=0.014)
        m.sheet(shade(c, 0.86), lambda u, v: (at(math.sin(lerp(-1.15, 1.15, u)) * lerp(0.17, 0.21, v), 0.085 - 0.03 * v - 0.05 * (abs(u - 0.5) * 2) ** 2 * v, math.cos(lerp(-1.15, 1.15, u)) * lerp(0.17, 0.335, v)), UP), 12, 3, 0.016)
        m.ball(shade(c, 0.8), 0.018, at(0, 0.245, -0.006), seg=8, ring=5)
    elif kind == "helmet":
        m.shell(c, 1.2, H + Vector((0, 0.018, -0.012)), hairline(-0.92, 0.5), st, thick=0.02)
        m.sheet(st.get("stripe", 0xfff1d6), arc_x(H + Vector((0, 0.018, -0.012)), HEAD_R * 1.25, -1.75, 0.95, 0.032), 16, 2, 0.02)
        for sx in (-1, 1):
            m.cyl(shade(c, 0.75), 0.03, 0.03, 0.02, at(sx * 0.225, -0.005, 0.015), (0, 0, math.pi / 2), seg=10)
        if st.get("visor"):
            m.sheet(shade(c, 0.8), lambda u, v: (at(math.sin(lerp(-1.0, 1.0, u)) * lerp(0.2, 0.23, v), 0.115 - 0.02 * v, math.cos(lerp(-1.0, 1.0, u)) * lerp(0.19, 0.31, v)), UP), 10, 2, 0.016)
        m.tube(0x2a2430, [at(-0.19, -0.02, 0.02), at(-0.15, -0.13, 0.055), at(-0.055, -0.225, 0.07), at(0.055, -0.225, 0.07), at(0.15, -0.13, 0.055), at(0.19, -0.02, 0.02)], 0.009, seg=5)


def head(m, H, look, st):
    """Adds the head with hair and headwear; painted faces are separate nodes."""
    skin = look["skin"]
    m.shell(skin, 1.0, H, [], st, seg=26, ring=20, thick=0)
    for sx in (-1, 1):
        m.ball(skin, 0.045, H + Vector((sx * 0.187 * st.get("wide", 1.0), -0.018, -0.008)), (0.5, 1.05, 0.8), seg=9, ring=7)
        m.ball(shade(skin, 0.78), 0.024, H + Vector((sx * 0.205 * st.get("wide", 1.0), -0.018, 0.002)), (0.4, 1.05, 0.8), seg=7, ring=5)
        if st.get("earring"):
            m.ball(0xffc23a, 0.013, H + Vector((sx * 0.2, -0.068, 0.0)), seg=6, ring=5)
    if not st.get("face"):
        plain_face(m, H, look, st)
    hair(m, H, look, st)
    hat(m, H, look, st)


TORSO = ((-0.09, 0.176), (0.0, 0.175), (0.1, 0.176), (0.22, 0.182), (0.33, 0.195), (0.4, 0.18), (0.44, 0.14), (0.47, 0.09), (0.485, 0.055))


class Build:
    """Torso shape for one person: radius by height, widened by belly and shoulder factors."""

    def __init__(self, st):
        self.belly = st.get("belly", 1.0)
        self.shoulder = st.get("shoulder", 0.94 if st.get("female") else 1.0)
        self.depth = st.get("depth", 0.72)

    def radius(self, y):
        for (y0, r0), (y1, r1) in zip(TORSO, TORSO[1:]):
            if y <= y1:
                r = lerp(r0, r1, max(0.0, (y - y0) / (y1 - y0)))
                break
        else:
            r = TORSO[-1][1]
        bulge = math.exp(-(((y - 0.1) / 0.17) ** 2))
        return r * lerp(1.0, self.shoulder, min(1, max(0, y / 0.33))) * lerp(1.0, self.belly, bulge)

    def front(self, y, x=0.0):
        r = self.radius(y)
        return r * self.depth * math.sqrt(max(0.0, 1 - (x / r) ** 2))


def cuff(m, color, a, b, t, r):
    """Rolled band around a limb at fraction t from a to b."""
    if m.detail < 0.6:
        return
    d = (b - a).normalized()
    m.cyl(color, r, r, 0.035, lerp(a, b, t), align(d), seg=12)


def shoe(m, foot, st):
    color = st.get("shoes", 0x2a2a2a)
    kind = st.get("footwear", "shoe")
    if kind == "sandal":
        m.ball(st["skin"], 0.058, foot + Vector((0, -0.022, 0.055)), (0.85, 0.6, 1.7), seg=10, ring=7)
        m.box(color, (0.11, 0.022, 0.22), foot + Vector((0, -0.062, 0.05)), bevel=0.01)
        m.box(color, (0.118, 0.05, 0.035), foot + Vector((0, -0.022, 0.09)), bevel=0.012)
        return
    m.ball(color, 0.066, foot + Vector((0, -0.018, 0.05)), (0.88, 0.72, 1.72), seg=12, ring=8)
    m.box(st.get("sole", shade(color, 0.6)), (0.115, 0.028, 0.235), foot + Vector((0, -0.062, 0.05)), bevel=0.012)
    if kind == "sneaker":
        m.box(WHITE, (0.05, 0.03, 0.07), foot + Vector((0, 0.026, 0.075)), (0.35, 0, 0), bevel=0.01)


def hand(m, skin, wrist, direction, side):
    m.ball(skin, 0.056, wrist + direction * 0.045, (0.72, 1.15, 0.98), seg=10, ring=7, rr=align(direction))
    if m.detail < 0.6:
        return
    m.ball(skin, 0.024, wrist + direction * 0.035 + Vector((-side * 0.03, 0.01, 0.035)), (0.85, 1.3, 0.85), seg=7, ring=5, rr=align(direction))


def figure(m, look, st, prop):
    """Adds a standing person to mesh m with skin weights, and anything they carry to prop. Returns the joint positions and the head center."""
    P = Vector((0, 0.95, 0))
    lean = st.get("lean", 0.0)
    R = rot((lean, 0, 0))
    back = R.transposed()
    build = Build(st)

    def at(x, y, z=0.0):
        return P + (R @ Vector((x, y, z)).to_4d()).to_3d()

    def up(co):
        return (back @ (co - P).to_4d()).to_3d().y

    def trunk(co):
        y = up(co)
        low, high = smooth(0.0, 0.17, y), smooth(0.2, 0.36, y)
        return {"Hips": 1 - low, "Spine": low * (1 - high), "Chest": low * high}

    def drape(co):
        y = up(co)
        if y > -0.02:
            return trunk(co)
        return sway(co, 0.85 * smooth(-0.02, -0.34, y))

    def tail(co):
        y = up(co)
        return trunk(co) if y > 0.0 else sway(co, 0.45 * smooth(0.0, -0.09, y))

    def sway(co, swing):
        side = smooth(-0.11, 0.11, co.x)
        return {"Hips": 1 - swing, "ThighL": swing * side, "ThighR": swing * (1 - side)}

    shirt, pants, skin = look["shirt"], look["pants"], look["skin"]
    st = dict(st, skin=skin)
    th = 0.46
    sw = build.radius(0.33) + 0.012
    joints = {"Hips": P, "Spine": at(0, 0.09), "Chest": at(0, 0.27), "Head": at(0, th + 0.03)}
    xf = Matrix.Translation(P) @ R @ Matrix.Diagonal((1, 1, build.depth, 1))
    rings = m.n(16, 8)
    hem = -0.01 if "belt" in st.get("extras", []) else -0.09
    heights = [lerp(hem, 0.485, k / rings) for k in range(rings + 1)]
    m.weigh = tail
    m.tube(shirt, [(0, y, 0) for y in heights], [build.radius(y) + 0.026 * smooth(0.08, -0.05, y) for y in heights], seg=22, xf=xf)
    m.weigh = rigid("Hips")
    m.cyl(pants, build.radius(-0.05) * 0.9, build.radius(0.02) * 0.9, 0.17, at(0, -0.085), (lean, 0, 0), seg=20, s=(1, build.depth + 0.04))
    m.weigh = lambda co: {"Chest": 1 - smooth(th, th + 0.1, up(co)), "Head": smooth(th, th + 0.1, up(co))}
    m.cyl(skin, 0.062, 0.056, 0.13, at(0, th + 0.045), (lean * 0.5, 0, 0), seg=12)
    H = at(0, th) + Vector((0, 0.242, 0.02))
    joints["Tail"] = H + Vector((0.0, -0.03, -0.17))
    m.weigh = lambda co: {"Head": 1 - smooth(-0.02, -0.16, co.y - H.y) * smooth(-0.13, -0.2, co.z - H.z), "Tail": smooth(-0.02, -0.16, co.y - H.y) * smooth(-0.13, -0.2, co.z - H.z)}
    head(m, H, look, st)

    legs = st.get("legs", "pants")
    thick = st.get("limb", 1.0)
    for side, tag in ((-1, "R"), (1, "L")):
        hip = at(side * 0.095, -0.05)
        foot = Vector((side * 0.1, 0.085, 0.0))
        knee = ik(hip, foot, 0.45, 0.44, (0, 0, 1))
        joints["Thigh" + tag], joints["Shin" + tag], joints["Foot" + tag] = hip, knee, foot
        thigh = skin if legs == "skirt" else pants
        shin = skin if legs in ("shorts", "skirt") else pants
        limb = chain(hip, knee, foot, "Thigh" + tag, "Shin" + tag, "Foot" + tag)
        between = lambda a, b, n=5: [lerp(a, b, k / n) for k in range(n + 1)]
        taper = lambda r0, r1, n=5: [lerp(r0, r1, k / n) * thick for k in range(n + 1)]
        m.weigh = rigid("Thigh" + tag)
        m.ball(thigh, 0.093 * thick, hip, seg=12, ring=8)
        m.weigh = limb
        if legs == "shorts":
            m.tube(skin, between(hip, knee), taper(0.08, 0.062), seg=12)
            m.tube(pants, between(hip, lerp(hip, knee, 0.75)), taper(0.1, 0.092), seg=14)
            cuff(m, shade(pants, 0.8), hip, knee, 0.74, 0.096 * thick)
        else:
            m.tube(thigh, between(hip, knee), taper(0.094, 0.074), seg=14)
        m.ball(shin, 0.073 * thick, knee, seg=10, ring=7)
        if st.get("rolled"):
            m.tube(skin, between(knee, foot), [lerp(0.056, 0.044, k / 5) for k in range(6)], seg=12)
            m.tube(pants, between(knee, lerp(knee, foot, 0.72)), taper(0.073, 0.07), seg=14)
            cuff(m, shade(pants, 1.35), knee, foot, 0.72, 0.076 * thick)
        else:
            m.tube(shin, between(knee, foot), taper(0.071, 0.05 if shin == skin else 0.066), seg=14)
        if legs == "shorts":
            m.tube(WHITE, [lerp(knee, foot, 0.74), foot], [0.056, 0.054], seg=12)
        m.weigh = rigid("Foot" + tag)
        shoe(m, foot, st)
    if legs == "skirt":
        m.weigh = drape
        m.cyl(pants, 0.26, 0.17, 0.5, at(0, -0.24), (lean, 0, 0), seg=20, s=(1, 0.8))

    for side, tag in ((-1, "R"), (1, "L")):
        shoulder = at(side * (sw - 0.03), th - 0.085)
        wrist = Vector((side * 0.27, 0.84, 0.03))
        elbow = ik(shoulder, wrist, 0.29, 0.27, (0, 0, -1))
        joints["UpperArm" + tag], joints["Forearm" + tag], joints["Hand" + tag] = shoulder, elbow, wrist
        m.weigh = rigid("UpperArm" + tag)
        m.ball(shirt, 0.074 * thick, shoulder, seg=12, ring=9)
        m.weigh = chain(shoulder, elbow, wrist, "UpperArm" + tag, "Forearm" + tag, "Hand" + tag)
        between = lambda a, b, n=5: [lerp(a, b, k / n) for k in range(n + 1)]
        taper = lambda r0, r1, n=5: [lerp(r0, r1, k / n) for k in range(n + 1)]
        sleeve = st.get("sleeves", "short")
        if sleeve == "long":
            m.tube(shirt, between(shoulder, elbow), taper(0.07 * thick, 0.058 * thick), seg=14)
            m.ball(shirt, 0.058 * thick, elbow, seg=10, ring=7)
            m.tube(skin, [lerp(elbow, wrist, 0.6), wrist], [0.044, 0.038], seg=10)
            m.tube(shirt, between(elbow, lerp(elbow, wrist, 0.82)), taper(0.058 * thick, 0.054 * thick), seg=14)
            cuff(m, shade(shirt, 0.85), elbow, wrist, 0.82, 0.058 * thick)
        else:
            end = 0.72 if sleeve == "short" else 1.0
            m.tube(skin, between(shoulder, elbow), taper(0.05 * thick, 0.047 * thick), seg=12)
            m.tube(shirt, between(shoulder, lerp(shoulder, elbow, end)), taper(0.074 * thick, 0.07 * thick), seg=14)
            if sleeve == "rolled":
                m.ball(shirt, 0.07 * thick, elbow, seg=10, ring=7)
                m.tube(shirt, between(elbow, lerp(elbow, wrist, 0.22), 2), taper(0.07 * thick, 0.066 * thick, 2), seg=14)
                cuff(m, shade(shirt, 0.86), elbow, wrist, 0.24, 0.072 * thick)
            else:
                cuff(m, shade(shirt, 0.86), shoulder, elbow, 0.7, 0.075 * thick)
                m.ball(skin, 0.048 * thick, elbow, seg=10, ring=7)
            m.tube(skin, between(elbow, wrist), taper(0.048 * thick, 0.04), seg=12)
        if st.get("watch") and side > 0:
            cuff(m, 0x2a4a3a, elbow, wrist, 0.9, 0.046)
            m.cyl(0xfff1d6, 0.026, 0.026, 0.016, lerp(elbow, wrist, 0.9) + Vector((side * 0.02, 0.036, 0)), seg=10)
        m.weigh = rigid("Hand" + tag)
        hand(m, skin, wrist, (wrist - elbow).normalized(), side)
    m.weigh = drape
    accessories(m, prop, look, st, at, th, build, lean, joints["HandL"])
    return joints, H


def accessories(m, prop, look, st, at, th, build, lean, left_hand):
    """Clothing details on the body mesh; carried things on the prop mesh, which rides on the left hand."""
    extras = st.get("extras", [])
    shirt = look["shirt"]
    ring = lambda y, r, z=0.0, n=16: [at(math.cos(a) * r, y, math.sin(a) * r * build.depth + z) for a in (2 * math.pi * k / n for k in range(n))]
    chest = lambda x, y, lift=0.006: at(x, y, build.front(y, x) + lift)
    if "collar" in extras:
        m.tube(shade(shirt, 0.9), ring(th + 0.005, 0.085), 0.02, seg=6, closed=True)
        for sx in (-1, 1):
            m.box(shade(shirt, 1.06), (0.075, 0.062, 0.016), at(sx * 0.05, th - 0.028, build.front(th - 0.03) + 0.03), (lean - 0.5, 0, -sx * 0.6), bevel=0.005)
    if "buttons" in extras:
        for k in range(4):
            m.ball(shade(shirt, 0.62), 0.011, chest(0, 0.06 + k * 0.095), seg=7, ring=5)
    if "flowers" in extras:
        for k in range(34):
            a = 2 * math.pi * ((k * 0.5698) % 1)
            y = -0.05 + 0.44 * ((k * 0.7549) % 1)
            r = build.radius(y)
            n = Vector((math.sin(a), 0, math.cos(a) / build.depth)).normalized()
            p = at(math.sin(a) * r, y, math.cos(a) * r * build.depth)
            n = (rot((lean, 0, 0)) @ n.to_4d()).to_3d()
            m.cyl([0xffd35a, 0xfff1d6, 0x2f8f6a][k % 3], 0.026, 0.022, 0.01, p, align(n), seg=5)
            if k % 3 != 2:
                m.cyl(0xc8202f, 0.009, 0.007, 0.016, p, align(n), seg=6)
    if "tee" in extras:
        ys = [lerp(-0.07, 0.43, k / 8) for k in range(9)]
        m.sheet(0xf7f1e4, lambda u, v: (at(lerp(-1, 1, u) * lerp(0.045, 0.085, v), lerp(ys[0], ys[-1], v), build.front(lerp(ys[0], ys[-1], v), lerp(-1, 1, u) * 0.07) + 0.004), (rot((lean, 0, 0)) @ Vector((0, 0, 1, 0))).to_3d()), 6, 8, 0.01)
        for sx in (-1, 1):
            m.tube(shade(shirt, 0.82), [at(sx * lerp(0.047, 0.09, k / 8), y, build.front(y, 0.08) + 0.008) for k, y in enumerate(ys)], 0.012, seg=6)
            m.box(shirt, (0.07, 0.11, 0.016), at(sx * 0.105, th - 0.065, build.front(th - 0.07, 0.1) + 0.02), (lean - 0.4, sx * 0.4, sx * 0.4), bevel=0.006)
    if "tie" in extras:
        m.box(0xc8202f, (0.045, 0.045, 0.026), at(0, th - 0.045, build.front(th - 0.05) + 0.03), (lean - 0.4, 0, 0), bevel=0.01)
        m.sheet(0xc8202f, lambda u, v: (at(lerp(-1, 1, u) * lerp(0.016, 0.036, v), lerp(th - 0.07, 0.08, v), build.front(lerp(th - 0.07, 0.08, v)) + 0.012), (rot((lean, 0, 0)) @ Vector((0, 0, 1, 0))).to_3d()), 2, 6, 0.012)
    if "belt" in extras:
        m.tube(0x3a2420, ring(-0.02, build.radius(-0.02) + 0.004, n=20), 0.017, seg=6, closed=True)
        m.box(0xffc23a, (0.05, 0.038, 0.014), at(0, -0.02, build.front(-0.02) + 0.02), (lean, 0, 0), bevel=0.005)
    draped = m.weigh
    m.weigh = rigid("Chest")
    if "backpack" in extras:
        pack = st.get("pack", 0x2f6fb0)
        back = -build.front(0.25)
        m.box(pack, (0.33, 0.42, 0.18), at(0, 0.26, back - 0.075), (lean, 0, 0), bevel=0.055)
        m.box(shade(pack, 0.8), (0.25, 0.17, 0.07), at(0, 0.15, back - 0.18), (lean, 0, 0), bevel=0.025)
        m.box(shade(pack, 1.2), (0.31, 0.1, 0.17), at(0, 0.44, back - 0.085), (lean - 0.15, 0, 0), bevel=0.035)
        m.tube(0xffe3ad, [at(-0.1, 0.225, back - 0.216), at(0.1, 0.225, back - 0.216)], 0.006, seg=5)
        for sx in (-1, 1):
            m.box(0xffc23a, (0.028, 0.05, 0.02), at(sx * 0.07, 0.36, back - 0.168), (lean, 0, 0), bevel=0.005)
            m.tube(shade(pack, 0.72), [at(sx * 0.1, 0.4, back), at(sx * 0.112, th + 0.0, -0.05), at(sx * 0.118, th - 0.02, 0.05), at(sx * 0.12, th - 0.12, build.front(th - 0.12, 0.12) + 0.01), at(sx * 0.13, 0.16, build.front(0.16, 0.13) + 0.01), at(sx * 0.16, 0.1, 0.0)], 0.02, seg=6)
        if st.get("scrolls"):
            for x, z, a in ((-0.09, 0.0, 0.2), (0.0, -0.03, -0.05), (0.09, 0.01, -0.28)):
                m.cyl(0xfff6e0, 0.036, 0.036, 0.3, at(x, 0.58, back - 0.08 + z), (lean - 0.1, 0, a), seg=12)
                m.cyl(0xc9a878, 0.022, 0.022, 0.304, at(x, 0.58, back - 0.08 + z), (lean - 0.1, 0, a), seg=10)
        if st.get("mat"):
            m.cyl(0xf0a11e, 0.062, 0.062, 0.4, at(0, 0.0, back - 0.1), (0, 0, math.pi / 2), seg=14)
    if "camera" in extras:
        z = build.front(0.18) + 0.045
        m.box(0x2a2430, (0.13, 0.09, 0.055), at(0.0, 0.18, z), (lean, 0, 0), bevel=0.012)
        m.cyl(0x4a4452, 0.034, 0.03, 0.05, at(0.0, 0.175, z + 0.045), (lean + math.pi / 2, 0, 0), seg=12)
        m.cyl(0x8fd0e8, 0.022, 0.022, 0.052, at(0.0, 0.175, z + 0.047), (lean + math.pi / 2, 0, 0), seg=10)
        m.tube(0x2a2430, [at(-0.1, th - 0.02, 0.06), chest(-0.07, 0.3), at(-0.05, 0.2, z), at(0.05, 0.2, z), chest(0.07, 0.3), at(0.1, th - 0.02, 0.06)], 0.009, seg=5)
    m.weigh = draped
    if "basket" in extras:
        h = left_hand + Vector((0.03, -0.2, 0.04))
        prop.cyl(0xd9a55a, 0.11, 0.16, 0.12, h, seg=18)
        prop.tube(0xb07a38, [h + Vector((math.cos(a) * 0.162, 0.06, math.sin(a) * 0.162)) for a in (2 * math.pi * k / 18 for k in range(18))], 0.013, seg=5, closed=True)
        prop.tube(0xb07a38, [h + Vector((-0.15, 0.06, 0)), h + Vector((-0.1, 0.19, 0)), h + Vector((0.0, 0.235, 0)), h + Vector((0.1, 0.19, 0)), h + Vector((0.15, 0.06, 0))], 0.011, seg=6)
        for k in range(7):
            prop.cyl(0xe8a030, 0.024, 0.024, 0.13, h + Vector((-0.08 + (k % 4) * 0.05, 0.075 + 0.03 * (k // 4), -0.04 + 0.06 * (k % 2))), (math.pi / 2, 0.5 * (k % 3) - 0.5, 0), seg=8)
    if "oranges" in extras:
        h = left_hand + Vector((0.02, -0.22, 0.03))
        prop.tube(0xe07ab0, [left_hand + Vector((0, -0.04, 0.02)), h + Vector((-0.05, 0.1, 0)), h + Vector((-0.09, 0.02, 0))], 0.007, seg=5)
        prop.tube(0xe07ab0, [left_hand + Vector((0, -0.04, 0.02)), h + Vector((0.05, 0.1, 0)), h + Vector((0.09, 0.02, 0))], 0.007, seg=5)
        for x, y, z in ((-0.055, 0, 0.03), (0.055, 0, 0.03), (0, 0.01, -0.05), (-0.03, -0.075, 0), (0.035, -0.07, -0.01), (0.0, 0.065, 0.02)):
            prop.ball(0xf08a24, 0.053, h + Vector((x, y, z)), seg=10, ring=8)
    if "neckerchief" in extras:
        m.tube(0xc8202f, ring(th + 0.012, 0.09), 0.03, seg=8, closed=True)
        m.ball(0xc8202f, 0.032, at(0, th - 0.02, build.front(th - 0.04) + 0.035), seg=8, ring=6)
        for sx in (-1, 1):
            m.box(0xc8202f, (0.045, 0.1, 0.016), at(sx * 0.03, th - 0.08, build.front(th - 0.09) + 0.02), (lean - 0.2, 0, sx * 0.35), bevel=0.005)
    if "apron" in extras:
        low = -0.42
        m.sheet(0x1f7f56, lambda u, v: (lambda a, y: (at(math.sin(a) * (build.radius(max(y, -0.09)) + 0.014 + 0.05 * max(0, -y)), y, math.cos(a) * (build.radius(max(y, -0.09)) * build.depth + 0.018 + 0.05 * max(0, -y))), (rot((lean, 0, 0)) @ Vector((math.sin(a), 0, math.cos(a), 0))).to_3d()))(lerp(-1.35, 1.35, u), lerp(0.14, low, v)), 14, 6, 0.012)
        m.tube(0x155c3e, ring(0.13, build.radius(0.13) + 0.012, n=20), 0.016, seg=6, closed=True)
        for k in range(3):
            for sx in (-1, 1):
                m.ball(0xb8a888, 0.012, chest(sx * 0.055, 0.2 + k * 0.075), seg=7, ring=5)
    if "briefcase" in extras:
        h = left_hand + Vector((0, -0.075, 0))
        prop.tube(0x3a2420, [h + Vector((0, -0.03, -0.06)), h + Vector((0, 0.025, -0.04)), h + Vector((0, 0.025, 0.04)), h + Vector((0, -0.03, 0.06))], 0.013, seg=6)
        prop.box(0x7a4326, (0.1, 0.27, 0.4), h + Vector((0, -0.165, 0)), bevel=0.025)
        prop.box(0x93552f, (0.108, 0.12, 0.404), h + Vector((0, -0.1, 0)), bevel=0.02)
        prop.box(0xffc23a, (0.116, 0.045, 0.05), h + Vector((0, -0.165, 0)), bevel=0.008)
    if "pot" in extras:
        h = left_hand + Vector((-0.02, -0.02, 0.17))
        prop.cyl(0xb9c3cb, 0.165, 0.17, 0.24, h + Vector((0, -0.08, 0)), seg=22)
        prop.tube(0xe4eaee, [h + Vector((math.cos(a) * 0.172, 0.04, math.sin(a) * 0.172)) for a in (2 * math.pi * k / 22 for k in range(22))], 0.012, seg=5, closed=True)
        prop.cyl(0xc9772c, 0.16, 0.16, 0.02, h + Vector((0, 0.035, 0)), seg=20)
        for k in range(6):
            prop.ball([0x5fa03a, 0xfff1d6, 0xc8202f][k % 3], 0.026, h + Vector((math.cos(k * 1.9) * 0.09, 0.048, math.sin(k * 1.9) * 0.09)), (1, 0.5, 1), seg=7, ring=5)


def spoked_wheel(m, center, r, width=0.1, spokes=12, hub=0.06):
    c = Vector(center)
    circle = lambda rad, x: [c + Vector((x, math.cos(a) * rad, math.sin(a) * rad)) for a in (2 * math.pi * k / 22 for k in range(22))]
    m.tube(TIRE, circle(r - 0.045, 0), 0.045, seg=7, closed=True)
    m.tube(CHROME, circle(r - 0.088, 0), 0.012, seg=4, closed=True)
    m.cyl(ENGINE, hub, hub, width + 0.04, c, (0, 0, math.pi / 2), seg=12)
    for k in range(spokes):
        a = 2 * math.pi * k / spokes
        side = 0.035 if k % 2 else -0.035
        m.tube(CHROME, [c + Vector((side, math.cos(a) * hub * 0.8, math.sin(a) * hub * 0.8)), c + Vector((0, math.cos(a + 0.25) * (r - 0.095), math.sin(a + 0.25) * (r - 0.095)))], 0.004, seg=3)


def arc_x(center, radius, a0, a1, half):
    """Surface function for a cylindrical band around an X-parallel axis (angle 0 is straight up)."""
    c = Vector(center)

    def fn(u, v):
        a = lerp(a0, a1, u)
        n = Vector((0, math.cos(a), math.sin(a)))
        return c + Vector((lerp(-half, half, v), 0, 0)) + n * radius, n

    return fn


def arc_y(center, radius, a0, a1, y0, y1):
    """Surface function for a band around a vertical axis (angle 0 faces +Z)."""
    c = Vector(center)

    def fn(u, v):
        a = lerp(a0, a1, u)
        n = Vector((math.sin(a), 0, math.cos(a)))
        return c + n * radius + Vector((0, lerp(y0, y1, v), 0)), n

    return fn


def cub():
    body, fork, front, rear = Mesh(), Mesh(), Mesh(), Mesh()
    paint = 0x2a9d8f
    cream = 0xf1ead2
    spoked_wheel(front, (0, 0.31, 0.62), 0.31)
    spoked_wheel(rear, (0, 0.31, -0.62), 0.31)
    fork.sheet(paint, arc_x((0, 0.31, 0.62), 0.36, -0.6, 1.25, 0.075), 10, 2, 0.02)
    body.sheet(paint, arc_x((0, 0.31, -0.62), 0.37, -1.5, 0.1, 0.085), 10, 2, 0.02)
    for side in (-1, 1):
        fork.tube(CHROME, [(side * 0.075, 0.31, 0.62), (side * 0.07, 0.62, 0.56), (side * 0.065, 0.98, 0.48)], 0.024, seg=8)
        body.tube(CHROME, [(side * 0.15, 0.36, -0.6), (side * 0.15, 0.8, -0.48)], 0.022, seg=8)
        body.tube(FRAME, [(side * 0.1, 0.31, -0.62), (side * 0.11, 0.33, -0.05)], 0.025, seg=6)
        body.tube(FRAME, [(side * 0.12, 0.32, 0.14), (side * 0.28, 0.32, 0.14)], 0.02, seg=6)
        body.tube(FRAME, [(side * 0.12, 0.34, -0.3), (side * 0.27, 0.34, -0.3)], 0.016, seg=6)
    body.tube(FRAME, [(0, 0.98, 0.46), (0, 0.62, 0.3), (0, 0.48, 0.05), (0, 0.46, -0.2)], 0.04, seg=10)
    body.box(paint, (0.17, 0.2, 0.5), (0, 0.56, 0.14), (-0.45, 0, 0), bevel=0.04)
    body.sheet(cream, arc_y((0, 0, -0.05), 0.46, -0.62, 0.62, 0.3, 1.02), 8, 2, 0.025)
    fork.box(cream, (0.24, 0.06, 0.08), (0, 1.04, 0.42), bevel=0.02)
    body.box(ENGINE, (0.24, 0.24, 0.32), (0, 0.34, -0.06), bevel=0.04)
    body.cyl(ENGINE, 0.075, 0.07, 0.18, (0, 0.33, 0.16), (math.pi / 2 - 0.25, 0, 0), seg=12)
    for k in range(3):
        body.cyl(shade(ENGINE, 0.9), 0.09, 0.09, 0.012, (0, 0.335, 0.11 + k * 0.035), (math.pi / 2 - 0.25, 0, 0), seg=12)
    body.tube(CHROME, [(-0.04, 0.28, 0.2), (-0.13, 0.22, 0.08), (-0.17, 0.26, -0.25), (-0.17, 0.3, -0.45)], 0.025, seg=8)
    body.cyl(CHROME, 0.05, 0.04, 0.36, (-0.17, 0.32, -0.62), (math.pi / 2 - 0.08, 0, 0), seg=12)
    body.box(paint, (0.36, 0.3, 0.62), (0, 0.74, -0.4), bevel=0.07)
    body.box(paint, (0.26, 0.16, 0.26), (0, 0.66, -0.1), (0.3, 0, 0), bevel=0.05)
    body.box(SEAT, (0.31, 0.1, 0.74), (0, 0.93, -0.36), bevel=0.04)
    body.box(shade(SEAT, 1.3), (0.33, 0.03, 0.76), (0, 0.885, -0.36), bevel=0.01)
    body.tube(CHROME, [(-0.15, 0.96, -0.72), (-0.15, 0.97, -0.93), (0.15, 0.97, -0.93), (0.15, 0.96, -0.72)], 0.012, seg=5)
    body.tube(CHROME, [(-0.15, 0.97, -0.82), (0.15, 0.97, -0.82)], 0.01, seg=5)
    body.box(RED_LAMP, (0.17, 0.08, 0.06), (0, 0.86, -0.72), bevel=0.015)
    body.box(0x222222, (0.22, 0.13, 0.012), (0, 0.66, -0.86), (-0.25, 0, 0))
    body.box(0xf4f4f0, (0.2, 0.11, 0.014), (0, 0.66, -0.865), (-0.25, 0, 0))
    fork.box(paint, (0.3, 0.17, 0.22), (0, 1.1, 0.48), (-0.1, 0, 0), bevel=0.06)
    fork.cyl(LAMP, 0.085, 0.085, 0.05, (0, 1.1, 0.6), (math.pi / 2 - 0.1, 0, 0), seg=16)
    fork.tube(CHROME, [(math.cos(a) * 0.09, 1.1 + math.sin(a) * 0.09, 0.625 - math.sin(a) * 0.009) for a in (2 * math.pi * k / 16 for k in range(16))], 0.012, seg=5, closed=True)
    fork.box(0xf2a33a, (0.05, 0.035, 0.04), (-0.16, 1.1, 0.56), bevel=0.01)
    fork.box(0xf2a33a, (0.05, 0.035, 0.04), (0.16, 1.1, 0.56), bevel=0.01)
    fork.tube(CHROME, [(-0.36, 1.18, 0.47), (-0.22, 1.17, 0.5), (-0.08, 1.15, 0.5), (0.08, 1.15, 0.5), (0.22, 1.17, 0.5), (0.36, 1.18, 0.47)], 0.014, seg=6)
    for side in (-1, 1):
        fork.cyl(SEAT, 0.022, 0.022, 0.11, (side * 0.33, 1.18, 0.475), (0, 0, math.pi / 2), seg=8)
        fork.tube(CHROME, [(side * 0.2, 1.17, 0.48), (side * 0.25, 1.32, 0.45), (side * 0.27, 1.42, 0.43)], 0.008, seg=4)
        fork.ball(0x3a4048, 0.055, (side * 0.27, 1.45, 0.43), (1, 0.75, 0.25), seg=10, ring=6)
        body.box(paint, (0.04, 0.16, 0.36), (side * 0.16, 0.74, -0.42), bevel=0.015)
    return [obj(body, "Body"), obj(fork, "Fork", (0, 0.98, 0.48)), obj(front, "WheelF", (0, 0.31, 0.62)), obj(rear, "WheelR", (0, 0.31, -0.62))]


def scooter(detail=0.7):
    m = Mesh(detail)
    paint = 0xf4f4f4
    for z in (0.56, -0.56):
        c = Vector((0, 0.26, z))
        m.tube(TIRE, [c + Vector((0, math.cos(a) * 0.205, math.sin(a) * 0.205)) for a in (2 * math.pi * k / 20 for k in range(20))], 0.055, seg=8, closed=True)
        m.cyl(0x6a7078, 0.15, 0.15, 0.1, c, (0, 0, math.pi / 2), seg=14)
        m.cyl(0x3a3e44, 0.05, 0.05, 0.13, c, (0, 0, math.pi / 2), seg=8)
    m.sheet(paint, arc_x((0, 0.26, 0.56), 0.3, -0.5, 1.2, 0.07), 8, 2, 0.02)
    for side in (-1, 1):
        m.tube(0x5a6068, [(side * 0.065, 0.26, 0.56), (side * 0.06, 0.8, 0.46)], 0.022, seg=6)
    m.sheet(paint, arc_y((0, 0, 0.0), 0.44, -0.6, 0.6, 0.35, 1.0), 8, 2, 0.04)
    m.box(paint, (0.3, 0.55, 0.2), (0, 0.72, 0.36), (-0.3, 0, 0), bevel=0.07)
    m.box(shade(paint, 0.25), (0.34, 0.07, 0.42), (0, 0.33, 0.07), bevel=0.02)
    m.box(paint, (0.36, 0.36, 0.78), (0, 0.6, -0.36), bevel=0.11)
    m.box(paint, (0.3, 0.16, 0.3), (0, 0.48, -0.74), (0.35, 0, 0), bevel=0.06)
    m.box(SEAT, (0.31, 0.1, 0.66), (0, 0.84, -0.32), bevel=0.045)
    m.box(paint, (0.5, 0.13, 0.2), (0, 1.07, 0.43), (-0.15, 0, 0), bevel=0.05)
    m.box(LAMP, (0.22, 0.06, 0.05), (0, 1.05, 0.535), (-0.15, 0, 0), bevel=0.02)
    m.box(LAMP, (0.12, 0.08, 0.05), (0, 0.84, 0.5), (-0.3, 0, 0), bevel=0.02)
    m.box(RED_LAMP, (0.2, 0.06, 0.05), (0, 0.74, -0.76), bevel=0.02)
    m.box(0x222222, (0.18, 0.11, 0.012), (0, 0.5, -0.9), (-0.2, 0, 0))
    m.box(0xf4f4f0, (0.16, 0.09, 0.014), (0, 0.5, -0.905), (-0.2, 0, 0))
    m.tube(0x3a3e44, [(-0.1, 0.36, -0.1), (-0.15, 0.3, -0.5), (-0.15, 0.3, -0.72)], 0.035, seg=8)
    for side in (-1, 1):
        m.cyl(SEAT, 0.022, 0.022, 0.12, (side * 0.31, 1.1, 0.4), (0, 0, math.pi / 2), seg=8)
        m.tube(0x3a3e44, [(side * 0.2, 1.1, 0.42), (side * 0.24, 1.3, 0.4), (side * 0.26, 1.38, 0.38)], 0.008, seg=4)
        m.ball(0x3a4048, 0.05, (side * 0.26, 1.41, 0.38), (1, 0.7, 0.25), seg=8, ring=6)
    return [obj(m, "Scooter")]


def cyclo():
    m, pedals = Mesh(0.42), Mesh(0.42)
    blue = 0x1f4f7a
    seat = 0xb8302a
    wheels = []
    for name, center, r in (("WheelL", (0.56, 0.3, 0.42), 0.3), ("WheelR", (-0.56, 0.3, 0.42), 0.3), ("WheelB", (0, 0.34, -0.98), 0.34)):
        wheel = Mesh(0.42)
        spoked_wheel(wheel, center, r, spokes=12)
        wheels.append(obj(wheel, name, center))
    m.tube(blue, [(-0.56, 0.3, 0.42), (0.56, 0.3, 0.42)], 0.025, seg=6)
    m.box(blue, (0.92, 0.18, 0.62), (0, 0.5, 0.45), bevel=0.04)
    m.box(seat, (0.86, 0.1, 0.52), (0, 0.62, 0.45), bevel=0.04)
    m.box(seat, (0.86, 0.5, 0.1), (0, 0.9, 0.16), (-0.22, 0, 0), bevel=0.04)
    m.box(blue, (0.96, 0.08, 0.14), (0, 1.16, 0.1), (-0.22, 0, 0), bevel=0.03)
    for side in (-1, 1):
        m.box(blue, (0.06, 0.34, 0.6), (side * 0.47, 0.72, 0.42), bevel=0.02)
        m.tube(CHROME, [(side * 0.47, 0.9, 0.72), (side * 0.47, 0.92, 0.25)], 0.018, seg=6)
    m.box(blue, (0.6, 0.05, 0.3), (0, 0.3, 0.92), bevel=0.02)
    m.tube(blue, [(0, 0.45, 0.75), (0, 0.3, 0.8)], 0.03, seg=6)
    m.sheet(0x24384a, arc_x((0, 0.98, 0.32), 0.56, -1.95, -0.15, 0.48), 8, 2, 0.02)
    m.sheet(0x24384a, arc_x((0, 0.98, 0.32), 0.6, -1.85, -1.75, 0.5), 1, 2, 0.03)
    m.tube(blue, [(0, 0.55, 0.15), (0, 0.85, -0.45), (0, 1.12, -0.8)], 0.035, seg=8)
    m.tube(blue, [(0, 0.5, 0.15), (0, 0.48, -0.55), (0, 0.34, -0.98)], 0.03, seg=8)
    m.tube(blue, [(0, 1.12, -0.8), (0, 0.34, -0.98)], 0.028, seg=8)
    m.box(SEAT, (0.22, 0.07, 0.26), (0, 1.15, -0.84), bevel=0.03)
    m.tube(CHROME, [(-0.26, 1.3, -0.42), (-0.15, 1.28, -0.5), (0, 1.2, -0.55), (0.15, 1.28, -0.5), (0.26, 1.3, -0.42)], 0.014, seg=6)
    m.tube(CHROME, [(0, 1.2, -0.55), (0, 0.95, -0.42)], 0.018, seg=6)
    m.cyl(ENGINE, 0.08, 0.08, 0.04, (0, 0.5, -0.52), (0, 0, math.pi / 2), seg=12)
    crank = Vector((0, 0.5, -0.52))
    for side in (-1, 1):
        pedals.tube(0x333333, [crank + Vector((side * 0.05, 0, 0)), crank + Vector((side * 0.07, side * 0.15, 0))], 0.014, seg=4)
        pedals.box(0x333333, (0.1, 0.022, 0.1), crank + Vector((side * 0.13, side * 0.15, 0)))
    return [obj(m, "Cyclo"), obj(pedals, "Pedals", crank), *wheels]


def person(look, st, detail=0.85):
    """Rigged standing person: a skinned body, plus painted faces on the head and carried things on the left hand."""
    m, prop = Mesh(detail), Mesh(detail)
    joints, H = figure(m, look, st, prop)
    patches = face_patches(H, look, st) if st.get("face") else []
    scale = Matrix.Scale(st.get("scale", 1.0), 4)
    for bm in [m.bm, prop.bm] + [bm for _, bm in patches]:
        bmesh.ops.transform(bm, matrix=scale, verts=bm.verts)
    joints = {name: Vector(p) * st.get("scale", 1.0) for name, p in joints.items()}
    rig = skeleton(joints)
    out = [rig, skin(obj(m, "Skin"), rig)]
    if prop.bm.verts:
        out.append(obj(prop, "Prop", joints["HandL"]))
    return out + [face_obj(name, bm, look["skin"], joints["Head"]) for name, bm in patches]


def face_obj(name, bm, color, pivot):
    bmesh.ops.translate(bm, vec=-Vector(pivot), verts=bm.verts)
    bmesh.ops.transform(bm, matrix=TO_BLENDER, verts=bm.verts)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(material(color))
    o = bpy.data.objects.new(name, me)
    o.location = (TO_BLENDER @ Vector(pivot).to_4d()).to_3d()
    bpy.context.scene.collection.objects.link(o)
    return o


def personas():
    """Reads persona ids and looks from src/personas.ts so the TS file stays the single source of truth."""
    text = open(os.path.join(ROOT, "src", "personas.ts"), encoding="utf-8").read()
    out = []
    for pid, body in re.findall(r"id: '(\w+)'.*?look: \{([^}]*)\}", text, re.S):
        look = {}
        for k, v in re.findall(r"(\w+): ([^,]+)", body):
            v = v.strip()
            look[k] = int(v, 16) if v.startswith("0x") else (v == "true") if v in ("true", "false") else v.strip("'")
        out.append((pid, look))
    return out


def main():
    os.makedirs(MODELS, exist_ok=True)
    for o in list(bpy.context.scene.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    export("cub", cub())
    export("scooter", scooter())
    export("parked", scooter(0.3))
    export("cyclo", cyclo())
    export("driver", person(DRIVER, DRIVER_STYLE))
    export("cyclist", person(*CYCLIST, 0.42))
    export("fare", person(*FARE, 0.42))
    for i, (look, st) in enumerate(RIDERS):
        export(f"rider_{i}", person(look, st, 0.42))
    for i, (look, st) in enumerate(PEDESTRIANS):
        export(f"ped_{i}", person(look, st, 0.42))
    for pid, look in personas():
        export(f"person_{pid}", person(look, STYLE[pid]))
    for name, count, size in REPORT:
        print(f"ASSET {name}: {count} tris, {size / 1024:.1f} KB")


main()
