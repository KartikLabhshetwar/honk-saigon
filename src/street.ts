import * as THREE from 'three/webgpu';
import { Fn, If, abs, attribute, cameraViewMatrix, dFdx, dFdy, exp2, float, floor, mix, normalGeometry, positionGeometry, positionWorld, smoothstep, step, vec2, vec3, vec4 } from 'three/tsl';
import { COATS, streetParts, type Assets } from './assets';
import { CELL, GRID, HALF_BLOCK, KERB, LOT, ORIGIN, ROAD, SIDES, addSolid, blockCenter, furnish, makeRng, nodePos, occasion } from './city';
import { Crowd, type Passer, type Pavement } from './crowd';
import type { Decor } from './levels';
import { boardMaterial, drenched, finer, lamplight, lay, mirrored, mood, onStreet, paint, relief, ripples, rooted, solid, streetMaterial, surface, type Surface } from './look';
import { Boxes } from './mesh';
import { dice, nearest, soft } from './noise';
import { RAMPS } from './ramps';
import { Scenery, type Spot } from './scenery';

const colors = (...hex: number[]) => hex.map((h) => new THREE.Color(h));
const PAINTS = colors(0xe6d6a8, 0xdfbf6a, 0xded8c6, 0xd3c6a4, 0xabcbb4, 0x9fc0cf, 0xd99a7a, 0xdeb3a2, 0xb7b2a6, 0x7fb0a6, 0xd2983c, 0xcfae84, 0xc0cf9f, 0xece4d2, 0xe9dfc6, 0xe3c98a, 0xc46f52, 0x8fb3c9);
const SHUTTERS = colors(0x2f5d4e, 0x3c6f73, 0x2f4f6e, 0x5b3a28, 0xd8d4c8, 0x7a7f80, 0x7d2a22, 0x9a8a5a);
const CLOTHS = colors(0x9c1f22, 0x1f6b55, 0x24508a, 0xb9781d, 0x2e7d8c, 0x7c2b3c, 0xa33a1e);
const BULBS = colors(0xffb867, 0xffd19a, 0xffe6c4, 0xe3ecff);
const SODIUM = new THREE.Color(1, 0.7, 0.38);
const WHITE = new THREE.Color(1, 1, 1);
const DARK = new THREE.Color(0, 0, 0);
/** In the order of the pictures in signs.webp. */
const SHOPS = ['bakery', 'orchard', 'coffee', 'noodles', 'garage', 'tailor', 'lanterns', 'grocery', 'shut', 'clinic'];
const OPEN = [0, 1, 2, 2, 3, 3, 4, 5, 6, 7, 7, 8, 9];
const FRONTS = ['jade', 'french', 'caged', 'blossom', 'modern', 'narrow', 'glassy', 'sheeted'];
const AWNINGS = ['blind', 'canopy', 'tarp', 'blind'];
/** What stands against the side wall of a corner house. */
const GABLES = ['entrance', 'taxiwall', 'barred', 'shuttered', 'coffeewall'];
const GROUND_H = 3.27;
const SHOP_H = 4.1;
const FLOOR_H = 3.4;
const ROOM = 3.75;
const CORNER = 3.85;
const CRACK = 0.012;
/** How many plates of cracked tar lie along a metre. */
const WEB = 0.55;
/** How many metres of road the photo of tarmac shows. */
const TAR = 2;
const EDGE = HALF_BLOCK - 0.7;
const TREES = EDGE - 0.35;
const VERGE = HALF_BLOCK - 0.6;
const SHINE = new THREE.Color(-1.2, -1.2, -1.2);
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

/** How much wheels have rubbed a point that lies this far from the middle of the road. */
const rubbed = (across: any, wander: any): any => smoothstep(0.7, -0.5, abs(abs(across).sub(3.1)).sub(1.5).add(wander.mul(0.8)));

/** A road that has been used for years: tyre lanes, tar over old cuts, cracks, oil, and dirt along the kerb. */
function asphalt(photo: Surface, dirt: Surface) {
  const m = drenched(solid());
  const p: any = positionWorld;
  const near = lay(photo, TAR, 1.6);
  const grain = near.tone.mul(0.62).add(lay(photo, 11.3).tone.mul(0.2)).add(lay(dirt, 17).tone.mul(0.18));
  const at: any = onStreet();
  const flat2 = vec3(p.x, 0, p.z);
  const broad: any = soft(flat2.mul(0.07));
  const mid: any = soft(flat2.mul(0.43));
  const fine: any = soft(flat2.mul(3.1));
  const worn = rubbed(at.x, mid);
  const lot: any = floor(at.y.div(12));
  const own = (k: number): any => dice(vec3(lot, at.z, k));
  const across: any = abs(at.x.sub(own(3.5).mul(8).sub(4))).sub(own(5.5).mul(1.3).add(0.3));
  const long: any = abs(at.y.sub(lot.mul(12)).sub(6)).sub(own(9.5).mul(4.2).add(0.7));
  const rim: any = across.max(long).add(fine.mul(0.03));
  const has = step(0.52, own(11.5));
  const cut = smoothstep(0.02, -0.02, rim).mul(has);
  const seam = smoothstep(0.07, 0.02, abs(rim)).mul(has);
  const bend: any = soft(flat2.mul(1.4).add(9));
  const jag: any = soft(flat2.mul(8.5));
  const crack: any = Fn(() => {
    const old: any = smoothstep(0.12, 0.4, broad.add(mid.mul(0.55)).add(bend.mul(0.3))).mul(cut.oneMinus()).toVar();
    const rough: any = near.tone.sub(1).mul(0.004).toVar();
    const spot: any = vec2(p.x.add(bend.mul(0.26)).add(fine.mul(0.16)).add(jag.mul(0.05)), p.z.add(mid.mul(0.5)).sub(fine.mul(0.12)).add(jag.mul(0.06))).mul(WEB).toVar();
    const [right, down]: any[] = [dFdx(p.xz), dFdy(p.xz)].map((step: any) => step.mul(exp2(finer).mul(WEB)).toVar());
    If(old.greaterThan(0), () => {
      const { first, second } = nearest(spot);
      const gap = second.length().sub(first.length()).add(rough).max(0);
      const steep = second.normalize().sub(first.normalize());
      const blur = abs(steep.dot(right)).add(abs(steep.dot(down))).mul(0.8).max(CRACK).toVar();
      old.mulAssign(smoothstep(blur, 0, gap).mul(float(CRACK).div(blur).pow(0.6)));
    });
    return old;
  })();
  const oil = smoothstep(0.35, 0.62, mid.add(fine.mul(0.25))).mul(worn).mul(0.35);
  const gutter = smoothstep(4.9, 5.9, abs(at.x).add(mid.mul(0.5))).mul(smoothstep(-0.5, 0.5, fine.add(mid)).mul(0.5).add(0.5));
  const base = mix(vec3(0.112, 0.107, 0.1), vec3(0.082, 0.079, 0.075), worn).mul(broad.mul(0.3).add(1)).mul(mid.mul(0.16).add(1));
  const mended = mix(base, mix(vec3(0.052, 0.051, 0.05), vec3(0.108, 0.103, 0.095), step(0.7, own(13.5))), cut.mul(0.85));
  const dusty = mix(mended, vec3(0.17, 0.142, 0.108), gutter.mul(0.55));
  const dark = seam.mul(0.5).max(crack.mul(0.72)).max(oil);
  const pool = smoothstep(-0.02, 0.2, broad.add(gutter.mul(0.3))).mul(mood.wet);
  m.colorNode = dusty.mul(grain.mul(0.85).add(0.15)).mul(dark.oneMinus()).mul(mix(float(1), float(0.34), mood.wet));
  m.normalNode = (mix as any)(near.normal, (cameraViewMatrix as any).transformDirection(vec3(ripples.x, 1, ripples.y).normalize()), pool.mul(0.94)).normalize();
  const shine = mirrored(mood.wet.add(pool.mul(0.9)).min(1), pool.oneMinus().max(ripples.z.mul(0.6)));
  m.emissiveNode = (m.colorNode as any).mul(lamplight).add(shine.light);
  m.aoNode = shine.open;
  m.roughnessNode = mix(mix(float(0.8).sub(worn.mul(0.12)).sub(seam.mul(0.14)).sub(oil.mul(0.4)), float(0.4), mood.wet), float(0.05), pool);
  return m;
}

function paving(photo: Surface) {
  const m = drenched(solid());
  const { tone, normal } = lay(photo, 2.4, 1.2);
  const p: any = positionWorld;
  const worn = soft(p.mul(vec3(0.35, 1, 0.35))).mul(0.14).add(0.95);
  m.colorNode = vec3(0.34, 0.27, 0.215).mul(tone).mul(worn).mul(mix(float(1), float(0.55), mood.wet));
  m.normalNode = normal;
  const shine = mirrored(mood.wet.mul(0.7));
  m.emissiveNode = (m.colorNode as any).mul(lamplight).add(shine.light);
  m.aoNode = shine.open;
  m.roughnessNode = mix(float(0.85), float(0.32), mood.wet);
  return m;
}

function kerbs(photo: Surface) {
  const m = solid({ roughness: 0.9 });
  const p: any = positionWorld;
  const { tone, normal } = lay(photo, 1.6);
  const grime = smoothstep(0.2, 0.02, p.y).mul(0.5).add(soft(p.mul(1.7)).mul(0.25));
  m.colorNode = vec3(0.36, 0.345, 0.315).mul(tone).mul(grime.oneMinus()).mul(mix(float(1), float(0.55), mood.wet));
  m.normalNode = normal;
  m.emissiveNode = (m.colorNode as any).mul(lamplight);
  return m;
}

/** Road paint that lies in the grain of the road, grey with dirt and rubbed through where the wheels run, unless it is fresh. */
function roadPaint(photo: Surface, dirt: Surface, fresh = 0) {
  const m = drenched(solid());
  const p: any = positionWorld;
  const near = lay(photo, TAR, 1.6);
  const at: any = onStreet();
  const worn = rubbed(at.x, soft(p.mul(0.43)));
  const patches: any = soft(p.mul(1.1)).mul(0.34).add(soft(p.mul(5)).mul(0.2));
  const rubber: any = smoothstep(-0.1, 0.5, soft(vec3(at.x.mul(4.5), at.y.mul(0.3), at.z))).mul(worn.mul(0.3).add(0.14));
  const left = near.tone.mul(0.42).add(patches).sub(worn.mul(0.16)).add(fresh);
  const grey = lay(dirt, 5).tone.mul(0.45).add(0.55).min(1).mul(rubber.oneMinus());
  m.colorNode = vec4(vec3(0.47, 0.455, 0.415).mul(near.tone.mul(0.6).add(0.4)).mul(grey).mul(mix(float(1), float(0.55), mood.wet)).mul(1 + fresh), smoothstep(0.1, 0.26, left));
  m.alphaTest = 0.5;
  m.normalNode = near.normal;
  const shine = mirrored(mood.wet);
  m.emissiveNode = (m.colorNode as any).rgb.mul(lamplight).add(shine.light);
  m.aoNode = shine.open;
  m.roughnessNode = mix(float(0.75), float(0.3), mood.wet);
  return m;
}

/** Painted plaster on the street side and bare cement on the others, with mould where rain runs down from ledges and roofs. */
function walls(photo: Surface, dirt: Surface, allPainted = false) {
  const m = solid({ roughness: 0.92 });
  const p: any = positionWorld;
  const { tone, normal } = lay(photo, 3.4, 0.8);
  const stain = lay(dirt, 7).tone;
  const paint: any = attribute('dye', 'vec3');
  const drips: any = soft(p.mul(vec3(2.4, 0.16, 2.4))).mul(0.6).add(soft(p.mul(vec3(7, 0.4, 7))).mul(0.4));
  const faded: any = soft(p.mul(vec3(0.5, 0.3, 0.5)));
  const splash = smoothstep(1.3, 0.2, p.y.add(drips.mul(0.5))).mul(0.45);
  const front = allPainted ? float(1) : step(0.5, normalGeometry.z);
  const bare = smoothstep(0.42, 0.54, faded.add(drips.mul(0.35))).mul(0.75);
  const storey: any = p.y.sub(KERB + SHOP_H).div(FLOOR_H);
  const under: any = storey.fract().oneMinus();
  const runs: any = soft(vec3(p.x.mul(4.7), floor(storey).mul(3.1), p.z.mul(4.7))).mul(0.65).add(soft(vec3(p.x.mul(12), floor(storey).mul(5.7), p.z.mul(12))).mul(0.35));
  const crest = allPainted ? smoothstep(0.1, 1.1, (positionGeometry as any).y.add(drips.mul(1.1))) : float(0);
  const mould = smoothstep(0, 0.5, runs.mul(1.3).sub(under.mul(0.75)).add(0.12)).mul(smoothstep(-0.4, 0.3, faded).mul(0.4).add(0.6)).max(crest).mul(0.64);
  const cement = vec3(0.36, 0.34, 0.31);
  const coat = mix(cement, paint.mul(faded.mul(0.14).add(0.95)), front.mul(bare.oneMinus()));
  const aged = coat.mul(drips.mul(0.3).add(0.92).min(1.02)).mul(tone.mul(0.45).add(0.55)).mul(stain.mul(0.55).add(0.45).min(1.08));
  m.colorNode = mix(mix(aged, vec3(0.075, 0.078, 0.064), mould), vec3(0.13, 0.115, 0.095), splash);
  m.normalNode = normal;
  m.emissiveNode = (m.colorNode as any).mul(lamplight);
  return m;
}

/** Builds every street, shophouse and prop, and returns the switches the levels use. */
export async function buildCity(scene: THREE.Scene, assets: Assets, coarse: boolean) {
  const [parts, sheet, bump, pictures, tar, slab, wall, dirt] = await Promise.all([
    streetParts(), paint('street.webp'), relief('street_n.webp'), paint('signs.webp'), ...['asphalt', 'paving', 'plaster', 'stain'].map(surface),
  ] as const);
  sheet.flipY = false;
  const rng = makeRng(7);
  const festive = makeRng(24);
  const pick = <T,>(a: T[]) => a[Math.floor(rng() * a.length)];
  const spots: Spot[] = [];

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600).rotateX(-Math.PI / 2), asphalt(tar, dirt));
  ground.receiveShadow = true;
  scene.add(ground);

  const walks = new Boxes();
  const kerb = new Boxes();
  const lines = new Boxes();
  const houses = new Painted();
  const trim = new Painted();
  const signs = new Boxes();
  const cells: number[] = [];
  const glows: number[] = [];
  const sign = (x: number, y: number, z: number, w: number, h: number, thick: number, yaw: number, cell: number[], glow: number) => {
    signs.add(x, y, z, w, h, thick, 0xffffff, yaw);
    cells.push(...cell);
    glows.push(glow);
  };

  markRoads(lines);
  /** Lays one block of pavement and lines the given sides of it with shophouses. */
  const raise = (bi: number, bj: number, sides: [number, number][]) => {
    const c = blockCenter(bi, bj);
    const end = sides !== SIDES;
    walks.add(c.x, 0, c.z, HALF_BLOCK * 2 - 0.3, KERB, HALF_BLOCK * 2 - 0.3, 0xffffff);
    houses.add(c.x, 0, c.z, LOT * 2 - 12, 5, LOT * 2 - 12, 0, PAINTS[8]);
    for (const [nx, nz] of sides) {
      const yaw = Math.atan2(nx, nz);
      const at = (n: number, t: number) => [c.x + nx * n - nz * t, c.z + nz * n + nx * t] as const;
      kerb.add(...flat(at(HALF_BLOCK - 0.15, 0), 0), HALF_BLOCK * 2, 0.25, 0.34, 0xffffff, yaw);
      const names = new Set<number>();
      let beside = -1;
      let s = -LOT;
      while (s < LOT - CORNER - 1) {
        const left = LOT - CORNER - s;
        let w = 3.85 + rng() * 0.9;
        if (left - w < 3.7) w = left > 5.2 ? left / 2 : left;
        const corner = s === -LOT;
        const mid = s + w / 2;
        s += w;
        const wide = w / 4;
        const face = corner ? LOT : LOT - rng() * 0.28;
        const depth = corner ? CORNER : 7 + rng() * 5;
        const levels = 1 + Math.floor(rng() * 3.2) + (rng() < 0.12 ? 2 : 0);
        const top = KERB + SHOP_H + levels * FLOOR_H;
        const coat = pick(PAINTS).clone().multiplyScalar(0.86 + rng() * 0.18);
        const [x, z] = at(face, mid);
        const spot: Spot = { x: x + nx * 0.6, z: z + nz * 0.6, copies: [], end };
        spots.push(spot);
        const put = (kind: string, y: number, dye = WHITE, lamp = DARK, across = wide) =>
          spot.copies.push({ kind, data: [x, y, z, yaw, across, 1, 1, ...dye, ...lamp] });
        const block = (into: Painted, n: number, t: number, y: number, sx: number, sy: number, sz: number) => into.add(...flat(at(n, t), y), sx, sy, sz, yaw, coat);

        block(houses, face - depth / 2, mid, KERB + GROUND_H, w - 0.008, top - KERB - GROUND_H, depth);
        for (const side of [-1, 1]) block(houses, face - ROOM / 2, mid + side * 1.968 * wide, 0, 0.06 * wide, KERB + GROUND_H, ROOM);
        block(houses, (2 * face - ROOM - depth) / 2, mid, 0, w - 0.008, KERB + GROUND_H, depth - ROOM);

        let kind = pick(OPEN);
        while (kind === beside) kind = OPEN[(OPEN.lastIndexOf(kind) + 1) % OPEN.length];
        beside = kind;
        let name = kind * 3;
        const shut = SHOPS[kind] === 'shut';
        const doors = pick(SHUTTERS);
        const bulbs = shut ? DARK : pick(BULBS);
        put(SHOPS[kind], KERB, doors, bulbs);
        const blinds = pick(SHUTTERS);
        const front = pick(FRONTS);
        const lit = () => (rng() < 0.55 ? pick(BULBS).clone().multiplyScalar(-0.35 - rng() * 0.65) : DARK);
        for (let f = 0; f < levels; f++) put(front, KERB + SHOP_H + f * FLOOR_H, blinds, lit());
        if (rng() < 0.72) put(pick(AWNINGS), KERB, pick(CLOTHS));
        const flown = rng() < 0.14;
        if (flown) put('flag', KERB + 2.1, WHITE, DARK, 1);
        const luck = festive();
        for (const [decor, { flags }] of Object.entries(OCCASIONS)) {
          if (!flown && luck < flags) spots.push({ x: spot.x, z: spot.z, copies: [{ kind: 'flag', data: [x, KERB + 2.1, z, yaw, 1, 1, 1, ...WHITE, ...DARK] }], decor: decor as Decor, end });
        }
        if (rng() < 0.93) {
          const first = Math.floor(rng() * 3);
          name += [0, 1, 2].map((k) => (first + k) % 3).find((k) => !names.has(name + k)) ?? first;
          names.add(name);
          sign(...flat(at(face + 0.1, mid), KERB + 3.14), w * 0.95, 0.84, 0.16, yaw, board(name), shut ? 0 : 0.35 + rng() * 0.65);
        }
        if (rng() < 0.36) {
          const y = KERB + SHOP_H + 0.7 + rng() * 0.9;
          const t = mid + (rng() < 0.5 ? -1 : 1) * w * 0.44;
          sign(...flat(at(face + 0.62, t), y), 0.66, 2.64, 0.13, yaw + Math.PI / 2, blade(Math.floor(rng() * 16)), 1);
          for (const up of [0.4, 2.2]) block(trim, face + 0.15, t, y + up, 0.04, 0.04, 0.3);
        }
        if (rng() < 0.6) for (let f = 0; f <= levels; f++) block(trim, face + 0.03, mid, KERB + SHOP_H + f * FLOOR_H - 0.12, w - 0.01, 0.1, 0.12);
        block(trim, face - 0.08, mid, top, w - 0.01, 0.8, 0.16);
        block(trim, face - 0.04, mid, top + 0.8, w, 0.07, 0.3);
        const roof = rng();
        if (roof < 0.24) spot.copies.push({ kind: 'tank', data: [...flat(at(face - 1.3, mid + rng() - 0.5), top), yaw + (rng() < 0.5 ? Math.PI / 2 : 0), 1, 1, 1, 1, 1, 1, 0, 0, 0] });
        else if (roof < 0.42) spot.copies.push({ kind: 'shed', data: [...flat(at(face - 0.5, mid), top), yaw, wide, 1, 1, ...pick(CLOTHS), 0, 0, 0] });
        else if (roof < 0.68) spot.copies.push({ kind: 'garden', data: [...flat(at(face - 0.55, mid), top), yaw, wide, 1, 1, 1, 1, 1, 0, 0, 0] });

        if (!corner) continue;
        const [gx, gz] = at(LOT - CORNER / 2, -LOT);
        const gable: Spot = { x: gx + nz * 0.6, z: gz - nx * 0.6, copies: [], end };
        spots.push(gable);
        const turned = Math.atan2(nz, -nx);
        const against = (out: number, y: number) => [gx + nz * out, y, gz - nx * out] as const;
        gable.copies.push({ kind: GABLES[Math.floor(bi * 3 + bj * 2 - nx - nz * 2 + 13) % GABLES.length], data: [...against(0.03, KERB), turned, CORNER / 4, 1, 1, ...doors, ...bulbs.clone().multiplyScalar(-0.6)] });
        for (let f = 0; f < levels; f++) gable.copies.push({ kind: front, data: [...against(0, KERB + SHOP_H + f * FLOOR_H), turned, CORNER / 4, 1, 1, ...blinds, ...lit()] });
        houses.add(...against(0.01, 0), CORNER, top, 0.03, turned, coat);
        if (rng() < 0.6) sign(...against(0.1, KERB + 3.14), CORNER * (0.8 + rng() * 0.15), 0.84, 0.16, turned, board(name), shut ? 0 : 0.35 + rng() * 0.65);
      }
    }
  };
  for (let bi = -1; bi <= GRID; bi++) for (let bj = -1; bj <= GRID; bj++) raise(bi, bj, SIDES);
  const passers = dress(spots, rng, festive, coarse);
  for (const { x, z, north } of RAMPS) spots.push({ x, z, copies: [{ kind: 'ramp', data: [x, 0, z, north ? 0 : Math.PI / 2, 1, 1, 1, ...WHITE, ...SODIUM.clone().multiplyScalar(-1.6)] }] });
  for (let i = 0; i <= GRID; i++) {
    for (const [nx, nz] of SIDES) {
      const past = (n: number) => (n ? (n > 0 ? -2 : GRID + 1) : i - 0.5);
      raise(past(nx), past(nz), [[nx, nz]]);
      const c = blockCenter(past(nx), past(nz));
      for (const [kind, t] of [['treeround', -7], ['treetall', 6]] as const) {
        const [x, z] = [c.x + nx * TREES - nz * t, c.z + nz * TREES + nx * t];
        spots.push({ x, z, copies: [{ kind, data: [x, KERB, z, Math.atan2(nx, nz), 1, 1, 1, ...WHITE, ...DARK] }], end: true });
      }
    }
  }
  assets.parked.forEach(({ near, far }, i) => Object.assign(parts, { [`bike${i}_near`]: near, [`bike${i}_far`]: far }));
  walks.build(scene, false, paving(slab));
  kerb.build(scene, true, kerbs(dirt));
  lines.build(scene, false, roadPaint(tar, dirt));
  houses.build(scene, walls(wall, dirt));
  trim.build(scene, walls(wall, dirt, true));
  signs.build(scene, true, boardMaterial(pictures), new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), { cell: { data: cells, size: 4 }, glow: { data: glows, size: 1 } });
  const shade = (kind: string, level: string) => (level === 'near' ? !SHOPS.includes(kind) : /^(tree|pole|cart|blind|canopy|tarp|bike|ramp)/.test(kind));
  const wire = streetMaterial(sheet, bump, 'wire');
  const own = { bike0: assets.asleep, bike1: assets.asleep, cables: wire, drops: wire };
  const scenery = new Scenery(scene, { parts, solid: streetMaterial(sheet, bump), leaf: streetMaterial(sheet, bump, 'leaf'), own, shade }, spots, coarse ? 28 : 54);
  const chunks = scene.children.filter((o) => o instanceof THREE.Group).flatMap((g) => g.children.filter((m) => m instanceof THREE.InstancedMesh));
  for (const { material } of chunks) rooted(material as THREE.NodeMaterial);
  const ends = new Set(chunks.filter(({ boundingSphere }) => Math.max(...boundingSphere!.center.toArray().map(Math.abs)) > CELL - ORIGIN));
  const crowd = new Crowd(scene, passers, assets, coarse);
  return {
    crowd,
    paint: roadPaint(tar, dirt, 0.3),
    decorate: (decor?: Decor) => (scenery.decor = occasion.now = decor),
    look: (camera: THREE.PerspectiveCamera, reach: number) => {
      scenery.update(camera, reach);
      crowd.look(camera);
      for (const c of chunks) c.visible = ends.has(c) || c.boundingSphere!.distanceToPoint(camera.position) < reach;
    },
  };
}

const flat = ([x, z]: readonly [number, number], y: number) => [x, y, z] as const;

/** Boxes that each carry the paint of their house. */
class Painted {
  private boxes = new Boxes();
  private dye: number[] = [];

  add(x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw: number, paint: THREE.Color) {
    this.boxes.add(x, y, z, sx, sy, sz, 0xffffff, yaw);
    this.dye.push(...paint);
  }

  build(scene: THREE.Scene, material: THREE.Material) {
    this.boxes.build(scene, true, material, undefined, { dye: { data: this.dye, size: 3 } });
  }
}

/** Lane dashes and zebra crossings. */
function markRoads(lines: Boxes) {
  for (let i = 0; i <= GRID; i++) {
    const a = nodePos(i, 0);
    for (let k = -1; k <= GRID; k++) {
      for (let s = ROAD / 2 + 4.6; s < CELL - ROAD / 2 - 3; s += 4.6) {
        const along = ORIGIN + k * CELL + s;
        lines.add(a.x, 0.004, along, 0.14, 0.008, 2, 0xffffff);
        lines.add(along, 0.004, a.x, 2, 0.008, 0.14, 0xffffff);
      }
    }
    for (let j = 0; j <= GRID; j++) {
      const n = nodePos(i, j);
      for (const [dx, dz] of SIDES) {
        if (i + dx < 0 || j + dz < 0 || i + dx > GRID || j + dz > GRID) continue;
        const cx = n.x + dx * (ROAD / 2 + 1.6);
        const cz = n.z + dz * (ROAD / 2 + 1.6);
        for (let s = -ROAD / 2 + 0.9; s < ROAD / 2 - 0.5; s += 1) {
          if (dx !== 0) lines.add(cx, 0.004, cz + s, 2.6, 0.008, 0.45, 0xffffff);
          else lines.add(cx + s, 0.004, cz, 0.45, 0.008, 2.6, 0xffffff);
        }
      }
    }
  }
}

/** Puts poles, cables, trees, carts, seats, parked bikes and what each occasion brings on the pavements, and says where people walk. */
export function dress(spots: Spot[], rng: () => number, festive: () => number, coarse: boolean) {
  const pick = <T,>(a: T[]) => a[Math.floor(rng() * a.length)];
  const passers: Passer[] = [];
  for (let bi = -1; bi <= GRID; bi++) {
    for (let bj = -1; bj <= GRID; bj++) {
      const c = blockCenter(bi, bj);
      const inside = bi >= 0 && bj >= 0 && bi < GRID && bj < GRID;
      const sides = SIDES.map(([nx, nz]): Pavement => ({ center: c.clone(), nx, nz, things: [-EDGE, 0, EDGE].map((t) => ({ n: EDGE, t, r: 0.18 })), next: [] }));
      for (const on of sides) {
        const { nx, nz, things } = on;
        const facing = (x: number, z: number) => sides.find((s) => s.nx === x && s.nz === z)!;
        on.next = [facing(-nz, nx), facing(nz, -nx)];
        const yaw = Math.atan2(nx, nz);
        const at = (n: number, t: number) => [c.x + nx * n - nz * t, c.z + nz * n + nx * t] as const;
        const put = (spot: Spot, kind: string, n: number, t: number, turn = 0, size = 1, dye = WHITE, lamp = DARK, y = KERB) =>
          spot.copies.push({ kind, data: [...flat(at(n, t), y), yaw + turn, size, size, size, ...dye, ...lamp] });
        const stand = (n: number, t: number, decor?: Decor) => {
          const [x, z] = at(n, t);
          const spot: Spot = { x, z, copies: [], decor };
          spots.push(spot);
          return spot;
        };
        const free = (n: number, t: number, r: number, decor?: Decor) => things.every((o) => (o.decor && o.decor !== decor) || Math.hypot(o.n - n, o.t - t) > o.r + r);
        const spare = (n: number, r: number, rand = rng, parts = [0], decor?: Decor) => {
          for (let k = 0; k < 12; k++) {
            const t = (rand() - 0.5) * (LOT * 2 - r * 2 - 1);
            if (parts.every((along) => free(n, t + along, r, decor))) return t;
          }
          return null;
        };

        for (const t of [-EDGE, 0]) {
          const pole = stand(EDGE, t);
          put(pole, rng() < 0.22 ? 'polebig' : 'pole', EDGE, t, 0, 1);
          if (t < 0 || nx + nz > 0) put(pole, 'lamp', EDGE, t, 0, 1, WHITE, SODIUM.clone().multiplyScalar(-3));
          if (rng() < 0.5) put(pole, 'drops', EDGE, t);
          put(stand(EDGE, t + EDGE / 2), 'cables', EDGE, t + EDGE / 2);
          for (const along of [2, 12]) {
            const [place, high] = [t + along + rng(), rng() * 0.8];
            for (const [decor, { ropes }] of Object.entries(OCCASIONS)) {
              let luck = festive();
              const rope = ropes.find(([, chance]) => (luck -= chance) < 0);
              if (rope) put(stand(HALF_BLOCK, place, decor as Decor), rope[0], HALF_BLOCK, place, 0, 1, WHITE, SHINE, rope[2] + high);
            }
          }
        }
        for (const middle of [-EDGE / 2, EDGE / 2]) {
          if (rng() > 0.66) continue;
          const t = middle + (rng() - 0.5) * 2.4;
          put(stand(TREES, t), rng() < 0.55 ? 'treeround' : 'treetall', TREES, t, (rng() - 0.5) * 0.5, 0.82 + rng() * 0.3);
          addSolid(...at(TREES, t), 0.3);
          things.push({ n: TREES, t, r: 0.3 });
        }
        if (rng() < 0.4) {
          const n = LOT + 1.45;
          const t = spare(n, 1.5);
          if (t !== null) {
            put(stand(n, t), rng() < 0.5 ? 'cartbread' : 'cartfruit', n, t, (rng() - 0.5) * 0.3, 1, pick(CLOTHS));
            addSolid(...at(n, t), 1.1);
            things.push({ n, t, r: 1.05 });
          }
        }
        if (rng() < (coarse ? 0.4 : 0.85)) {
          const n = LOT + 1.4;
          const count = 2 + Math.floor(rng() * 4);
          const start = spare(n, count * 0.36);
          for (let k = 0; start !== null && k < count; k++) {
            const t = start + (k - (count - 1) / 2) * 0.72;
            things.push({ n, t, r: 0.7 });
            const spot = stand(n + rng() * 0.1, t);
            spot.near = coarse ? 14 : 24;
            put(spot, rng() < 0.6 ? 'bike0' : 'bike1', n + rng() * 0.1, t, 0.3 + rng() * 0.12, 1, pick(COATS));
          }
        }
        for (const [kind, n, r, chance] of [['seats', LOT + 1.45, 1, 0.5], ['pots', LOT + 0.4, 0.5, 0.45], ['junk', EDGE - 0.1, 0.6, 0.4], ['box', EDGE - 0.1, 0.5, 0.22]] as const) {
          if (rng() > chance) continue;
          const t = spare(n, r);
          if (t === null || (kind === 'pots' && t > LOT - CORNER - r)) continue;
          put(stand(n, t), kind, n, t, 0, 1);
          things.push({ n, t, r: r * 0.7 });
        }
        for (const [name, { out }] of Object.entries(OCCASIONS)) {
          const decor = name as Decor;
          for (const [kind, n, r, parts, chance] of out) {
            if (festive() > chance) continue;
            const t = spare(n, r, festive, parts, decor);
            if (t === null) continue;
            put(stand(n, t, decor), kind, n, t, 0, 1, WHITE, SHINE);
            things.push(...parts.map((along) => ({ n, t: t + along, r, decor })));
          }
        }
        if (inside) furnish(bi, bj, nx, nz, things);
        for (let k = 0; inside && k < (coarse ? 1 : 2); k++) {
          passers.push({ on, n: LOT + 1.2 + rng() * 1.5, t: (rng() - 0.5) * LOT * 1.8, look: Math.floor(rng() * 1000), walks: rng() < 0.6, yaw: yaw + (rng() - 0.5) * 3 });
        }
      }
    }
  }
  return passers;
}
