import * as THREE from 'three/webgpu';
import { CELL, ORIGIN, ROAD, cellAt, chanceAt, lineAt } from './city';

/** The shape of a ramp: metres up and down, along the flat top, across and high. */
export const RAMP = { run: 2.6, top: 0.6, wide: 1.6, high: 0.6 };
/** The share of street stretches that have one, and how far from the middle of the block it may stand. */
const SHARE = 0.2;
const OFF = 5;
const TYRE = 0.12;
/** Higher than this a wheel does not climb the side of a ramp. */
const STEP = 0.2;
/** How far to the side other riders pass a ramp, and how early they move over. */
const BERTH = 2.1;
const EARLY = 16;

export interface Ramp {
  x: number;
  z: number;
  /** Whether its street runs along z. */
  north: boolean;
}

const line = (i: number) => ORIGIN + i * CELL;
const ramps = new Map<number, Ramp | undefined>();
/** The main street, where every shift starts: how often its ramps come back, and on which stretches. */
const MAIN = { line: 4, every: 8, on: [1, 5] };

/** The ramp on one stretch of street, if there is one: street `i`, from its crossing `j` to the next. */
export function rampOf(north: boolean, i: number, j: number) {
  const key = ((i + 0x4000) * 0x8000 + j + 0x4000) * 2 + +north;
  if (!ramps.has(key)) {
    const chance = chanceAt(i, j, north ? 11 : 12);
    const along = line(j + 0.5) + (chance() * 2 - 1) * OFF;
    const has = north && i === MAIN.line ? MAIN.on.includes(((j % MAIN.every) + MAIN.every) % MAIN.every) : chance() < SHARE;
    ramps.set(key, has ? (north ? { x: line(i), z: along, north } : { x: along, z: line(i), north }) : undefined);
  }
  return ramps.get(key);
}

/** The ramp on the stretch of street under a place, if there is one. */
export function rampOn(x: number, z: number) {
  const [i, j] = [lineAt(x), lineAt(z)];
  const north = Math.abs(x - line(i)) < ROAD / 2;
  if (north === Math.abs(z - line(j)) < ROAD / 2) return undefined;
  return north ? rampOf(true, i, cellAt(z)) : rampOf(false, j, cellAt(x));
}

export interface Deck {
  /** How high the boards lie here. */
  high: number;
  /** How steeply they rise along the street, towards +x or +z. */
  slope: number;
  /** The ramp whose side wall stands right here, for whoever comes from beside it. */
  beside: Ramp | null;
}

/** What a wheel stands on at a place on the road. */
export function deckAt(x: number, z: number, out: Deck): Deck {
  Object.assign(out, { high: 0, slope: 0, beside: null });
  const ramp = rampOn(x, z);
  if (!ramp) return out;
  const along = ramp.north ? z - ramp.z : x - ramp.x;
  const across = Math.abs(ramp.north ? x - ramp.x : z - ramp.z);
  const down = Math.abs(along) - RAMP.top / 2;
  if (down >= RAMP.run) return out;
  const high = RAMP.high * Math.min(1, 1 - down / RAMP.run);
  if (across > RAMP.wide / 2 + TYRE) {
    if (high > STEP) out.beside = ramp;
    return out;
  }
  out.high = high;
  if (down > 0) out.slope = (-Math.sign(along) * RAMP.high) / RAMP.run;
  return out;
}

/** Puts whoever rides into the side of a ramp back beside it. */
export function putBeside(p: THREE.Vector3, ramp: Ramp) {
  const axis = ramp.north ? 'x' : 'z';
  p[axis] = ramp[axis] + Math.sign(p[axis] - ramp[axis] || 1) * (RAMP.wide / 2 + TYRE + 0.02);
}

/** Lets other riders move over in time for a ramp. */
export function passRamp(p: THREE.Vector3, dt: number) {
  const ramp = rampOn(p.x, p.z);
  if (!ramp || Math.abs(ramp.north ? p.z - ramp.z : p.x - ramp.x) > EARLY) return;
  const axis = ramp.north ? 'x' : 'z';
  const across = p[axis] - ramp[axis];
  if (Math.abs(across) < BERTH) p[axis] += Math.sign(across) * Math.min(BERTH - Math.abs(across), 0.9 * dt);
}
