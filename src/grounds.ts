import { ALLEY, HALF_BLOCK, KERB, LIGHTS, LOT, PLAN, alleyOf, planOf } from './city';
import type { Pavement, Room } from './crowd';
import type { Place } from './nav';
import { BULBS, CLOTHS, DARK, LACQUERS, WHITE, along, atNight, type Dye, type Layer, type Site, type Wall } from './site';

/** The plan of a park in metres from its middle: half the width of its paths, and where its middle and its lawns end. */
const PATH = 2;
const PLAZA = 5.2;
const LAWN = 14.2;
const RIM = 0.12;
const TURF = KERB + 0.05;
/** How far the plates of a square reach, how wide the bands in them are, and the stones that both are made of. */
const PLATES = 14.7;
const BAND = 0.6;
const STONES: [field: Dye, band: Dye][] = [[[0.36, 0.34, 0.3], [0.13, 0.125, 0.12]], [[0.33, 0.29, 0.24], [0.27, 0.13, 0.095]], [[0.25, 0.25, 0.245], [0.42, 0.39, 0.33]]];
/** What stands along the walls of an alley: half its length and half its depth. */
const CLUTTER: [kind: string, long: number, deep: number][] = [['pots', 1.65, 0.4], ['pots', 1.65, 0.4], ['junk', 1.35, 0.42], ['box', 0.53, 0.25], ['seats', 1.4, 0.72], ['bike0', 0.95, 0.36], ['bike1', 0.95, 0.36], ['bike0', 0.95, 0.36]];
/** Half the length of the cables between two poles. */
const SPAN = (HALF_BLOCK - 0.7) / 2;
const IRON: Dye = [0.05, 0.05, 0.05];
/** Small things that turn simple sooner than others. */
const CLOSE: Record<string, number> = { bed: 0.4, bench: 0.6, hedge: 0.6 };

/** A quarter of a block: u and v are metres from its middle along the two streets beside it, the other way round if it is turned. */
function quarter(site: Site, sx: number, sz: number, turned: boolean) {
  const { x, z } = site.middle;
  const way = (u: number, v: number): readonly [number, number] => (turned ? [v * sx, u * sz] : [u * sx, v * sz]);
  const at = (u: number, v: number): readonly [number, number] => {
    const [dx, dz] = way(u, v);
    return [x + dx, z + dz];
  };
  const put = (kind: string, u: number, v: number, y: number, [du, dv]: readonly [number, number] = [0, -1], size = 1, dye: Dye = WHITE, lamp: Dye = DARK) =>
    site.put(site.stand(at(u, v), { near: CLOSE[kind] }), kind, at(u, v), y, Math.atan2(...way(du, dv)), [size, size, size], dye, lamp);
  return {
    at,
    put,
    box: (layer: Layer, u: number, v: number, long: number, deep: number, tall: number, dye: Dye = []) => site.box(layer, at(u, v), 0, turned ? deep : long, tall, turned ? long : deep, 0, dye),
    room: (u: number, v: number, long: number, deep: number): Wall => ({ ...spot(at(u, v)), wide: turned ? deep : long, long: turned ? long : deep, low: true }),
    post: (u: number, v: number, r: number, low = false) => site.solids.push({ ...spot(at(u, v)), r, low }),
  };
}
const spot = ([x, z]: readonly [number, number]): Place => ({ x, z });
const CORNERS = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const quarters = (site: Site) => CORNERS.map(([sx, sz]) => [false, true].map((turned) => quarter(site, sx, sz, turned)));

/** The middle of a park or a square: a fountain, or an old tree among flowers. */
function heart(site: Site) {
  const { x, z } = site.middle;
  const old = site.chance() < 0.3;
  const all = site.stand([x, z]);
  if (old) site.put(all, 'treeround', [x, z], KERB, site.chance() * 6, [1.5, 1.35, 1.5]);
  else for (const kind of ['fountain', 'falls']) site.put(all, kind, [x, z], KERB, 0);
  if (old) for (const [dx, dz] of [[1.35, 0], [-1.35, 0], [0, 1.35], [0, -1.35]]) site.put(all, 'bed', [x + dx, z + dz], KERB, Math.atan2(dx, dz));
  site.solids.push({ x, z, r: old ? 1.95 : 2.8, low: true }, { x, z, r: old ? 0.45 : 1.25 });
}

const lantern = (site: Site) => atNight(site.pick(BULBS.slice(0, 2)), 2.4);
const mostly = ({ chance }: Site, share: number) => chance() < share;
const tree = (site: Site, { put, post }: ReturnType<typeof quarter>, u: number, v: number, y: number) => {
  put(site.pick(['treeround', 'treetall']), u, v, y, [site.chance() - 0.5, site.chance() - 0.5], 0.9 + site.chance() * 0.3);
  post(u, v, 0.32);
};

/** Lawns, flowers and old trees around a fountain, with two paths across. */
function park(site: Site) {
  const { chance } = site;
  for (const halves of quarters(site)) {
    const [whole] = halves;
    whole.box('lawn', (PATH + LAWN) / 2, (PLAZA + LAWN) / 2, LAWN - PATH, LAWN - PLAZA, TURF);
    whole.box('lawn', (PLAZA + LAWN) / 2, (PATH + PLAZA) / 2, LAWN - PLAZA, PLAZA - PATH, TURF);
    whole.put('parklamp', LIGHTS.park.off, LIGHTS.park.off, KERB, [0, -1], 1, WHITE, lantern(site));
    whole.post(LIGHTS.park.off, LIGHTS.park.off, 0.18);
    tree(site, whole, 11 + chance() * 1.4, 11 + chance() * 1.4, TURF);
    for (const half of halves) {
      half.box('kerb', (PLAZA + LAWN) / 2, PATH, LAWN - PLAZA, RIM, TURF + 0.05);
      half.box('kerb', (PATH + LAWN) / 2, LAWN, LAWN - PATH + RIM, RIM, TURF + 0.05);
      half.box('kerb', (PATH + PLAZA) / 2, PLAZA, PLAZA - PATH + RIM, RIM, TURF + 0.05);
      half.put('bed', 3.6, PLAZA + 0.62, KERB);
      site.plants.push(half.room(3.6, PLAZA + 0.62, 1.15, 0.45));
      if (mostly(site, 0.55)) tree(site, half, 6.6 + chance(), 11.6 + chance() * 1.2, TURF);
      if (mostly(site, 0.8)) {
        const u = 7.2 + chance() * 4.6;
        half.put('bench', u, PATH + 0.6, KERB);
        site.walls.push(half.room(u, PATH + 0.6, 0.85, 0.32));
      }
      if (mostly(site, 0.65)) {
        for (const u of [5.2, 7.2, 9.2]) half.put('hedge', u, LAWN - 0.45, TURF);
        site.plants.push(half.room(7.2, LAWN - 0.45, 3.05, 0.24));
      }
    }
    for (let u = PATH + 0.8; u < LAWN - 0.5; u += 1.5) {
      for (let v = PATH + 0.8; v < LAWN - 0.5; v += 1.5) {
        if ((u < PLAZA + 0.7 && v < PLAZA + 0.7) || chance() > 0.7) continue;
        const here = whole.at(u + (chance() - 0.5) * 0.8, v + (chance() - 0.5) * 0.8);
        site.put(site.stand(here, { near: 0.34, extra: true }), 'grass', here, TURF - 0.01, chance() * 6, [1, 0.8 + chance() * 0.6, 1]);
      }
    }
  }
}

/** An open place paved with plates, with trees and carts around a fountain. */
function square(site: Site) {
  const { x, z } = site.middle;
  const [field, band] = site.pick(STONES);
  const outer = PLATES - BAND * 2;
  const pave = (at: readonly [number, number], wide: number, deep: number, dye: Dye) => site.box('slabs', at, 0, wide, KERB, deep, 0, dye);
  const edge = (PLATES + HALF_BLOCK - 0.15) / 2;
  const wide = HALF_BLOCK - 0.15 - PLATES;
  pave([x, z], outer * 2, BAND * 2, band);
  for (const s of [-1, 1]) {
    site.box('walks', [x + s * edge, z], 0, wide, KERB, HALF_BLOCK * 2 - 0.3);
    site.box('walks', [x, z + s * edge], 0, PLATES * 2, KERB, wide);
    pave([x, z + (s * (outer + BAND)) / 2], BAND * 2, outer - BAND, band);
    pave([x + s * (PLATES - BAND), z], BAND * 2, PLATES * 2, band);
    pave([x, z + s * (PLATES - BAND)], outer * 2, BAND * 2, band);
  }
  for (const halves of quarters(site)) {
    const [whole] = halves;
    const [half, size] = [(BAND + outer) / 2, outer - BAND];
    whole.box('slabs', half, half, size, size, KERB, field);
    whole.put('parklamp', LIGHTS.park.off, LIGHTS.park.off, KERB, [0, -1], 1, WHITE, lantern(site));
    whole.post(LIGHTS.park.off, LIGHTS.park.off, 0.18);
    if (mostly(site, 0.85)) tree(site, whole, 11.4, 11.4, KERB);
    const cart = mostly(site, 0.4);
    if (cart) {
      whole.put(site.pick(['cartbread', 'cartfruit']), 9.1, 9.1, KERB, [-1, -1], 1, site.pick(CLOTHS));
      whole.post(9.1, 9.1, 1.1);
    }
    halves.forEach((each, k) => {
      if (mostly(site, 0.8)) tree(site, each, 4.6, 11.4, KERB);
      if (!mostly(site, 0.85)) return;
      const seats = cart && k === 1;
      each.put(seats ? 'seats' : 'bench', 8, 11.4, KERB);
      site.walls.push(each.room(8, 11.4, seats ? 1.4 : 0.85, seats ? 0.7 : 0.32));
    });
  }
}

/** A lane between the houses: washing and cables above, pots, bikes and stools along its walls. */
function alley(site: Site, off: number, on: Pavement) {
  const { chance, middle } = site;
  const { nx, nz } = on;
  const at = along({ x: middle.x, z: middle.z, nx, nz });
  const yaw = Math.atan2(nx, nz);
  const across = yaw + Math.PI / 2;
  const shade = 0.17 + chance() * 0.06;
  const put = (kind: string, n: number, t: number, y: number, turn: number, dye: Dye = WHITE, lamp: Dye = DARK) => site.put(site.stand(at(n, t)), kind, at(n, t), y, turn, WHITE, dye, lamp);
  for (const s of [-1, 1]) {
    site.box('slabs', at(off + s * (ALLEY / 2 + 0.23), 0), 0, LOT * 2, KERB + 0.012, ALLEY + 0.16, yaw, [shade, shade * 0.95, shade * 0.87]);
    put('cables', 0, s * SPAN, KERB, yaw);
    put('pendant', off, s * LIGHTS.alley.off, LIGHTS.alley.y, across, WHITE, atNight(BULBS[0], 1.6));
  }
  site.box('slabs', at(off, 0), 0, LOT * 2, KERB + 0.006, 0.3, yaw, [0.06, 0.058, 0.055]);
  const wall = off - Math.sign(off) * ALLEY;
  site.box('trim', at(0, 0), 4.9, 0.07, 3.5, 0.07, yaw, IRON);
  for (const y of [5.2, 7.6]) site.box('trim', at(wall / 2, 0), y, 0.05, 0.05, Math.abs(wall), yaw, IRON);
  for (const t of [-12, -4.4, 0, 4.4, 12]) if (chance() < 0.55) put('laundry', off, t + chance() * 1.2 - 0.6, 5 + chance() * 2.4, across);
  let side = chance() < 0.5 ? 1 : -1;
  let idle = 2;
  for (let t = -13 + chance() * 1.5; ; side = -side) {
    const [kind, long, deep] = site.pick(CLUTTER);
    t += long;
    if (t + long > 13.6) break;
    const n = off + side * (ALLEY - deep - 0.06);
    const parked = kind.startsWith('bike');
    put(kind, n, t, KERB, parked ? yaw + (chance() < 0.5 ? Math.PI / 2 : -Math.PI / 2) : side > 0 ? yaw + Math.PI : yaw, parked ? site.pick(LACQUERS) : WHITE);
    const [x, z] = at(n, t);
    site.walls.push({ x, z, wide: Math.abs(nx * deep) + Math.abs(nz * long), long: Math.abs(nz * deep) + Math.abs(nx * long), low: true });
    if (idle > 0 && chance() < 0.4) {
      idle--;
      stay(site, on, off - side * (ALLEY - 0.62), t, side > 0 ? yaw : yaw + Math.PI, idle === 0);
    }
    t += long + 0.9 + chance() * 1.8;
  }
  stroll(site, on, off + (chance() < 0.5 ? 0.7 : -0.7), chance() * 16 - 8, { n: [off - 1.3, off + 1.3], t: [-LOT, LOT] });
}

/** Somebody who stands there and looks that way. */
function stay(site: Site, on: Pavement, n: number, t: number, yaw: number, extra: boolean) {
  site.bring({ on, n, t, yaw: yaw + (site.chance() - 0.5) * 1.2, walks: false, extra, room: { n: [n - 0.5, n + 0.5], t: [t - 2, t + 2] } });
}

/** Somebody who walks up and down along t. */
function stroll(site: Site, on: Pavement, n: number, t: number, room: Room, extra = false) {
  site.bring({ on, n, t, yaw: 0, walks: true, extra, room });
}

/** People around the middle of a park or a square, and on the paths that lead there. */
function visit(site: Site, sides: Pavement[]) {
  const { chance } = site;
  for (const on of sides) {
    const yaw = Math.atan2(on.nx, on.nz);
    if (chance() < 0.75) {
      const [n, t] = [3.7 + chance() * 0.8, (chance() - 0.5) * 3];
      stay(site, on, n, t, yaw + Math.PI, false);
      if (chance() < 0.5) stay(site, on, n + 0.3, t + 0.85, yaw - Math.PI / 2, true);
    }
    if (on.nx + on.nz < 0) continue;
    for (const arm of [-1, 1]) {
      if (chance() < 0.65) stroll(site, on, chance() < 0.5 ? 0.8 : -0.8, arm * (6 + chance() * 8), { n: [-1.6, 1.6], t: arm > 0 ? [PLAZA, LOT] : [-LOT, -PLAZA] }, arm > 0);
    }
  }
}

/** Furnishes the open ground of a block, or the alley through it. */
export function furnish(site: Site, bi: number, bj: number, sides: Pavement[]) {
  const plan = planOf(bi, bj);
  if (plan === PLAN.houses) return;
  if (plan < PLAN.park) return alley(site, alleyOf(bi, bj), sides.find((s) => (plan === PLAN.alleyX ? s.nz : s.nx) === 1)!);
  if (plan === PLAN.park) park(site);
  else square(site);
  heart(site);
  visit(site, sides);
}
