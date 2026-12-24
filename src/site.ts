import * as THREE from 'three/webgpu';
import { COATS } from './assets';
import { blockCenter, chanceAt } from './city';
import type { Passer, Pavement } from './crowd';
import type { Decor } from './levels';
import type { Place } from './nav';

/** The boxes of a block come in layers, and each layer is drawn as one. */
export const LAYERS = ['walks', 'kerb', 'lines', 'lawn', 'slabs', 'houses', 'trim', 'signs'] as const;
export type Layer = (typeof LAYERS)[number];

/** One thing from the street's models: its place and turn, its size, its dye and the colour of its lamps. */
export interface Copy {
  kind: string;
  data: number[];
}

/** Things that stand together and are shown or skipped as one. */
export interface Cluster extends Place {
  copies: Copy[];
  /** Only out for this occasion. */
  decor?: Decor;
  /** The share of the usual distance from which on the simple shapes will do. */
  near?: number;
  /** Left out where the picture has to be simple. */
  extra?: boolean;
}

/** Something that takes up room on one side of a block: n is metres out from its middle, t is metres along the kerb. */
export interface Thing {
  n: number;
  t: number;
  r: number;
  /** Only out for this occasion. */
  decor?: Decor;
}

/** What stops a bike. A camera looks over it if it is low. */
interface Solid extends Place {
  low?: boolean;
}

/** A piece of ground that is full of houses, or a bench or a hedge: its middle and how far it reaches from there. */
export interface Wall extends Solid {
  wide: number;
  long: number;
}

/** Something round. */
export interface Post extends Solid {
  r: number;
}

/** Everything on one block of the city and on the two streets at its near corner. */
export interface Block extends Place {
  boxes: Record<Layer, Float32Array>;
  clusters: Cluster[];
  sides: Pavement[];
  walls: Wall[];
  solids: Post[];
  /** Hedges and flower beds, which slow a bike down but do not stop it. */
  plants: Wall[];
  passers: Passer[];
}

export type Dye = readonly number[];
export type At = (n: number, t: number) => readonly [x: number, z: number];

/** A straight line that things stand along: the place it is measured from, and the way out from there. */
export interface Front extends Place {
  nx: number;
  nz: number;
}
export const along = ({ x, z, nx, nz }: Front): At => (n, t) => [x + nx * n - nz * t, z + nz * n + nx * t];

export const dyes = (...hex: number[]): Dye[] => hex.map((h) => new THREE.Color(h).toArray());
export const CLOTHS = dyes(0x9c1f22, 0x1f6b55, 0x24508a, 0xb9781d, 0x2e7d8c, 0x7c2b3c, 0xa33a1e);
export const BULBS = dyes(0xffb867, 0xffd19a, 0xffe6c4, 0xe3ecff);
export const LACQUERS: Dye[] = COATS.map((c) => c.toArray());
export const SODIUM: Dye = [1, 0.7, 0.38];
export const WHITE: Dye = [1, 1, 1];
export const DARK: Dye = [0, 0, 0];
/** A lamp in a dye that burns only at night, so bright. */
export const atNight = (dye: Dye, strength: number): Dye => dye.map((v) => -v * strength);

/** A block while it is being built. */
export class Site {
  readonly middle: THREE.Vector3;
  readonly chance: () => number;
  /** A chance of its own for what occasions bring, so that the houses stay the same for all of them. */
  readonly festive: () => number;
  readonly boxes = Object.fromEntries(LAYERS.map((l) => [l, [] as number[]])) as Record<Layer, number[]>;
  readonly clusters: Cluster[] = [];
  readonly walls: Wall[] = [];
  readonly solids: Post[] = [];
  readonly plants: Wall[] = [];
  readonly passers: Passer[] = [];
  private first: number;

  constructor(bi: number, bj: number) {
    this.first = (bi * 7 + bj * 3) & 1023;
    this.middle = blockCenter(bi, bj);
    this.chance = chanceAt(bi, bj, 1);
    this.festive = chanceAt(bi, bj, 2);
  }

  pick<T>(from: readonly T[]) {
    return from[Math.floor(this.chance() * from.length)];
  }

  box(layer: Layer, [x, z]: readonly [number, number], y: number, wide: number, tall: number, deep: number, yaw = 0, more: Dye = []) {
    this.boxes[layer].push(x, y, z, yaw, wide, tall, deep, ...more);
  }

  /** A place for things that belong together. */
  stand([x, z]: readonly [number, number], more: Partial<Cluster> = {}) {
    const cluster: Cluster = { x, z, copies: [], ...more };
    this.clusters.push(cluster);
    return cluster;
  }

  /** Brings somebody here. Neighbours never look the same. */
  bring(who: Omit<Passer, 'look'>) {
    this.passers.push({ ...who, look: this.first + this.passers.length });
  }

  put(cluster: Cluster, kind: string, [x, z]: readonly [number, number], y: number, yaw: number, size: Dye = WHITE, dye: Dye = WHITE, lamp: Dye = DARK) {
    cluster.copies.push({ kind, data: [x, y, z, yaw, ...size, ...dye, ...lamp] });
  }
}
