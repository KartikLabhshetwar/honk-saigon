import * as THREE from 'three/webgpu';
import { COATS } from './assets';
import { ALLEY, CELL, HALF_BLOCK, KERB, LOT, PLAN, ROAD, SIDES, alleyOf, blockCenter, cellAt, chanceAt, covered, inCell, isOpen, nodePos, planOf } from './city';
import type { Passer, Pavement } from './crowd';
import type { Decor } from './levels';
import type { Place } from './nav';
import { rampOf } from './ramps';

/** The boxes of a block come in layers, and each layer is drawn as one. */
export const LAYERS = ['walks', 'kerb', 'lines', 'houses', 'trim', 'signs'] as const;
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

/** A piece of a block that is full of houses: its middle and how far it reaches from there. */
interface Wall extends Place {
  wide: number;
  long: number;
}

/** Everything on one block of the city and on the two streets at its near corner. */
export interface Block extends Place {
  boxes: Record<Layer, Float32Array>;
  clusters: Cluster[];
  sides: Pavement[];
  walls: Wall[];
  /** Round things that stop a bike. */
  solids: (Place & { r: number })[];
  passers: Passer[];
}

/** What the city is dressed up for right now. */
export const occasion: { now?: Decor } = {};
/** Whether a thing stands there today. */
export const isOut = ({ decor }: Thing) => !decor || decor === occasion.now;

type Dye = readonly number[];
const dyes = (...hex: number[]): Dye[] => hex.map((h) => new THREE.Color(h).toArray());
const PAINTS = dyes(0xe6d6a8, 0xdfbf6a, 0xded8c6, 0xd3c6a4, 0xabcbb4, 0x9fc0cf, 0xd99a7a, 0xdeb3a2, 0xb7b2a6, 0x7fb0a6, 0xd2983c, 0xcfae84, 0xc0cf9f, 0xece4d2, 0xe9dfc6, 0xe3c98a, 0xc46f52, 0x8fb3c9);
const CEMENT = PAINTS[8];
const SHUTTERS = dyes(0x2f5d4e, 0x3c6f73, 0x2f4f6e, 0x5b3a28, 0xd8d4c8, 0x7a7f80, 0x7d2a22, 0x9a8a5a);
const CLOTHS = dyes(0x9c1f22, 0x1f6b55, 0x24508a, 0xb9781d, 0x2e7d8c, 0x7c2b3c, 0xa33a1e);
const BULBS = dyes(0xffb867, 0xffd19a, 0xffe6c4, 0xe3ecff);
const LACQUERS = COATS.map((c) => c.toArray());
const SODIUM = [1, 0.7, 0.38];
const WHITE = [1, 1, 1];
const DARK = [0, 0, 0];
const SHINE = [-1.2, -1.2, -1.2];
/** A lamp in a dye that burns only at night, so bright. */
const atNight = (dye: Dye, strength: number) => dye.map((v) => -v * strength);
/** In the order of the pictures in signs.webp. */
export const SHOPS = ['bakery', 'orchard', 'coffee', 'noodles', 'garage', 'tailor', 'lanterns', 'grocery', 'shut', 'clinic'];
const OPEN = [0, 1, 2, 2, 3, 3, 4, 5, 6, 7, 7, 8, 9];
const FRONTS = ['jade', 'french', 'caged', 'blossom', 'modern', 'narrow', 'glassy', 'sheeted'];
const AWNINGS = ['blind', 'canopy', 'tarp', 'blind'];
/** What stands against the side wall of a corner house, and at the foot of the houses in an alley. */
const GABLES = ['entrance', 'taxiwall', 'barred', 'shuttered', 'coffeewall'];
const GROUND_H = 3.27;
const SHOP_H = 4.1;
const FLOOR_H = 3.4;
const ROOM = 3.75;
const CORNER = 3.85;
const EDGE = HALF_BLOCK - 0.7;
const TREES = EDGE - 0.35;
const VERGE = HALF_BLOCK - 0.6;
/** How deep the houses in an alley are, and those that stand with their backs to them. */
const SHALLOW = 4.2;
const NARROW = [4.6, 1.8];
const DEEP = [7, 5];
/** What an occasion brings to the streets. On the pavement: how far out it stands, how much room each part of it takes, where along the kerb those parts are, and how many sides of a block have one. Over the road: how many of the places for a rope have it. On the houses: how many fly the flag. */
const OCCASIONS: Partial<Record<Decor, { out: [kind: string, n: number, r: number, parts: number[], chance: number][]; ropes: [kind: string, chance: number, y: number][]; flags: number }>> = {
  lanterns: { out: [], ropes: [['festoon', 1, 7.4]], flags: 0 },
  blossom: {
    out: [
      ['stall', LOT + 1, 0.55, [-0.7, 0, 0.7], 0.5], ['mums', VERGE, 0.36, [-0.99, -0.33, 0.33, 0.99], 0.95], ['apricot', VERGE - 0.2, 0.55, [0], 0.75],
      ['kumquat', VERGE - 0.05, 0.42, [-0.52, 0.52], 0.8], ['mums', VERGE, 0.36, [-0.99, -0.33, 0.33, 0.99], 0.7], ['peach', VERGE - 0.2, 0.55, [0], 0.5],
    ],
    ropes: [['newyear', 0.16, 7.2], ['festoon', 0.4, 7.4]],
    flags: 0.45,
  },
  pennants: { out: [['screen', LOT + 1.25, 0.9, [-0.8, 0.8], 0.6]], ropes: [['champions', 0.16, 7.2], ['pennants', 0.8, 7.2]], flags: 0.8 },
};
const SIGN_W = 683 / 2048;
const SIGN_H = 153 / 2048;
/** Where a named picture sits in signs.webp: wide boards on top, three for each kind of shop, tall ones along the bottom. */
const board = (name: number) => [(name % 3) * SIGN_W, 1 - (Math.floor(name / 3) + 1) * SIGN_H, SIGN_W - 0.001, SIGN_H - 0.001];
const blade = (k: number) => [k / 16, 0, 1 / 16, 0.25];

/** A straight line that things stand along: the place it is measured from, and the way out from the houses. */
interface Front extends Place {
  nx: number;
  nz: number;
}
type At = (n: number, t: number) => readonly [x: number, z: number];
const along = ({ x, z, nx, nz }: Front): At => (n, t) => [x + nx * n - nz * t, z + nz * n + nx * t];

/** A block while it is being built. */
class Site {
  readonly middle: THREE.Vector3;
  readonly chance: () => number;
  /** A chance of its own for what occasions bring, so that the houses stay the same for all of them. */
  readonly festive: () => number;
  readonly boxes = Object.fromEntries(LAYERS.map((l) => [l, [] as number[]])) as Record<Layer, number[]>;
  readonly clusters: Cluster[] = [];
  readonly solids: Block['solids'] = [];

  constructor(bi: number, bj: number) {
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

  put(cluster: Cluster, kind: string, [x, z]: readonly [number, number], y: number, yaw: number, size: Dye = WHITE, dye: Dye = WHITE, lamp: Dye = DARK) {
    cluster.copies.push({ kind, data: [x, y, z, yaw, ...size, ...dye, ...lamp] });
  }
}

/** How a row of houses is built: from where to where along its line, how deep they are, and which of its ends show their side to a street or an alley. */
interface Row {
  from: number;
  to: number;
  depth: number[];
  sides: [low: boolean, high: boolean];
}

/** Lines a street or an alley with houses. Whoever builds along an alley leaves out the shops. */
function row(site: Site, front: Front, { from, to, depth: [least, more], sides }: Row, quiet: boolean, names: Set<number>) {
  const { chance } = site;
  const { nx, nz } = front;
  const at = along(front);
  const yaw = Math.atan2(nx, nz);
  let beside = -1;
  for (let s = from; s < to - 1; ) {
    const left = to - s;
    let w = 3.85 + chance() * 0.9;
    if (left - w < 3.7) w = left > 5.2 ? left / 2 : left;
    const first = s === from;
    const mid = s + w / 2;
    s += w;
    const last = s > to - 1;
    const shown = [first && sides[0], last && sides[1]];
    const corner = shown[0] || shown[1];
    const wide = w / 4;
    const face = corner ? 0 : -chance() * 0.28;
    const depth = corner ? CORNER : least + chance() * more;
    const levels = 1 + Math.floor(chance() * (quiet ? 2.6 : 3.2)) + (chance() < 0.12 ? 2 : 0);
    const top = KERB + SHOP_H + levels * FLOOR_H;
    const shade = 0.86 + chance() * 0.18;
    const coat = site.pick(PAINTS).map((v) => v * shade);
    const here = at(face, mid);
    const home = site.stand(at(face + 0.6, mid));
    const put = (kind: string, y: number, dye: Dye = WHITE, lamp: Dye = DARK, across = wide) => site.put(home, kind, here, y, yaw, [across, 1, 1], dye, lamp);
    const block = (layer: Layer, n: number, t: number, y: number, sx: number, sy: number, sz: number) => site.box(layer, at(n, t), y, sx, sy, sz, yaw, coat);
    const doors = site.pick(SHUTTERS);
    const blinds = site.pick(SHUTTERS);
    const style = site.pick(FRONTS);
    const lit = () => (chance() < 0.55 ? atNight(site.pick(BULBS), 0.35 + chance() * 0.65) : DARK);
    let kind = site.pick(OPEN);
    while (kind === beside) kind = OPEN[(OPEN.lastIndexOf(kind) + 1) % OPEN.length];
    beside = kind;
    const shut = SHOPS[kind] === 'shut';
    const bulbs = shut && !quiet ? DARK : site.pick(BULBS);
    let name = kind * 3;

    if (quiet) {
      block('houses', face - depth / 2, mid, 0, w - 0.008, top, depth);
      site.put(home, site.pick(GABLES), at(face + 0.03, mid), KERB, yaw, [wide, 1, 1], doors, atNight(bulbs, 0.6));
    } else {
      block('houses', face - depth / 2, mid, KERB + GROUND_H, w - 0.008, top - KERB - GROUND_H, depth);
      for (const side of [-1, 1]) block('houses', face - ROOM / 2, mid + side * 1.968 * wide, 0, 0.06 * wide, KERB + GROUND_H, ROOM);
      block('houses', (2 * face - ROOM - depth) / 2, mid, 0, w - 0.008, KERB + GROUND_H, depth - ROOM);
      put(SHOPS[kind], KERB, doors, bulbs);
      if (chance() < 0.72) put(site.pick(AWNINGS), KERB, site.pick(CLOTHS));
    }
    for (let f = 0; f < levels; f++) put(style, KERB + SHOP_H + f * FLOOR_H, blinds, lit());
    const flown = chance() < 0.14;
    if (flown) put('flag', KERB + 2.1, WHITE, DARK, 1);
    const luck = site.festive();
    for (const [decor, { flags }] of Object.entries(OCCASIONS)) {
      if (!flown && luck < flags) site.put(site.stand([home.x, home.z], { decor: decor as Decor }), 'flag', here, KERB + 2.1, yaw);
    }
    const glow = shut ? 0 : 0.35 + chance() * 0.65;
    if (!quiet && chance() < 0.93) {
      const nth = Math.floor(chance() * 3);
      name += [0, 1, 2].map((k) => (nth + k) % 3).find((k) => !names.has(name + k)) ?? nth;
      names.add(name);
      site.box('signs', at(face + 0.1, mid), KERB + 3.14, w * 0.95, 0.84, 0.16, yaw, [...board(name), glow]);
    }
    if (!quiet && chance() < 0.36) {
      const y = KERB + SHOP_H + 0.7 + chance() * 0.9;
      const t = mid + (chance() < 0.5 ? -1 : 1) * w * 0.44;
      site.box('signs', at(face + 0.62, t), y, 0.66, 2.64, 0.13, yaw + Math.PI / 2, [...blade(Math.floor(chance() * 16)), 1]);
      for (const up of [0.4, 2.2]) block('trim', face + 0.15, t, y + up, 0.04, 0.04, 0.3);
    }
    if (chance() < 0.6) for (let f = 0; f <= levels; f++) block('trim', face + 0.03, mid, KERB + SHOP_H + f * FLOOR_H - 0.12, w - 0.01, 0.1, 0.12);
    block('trim', face - 0.08, mid, top, w - 0.01, 0.8, 0.16);
    block('trim', face - 0.04, mid, top + 0.8, w, 0.07, 0.3);
    const roof = chance();
    if (roof < 0.24) site.put(home, 'tank', at(face - 1.3, mid + chance() - 0.5), top, yaw + (chance() < 0.5 ? Math.PI / 2 : 0));
    else if (roof < 0.42) site.put(home, 'shed', at(face - 0.5, mid), top, yaw, [wide, 1, 1], site.pick(CLOTHS));
    else if (roof < 0.68) site.put(home, 'garden', at(face - 0.55, mid), top, yaw, [wide, 1, 1]);

    [-1, 1].forEach((way, i) => {
      if (!shown[i]) return;
      const [gx, gz] = at(-CORNER / 2, mid + (way * w) / 2);
      const side = along({ x: gx, z: gz, nx: -nz * way, nz: nx * way });
      const turned = Math.atan2(-nz * way, nx * way);
      const gable = site.stand(side(0.6, 0));
      const fits = [CORNER / 4, 1, 1];
      site.put(gable, site.pick(GABLES), side(0.03, 0), KERB, turned, fits, doors, atNight(bulbs, 0.6));
      for (let f = 0; f < levels; f++) site.put(gable, style, side(0, 0), KERB + SHOP_H + f * FLOOR_H, turned, fits, blinds, lit());
      site.box('houses', side(0.01, 0), 0, CORNER, top, 0.03, turned, coat);
      if (!quiet && chance() < 0.6) site.box('signs', side(0.1, 0), KERB + 3.14, CORNER * (0.8 + chance() * 0.15), 0.84, 0.16, turned, [...board(name), glow]);
    });
  }
}

/** Lines the four sides of a block with houses, and an alley through it if it has one. */
function build(site: Site, bi: number, bj: number) {
  const plan = planOf(bi, bj);
  const off = alleyOf(bi, bj);
  const { x, z } = site.middle;
  const alleyX = plan === PLAN.alleyX;
  const through = plan !== PLAN.houses;
  for (const [nx, nz] of SIDES) {
    const front = { x: x + nx * LOT, z: z + nz * LOT, nx, nz };
    const names = new Set<number>();
    const mouth = through && (nx !== 0) === alleyX ? off * (nx || -nz) : null;
    if (mouth === null) {
      row(site, front, { from: -LOT, to: LOT - CORNER, depth: through ? NARROW : DEEP, sides: [true, false] }, false, names);
      continue;
    }
    row(site, front, { from: -LOT, to: mouth - ALLEY, depth: DEEP, sides: [true, true] }, false, names);
    row(site, front, { from: mouth + ALLEY, to: LOT - CORNER, depth: DEEP, sides: [true, false] }, false, names);
  }
  if (!through) {
    site.box('houses', [x, z], 0, LOT * 2 - 12, 5, LOT * 2 - 12, 0, CEMENT);
    return;
  }
  for (const way of [-1, 1]) {
    const wall = off - way * ALLEY;
    const front = alleyX ? { x, z: z + wall, nx: 0, nz: way } : { x: x + wall, z, nx: way, nz: 0 };
    row(site, front, { from: CORNER - LOT, to: LOT - CORNER, depth: [SHALLOW, 0], sides: [false, false] }, true, new Set());
    const [near, far] = [Math.abs(wall) + 3, LOT - 4];
    const middle = (-way * (near + far)) / 2;
    site.box('houses', alleyX ? [x, z + middle] : [x + middle, z], 0, alleyX ? LOT * 2 - 12 : far - near, 5, alleyX ? far - near : LOT * 2 - 12, 0, CEMENT);
  }
}

/** Puts poles, cables, trees, carts, seats, parked bikes and what each occasion brings on the pavements, and says where people walk. */
function dress(site: Site, bi: number, bj: number) {
  const { chance, festive, middle } = site;
  const passers: Passer[] = [];
  const plan = planOf(bi, bj);
  const open = isOpen(bi, bj);
  const alleyX = plan === PLAN.alleyX;
  const sides = SIDES.map(([nx, nz]): Pavement => ({
    center: middle, nx, nz, next: [],
    things: [-EDGE, 0, EDGE].map((t) => ({ n: EDGE, t, r: 0.18 })),
    mouth: (alleyX && nx !== 0) || (plan === PLAN.alleyZ && nz !== 0) ? alleyOf(bi, bj) * (nx || -nz) : undefined,
  }));
  for (const on of sides) {
    const { nx, nz, things, mouth } = on;
    const facing = (x: number, z: number) => sides.find((s) => s.nx === x && s.nz === z)!;
    on.next = [facing(-nz, nx), facing(nz, -nx)];
    const yaw = Math.atan2(nx, nz);
    const at = along({ x: middle.x, z: middle.z, nx, nz });
    const put = (cluster: Cluster, kind: string, n: number, t: number, turn = 0, size = 1, dye: Dye = WHITE, lamp: Dye = DARK, y = KERB) => site.put(cluster, kind, at(n, t), y, yaw + turn, [size, size, size], dye, lamp);
    const free = (n: number, t: number, r: number, decor?: Decor) =>
      (mouth === undefined || Math.abs(t - mouth) > ALLEY + r) && things.every((o) => (o.decor && o.decor !== decor) || Math.hypot(o.n - n, o.t - t) > o.r + r);
    const spare = (n: number, r: number, rand = chance, parts = [0], decor?: Decor) => {
      for (let k = 0; k < 12; k++) {
        const t = (rand() - 0.5) * (LOT * 2 - r * 2 - 1);
        if (parts.every((part) => free(n, t + part, r, decor))) return t;
      }
      return null;
    };

    for (const t of [-EDGE, 0]) {
      const pole = site.stand(at(EDGE, t));
      put(pole, chance() < 0.22 ? 'polebig' : 'pole', EDGE, t);
      if (t < 0 || nx + nz > 0) put(pole, 'lamp', EDGE, t, 0, 1, WHITE, atNight(SODIUM, 3));
      if (chance() < 0.5) put(pole, 'drops', EDGE, t);
      put(site.stand(at(EDGE, t + EDGE / 2)), 'cables', EDGE, t + EDGE / 2);
      for (const past of [2, 12]) {
        const [place, high] = [t + past + chance(), chance() * 0.8];
        for (const [decor, { ropes }] of Object.entries(OCCASIONS)) {
          let luck = festive();
          const rope = ropes.find(([, share]) => (luck -= share) < 0);
          if (rope) put(site.stand(at(HALF_BLOCK, place), { decor: decor as Decor }), rope[0], HALF_BLOCK, place, 0, 1, WHITE, SHINE, rope[2] + high);
        }
      }
    }
    for (const half of [-EDGE / 2, EDGE / 2]) {
      if (chance() > 0.66) continue;
      const t = half + (chance() - 0.5) * 2.4;
      put(site.stand(at(TREES, t)), chance() < 0.55 ? 'treeround' : 'treetall', TREES, t, (chance() - 0.5) * 0.5, 0.82 + chance() * 0.3);
      const [x, z] = at(TREES, t);
      site.solids.push({ x, z, r: 0.3 });
      things.push({ n: TREES, t, r: 0.3 });
    }
    if (chance() < 0.4) {
      const n = LOT + 1.45;
      const t = spare(n, 1.5);
      if (t !== null) {
        put(site.stand(at(n, t)), chance() < 0.5 ? 'cartbread' : 'cartfruit', n, t, (chance() - 0.5) * 0.3, 1, site.pick(CLOTHS));
        const [x, z] = at(n, t);
        site.solids.push({ x, z, r: 1.1 });
        things.push({ n, t, r: 1.05 });
      }
    }
    if (chance() < 0.85) {
      const n = LOT + 1.4;
      const count = 2 + Math.floor(chance() * 4);
      const extra = chance() < 0.53;
      const start = spare(n, count * 0.36);
      for (let k = 0; start !== null && k < count; k++) {
        const t = start + (k - (count - 1) / 2) * 0.72;
        things.push({ n, t, r: 0.7 });
        put(site.stand(at(n, t), { near: 0.45, extra }), chance() < 0.6 ? 'bike0' : 'bike1', n + chance() * 0.1, t, 0.3 + chance() * 0.12, 1, site.pick(LACQUERS));
      }
    }
    for (const [kind, n, r, share] of [['seats', LOT + 1.45, 1, 0.5], ['pots', LOT + 0.4, 0.5, 0.45], ['junk', EDGE - 0.1, 0.6, 0.4], ['box', EDGE - 0.1, 0.5, 0.22]] as const) {
      if (chance() > share || (open && kind === 'pots')) continue;
      const t = spare(n, r);
      if (t === null || (kind === 'pots' && t > LOT - CORNER - r)) continue;
      put(site.stand(at(n, t)), kind, n, t);
      things.push({ n, t, r: r * 0.7 });
    }
    for (const [name, { out }] of Object.entries(OCCASIONS)) {
      const decor = name as Decor;
      for (const [kind, n, r, parts, share] of out) {
        if (festive() > share) continue;
        const t = spare(n, r, festive, parts, decor);
        if (t === null) continue;
        put(site.stand(at(n, t), { decor }), kind, n, t, 0, 1, WHITE, SHINE);
        things.push(...parts.map((part) => ({ n, t: t + part, r, decor })));
      }
    }
    for (const extra of [false, true]) {
      passers.push({ on, n: LOT + 1.2 + chance() * 1.5, t: (chance() - 0.5) * LOT * 1.8, look: Math.floor(chance() * 1000), walks: chance() < 0.6, yaw: yaw + (chance() - 0.5) * 3, extra });
    }
  }
  return { sides, passers };
}

/** Paints the lane dashes and zebra crossings of the streets that leave the near corner of a block, and puts up their ramps. */
function pave(site: Site, bi: number, bj: number) {
  const { x, z } = nodePos(bi, bj);
  for (let s = ROAD / 2 + 4.6; s < CELL - ROAD / 2 - 3; s += 4.6) {
    site.box('lines', [x, z + s], 0.004, 0.14, 0.008, 2);
    site.box('lines', [x + s, z], 0.004, 2, 0.008, 0.14);
  }
  for (const [dx, dz] of SIDES) {
    const [cx, cz] = [x + dx * (ROAD / 2 + 1.6), z + dz * (ROAD / 2 + 1.6)];
    for (let s = -ROAD / 2 + 0.9; s < ROAD / 2 - 0.5; s += 1) {
      if (dx !== 0) site.box('lines', [cx, cz + s], 0.004, 2.6, 0.008, 0.45);
      else site.box('lines', [cx + s, cz], 0.004, 0.45, 0.008, 2.6);
    }
  }
  for (const ramp of [rampOf(true, bi, bj), rampOf(false, bj, bi)]) {
    if (ramp) site.put(site.stand([ramp.x, ramp.z]), 'ramp', [ramp.x, ramp.z], 0, ramp.north ? 0 : Math.PI / 2, WHITE, WHITE, atNight(SODIUM, 1.6));
  }
}

/** Where the houses of a block stop whoever rides into them. */
function wallsOf(bi: number, bj: number, { x, z }: Place): Wall[] {
  const plan = planOf(bi, bj);
  if (plan >= PLAN.park) return [];
  if (plan === PLAN.houses) return [{ x, z, wide: LOT, long: LOT }];
  return [-1, 1].map((way) => {
    const from = alleyOf(bi, bj) + way * ALLEY;
    const half = Math.abs(way * LOT - from) / 2;
    const middle = (way * LOT + from) / 2;
    return plan === PLAN.alleyX ? { x, z: z + middle, wide: LOT, long: half } : { x: x + middle, z, wide: half, long: LOT };
  });
}

function raise(bi: number, bj: number): Block {
  const site = new Site(bi, bj);
  const { x, z } = site.middle;
  const size = HALF_BLOCK * 2;
  site.box('walks', [x, z], 0, size - 0.3, KERB, size - 0.3);
  for (const [nx, nz] of SIDES) site.box('kerb', [x + nx * (HALF_BLOCK - 0.15), z + nz * (HALF_BLOCK - 0.15)], 0, size, 0.25, 0.34, Math.atan2(nx, nz));
  pave(site, bi, bj);
  if (!isOpen(bi, bj)) build(site, bi, bj);
  const { sides, passers } = dress(site, bi, bj);
  const boxes = Object.fromEntries(LAYERS.map((l) => [l, new Float32Array(site.boxes[l])])) as Block['boxes'];
  return { x, z, boxes, clusters: site.clusters, sides, walls: wallsOf(bi, bj, site.middle), solids: site.solids, passers };
}

const blocks = new Map<number, Block>();
export const keyOf = (bi: number, bj: number) => (bi + 0x8000) * 0x10000 + bj + 0x8000;
export const isBuilt = (bi: number, bj: number) => blocks.has(keyOf(bi, bj));

/** A block of the city. It is built on the first visit, and always in the same way. */
export function blockOf(bi: number, bj: number) {
  const key = keyOf(bi, bj);
  let block = blocks.get(key);
  if (!block) blocks.set(key, (block = raise(bi, bj)));
  return block;
}

/** Forgets the blocks that are further away than this. */
export function forget({ x, z }: Place, reach: number) {
  for (const [key, block] of blocks) if (Math.hypot(block.x - x, block.z - z) > reach) blocks.delete(key);
}

/** Where a customer waits, where a bike stops for them, and which way the houses behind them look. */
export interface Spot {
  pos: THREE.Vector3;
  curb: THREE.Vector3;
  facing: number;
}

const WAIT = LOT + 1.6;
const ELBOWS = 0.4;
/** How many blocks away customers and their destinations may be. */
const AROUND = 4;

/** Somewhere to wait in front of the houses near a place, on free ground and with a free way to the road. */
export function randomSpot(rand: () => number, { x, z }: Place): Spot {
  const [ci, cj] = [cellAt(x + CELL / 2), cellAt(z + CELL / 2)];
  let [bi, bj] = [0, 0];
  do [bi, bj] = [ci, cj].map((c) => c - AROUND + Math.floor(rand() * AROUND * 2));
  while (isOpen(bi, bj));
  const { x: cx, z: cz, sides } = blockOf(bi, bj);
  const { nx, nz, things, mouth = Infinity } = sides[Math.floor(rand() * 4)];
  const wish = (rand() * 2 - 1) * (LOT - 4);
  const t = [...Array(120)].map((_, k) => wish + Math.ceil(k / 2) * (k % 2 ? 0.25 : -0.25))
    .find((at) => Math.abs(at) < LOT - 3 && Math.abs(at - mouth) > ALLEY + ELBOWS && things.every((o) => !isOut(o) || Math.hypot(Math.min(0, o.n - WAIT), o.t - at) > o.r + ELBOWS)) ?? wish;
  const at = (d: number) => new THREE.Vector3(cx + nx * d - nz * t, 0, cz + nz * d + nx * t);
  return { pos: at(WAIT), curb: at(HALF_BLOCK + 2.5), facing: Math.atan2(nx, nz) };
}

/** Pushes somebody of that size out of houses, trees and carts, and tells whether they were in there. */
export function collideCity(p: THREE.Vector3, r: number) {
  let hit = false;
  const { walls, solids } = blockOf(cellAt(p.x), cellAt(p.z));
  for (const { x, z, wide, long } of walls) {
    const [dx, dz] = [p.x - x, p.z - z];
    const [ex, ez] = [wide + r - Math.abs(dx), long + r - Math.abs(dz)];
    if (ex <= 0 || ez <= 0) continue;
    if (ex < ez) p.x = x + Math.sign(dx) * (wide + r);
    else p.z = z + Math.sign(dz) * (long + r);
    hit = true;
  }
  for (const s of solids) {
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

/** Points at the nearest door and returns how many metres of open ground lie before its wall. */
export function nearestDoor(p: THREE.Vector3, out: THREE.Vector3) {
  const [bi, bj] = [cellAt(p.x), cellAt(p.z)];
  const [x, z] = [inCell(p.x), inCell(p.z)];
  const away = Math.max(Math.abs(x), Math.abs(z)) - LOT;
  const inside = (v: number) => THREE.MathUtils.clamp(v, 1 - LOT, LOT - 1);
  out.set(p.x - x + inside(x), 0, p.z - z + inside(z));
  if (isOpen(bi, bj)) return Infinity;
  if (covered(bi, bj, inside(x), inside(z))) return away;
  const axis = planOf(bi, bj) === PLAN.alleyX ? 'z' : 'x';
  const off = (axis === 'z' ? z : x) - alleyOf(bi, bj);
  out[axis] = p[axis] - off + (Math.sign(off) || 1) * (ALLEY + 1);
  return away > 0 ? away : ALLEY - Math.abs(off);
}

/** The pavement on one side of a block. */
export const sideOf = (bi: number, bj: number, nx: number, nz: number) => blockOf(bi, bj).sides.find((s) => s.nx === nx && s.nz === nz)!;
