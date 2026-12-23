import * as THREE from 'three/webgpu';

export const CELL = 48;
export const ROAD = 12;
export const GRID = 8;
export const HALF_BLOCK = (CELL - ROAD) / 2;
export const LOT = HALF_BLOCK - 3;
export const ORIGIN = -(CELL * GRID) / 2;
export const KERB = 0.22;
export const LIMIT = ROAD / 2 - 0.6;

export const SIDES: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function makeRng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const nodePos = (i: number, j: number, out = new THREE.Vector3()) => out.set(ORIGIN + i * CELL, 0, ORIGIN + j * CELL);
export const blockCenter = (bi: number, bj: number, out = new THREE.Vector3()) => out.set(ORIGIN + (bi + 0.5) * CELL, 0, ORIGIN + (bj + 0.5) * CELL);

/** Height of the ground under a point: raised on the pavement, zero on the road. */
export function groundHeight(x: number, z: number) {
  const inset = (v: number) => Math.abs((((v - ORIGIN) % CELL) + CELL) % CELL - CELL / 2);
  return Math.max(inset(x), inset(z)) < HALF_BLOCK - 0.1 ? KERB : 0;
}

export interface Spot {
  pos: THREE.Vector3;
  curb: THREE.Vector3;
  facing: number;
}

export function randomSpot(rand = Math.random): Spot {
  const c = blockCenter(Math.floor(rand() * GRID), Math.floor(rand() * GRID));
  const [nx, nz] = SIDES[Math.floor(rand() * 4)];
  const t = (rand() * 2 - 1) * (LOT - 4);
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

/** Points at the nearest shop door and returns how many metres of open ground lie before its wall. */
export function nearestDoor(p: THREE.Vector3, out: THREE.Vector3) {
  const near = (v: number) => ORIGIN + (THREE.MathUtils.clamp(Math.floor((v - ORIGIN) / CELL), 0, GRID - 1) + 0.5) * CELL;
  const x = near(p.x);
  const z = near(p.z);
  const inside = LOT - 1;
  out.set(x + THREE.MathUtils.clamp(p.x - x, -inside, inside), 0, z + THREE.MathUtils.clamp(p.z - z, -inside, inside));
  return Math.max(Math.abs(p.x - x), Math.abs(p.z - z)) - LOT;
}

export function addSolid(x: number, z: number, r: number) {
  const bi = Math.floor((x - ORIGIN) / CELL);
  const bj = Math.floor((z - ORIGIN) / CELL);
  if (bi >= 0 && bj >= 0 && bi < GRID && bj < GRID) solids[bi * GRID + bj].push({ x, z, r });
}
