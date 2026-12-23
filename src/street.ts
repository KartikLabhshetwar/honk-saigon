import * as THREE from 'three/webgpu';
import { abs, attribute, float, floor, fract, hash, luminance, mix, mx_noise_float, positionWorld, normalWorldGeometry, smoothstep, step, uv, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Assets } from './assets';
import { CELL, GRID, HALF_BLOCK, LOT, ORIGIN, ROAD, SIDES, addSolid, blockCenter, makeRng, nodePos } from './city';
import { Crowd, type Passer, type Pavement } from './crowd';
import { cellColor, mood, paint, strokes, toon } from './look';
import { Boxes, bx, cyl, model, sph, vertexMat, type Part } from './mesh';

const WALLS = [0xf6e7c7, 0xf5bb3e, 0xa2ccbf, 0xec8167, 0xa7d7c7, 0x517e92];
const AWNINGS = [0xc8202f, 0x1f8f74, 0x1c4fa1, 0xf0a11e, 0xc8202f, 0x2b7f9a];
const PARKED = [0xc8202f, 0x1c4fa1, 0xf4efe2, 0x1f8f74, 0xf0a11e, 0x3a2b45];
const NEON = [0xff4a3d, 0xffb43a, 0x3fd0ff, 0x58f0b0, 0xff6fae];
const SIGN_PAINT: [string, string][] = [['#c8202f', '#ffe9bd'], ['#1c4fa1', '#fff3d6'], ['#1f8f74', '#fff3d6'], ['#ffb020', '#5a1420'], ['#fff1d6', '#c8202f'], ['#2a1430', '#ffb020']];
const SHOP_SIGNS = [
  ['BÁNH MÌ LAN', 'BÁNH MÌ 37'],
  ['TRÁI CÂY TƯƠI', 'SINH TỐ MÁT'],
  ['CÀ PHÊ SÀI GÒN', 'CÀ PHÊ SỮA ĐÁ'],
  ['PHỞ BẢO', 'PHỞ GÀ NGON'],
  ['SỬA XE TUẤN', 'RỬA XE'],
  ['VẢI LỤA HOA', 'MAY ÁO DÀI'],
  ['ĐÈN LỒNG', 'QUÀ TẾT'],
  ['TẠP HÓA MAI', 'TẠP HÓA TÚ'],
];
const BLADES = ['PHỞ', 'CÀ PHÊ', 'KARAOKE', 'BIA HƠI', 'LẨU', 'CHÈ', 'HỚT TÓC', 'KHÁCH SẠN'];
const SHOP_H = 3.7;
const FLOOR_H = 3.4;
const EDGE = HALF_BLOCK - 0.7;

type Cell = [number, number, number, number];

function cellOf(cols: number, rows: number, i: number, flip = false): Cell {
  const pad = 0.0015;
  const u = (i % cols) / cols + pad;
  const v = 1 - (Math.floor(i / cols) + 1) / rows + pad;
  const w = 1 / cols - pad * 2;
  return flip ? [u + w, v, -w, 1 / rows - pad * 2] : [u, v, w, 1 / rows - pad * 2];
}

/** Collects instanced panels that each show one cell of a painted atlas. */
class Panels {
  private boxes = new Boxes();
  private cells: number[] = [];
  private tones: number[] = [];

  add(x: number, y: number, z: number, w: number, h: number, yaw: number, cell: Cell, tone: number, tint = 0xffffff) {
    this.boxes.add(x, y, z, w, h, 1, tint, yaw);
    this.cells.push(...cell);
    this.tones.push(tone);
  }

  build(scene: THREE.Scene, material: THREE.Material, geometry: THREE.BufferGeometry = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), shadow = false) {
    return this.boxes.build(scene, shadow, material, geometry, { cell: { data: this.cells, size: 4 }, tone: { data: this.tones, size: 1 } });
  }
}

function facade(map: THREE.Texture, kind: 'shop' | 'floor' | 'sign' | 'neon') {
  const m = toon({ side: kind === 'neon' ? THREE.DoubleSide : THREE.FrontSide });
  const c: any = cellColor(map);
  const tone: any = attribute('tone', 'float');
  m.colorNode = c.rgb.mul(strokes(false, 0.16, kind === 'floor' ? 0.2 : 0.08));
  if (kind === 'shop') m.emissiveNode = c.rgb.mul(mix(float(0.26), tone.mul(0.55).add(0.35), mood.night));
  else if (kind === 'sign') m.emissiveNode = c.rgb.mul(mix(float(0.1), tone.mul(0.8), mood.night));
  else if (kind === 'neon') m.emissiveNode = c.rgb.mul(mix(float(0.12), float(1.35), mood.night));
  else {
    const pane = float(1).sub(smoothstep(0.012, 0.05, luminance(c.rgb)));
    m.emissiveNode = vec3(1, 0.58, 0.2).mul(pane).mul(step(0.45, tone)).mul(mood.night).mul(0.9);
  }
  return m;
}

function lettering(rows: { text: string; back: string; front: string }[], cols: number, w: number, h: number, stacked: boolean) {
  const cv = document.createElement('canvas');
  const lines = Math.ceil(rows.length / cols);
  cv.width = cols * w;
  cv.height = lines * h;
  const g = cv.getContext('2d')!;
  rows.forEach((r, i) => {
    const x = (i % cols) * w;
    const y = Math.floor(i / cols) * h;
    g.fillStyle = r.back;
    g.fillRect(x, y, w, h);
    g.strokeStyle = r.front;
    g.lineWidth = 5;
    g.strokeRect(x + 9, y + 9, w - 18, h - 18);
    g.fillStyle = r.front;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (stacked) {
      const letters = [...r.text.replace(' ', '')];
      const step = Math.min((h - 50) / letters.length, w * 0.9);
      g.font = `${step * 0.86}px Bungee`;
      letters.forEach((ch, k) => g.fillText(ch, x + w / 2, y + h / 2 + (k - (letters.length - 1) / 2) * step + step * 0.06));
    } else {
      let size = h * 0.56;
      g.font = `${size}px Bungee`;
      size *= Math.min(1, (w - 60) / g.measureText(r.text).width);
      g.font = `${size}px Bungee`;
      g.fillText(r.text, x + w / 2, y + h / 2 + size * 0.05);
    }
  });
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

function awningGeometry() {
  const pos: number[] = [];
  const uvs: number[] = [];
  const put = (x: number, y: number, z: number) => {
    pos.push(x - 0.5, y, z);
    uvs.push(x, 0);
  };
  const quad = (a: number[], b: number[], c: number[], d: number[]) => [a, b, c, a, c, d].forEach(([x, y, z]) => put(x, y, z));
  const steps = 24;
  for (let i = 0; i < steps; i++) {
    const a = i / steps;
    const b = (i + 1) / steps;
    quad([a, -0.55, 1.55], [b, -0.55, 1.55], [b, 0, 0], [a, 0, 0]);
    const drop = (t: number) => -0.55 - 0.16 - Math.abs(Math.sin(t * Math.PI * 8)) * 0.17;
    quad([a, drop(a), 1.58], [b, drop(b), 1.58], [b, -0.55, 1.55], [a, -0.55, 1.55]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}

function awningMaterial() {
  const m = toon({ side: THREE.DoubleSide });
  const dye: any = attribute('cell', 'vec4');
  const stripe = step(0.5, fract(uv().x.mul(dye.w)));
  m.colorNode = mix(dye.xyz, vec3(1, 0.88, 0.66), stripe).mul(strokes(false, 0.3, 0.2));
  return m;
}

function treeGeometry(rng: () => number, dark: number, mid: number, light: number, blossom: boolean) {
  const bark = 0x8a5c4c;
  const parts: Part[] = [cyl(0.24, 2.6, bark, 0, 1.3, 0, 0, 0.03, 0.17), cyl(0.36, 0.5, bark, 0, 0.2, 0, 0, 0, 0.2)];
  for (const [a, lean] of [[0.4, 0.55], [2.5, 0.6], [4.6, 0.5]]) {
    const len = 2.6;
    const g = new THREE.CylinderGeometry(0.07, 0.15, len, 7).translate(0, len / 2, 0).rotateZ(lean).rotateY(a);
    parts.push({ g, c: bark, x: 0, y: 2.4, z: 0 });
  }
  const clump = (r: number, c: number, x: number, y: number, z: number) => parts.push({ g: new THREE.SphereGeometry(r, 9, 6).scale(1, 0.62, 1), c, x, y, z });
  const ring = blossom ? 7 : 6;
  for (let i = 0; i < ring; i++) {
    const a = (i / ring) * Math.PI * 2 + rng() * 0.5;
    const d = 1.75 + rng() * 0.6;
    clump(1.15 + rng() * 0.35, dark, Math.cos(a) * d, 4.7 + rng() * 0.4, Math.sin(a) * d);
    clump(0.85 + rng() * 0.4, mid, Math.cos(a + 0.4) * d * 0.95, 5.3 + rng() * 0.4, Math.sin(a + 0.4) * d * 0.95);
  }
  clump(1.9, mid, 0, 5.6, 0);
  for (let i = 0; i < 5; i++) {
    const a = rng() * Math.PI * 2;
    clump(0.6 + rng() * 0.4, light, Math.cos(a) * 1.2, 6.2 + rng() * 0.35, Math.sin(a) * 1.2);
  }
  return model(parts);
}

function cartGeometry() {
  const parts: Part[] = [
    bx(1.7, 0.75, 1, 0x1f8f74, 0, 0.85, 0),
    bx(1.8, 0.08, 1.1, 0xfff1d6, 0, 1.26, 0),
    bx(1.5, 0.5, 0.7, 0x9fd6d2, 0, 1.55, 0),
    bx(1.6, 0.07, 0.8, 0xc8202f, 0, 1.83, 0),
    cyl(0.2, 0.34, 0xb8bec4, -0.45, 1.45, 0.1),
    ...[-0.4, -0.1, 0.2, 0.5].map((x, i) => sph(0.13, [0xf0a11e, 0xc8202f, 0x7fb04a, 0xf0a11e][i], x, 1.4, 0.38)),
    cyl(0.035, 2.4, 0x5a4636, 0.75, 1.9, -0.4),
  ];
  for (const x of [-0.62, 0.62]) for (const z of [-0.45, 0.45]) parts.push(cyl(0.26, 0.09, 0x2a2430, x, 0.28, z, Math.PI / 2, 0), cyl(0.1, 0.11, 0xfff1d6, x, 0.28, z, Math.PI / 2, 0));
  const wedges = 10;
  for (let i = 0; i < wedges; i++) {
    const g = new THREE.ConeGeometry(1.65, 0.6, 2, 1, true, (i / wedges) * Math.PI * 2, (Math.PI * 2) / wedges);
    parts.push({ g, c: i % 2 ? 0xfff1d6 : 0xc8202f, x: 0.2, y: 3.15, z: 0 });
  }
  for (const [x, z, c] of [[-1.5, 1.1, 0xc8202f], [-0.7, 1.5, 0x1c4fa1], [0.3, 1.4, 0xc8202f], [1.4, 1.1, 0x1f8f74]] as const) parts.push(cyl(0.24, 0.42, c, x, 0.21, z, 0, 0, 0.17));
  return model(parts);
}

function tankGeometry() {
  return model([
    ...[-0.35, 0.35].flatMap((x) => [-0.35, 0.35].map((z) => bx(0.08, 0.6, 0.08, 0x5a5560, x, 0.3, z))),
    cyl(0.62, 1.1, 0xc9d2d8, 0, 1.15, 0),
    cyl(0.64, 0.08, 0x8f9aa3, 0, 1.4, 0),
    { g: new THREE.SphereGeometry(0.62, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.45, 1), c: 0xc9d2d8, x: 0, y: 1.7, z: 0 },
  ]);
}

function plantsGeometry(rng: () => number) {
  const parts: Part[] = [];
  for (let i = 0; i < 5; i++) {
    const x = -1 + i * 0.5;
    parts.push(cyl(0.16, 0.3, [0xc8202f, 0xb5653a, 0x1c4fa1][i % 3], x, 0.15, 0, 0, 0, 0.2));
    parts.push({ g: new THREE.SphereGeometry(0.26 + rng() * 0.14, 6, 4).scale(1, 1.25, 1), c: [0x2f7f4f, 0x4f9a4a, 0x1f6f5a][i % 3], x, y: 0.55, z: 0 });
  }
  return model(parts);
}

const lanternGeometry = () =>
  mergeGeometries([
    new THREE.SphereGeometry(0.5, 9, 6).scale(1, 0.82, 1),
    new THREE.CylinderGeometry(0.2, 0.2, 0.12, 6).translate(0, 0.44, 0),
    new THREE.CylinderGeometry(0.2, 0.2, 0.12, 6).translate(0, -0.44, 0),
    new THREE.CylinderGeometry(0.03, 0.06, 0.42, 4).translate(0, -0.7, 0),
  ]);

function asphalt() {
  const m = toon();
  const p: any = positionWorld;
  const noise: any = mx_noise_float(p.mul(vec3(0.09, 1, 0.09)));
  const patch: any = step(0.32, mx_noise_float(p.mul(vec3(0.05, 1, 0.05)).add(40)));
  const grit = hash(floor(p.x.mul(14)).add(floor(p.z.mul(14)).mul(997))).sub(0.5).mul(0.1);
  const base = mix(vec3(0.115, 0.1, 0.135), vec3(0.085, 0.072, 0.105), patch).mul(noise.mul(0.22).add(1)).mul(grit.add(1)).mul(strokes(false, 0.06, 0.4));
  const pool = smoothstep(0.08, 0.16, noise).mul(mood.wet);
  const shine = mix(mood.horizon.mul(0.75), vec3(0.5, 0.16, 0.3), mood.night.mul(0.55));
  m.colorNode = mix(base.mul(mix(float(1), float(0.62), mood.wet)), shine, pool.mul(0.62));
  m.emissiveNode = shine.mul(pool).mul(mood.night).mul(0.22);
  return m;
}

function paving() {
  const m = toon();
  const p: any = positionWorld;
  const cell: any = p.xz.div(1.15);
  const f: any = fract(cell);
  const grout = step(0.045, f.x).mul(step(0.045, f.y));
  const id: any = hash(floor(cell.x).add(500).add(floor(cell.y).add(500).mul(1013)));
  const tile = mix(vec3(0.72, 0.42, 0.29), vec3(0.8, 0.56, 0.38), id).mul(mix(float(1), float(0.86), step(0.86, id)));
  const flat = mix(vec3(0.3, 0.17, 0.16), tile, grout);
  m.colorNode = mix(vec3(0.5, 0.42, 0.36), flat, step(0.6, abs(normalWorldGeometry.y))).mul(strokes(false, 0.2, 0.22)).mul(mix(float(1), float(0.72), mood.wet));
  return m;
}

function kerbs() {
  const m = toon();
  const p: any = positionWorld;
  m.colorNode = mix(vec3(0.58, 0.02, 0.035), vec3(1, 0.87, 0.67), step(0.5, fract(p.x.add(p.z).mul(0.36)))).mul(strokes(false, 0.3, 0.26));
  return m;
}

/** Builds every street, shophouse and prop, and returns the switches the levels use. */
export async function buildCity(scene: THREE.Scene, assets: Assets, coarse: boolean) {
  const [shopMap, floorMap] = await Promise.all([paint('shops.webp'), paint('floors.webp'), document.fonts.load('40px Bungee', 'HONK'), document.fonts.load('40px Bungee', 'PHỞ ĐÁ')]);
  const rng = makeRng(7);
  const pick = <T,>(a: T[]) => a[Math.floor(rng() * a.length)];

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600).rotateX(-Math.PI / 2), asphalt());
  ground.receiveShadow = true;
  scene.add(ground);

  const walks = new Boxes();
  const kerb = new Boxes();
  const houses = new Boxes();
  const trim = new Boxes();
  const lines = new Boxes();
  const roofs = new Boxes();
  const tanks = new Boxes();
  const plants = new Boxes();
  const shops = new Panels();
  const floors = new Panels();
  const signs = new Panels();
  const blades = new Panels();
  const awnings = new Panels();
  const tint = new THREE.Color();
  const dye = new THREE.Color();

  for (let i = 0; i <= GRID; i++) {
    const a = nodePos(i, 0);
    for (let k = 0; k < GRID; k++) {
      for (let s = ROAD / 2 + 2; s < CELL - ROAD / 2 - 2; s += 5) {
        const along = ORIGIN + k * CELL + s;
        lines.add(a.x, 0.01, along, 0.2, 0.02, 2.2, 0xffe3ad);
        lines.add(along, 0.01, a.x, 2.2, 0.02, 0.2, 0xffe3ad);
      }
    }
  }
  for (let i = 0; i <= GRID; i++) {
    for (let j = 0; j <= GRID; j++) {
      const n = nodePos(i, j);
      for (const [dx, dz] of SIDES) {
        if (i + dx < 0 || j + dz < 0 || i + dx > GRID || j + dz > GRID) continue;
        const cx = n.x + dx * (ROAD / 2 + 1.6);
        const cz = n.z + dz * (ROAD / 2 + 1.6);
        for (let s = -ROAD / 2 + 0.8; s < ROAD / 2; s += 1.3) {
          if (dx !== 0) lines.add(cx, 0.012, cz + s, 2.6, 0.02, 0.62, 0xfff1d6);
          else lines.add(cx + s, 0.012, cz, 0.62, 0.02, 2.6, 0xfff1d6);
        }
      }
    }
  }

  let shopCount = 0;
  for (let bi = -1; bi <= GRID; bi++) {
    for (let bj = -1; bj <= GRID; bj++) {
      const c = blockCenter(bi, bj);
      walks.add(c.x, 0, c.z, HALF_BLOCK * 2 - 0.3, 0.22, HALF_BLOCK * 2 - 0.3, 0xffffff);
      houses.add(c.x, 0, c.z, LOT * 2 - 12, 5, LOT * 2 - 12, 0x8d6a72);
      for (const [nx, nz] of SIDES) {
        const tx = -nz;
        const tz = nx;
        const yaw = Math.atan2(nx, nz);
        const at = (d: number, t: number) => [c.x + nx * d + tx * t, c.z + nz * d + tz * t] as const;
        const size = (n: number, t: number): [number, number] => (nx !== 0 ? [n, t] : [t, n]);
        const [kx, kz] = at(HALF_BLOCK - 0.15, 0);
        const [ksx, ksz] = size(0.34, HALF_BLOCK * 2);
        kerb.add(kx, 0, kz, ksx, 0.27, ksz, 0xffffff);
        let s = -LOT;
        while (s < LOT - 2) {
          let w = 3.7 + rng() * 1.5;
          if (s + w > LOT - 2) w = LOT - s;
          const mid = s + w / 2;
          s += w;
          const depth = 7 + rng() * 5;
          const levels = 1 + Math.floor(rng() * 3.2) + (rng() < 0.12 ? 2 : 0);
          const h = SHOP_H + levels * FLOOR_H + 0.35;
          const style = Math.floor(rng() * WALLS.length);
          const shade = 0.88 + rng() * 0.16;
          tint.setHex(WALLS[style]).multiplyScalar(shade);
          const wash = new THREE.Color(shade, shade * (0.94 + rng() * 0.08), shade * (0.9 + rng() * 0.14)).getHex();
          const [hx, hz] = at(LOT - depth / 2, mid);
          const [hsx, hsz] = size(depth, w - 0.06);
          houses.add(hx, 0, hz, hsx, h, hsz, tint.getHex());

          const kind = shopCount++ % 3 === 0 ? pick([1, 6, 2]) : Math.floor(rng() * 8);
          const [px, pz] = at(LOT + 0.03, mid);
          shops.add(px, 0.2, pz, w - 0.06, SHOP_H - 0.2, yaw, cellOf(4, 2, kind, rng() < 0.5), 0.3 + rng() * 0.7);
          for (let f = 0; f < levels; f++) {
            const y = SHOP_H + f * FLOOR_H;
            floors.add(px, y, pz, w - 0.06, FLOOR_H, yaw, cellOf(3, 2, style, rng() < 0.5), rng(), wash);
            if (f > 0 && style !== 2 && style !== 4) {
              const [bx0, bz0] = at(LOT + 0.3, mid);
              const [bsx, bsz] = size(0.6, (w - 0.06) * (style === 5 ? 0.34 : 0.8));
              trim.add(bx0, y + FLOOR_H * (style === 5 ? 0.15 : style === 3 ? 0.18 : 0.13), bz0, bsx, 0.13, bsz, 0xffefd0);
            }
          }
          const [lx, lz] = at(LOT + 0.1, mid);
          const [lsx, lsz] = size(0.28, w - 0.04);
          trim.add(lx, SHOP_H - 0.08, lz, lsx, 0.16, lsz, 0xffefd0);
          const [cx, cz] = at(LOT - 0.05, mid);
          const [csx, csz] = size(0.42, w);
          trim.add(cx, h - 0.1, cz, csx, 0.5, csz, tint.offsetHSL(0, 0, 0.06).getHex());

          const [sx, sz] = at(LOT + 0.26, mid);
          const [ssx, ssz] = size(0.2, w * 0.86);
          trim.add(sx, SHOP_H - 0.12, sz, ssx, 0.92, ssz, 0x2a1430);
          const [gx, gz] = at(LOT + 0.37, mid);
          signs.add(gx, SHOP_H - 0.09, gz, w * 0.84, 0.86, yaw, cellOf(2, 8, kind * 2 + (rng() < 0.5 ? 0 : 1)), 0.2 + rng() * 0.8);
          if (rng() < 0.84) {
            dye.setHex(pick(AWNINGS));
            const [ax, az] = at(LOT + 0.12, mid);
            awnings.add(ax, SHOP_H - 0.2, az, w * 0.96, 1, yaw, [dye.r, dye.g, dye.b, Math.round(w * 1.7)], 0);
          }
          if (rng() < 0.3) {
            const i = Math.floor(rng() * BLADES.length);
            const [vx, vz] = at(LOT + 0.85, mid + (rng() - 0.5) * w * 0.7);
            const by = SHOP_H + 0.9 + rng() * 0.6;
            const [bsx, bsz] = size(0.9, 0.16);
            trim.add(vx, by - 0.05, vz, bsx + 0.02, 2.7, bsz, 0x2a1430);
            for (const side of [0.09, -0.09]) blades.add(vx + tx * side, by, vz + tz * side, 0.82, 2.6, Math.atan2(tx * side, tz * side), cellOf(8, 1, i), 1);
          }
          const roof = rng();
          if (roof < 0.2) roofs.add(hx, h, hz, hsx * 0.98, 1.5, hsz * 0.98, pick([0xb5432f, 0xc4573a, 0x9f3a30]));
          else if (roof < 0.48) tanks.add(hx + rng() - 0.5, h, hz + rng() - 0.5, 1, 1, 1, pick([0xffffff, 0x8fc0dd, 0xffffff]));
          else if (roof < 0.66) {
            const [rx, rz] = at(LOT - 0.7, mid);
            plants.add(rx, h, rz, w / 3.4, 1.2, 1.2, 0xffffff, yaw);
          }
        }
      }
    }
  }

  const { festival, passers } = decorate(scene, rng, assets, coarse);
  walks.build(scene, false, paving());
  kerb.build(scene, false, kerbs());
  houses.build(scene, true);
  trim.build(scene, true);
  lines.build(scene, false);
  roofs.build(scene, true, toon(), new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0));
  tanks.build(scene, true, vertexMat(), tankGeometry());
  plants.build(scene, true, vertexMat(), plantsGeometry(rng));
  shops.build(scene, facade(shopMap, 'shop'));
  floors.build(scene, facade(floorMap, 'floor'));
  const names = SHOP_SIGNS.flat().map((text, i) => ({ text, back: SIGN_PAINT[(i * 5) % 6][0], front: SIGN_PAINT[(i * 5) % 6][1] }));
  signs.build(scene, facade(lettering(names, 2, 512, 112, false), 'sign'));
  const neon = BLADES.map((text, i) => ({ text, back: '#241030', front: hex(NEON[i % NEON.length]) }));
  blades.build(scene, facade(lettering(neon, 8, 160, 512, true), 'neon'));
  awnings.build(scene, awningMaterial(), awningGeometry(), true);
  const chunks = scene.children.filter((o) => o instanceof THREE.Group).flatMap((g) => g.children.filter((m) => m instanceof THREE.InstancedMesh));
  return {
    crowd: new Crowd(scene, passers, assets, coarse),
    setFestival: (on: boolean) => festival.forEach((m) => (m.visible = on)),
    cull: (eye: THREE.Vector3, reach: number) => {
      for (const c of chunks) c.visible = c.boundingSphere!.distanceToPoint(eye) < reach;
    },
  };
}

function decorate(scene: THREE.Scene, rng: () => number, assets: Assets, coarse: boolean) {
  const poles = new Boxes();
  const wires = new Boxes();
  const lanterns = new Boxes();
  const garlands = new Boxes();
  const strings = new Boxes();
  const carts = new Boxes();
  const flame = new Boxes();
  const shade = new Boxes();
  const parked = new Boxes();
  const passers: Passer[] = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const p0 = new THREE.Vector3();
  const p1 = new THREE.Vector3();
  const point = (out: THREE.Vector3, from: THREE.Vector3, to: THREE.Vector3, k: number, drop: number) => {
    out.lerpVectors(from, to, k).y -= drop * 4 * k * (1 - k);
    return out;
  };
  const sag = (into: Boxes, from: THREE.Vector3, to: THREE.Vector3, drop: number, thick = 0.05, steps = 5) => {
    for (let k = 0; k < steps; k++) into.segment(point(p0, from, to, k / steps, drop), point(p1, from, to, (k + 1) / steps, drop), thick, 0x2a1430);
  };

  for (let bi = 0; bi < GRID; bi++) {
    for (let bj = 0; bj < GRID; bj++) {
      const c = blockCenter(bi, bj);
      const sides = SIDES.map(([nx, nz]): Pavement => ({ center: c.clone(), nx, nz, things: [-EDGE, 0, EDGE].map((t) => ({ n: EDGE, t, r: 0.18 })), next: [] }));
      for (const on of sides) {
        const { nx, nz, things } = on;
        const facing = (x: number, z: number) => sides.find((s) => s.nx === x && s.nz === z)!;
        on.next = [facing(-nz, nx), facing(nz, -nx)];
        const tx = -nz;
        const tz = nx;
        const yaw = Math.atan2(nx, nz);
        const at = (n: number, t: number, y: number, out: THREE.Vector3) => out.set(c.x + nx * n + tx * t, y, c.z + nz * n + tz * t);
        const along = (p: THREE.Vector3) => (p.x - c.x) * tx + (p.z - c.z) * tz;
        for (const t of [-EDGE, 0]) {
          at(EDGE, t, 0, a);
          poles.add(a.x, 0, a.z, 0.28, 7.8, 0.28, 0xb7a79a);
          poles.add(a.x, 6.1, a.z, 0.62, 0.9, 0.5, 0x6d6470);
          poles.add(a.x, 7.1, a.z, nx !== 0 ? 0.14 : 1.7, 0.14, nx !== 0 ? 1.7 : 0.14, 0x6d6470);
          const strands = 3 + Math.floor(rng() * 3);
          for (let w = 0; w < strands; w++) sag(wires, at(EDGE, t, 6.4 + rng() * 1.1, a), at(EDGE, t + EDGE, 6.4 + rng() * 1.1, b), 0.5 + rng() * 1.1);
          if (rng() < 0.45) sag(wires, at(EDGE, t, 7, a), at(EDGE + ROAD + 1.4, t + (rng() - 0.5) * 6, 6.7, b), 0.8 + rng());
        }
        for (const t of [-EDGE * 0.52, EDGE * 0.48]) {
          if (rng() < 0.62) {
            at(EDGE - 0.35, t + (rng() - 0.5) * 2, 0.2, a);
            const s = 0.86 + rng() * 0.3;
            (rng() < 0.42 ? flame : shade).add(a.x, a.y, a.z, s, s, s, 0xffffff, rng() * 6.28);
            addSolid(a.x, a.z, 0.3);
            things.push({ n: EDGE - 0.35, t: along(a), r: 0.3 });
          }
          at(HALF_BLOCK, t * 1.15, 8.4, a);
          at(HALF_BLOCK + ROAD, t * 1.15, 8.4, b);
          sag(strings, a, b, 1.1, 0.04, 8);
          for (let k = 1; k < 7; k++) {
            point(p0, a, b, k / 7, 1.1);
            garlands.add(p0.x, p0.y - 0.36, p0.z, 0.62, 0.62, 0.62, k % 3 === 1 ? 0xffc23a : 0xf02a2a);
          }
        }
        for (let t = -LOT + 2; t < LOT - 2; t += 3 + rng() * 4) {
          if (rng() < 0.3) {
            at(LOT + 1.75, t, 2.3, a);
            lanterns.add(a.x, a.y, a.z, 0.6, 0.6, 0.6, rng() < 0.75 ? 0xe8261e : 0xffb52e);
          }
        }
        if (rng() < 0.32) {
          at(LOT + 1.3, (rng() - 0.5) * LOT * 1.4, 0.2, a);
          carts.add(a.x, a.y, a.z, 1, 1, 1, 0xffffff, yaw);
          addSolid(a.x, a.z, 1.3);
          things.push({ n: LOT + 1.3, t: along(a), r: 1.05 });
        }
        if (rng() < (coarse ? 0.35 : 0.8)) {
          const start = (rng() - 0.5) * LOT * 1.5;
          for (let k = 0; k < 2 + Math.floor(rng() * 2); k++) {
            at(LOT + 1.2, start + k * 0.85, 0.2, a);
            things.push({ n: LOT + 1.2, t: start + k * 0.85, r: 0.75 });
            parked.add(a.x, a.y, a.z, 1, 1, 1, PARKED[Math.floor(rng() * PARKED.length)], yaw + 0.35 + rng() * 0.12);
          }
        }
        for (let k = 0; k < (coarse ? 1 : 2); k++) {
          const n = LOT + 0.6 + rng() * 2;
          const t = (rng() - 0.5) * LOT * 1.8;
          const look = Math.floor(rng() * 1000);
          passers.push({ on, n, t, look, walks: rng() < 0.6, yaw: yaw + (rng() - 0.5) * 3 });
        }
      }
    }
  }
  poles.build(scene, true);
  wires.build(scene, false);
  const silk = toon();
  silk.emissiveNode = vec3(0.12, 0.012, 0.008).add(vec3(0.5, 0.045, 0.012).mul(mood.night));
  lanterns.build(scene, false, silk, lanternGeometry());
  carts.build(scene, true, vertexMat(), cartGeometry());
  flame.build(scene, true, vertexMat(), treeGeometry(rng, 0x3b8a4c, 0xe5402a, 0xff8a3a, true));
  shade.build(scene, true, vertexMat(), treeGeometry(rng, 0x2c7a52, 0x4f9f4c, 0x9cc654, false));
  parked.build(scene, true, vertexMat(), assets.parked);
  const festive = toon();
  festive.emissiveNode = vec3(0.16, 0.02, 0.01).add(vec3(0.55, 0.06, 0.015).mul(mood.night));
  return { festival: [garlands.build(scene, false, festive, lanternGeometry()), strings.build(scene, false)], passers };
}
