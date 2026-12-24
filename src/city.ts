import * as THREE from 'three/webgpu';

export const CELL = 48;
export const ROAD = 12;
export const HALF_BLOCK = (CELL - ROAD) / 2;
export const LOT = HALF_BLOCK - 3;
export const ORIGIN = -CELL * 4;
export const KERB = 0.22;
export const LIMIT = ROAD / 2 - 0.6;
/** Half the width of an alley between the houses of a block. */
export const ALLEY = 2.6;

export const SIDES: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function makeRng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The chance that belongs to one place of the endless city, the same at every visit and for everybody. */
export const chanceAt = (i: number, j: number, what: number) => makeRng(Math.imul(i, 0x27d4eb2f) ^ Math.imul(j, 0x165667b1) ^ Math.imul(what, 0x1b873593));

/** The street nearest to a coordinate, and the block that it lies in. */
export const lineAt = (v: number) => Math.round((v - ORIGIN) / CELL);
export const cellAt = (v: number) => Math.floor((v - ORIGIN) / CELL);
/** How far a coordinate is from the middle of its block. */
export const inCell = (v: number) => v - ORIGIN - (cellAt(v) + 0.5) * CELL;

export const nodePos = (i: number, j: number, out = new THREE.Vector3()) => out.set(ORIGIN + i * CELL, 0, ORIGIN + j * CELL);
export const blockCenter = (bi: number, bj: number, out = new THREE.Vector3()) => out.set(ORIGIN + (bi + 0.5) * CELL, 0, ORIGIN + (bj + 0.5) * CELL);

/** Height of the ground under a point: raised on the pavement, zero on the road. */
export const groundHeight = (x: number, z: number) => (Math.max(Math.abs(inCell(x)), Math.abs(inCell(z))) < HALF_BLOCK - 0.1 ? KERB : 0);

/** What fills a block: houses all round, houses with an alley between them along x or z, or open ground. */
export const PLAN = { houses: 0, alleyX: 1, alleyZ: 2, park: 3, square: 4 } as const;

/** The plan starts anew after so many blocks. What stands on them does not. */
export const TOWN = 64;
/** The share of all blocks that is open ground, how much of that is parks, and the share of the others that has an alley. */
const OPEN = 0.12;
const GREEN = 0.6;
const THROUGH = 0.55;
const town = new Uint8Array(TOWN * TOWN);
const at = (bi: number, bj: number) => (bi & (TOWN - 1)) * TOWN + (bj & (TOWN - 1));
export const planOf = (bi: number, bj: number) => town[at(bi, bj)];
export const isOpen = (bi: number, bj: number) => planOf(bi, bj) >= PLAN.park;
/** How far the alley of a block runs from its middle: just so far that the lamp post there stands at its corner. */
export const alleyOf = (bi: number, bj: number) => ((bi * 5 + bj * 3) & 2 ? 2.2 : -2.2);
/** The lamps in parks and on squares, and those that hang in alleys: how far they are from the middle of the block, and how high. */
export const LIGHTS = { park: { off: 5.6, y: 3.2 }, alley: { off: 8, y: 4.1 } };

/** Draws up the plan: open ground here and there, never side by side, and alleys through many of the other blocks. */
function draft(chance: () => number) {
  const some = () => Math.floor(chance() * TOWN);
  for (let left = Math.round(town.length * OPEN); left > 0; ) {
    const [bi, bj] = [some(), some()];
    if ([-1, 0, 1].some((i) => [-1, 0, 1].some((j) => isOpen(bi + i, bj + j)))) continue;
    town[at(bi, bj)] = chance() < GREEN ? PLAN.park : PLAN.square;
    left--;
  }
  town.forEach((plan, k) => {
    if (plan === PLAN.houses && chance() < THROUGH) town[k] = chance() < 0.5 ? PLAN.alleyX : PLAN.alleyZ;
  });
}
draft(makeRng(9495));

/** Whether houses cover a place that is given in metres from the middle of its block. `rim` moves their walls in. */
export function covered(bi: number, bj: number, x: number, z: number, rim = 0) {
  if (Math.max(Math.abs(x), Math.abs(z)) > LOT - rim) return false;
  const plan = planOf(bi, bj);
  return plan === PLAN.houses || (plan < PLAN.park && Math.abs((plan === PLAN.alleyX ? z : x) - alleyOf(bi, bj)) > ALLEY + rim);
}
