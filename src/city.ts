import * as THREE from 'three/webgpu';
import { Boxes } from './mesh';

export const CELL = 48;
export const ROAD = 12;
export const GRID = 8;
export const HALF_BLOCK = (CELL - ROAD) / 2;
export const LOT = HALF_BLOCK - 3;
export const ORIGIN = -(CELL * GRID) / 2;
export const LIMIT = ROAD / 2 - 0.6;

const PASTELS = [0xf4d47c, 0x7cc8bd, 0xf2a9b8, 0xb9dfa6, 0xf6e3c0, 0xf5b98a, 0x9cc3e6, 0xe9b7d8, 0xf0e68c];
const AWNINGS = [0xd8433b, 0x2f8f5b, 0x2c6fb0, 0xe6a82e, 0xcc5a8a, 0x1f9aa0];
const SIDES: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function makeRng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const nodePos = (i: number, j: number, out = new THREE.Vector3()) => out.set(ORIGIN + i * CELL, 0, ORIGIN + j * CELL);
const blockCenter = (bi: number, bj: number, out = new THREE.Vector3()) => out.set(ORIGIN + (bi + 0.5) * CELL, 0, ORIGIN + (bj + 0.5) * CELL);

export interface Spot {
  pos: THREE.Vector3;
  curb: THREE.Vector3;
  facing: number;
}

export function randomSpot(): Spot {
  const c = blockCenter(Math.floor(Math.random() * GRID), Math.floor(Math.random() * GRID));
  const [nx, nz] = SIDES[Math.floor(Math.random() * 4)];
  const t = (Math.random() * 2 - 1) * (LOT - 4);
  const at = (d: number) => new THREE.Vector3(c.x + nx * d - nz * t, 0, c.z + nz * d + nx * t);
  return { pos: at(LOT + 1.6), curb: at(HALF_BLOCK + 2.5), facing: Math.atan2(nx, nz) };
}

const solids: { x: number; z: number; r: number }[][] = Array.from({ length: GRID * GRID }, () => []);

export function collideCity(p: THREE.Vector3, r: number) {
  let hit = false;
  const lo = ORIGIN - LIMIT;
  const hi = ORIGIN + GRID * CELL + LIMIT;
  if (p.x < lo || p.x > hi || p.z < lo || p.z > hi) {
    p.x = THREE.MathUtils.clamp(p.x, lo, hi);
    p.z = THREE.MathUtils.clamp(p.z, lo, hi);
    hit = true;
  }
  const bi = THREE.MathUtils.clamp(Math.floor((p.x - ORIGIN) / CELL), 0, GRID - 1);
  const bj = THREE.MathUtils.clamp(Math.floor((p.z - ORIGIN) / CELL), 0, GRID - 1);
  const c = blockCenter(bi, bj);
  const dx = p.x - c.x;
  const dz = p.z - c.z;
  const e = LOT + r;
  if (Math.abs(dx) < e && Math.abs(dz) < e) {
    if (e - Math.abs(dx) < e - Math.abs(dz)) p.x = c.x + Math.sign(dx) * e;
    else p.z = c.z + Math.sign(dz) * e;
    hit = true;
  }
  for (const s of solids[bi * GRID + bj]) {
    const ox = p.x - s.x;
    const oz = p.z - s.z;
    const d = Math.hypot(ox, oz);
    const min = s.r + r;
    if (d < min && d > 0.001) {
      p.x = s.x + (ox / d) * min;
      p.z = s.z + (oz / d) * min;
      hit = true;
    }
  }
  return hit;
}

export function addSolid(x: number, z: number, r: number) {
  const bi = Math.floor((x - ORIGIN) / CELL);
  const bj = Math.floor((z - ORIGIN) / CELL);
  if (bi >= 0 && bj >= 0 && bi < GRID && bj < GRID) solids[bi * GRID + bj].push({ x, z, r });
}

export function buildCity(scene: THREE.Scene) {
  const rng = makeRng(7);
  const pick = <T,>(a: T[]) => a[Math.floor(rng() * a.length)];

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), new THREE.MeshStandardMaterial({ color: 0x3a3b40, roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const walks = new Boxes();
  const houses = new Boxes();
  const trim = new Boxes();
  const paint = new Boxes();
  const tint = new THREE.Color();

  for (let i = 0; i <= GRID; i++) {
    const a = nodePos(i, 0);
    for (let k = 0; k < GRID; k++) {
      for (let s = ROAD / 2 + 2; s < CELL - ROAD / 2 - 2; s += 5) {
        const along = ORIGIN + k * CELL + s;
        paint.add(a.x, 0.01, along, 0.18, 0.02, 2.2, 0xeee4c4);
        paint.add(along, 0.01, a.x, 2.2, 0.02, 0.18, 0xeee4c4);
      }
    }
  }

  for (let i = 0; i <= GRID; i++) {
    for (let j = 0; j <= GRID; j++) {
      const n = nodePos(i, j);
      for (const [dx, dz] of SIDES) {
        const ni = i + dx;
        const nj = j + dz;
        if (ni < 0 || nj < 0 || ni > GRID || nj > GRID) continue;
        const cx = n.x + dx * (ROAD / 2 + 1.6);
        const cz = n.z + dz * (ROAD / 2 + 1.6);
        for (let s = -ROAD / 2 + 0.8; s < ROAD / 2; s += 1.3) {
          if (dx !== 0) paint.add(cx, 0.012, cz + s, 2.6, 0.02, 0.6, 0xf4f1e8);
          else paint.add(cx + s, 0.012, cz, 0.6, 0.02, 2.6, 0xf4f1e8);
        }
      }
    }
  }

  for (let bi = -1; bi <= GRID; bi++) {
    for (let bj = -1; bj <= GRID; bj++) {
      const c = blockCenter(bi, bj);
      walks.add(c.x, 0, c.z, HALF_BLOCK * 2, 0.22, HALF_BLOCK * 2, 0xc4baa8);
      houses.add(c.x, 0, c.z, LOT * 2 - 12, 5, LOT * 2 - 12, 0x8d877b);
      for (const [nx, nz] of SIDES) {
        const tx = -nz;
        const tz = nx;
        let s = -LOT;
        while (s < LOT - 2) {
          let w = 3.4 + rng() * 3;
          if (s + w > LOT) w = LOT - s;
          const depth = 7 + rng() * 5;
          const h = 6 + rng() * 9 + (rng() < 0.12 ? 9 : 0);
          const mid = s + w / 2;
          const along = (d: number) => [c.x + nx * d + tx * mid, c.z + nz * d + tz * mid] as const;
          const size = (n: number, t: number): [number, number] => (nx !== 0 ? [n, t] : [t, n]);
          tint.setHex(pick(PASTELS)).offsetHSL((rng() - 0.5) * 0.04, 0, (rng() - 0.5) * 0.08);
          const [hx, hz] = along(LOT - depth / 2);
          const [hsx, hsz] = size(depth, w - 0.08);
          houses.add(hx, 0, hz, hsx, h, hsz, tint.getHex());
          const [fx, fz] = along(LOT + 0.04);
          const [osx, osz] = size(0.1, w * 0.78);
          trim.add(fx, 0.2, fz, osx, 2.5, osz, 0x24211f);
          const [ax, az] = along(LOT + 0.8);
          const [asx, asz] = size(1.6, w * 0.92);
          trim.add(ax, 2.9, az, asx, 0.14, asz, pick(AWNINGS));
          const [gx, gz] = along(LOT + 0.12);
          const [gsx, gsz] = size(0.16, w * 0.72);
          trim.add(gx, 3.45, gz, gsx, 0.8, gsz, pick([0xc0262d, 0xf2c230, 0x1d5fa8, 0xffffff, 0x2a9d58]));
          for (let y = 5; y < h - 1.8; y += 3.2) {
            const [wsx, wsz] = size(0.12, w * 0.5);
            trim.add(fx, y, fz, wsx, 1.6, wsz, 0x31474f);
            const [bsx, bsz] = size(0.7, w * 0.62);
            const [rx, rz] = along(LOT + 0.35);
            trim.add(rx, y - 0.25, rz, bsx, 0.12, bsz, 0xe6e0d4);
          }
          s += w;
        }
      }
    }
  }

  walks.build(scene);
  houses.build(scene, true);
  trim.build(scene);
  paint.build(scene, false, new THREE.MeshStandardMaterial({ roughness: 0.9 }));
  return rng;
}
