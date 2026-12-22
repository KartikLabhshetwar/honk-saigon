"""Builds the Honk Saigon low-poly GLB models and persona portraits."""

import math
import os
import re

import bmesh
import bpy
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
MODELS = os.path.join(ROOT, "public", "models")
PORTRAITS = os.path.join(ROOT, "public", "portraits")
TO_BLENDER = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
POLE_TO_Y = Matrix.Rotation(-math.pi / 2, 4, "X")
UP = Vector((0, 1, 0))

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
    "aunty": dict(hair="bob", sleeves="long", female=True, blush=True, extras=["bag"], shoes=0x6b4a3a, smile=1.0, brow=0.1),
    "student": dict(hair="spiky", sleeves="short", extras=["backpack"], pack=0xd8433b, shoes=0xf2f2f2, smile=0.9),
    "business": dict(hair="short", sleeves="long", extras=["tie", "briefcase"], shoes=0x1a1a1a, smile=0.55, brow=-0.18),
    "grandma": dict(hair="bun", sleeves="long", female=True, blush=True, lean=0.1, shoes=0x5a4636, smile=1.0, brow=0.22),
    "tourist": dict(hair="ponytail", sleeves="short", legs="shorts", female=True, blush=True, extras=["backpack", "camera"], pack=0x2a9d58, shoes=0x8a5a3a, smile=1.3),
    "chef": dict(hair="short", sleeves="long", extras=["scarf", "pot"], toque=True, mustache=True, shoes=0x1a1a1a, smile=1.1),
}

DRIVER = dict(skin=0xc98f62, shirt=0x2f7d4f, pants=0x4a4536, hair=0x1d1a18, hat="helmet", hatColor=0xf2c230, glasses=False)
DRIVER_STYLE = dict(hair="short", sleeves="long", mustache=True, visor=True, shoes=0x6b4a3a, smile=1.1)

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


class Mesh:
    """Collects colored primitives, in game space (Y up, +Z forward), into one bmesh."""

    def __init__(self, detail=1.0):
        self.detail = detail
        self.bm = bmesh.new()
        self.done = self.bm.faces.layers.int.new("done")
        self.colors = []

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
        return fresh

    def box(self, color, size, pos, r=(0, 0, 0), bevel=0.0):
        m = Matrix.Translation(pos) @ rot(r) @ Matrix.Diagonal((*size, 1))
        verts = bmesh.ops.create_cube(self.bm, size=1, matrix=m)["verts"]
        if bevel:
            edges = list({e for v in verts for e in v.link_edges})
            bmesh.ops.bevel(self.bm, geom=edges, offset=bevel, segments=2, profile=0.5, affect="EDGES", clamp_overlap=True)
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

    def cap(self, color, r, pos, keep, s=(1, 1, 1), seg=16, ring=12, thick=0.012):
        seg, ring = self.n(seg, 6), self.n(ring, 5)
        m = Matrix.Translation(pos) @ Matrix.Diagonal((r * s[0], r * s[1], r * s[2], 1)) @ POLE_TO_Y
        verts = bmesh.ops.create_uvsphere(self.bm, u_segments=seg, v_segments=ring, radius=1, matrix=m)["verts"]
        center = Vector(pos)
        kill = []
        for v in verts:
            d = v.co - center
            unit = Vector((d.x / (r * s[0]), d.y / (r * s[1]), d.z / (r * s[2])))
            if not keep(unit):
                kill.append(v)
        bmesh.ops.delete(self.bm, geom=kill, context="VERTS")
        faces = [f for f in self.bm.faces if not f[self.done]]
        bmesh.ops.solidify(self.bm, geom=faces, thickness=thick)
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
    for o in objs:
        o.data.calc_loop_triangles()
        total += len(o.data.loop_triangles)
    return total


REPORT = []


def export(name, objs, animated=False):
    """Exports objects as public/models/<name>.glb and removes them from the scene."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    path = os.path.join(MODELS, f"{name}.glb")
    scene = bpy.context.scene
    scene.render.fps = 24
    scene.frame_start, scene.frame_end = 0, 54
    anim = dict(export_animation_mode="SCENE", export_anim_scene_split_object=False, export_optimize_animation_size=False) if animated else {}
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_apply=True, export_texcoords=False, export_animations=animated, export_extras=False, **anim)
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


HEAD_R = 0.15
HEAD_S = (0.93, 1.04, 0.98)


def surface(H, x, y, lift=0.0):
    """Point on the front of the head ellipsoid centered on H."""
    r = HEAD_R
    k = 1 - (x / (HEAD_S[0] * r)) ** 2 - (y / (HEAD_S[1] * r)) ** 2
    return H + Vector((x, y, HEAD_S[2] * r * math.sqrt(max(k, 0)) + lift))


def features(m, H, look, st):
    """Adds the expressive face parts (eyes, brows, mouth) for st["mood"]."""
    mood = st.get("mood", "neutral")
    hair = look["hair"]

    def face(x, y, lift=0.0):
        return surface(H, x, y, lift)

    eye_y = {"happy": 0.55, "scared": 1.3}.get(mood, 1.0)
    eye_w = 1.15 if mood == "scared" else 1.0
    pupil = 0.7 if mood == "scared" else 1.0
    tilt = {"happy": st.get("brow", 0.0) + 0.12, "angry": -0.55, "scared": 0.5}.get(mood, st.get("brow", 0.0))
    brow_y = {"happy": 0.068, "angry": 0.05, "scared": 0.078}.get(mood, 0.062)
    brow_x = 0.05 if mood == "angry" else 0.054
    for sx in (-1, 1):
        m.ball(WHITE, 0.031, face(sx * 0.052, 0.01, -0.014), (eye_w, 1.2 * eye_y, 0.55), seg=8, ring=6)
        m.ball(INK, 0.019 * pupil, face(sx * 0.05, 0.006, 0.0), (1, 1.15 * min(1.0, eye_y + 0.15), 0.55), seg=8, ring=5)
        if m.detail >= 0.8 and mood != "happy":
            m.ball(WHITE, 0.006, face(sx * 0.044, 0.016, 0.008), seg=5, ring=3)
        m.box(hair if hair != 0xd8d4cc else shade(hair, 0.8), (0.056, 0.013, 0.016), face(sx * brow_x, brow_y, 0.002), (0, 0, -sx * tilt))
    if st.get("mask"):
        return
    smile = st.get("smile", 1.0)
    if mood == "happy":
        smile = max(smile, 1.0) * 1.35
        m.ball(MOUTH, 0.034, face(0, -0.074, -0.012), (1.25, 0.55, 0.5), seg=10, ring=6)
    elif mood == "angry":
        smile = -0.75
    if mood == "scared":
        m.ball(MOUTH, 0.026, face(0, -0.08, -0.006), (0.85, 1.15, 0.5), seg=10, ring=6)
        return
    w = 0.042 * abs(smile)
    curve = 0.016 * smile
    m.tube(MOUTH, [face(w * t, -0.075 + curve * t * t - (0.008 if smile < 0 else 0), 0.002) for t in (-1, -0.66, -0.33, 0, 0.33, 0.66, 1)], 0.008, seg=6)


def head(m, H, look, st):
    """Adds a head with a face, hair and headwear centered on H."""
    r = HEAD_R
    skin = look["skin"]
    hair = look["hair"]

    def face(x, y, lift=0.0):
        return surface(H, x, y, lift)

    m.ball(skin, r, H, HEAD_S, seg=16, ring=12)
    m.H = H
    if not st.get("split_face"):
        features(m, H, look, st)
    for sx in (-1, 1):
        m.ball(skin, 0.036, H + Vector((sx * 0.137, -0.012, -0.01)), (0.45, 1, 0.75), seg=6, ring=5)
        if st.get("female"):
            m.box(INK, (0.022, 0.008, 0.01), face(sx * 0.083, 0.03, 0.0), (0, 0, sx * 0.5))
        if st.get("blush"):
            m.ball(mix(skin, 0xe85a6a, 0.45), 0.026, face(sx * 0.086, -0.035, -0.012), (1, 0.7, 0.4), seg=6, ring=4)
    if st.get("mask"):
        m.cap(st["mask"], r * 1.03, H, lambda u: u.z > 0.2 and -0.8 < u.y < -0.02, HEAD_S, seg=18, ring=14, thick=0.01)
    else:
        m.ball(shade(skin, 0.9), 0.027, face(0, -0.022, -0.004), (0.85, 1, 1), seg=8, ring=5)
    if st.get("mustache"):
        m.tube(hair, [face(-0.052, -0.058, 0.0), face(-0.025, -0.046, 0.008), face(0, -0.048, 0.01), face(0.025, -0.046, 0.008), face(0.052, -0.058, 0.0)], [0.008, 0.013, 0.014, 0.013, 0.008], seg=6)
    if look["glasses"] or st.get("shades"):
        frame = 0x222222
        for sx in (-1, 1):
            c = face(sx * 0.052, 0.008, 0.024)
            ring_pts = [c + Vector((math.cos(a) * 0.038, math.sin(a) * 0.031, 0)) for a in (2 * math.pi * k / 12 for k in range(12))]
            m.tube(frame, ring_pts, 0.006, seg=5, closed=True)
            if st.get("shades"):
                m.ball(0x15181c, 0.036, c - Vector((0, 0, 0.004)), (1, 0.85, 0.2), seg=10, ring=6)
            m.tube(frame, [c + Vector((sx * 0.038, 0.004, 0)), H + Vector((sx * 0.133, 0.015, 0.02)), H + Vector((sx * 0.14, 0.0, -0.04))], 0.005, seg=5)
        m.tube(frame, [face(-0.016, 0.012, 0.022), face(0, 0.016, 0.022), face(0.016, 0.012, 0.022)], 0.005, seg=5)

    style = st.get("hair", "short")
    back, front = {"short": (-0.35, 0.5), "spiky": (-0.35, 0.48), "bob": (-0.85, 0.52), "long": (-1.0, 0.52), "bun": (-0.45, 0.55), "ponytail": (-0.6, 0.52)}[style]
    m.cap(hair, r * 1.07, H + Vector((0, 0.012, -0.008)), lambda u: u.y > lerp(back, front, (u.z + 1) / 2), HEAD_S, seg=16, ring=10, thick=0.015)
    if style == "spiky":
        for x, z, a in ((-0.06, 0.04, 0.4), (0.0, 0.07, 0.0), (0.06, 0.03, -0.4), (-0.03, -0.04, 0.25), (0.04, -0.05, -0.25)):
            m.cyl(hair, 0.045, 0.0, 0.08, H + Vector((x, 0.16, z)), (0.35 if z > 0 else -0.3, 0, a), seg=6)
    if style == "long":
        m.ball(hair, 0.15, H + Vector((0, -0.14, -0.08)), (0.95, 1.3, 0.45), seg=12, ring=8)
    if style == "bob":
        m.ball(hair, 0.15, H + Vector((0, -0.06, -0.05)), (1.0, 0.75, 0.75), seg=12, ring=8)
    if style == "bun":
        m.ball(hair, 0.072, H + Vector((0, 0.12, -0.12)), seg=10, ring=8)
    if style == "ponytail":
        m.ball(hair, 0.045, H + Vector((0, 0.02, -0.165)), seg=8, ring=6)
        m.tube(hair, [H + Vector((0, 0.01, -0.17)), H + Vector((0, -0.1, -0.2)), H + Vector((0, -0.2, -0.18))], [0.04, 0.035, 0.015], seg=8)

    hat = look["hat"]
    hc = look["hatColor"]
    if st.get("toque"):
        m.cyl(hc, 0.142, 0.16, 0.14, H + Vector((0, 0.16, -0.01)), seg=16)
        m.ball(hc, 0.17, H + Vector((0, 0.25, -0.01)), (1, 0.55, 1), seg=14, ring=8)
    elif hat == "conical":
        m.cyl(hc, 0.38, 0.008, 0.25, H + Vector((0, 0.205, 0)), seg=20)
        m.tube(shade(hc, 0.85), [H + Vector((math.cos(a) * 0.36, 0.09 + 0.005, math.sin(a) * 0.36)) for a in (2 * math.pi * k / 20 for k in range(20))], 0.008, seg=4, closed=True)
        m.tube(0xc04040, [H + Vector((-0.13, 0.02, 0.02)), H + Vector((-0.05, -0.15, 0.08)), H + Vector((0.05, -0.15, 0.08)), H + Vector((0.13, 0.02, 0.02))], 0.005, seg=4)
    elif hat == "cap":
        m.cap(hc, r * 1.12, H + Vector((0, 0.018, -0.006)), lambda u: u.y > 0.22, HEAD_S, seg=18, ring=12, thick=0.012)
        m.cyl(hc, 0.1, 0.1, 0.014, H + Vector((0, 0.072, 0.155)), (0.2, 0, 0), seg=14, s=(1.25, 1.05))
        m.ball(shade(hc, 0.8), 0.016, H + Vector((0, 0.17, -0.005)), seg=6, ring=4)
    elif hat == "helmet":
        m.cap(hc, r * 1.2, H + Vector((0, 0.022, -0.01)), lambda u: u.y > lerp(-0.6, 0.3, (u.z + 1) / 2), HEAD_S, seg=20, ring=14, thick=0.016)
        if st.get("visor"):
            m.cyl(shade(hc, 0.9), 0.1, 0.1, 0.012, H + Vector((0, 0.085, 0.17)), (0.28, 0, 0), seg=14, s=(1.35, 0.95))
        m.tube(0x2a2a2a, [H + Vector((-0.12, -0.02, 0.02)), H + Vector((-0.07, -0.14, 0.05)), H + Vector((0.07, -0.14, 0.05)), H + Vector((0.12, -0.02, 0.02))], 0.006, seg=4)


def figure(m, look, st, pose, arm=None, arm_l=None):
    """Adds a person to mesh m; arm and arm_l take the right and left arms when given. Returns both shoulders."""
    P = Vector(pose["pelvis"])
    lean = pose.get("lean", 0.0) + st.get("lean", 0.0)
    R = rot((lean, 0, 0))

    def at(x, y, z=0.0):
        return P + (R @ Vector((x, y, z)).to_4d()).to_3d()

    shirt, pants, skin = look["shirt"], look["pants"], look["skin"]
    female = st.get("female", False)
    th = 0.46
    sw = 0.185 if female else 0.2
    profile = ((0.0, 0.165), (0.1, 0.17), (0.22, 0.18), (0.33, sw), (0.4, sw - 0.012), (0.44, sw - 0.05), (0.47, 0.1), (0.48, 0.05))
    xf = Matrix.Translation(P) @ R @ Matrix.Diagonal((1, 1, 0.7, 1))
    m.tube(shirt, [(0, y, 0) for y, _ in profile], [w for _, w in profile], seg=16, xf=xf)
    m.cyl(pants, 0.16, 0.158, 0.15, at(0, -0.05), (lean, 0, 0), seg=16, s=(1, 0.72))
    m.cyl(skin, 0.052, 0.05, 0.13, at(0, th + 0.04), (lean * 0.5, 0, 0), seg=10)
    H = at(0, th) + Vector((0, 0.2, 0.015))
    head(m, H, look, st)

    legs = st.get("legs", "pants")
    for side in (-1, 1):
        hip = at(side * 0.09, -0.02)
        foot = Vector(pose["feet"][0 if side < 0 else 1])
        knee = ik(hip, foot, 0.45, 0.44, pose.get("knee", (side * 0.25, 0.4, 1)))
        thigh = pants
        shin = skin if legs in ("shorts", "skirt") else pants
        if legs == "skirt":
            thigh = skin
        m.tube(thigh, [hip, knee], [0.082, 0.064], seg=10)
        m.ball(shin if legs != "shorts" else skin, 0.062, knee, seg=6, ring=4)
        m.tube(shin, [knee, foot], [0.06, 0.048], seg=10)
        m.ball(st.get("shoes", 0x2a2a2a), 0.06, foot + Vector((0, -0.025, 0.05)), (0.85, 0.55, 1.65), seg=8, ring=5)
    if legs == "skirt":
        m.cyl(pants, 0.25, 0.16, 0.5, at(0, -0.22), (lean, 0, 0), seg=16, s=(1, 0.8))

    sleeve_long = st.get("sleeves", "short") == "long"
    for side in (-1, 1):
        shoulder = at(side * (sw - 0.02), th - 0.07)
        hand = Vector(pose["hands"][0 if side < 0 else 1]) if pose.get("hands") != "lap" else None
        if hand is None:
            hip = at(side * 0.09, -0.02)
            knee = ik(hip, Vector(pose["feet"][0 if side < 0 else 1]), 0.45, 0.44, pose.get("knee", (side * 0.25, 0.4, 1)))
            hand = lerp(hip, knee, 0.62) + Vector((side * 0.03, 0.075, 0))
        elbow = ik(shoulder, hand, 0.29, 0.27, pose.get("elbow", (side * 0.6, -0.6, -0.4)))
        target = arm if (arm is not None and side < 0) else arm_l if (arm_l is not None and side > 0) else m
        target.ball(shirt, 0.06, shoulder, seg=8, ring=6)
        target.tube(shirt, [shoulder, elbow], [0.054, 0.046], seg=10)
        if sleeve_long:
            target.tube(shirt, [elbow, lerp(elbow, hand, 0.85)], [0.046, 0.042], seg=10)
            target.tube(skin, [lerp(elbow, hand, 0.8), hand], 0.034, seg=8)
        else:
            target.ball(skin, 0.042, elbow, seg=6, ring=4)
            target.tube(skin, [elbow, hand], [0.04, 0.034], seg=8)
        direction = (hand - elbow).normalized()
        target.ball(skin, 0.046, hand + direction * 0.04, (0.75, 1.1, 0.95), seg=8, ring=5, rr=align(direction))
    accessories(m, look, st, at, th, sw, P, pose)
    return at(-(sw - 0.02), th - 0.07), at(sw - 0.02, th - 0.07)


def accessories(m, look, st, at, th, sw, P, pose):
    extras = st.get("extras", [])
    lean = pose.get("lean", 0.0) + st.get("lean", 0.0)
    left_hand = Vector(pose["hands"][1]) if pose.get("hands") not in (None, "lap") else None
    if "tie" in extras:
        m.box(0xb8262d, (0.05, 0.2, 0.012), at(0, th - 0.18, 0.13), (lean - 0.06, 0, 0))
        m.box(0xb8262d, (0.04, 0.035, 0.02), at(0, th - 0.06, 0.125), (lean, 0, 0))
        m.box(WHITE, (0.16, 0.035, 0.012), at(0, th - 0.035, 0.115), (lean, 0, 0))
    if "backpack" in extras:
        pack = st.get("pack", 0x2f6fb0)
        m.box(pack, (0.3, 0.36, 0.15), at(0, th * 0.55, -0.19), (lean, 0, 0), bevel=0.03)
        m.box(shade(pack, 0.8), (0.22, 0.14, 0.05), at(0, th * 0.4, -0.28), (lean, 0, 0), bevel=0.015)
        for side in (-1, 1):
            m.tube(shade(pack, 0.7), [at(side * 0.1, th * 0.75, -0.13), at(side * 0.11, th + 0.0, -0.02), at(side * 0.11, th - 0.06, 0.13), at(side * 0.1, th * 0.35, 0.135)], 0.018, seg=5)
    if "camera" in extras:
        m.box(0x1c1c1c, (0.11, 0.075, 0.05), at(0.02, th * 0.42, 0.165), (lean, 0, 0), bevel=0.01)
        m.cyl(0x333333, 0.025, 0.025, 0.04, at(0.02, th * 0.42, 0.2), (lean + math.pi / 2, 0, 0), seg=10)
        m.tube(0x1c1c1c, [at(-0.09, th - 0.02, 0.08), at(0.02, th * 0.45, 0.17), at(0.12, th - 0.02, 0.08)], 0.008, seg=4)
    if "bag" in extras:
        m.tube(0x8a5a3a, [at(-0.14, th - 0.02, 0.06), at(0, th * 0.55, 0.13), at(0.2, th * 0.05, 0.06)], 0.012, seg=4)
        m.box(0x8a5a3a, (0.08, 0.2, 0.22), at(0.215, -0.02, 0.02), (lean, 0, 0), bevel=0.02)
    if "scarf" in extras:
        m.ball(0xc0262d, 0.07, at(0, th + 0.01, 0.07), (1.1, 0.55, 0.7), seg=10, ring=6)
        m.box(0xc0262d, (0.05, 0.09, 0.015), at(0.02, th - 0.07, 0.125), (lean, 0, -0.3))
        m.box(0xe8e2d2, (0.32, 0.5, 0.014), at(0, -0.05, 0.12), (lean, 0, 0))
        for k in range(2):
            m.ball(0x8a8a8a, 0.012, at(-0.05, th * (0.45 + k * 0.2), 0.13), seg=6, ring=4)
    if "briefcase" in extras and left_hand is not None:
        h = left_hand + Vector((0, -0.07, 0))
        m.tube(0x2a1a10, [h + Vector((0, -0.01, -0.05)), h + Vector((0, 0.03, 0)), h + Vector((0, -0.01, 0.05))], 0.01, seg=4)
        m.box(0x5a3a24, (0.07, 0.25, 0.36), h + Vector((0, -0.14, 0)), bevel=0.015)
    if "pot" in extras and left_hand is not None:
        h = left_hand + Vector((0.02, -0.05, 0.06))
        m.cyl(0xb8bec4, 0.13, 0.12, 0.15, h + Vector((0, -0.04, 0.1)), seg=16)
        m.cyl(0x8a9096, 0.135, 0.135, 0.02, h + Vector((0, 0.04, 0.1)), seg=16)
        m.ball(0x333333, 0.02, h + Vector((0, 0.06, 0.1)), seg=6, ring=4)


STAND = dict(pelvis=(0, 0.95, 0), feet=((-0.1, 0.085, 0.0), (0.1, 0.085, 0.0)), hands=((-0.27, 0.84, 0.03), (0.27, 0.84, 0.03)), knee=(0, 0, 1), elbow=(0, 0, -1))
PILLION = dict(pelvis=(0, 1.02, -0.6), lean=0.05, feet=((-0.21, 0.36, -0.3), (0.21, 0.36, -0.3)), hands="lap")
DRIVE = dict(pelvis=(0, 1.02, -0.1), lean=0.2, feet=((-0.19, 0.36, 0.14), (0.19, 0.36, 0.14)), hands=((-0.36, 1.18, 0.47), (0.36, 1.18, 0.47)))
SCOOT = dict(pelvis=(0, 0.95, -0.18), lean=0.15, feet=((-0.14, 0.37, 0.14), (0.14, 0.37, 0.14)), hands=((-0.3, 1.1, 0.4), (0.3, 1.1, 0.4)))
CYCLO_RIDER = dict(pelvis=(0, 1.22, -0.84), lean=0.25, feet=((-0.13, 0.55, -0.48), (0.13, 0.55, -0.48)), hands=((-0.26, 1.3, -0.42), (0.26, 1.3, -0.42)))
CYCLO_FARE = dict(pelvis=(0, 0.68, 0.42), lean=-0.12, feet=((-0.16, 0.34, 0.95), (0.16, 0.34, 0.95)), hands="lap")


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
    body, front, rear = Mesh(), Mesh(), Mesh()
    paint = 0x2a9d8f
    cream = 0xf1ead2
    spoked_wheel(front, (0, 0.31, 0.62), 0.31)
    spoked_wheel(rear, (0, 0.31, -0.62), 0.31)
    body.sheet(paint, arc_x((0, 0.31, 0.62), 0.36, -0.6, 1.25, 0.075), 10, 2, 0.02)
    body.sheet(paint, arc_x((0, 0.31, -0.62), 0.37, -1.5, 0.1, 0.085), 10, 2, 0.02)
    for side in (-1, 1):
        body.tube(CHROME, [(side * 0.075, 0.31, 0.62), (side * 0.07, 0.62, 0.56), (side * 0.065, 0.98, 0.48)], 0.024, seg=8)
        body.tube(CHROME, [(side * 0.15, 0.36, -0.6), (side * 0.15, 0.8, -0.48)], 0.022, seg=8)
        body.tube(FRAME, [(side * 0.1, 0.31, -0.62), (side * 0.11, 0.33, -0.05)], 0.025, seg=6)
        body.tube(FRAME, [(side * 0.12, 0.32, 0.14), (side * 0.28, 0.32, 0.14)], 0.02, seg=6)
        body.tube(FRAME, [(side * 0.12, 0.34, -0.3), (side * 0.27, 0.34, -0.3)], 0.016, seg=6)
    body.tube(FRAME, [(0, 0.98, 0.46), (0, 0.62, 0.3), (0, 0.48, 0.05), (0, 0.46, -0.2)], 0.04, seg=10)
    body.box(paint, (0.17, 0.2, 0.5), (0, 0.56, 0.14), (-0.45, 0, 0), bevel=0.04)
    body.sheet(cream, arc_y((0, 0, -0.05), 0.46, -0.62, 0.62, 0.3, 1.02), 8, 2, 0.025)
    body.box(cream, (0.24, 0.06, 0.08), (0, 1.04, 0.42), bevel=0.02)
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
    body.box(paint, (0.3, 0.17, 0.22), (0, 1.1, 0.48), (-0.1, 0, 0), bevel=0.06)
    body.cyl(LAMP, 0.085, 0.085, 0.05, (0, 1.1, 0.6), (math.pi / 2 - 0.1, 0, 0), seg=16)
    body.tube(CHROME, [(math.cos(a) * 0.09, 1.1 + math.sin(a) * 0.09, 0.625 - math.sin(a) * 0.009) for a in (2 * math.pi * k / 16 for k in range(16))], 0.012, seg=5, closed=True)
    body.box(0xf2a33a, (0.05, 0.035, 0.04), (-0.16, 1.1, 0.56), bevel=0.01)
    body.box(0xf2a33a, (0.05, 0.035, 0.04), (0.16, 1.1, 0.56), bevel=0.01)
    body.tube(CHROME, [(-0.36, 1.18, 0.47), (-0.22, 1.17, 0.5), (-0.08, 1.15, 0.5), (0.08, 1.15, 0.5), (0.22, 1.17, 0.5), (0.36, 1.18, 0.47)], 0.014, seg=6)
    for side in (-1, 1):
        body.cyl(SEAT, 0.022, 0.022, 0.11, (side * 0.33, 1.18, 0.475), (0, 0, math.pi / 2), seg=8)
        body.tube(CHROME, [(side * 0.2, 1.17, 0.48), (side * 0.25, 1.32, 0.45), (side * 0.27, 1.42, 0.43)], 0.008, seg=4)
        body.ball(0x3a4048, 0.055, (side * 0.27, 1.45, 0.43), (1, 0.75, 0.25), seg=10, ring=6)
        body.box(paint, (0.04, 0.16, 0.36), (side * 0.16, 0.74, -0.42), bevel=0.015)
    return [obj(body, "Body"), obj(front, "WheelF", (0, 0.31, 0.62)), obj(rear, "WheelR", (0, 0.31, -0.62))]


def scooter():
    m = Mesh()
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
    m = Mesh(0.55)
    blue = 0x1f4f7a
    seat = 0xb8302a
    for x in (-0.56, 0.56):
        spoked_wheel(m, (x, 0.3, 0.42), 0.3, spokes=12)
    spoked_wheel(m, (0, 0.34, -0.98), 0.34, spokes=12)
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
    for side in (-1, 1):
        m.tube(0x333333, [(side * 0.04, 0.5, -0.52), (side * 0.11, 0.55, -0.48)], 0.012, seg=4)
        m.box(0x333333, (0.08, 0.02, 0.1), (side * 0.13, 0.54, -0.48))
    figure(m, dict(skin=0xb88058, shirt=0xd9d2c0, pants=0x4c6b3c, hair=0x1d1a18, hat="conical", hatColor=0xe9d8a1, glasses=False), dict(hair="short", sleeves="short", shoes=0x3a3028, smile=1.0), CYCLO_RIDER)
    figure(m, dict(skin=0xd9a77a, shirt=0x9cc3e6, pants=0x2b3a55, hair=0x15120f, hat="none", hatColor=0, glasses=False), dict(hair="long", sleeves="short", female=True, blush=True, shoes=0xe8e8e8), CYCLO_FARE)
    return [obj(m, "Cyclo")]


MOODS = ("neutral", "happy", "scared", "angry")


def faces(m, look, st):
    """One face node per mood around the head of m, toggled by visibility in the game."""
    out = []
    for mood in MOODS:
        fm = Mesh(m.detail)
        features(fm, m.H, look, dict(st, mood=mood))
        out.append(obj(fm, f"Face_{mood}"))
    return out


def person(look, st, split=True):
    m, arm = Mesh(0.9), Mesh(0.9)
    shoulder, _ = figure(m, look, dict(st, split_face=split), STAND, arm)
    return [obj(m, "Body"), obj(arm, "ArmR", shoulder)] + (faces(m, look, st) if split else [])


def seated(look, st, pose, name="Body", detail=0.9):
    m = Mesh(detail)
    figure(m, look, st, pose)
    return [obj(m, name)]


def key_arms(arms, frames):
    """Keys game-space (x, z) arm rotations per frame; game x is Blender x and game z is Blender -y."""
    for o in arms:
        o.rotation_mode = "XYZ"
    for frame, (ax, az) in frames:
        for o, side in zip(arms, (1, -1)):
            o.rotation_euler = (ax, side * az, 0)
            o.keyframe_insert("rotation_euler", frame=frame)


CHEER = [(0, (0, 0)), (4, (0.93, 2.6)), (8, (0.93, 2.25)), (12, (0.93, 2.7)), (16, (0.93, 2.25)), (20, (0.93, 2.6)), (24, (0, 0))]
HUG = [(30, (0, 0)), (35, (-0.45, -0.35)), (49, (-0.45, -0.35)), (54, (0, 0))]


def pillion(look, st):
    """Seated passenger with split arms, mood faces and Cheer (frames 0 to 24) and Hug (30 to 54) arm keys."""
    m, arm_r, arm_l = Mesh(0.9), Mesh(0.9), Mesh(0.9)
    right, left = figure(m, look, dict(st, split_face=True), PILLION, arm_r, arm_l)
    arms = [obj(arm_r, "ArmR", right), obj(arm_l, "ArmL", left)]
    key_arms(arms, CHEER + HUG)
    return [obj(m, "Body")] + arms + faces(m, look, st)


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


def setup_render():
    scene = bpy.context.scene
    for o in list(scene.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 256
    scene.render.resolution_y = 256
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.view_settings.view_transform = "Standard"
    scene.eevee.taa_render_samples = 32
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    cam.data.lens = 85
    scene.collection.objects.link(cam)
    scene.camera = cam
    lights = []
    for name, pos, energy, size in (("Key", (0.9, 2.3, 1.6), 55, 1.5), ("Fill", (-1.3, 1.5, 1.2), 22, 2.0), ("Rim", (-0.4, 2.2, -1.4), 60, 1.0)):
        light = bpy.data.objects.new(name, bpy.data.lights.new(name, "AREA"))
        light.data.energy = energy
        light.data.size = size
        light.data.use_shadow = False
        scene.collection.objects.link(light)
        look_at(light, pos, (0, 1.55, 0))
        lights.append(light)
    if scene.world is None:
        scene.world = bpy.data.worlds.new("World")
    return scene, cam


def look_at(o, pos, target):
    p = (TO_BLENDER @ Vector(pos).to_4d()).to_3d()
    t = (TO_BLENDER @ Vector(target).to_4d()).to_3d()
    o.location = p
    o.rotation_euler = (t - p).to_track_quat("-Z", "Y").to_euler()


def portrait(scene, cam, name, objs, background):
    rgb = tuple(srgb(((background >> s) & 255) / 255) for s in (16, 8, 0))
    world = scene.world
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (*rgb, 1)
    bg.inputs["Strength"].default_value = 0.55
    look_at(cam, (0.4, 1.72, 1.85), (0, 1.56, 0))
    scene.render.filepath = os.path.join(PORTRAITS, f"{name}.png")
    bpy.ops.render.render(write_still=True)
    clear(objs)


def main():
    os.makedirs(MODELS, exist_ok=True)
    os.makedirs(PORTRAITS, exist_ok=True)
    scene, cam = setup_render()
    export("cub", cub())
    export("driver", seated(DRIVER, DRIVER_STYLE, DRIVE, "Driver"))
    export("scooter", scooter())
    export("cyclo", cyclo())
    for i, (look, st) in enumerate(RIDERS):
        export(f"rider_{i}", seated(look, st, SCOOT, detail=0.6))
    for i, (look, st) in enumerate(PEDESTRIANS):
        export(f"ped_{i}", [obj(figure_only(look, st), "Body")])
    for pid, look in personas():
        st = STYLE[pid]
        export(f"person_{pid}", person(look, st))
        export(f"seated_{pid}", pillion(look, st), animated=True)
        for mood in MOODS:
            portrait(scene, cam, pid if mood == "neutral" else f"{pid}_{mood}", person(look, dict(st, mood=mood), split=False), mix(look["shirt"], 0xfff6e8, 0.72))
    portrait(scene, cam, "driver", person(DRIVER, DRIVER_STYLE, split=False), 0xfbe7b0)
    for name, count, size in REPORT:
        print(f"ASSET {name}: {count} tris, {size / 1024:.1f} KB")


def figure_only(look, st):
    m = Mesh(0.55)
    figure(m, look, st, STAND)
    return m


main()
