import { CELL, GRID, ORIGIN, ROAD } from './city';

export interface Place {
  x: number;
  z: number;
}

/** What a driver has to do next. */
export type Move = 'straight' | 'left' | 'right' | 'around' | 'here';

export interface Step {
  move: Move;
  /** Metres until it has to be done. */
  far: number;
  /** The street it leads to. */
  street: string;
  /** Where the goal lies, in radians to the left. */
  turn: number;
}

export interface Bend {
  at: Place;
  /** Metres of riding up to it. */
  far: number;
  side: 'left' | 'right';
  /** The heading it is reached with. */
  yaw: number;
  street: string;
}

const NORTH = ['Nguyễn Trung Trực', 'Nam Kỳ Khởi Nghĩa', 'Pasteur', 'Nguyễn Huệ', 'Đồng Khởi', 'Hai Bà Trưng', 'Thi Sách', 'Chu Mạnh Trinh', 'Tôn Đức Thắng'];
const EAST = ['Nguyễn Du', 'Lý Tự Trọng', 'Lê Thánh Tôn', 'Lê Lợi', 'Mạc Thị Bưởi', 'Huỳnh Thúc Kháng', 'Ngô Đức Kế', 'Hải Triều', 'Hàm Nghi'];
const ARRIVING = 18;

const line = (i: number) => ORIGIN + i * CELL;
const nearest = (v: number) => Math.min(GRID, Math.max(0, Math.round((v - ORIGIN) / CELL)));
const before = (v: number) => Math.min(GRID - 1, Math.max(0, Math.floor((v - ORIGIN) / CELL)));
export const walk = (a: Place, b: Place) => Math.abs(a.x - b.x) + Math.abs(a.z - b.z);

/** The street under a place: the axis it runs along, the spot on its centre line and the crossings at both ends. Whoever stands on a crossing goes on from its middle, first of all the way they look. */
function street(p: Place, yaw = 0) {
  const x = line(nearest(p.x));
  const z = line(nearest(p.z));
  const [dx, dz] = [Math.abs(p.x - x), Math.abs(p.z - z)];
  if (Math.max(dx, dz) < ROAD / 2) return { along: (Math.abs(Math.sin(yaw)) > Math.SQRT1_2 ? 'x' : 'z') as keyof Place, spot: { x, z }, ends: [{ x, z }] };
  const along: keyof Place = dx <= dz ? 'z' : 'x';
  const put = (v: number): Place => (along === 'z' ? { x, z: v } : { x: v, z });
  const i = before(p[along]);
  return { along, spot: put(p[along]), ends: [put(line(i)), put(line(i + 1))] };
}

/** Shortest way through the streets between two places, as the points where it bends. */
export function route(from: Place, to: Place, yaw = 0): Place[] {
  const a = street(from, yaw);
  const b = street(to);
  const across: keyof Place = a.along === 'z' ? 'x' : 'z';
  if (a.along === b.along && a.spot[across] === b.spot[across]) return [a.spot, b.spot];
  let best: Place[] = [];
  let least = Infinity;
  for (const p of a.ends) {
    for (const q of b.ends) {
      const length = walk(a.spot, p) + walk(p, q) + walk(q, b.spot);
      if (length >= least) continue;
      least = length;
      best = [a.spot, p, a.along === 'z' ? { x: p.x, z: q.z } : { x: q.x, z: p.z }, q, b.spot];
    }
  }
  return best.filter((p, i) => i === 0 || walk(p, best[i - 1]) > 0.01);
}

/** How many metres of riding a route takes. */
export const length = (way: Place[]) => way.reduce((sum, p, i) => (i ? sum + walk(way[i - 1], p) : 0), 0);

/** How many metres are left to ride for somebody who is where a route starts, also on their way over a crossing. */
export function remaining(from: Place, way: Place[]) {
  const [a, b] = way;
  if (!b) return 0;
  const [x, z] = [from.x - a.x, from.z - a.z];
  const [dx, dz] = [Math.sign(b.x - a.x), Math.sign(b.z - a.z)];
  return length(way) - (x * dx + z * dz) + Math.max(0, Math.abs(x * dz - z * dx) - ROAD / 4);
}

/** A distance in the steps that a road sign shows. */
export const rounded = (metres: number) => Math.max(5, Math.round(metres / 5) * 5);

/** The place so many metres along a route, and the heading there. */
export function alongRoute(way: Place[], far: number) {
  let i = 1;
  for (; i < way.length - 1 && far > walk(way[i - 1], way[i]); i++) far -= walk(way[i - 1], way[i]);
  const [a, b] = [way[i - 1], way[i]];
  const k = far / walk(a, b);
  return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, yaw: heading(a, b) };
}

/** How far to turn from a heading to face a place, in radians; positive is to the left. */
export function bearing(from: Place, yaw: number, to: Place) {
  const turn = Math.atan2(to.x - from.x, to.z - from.z) - yaw;
  return Math.atan2(Math.sin(turn), Math.cos(turn));
}

const heading = (a: Place, b: Place) => Math.atan2(b.x - a.x, b.z - a.z);
const named = (a: Place, b: Place) => (Math.abs(b.x - a.x) < Math.abs(b.z - a.z) ? NORTH[nearest(a.x)] : EAST[nearest(a.z)]);

/** The corners of a route in the order they are reached. */
export function bends(way: Place[]): Bend[] {
  const found: Bend[] = [];
  let far = 0;
  for (let i = 1; i < way.length - 1; i++) {
    const [a, b, c] = [way[i - 1], way[i], way[i + 1]];
    const yaw = heading(a, b);
    const turn = bearing(b, yaw, c);
    far += walk(a, b);
    if (Math.abs(turn) > 0.1) found.push({ at: b, far, side: turn > 0 ? 'left' : 'right', yaw, street: named(b, c) });
  }
  return found;
}

/** The next thing to do on a route. A corner counts only once no other crossing lies before it. */
export function nextStep(from: Place, yaw: number, way: Place[], to: Place): Step {
  const turn = bearing(from, yaw, to);
  const left = Math.hypot(to.x - from.x, to.z - from.z);
  if (left < ARRIVING || way.length < 2) return { move: 'here', far: left, street: '', turn };
  const off = bearing(way[0], yaw, way[1]);
  const street = named(way[0], way[1]);
  if (Math.abs(off) > 2.1) return { move: 'around', far: 0, street, turn };
  if (Math.abs(off) > 0.75) return { move: off > 0 ? 'left' : 'right', far: 0, street, turn };
  const [bend] = bends(way);
  if (bend && bend.far < CELL - ROAD / 2 - 2) return { move: bend.side, far: Math.max(0, bend.far - ROAD / 2), street: bend.street, turn };
  return { move: 'straight', far: bend ? bend.far - ROAD / 2 : left, street, turn };
}
