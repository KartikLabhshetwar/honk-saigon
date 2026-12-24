import { CELL, LOT, ORIGIN, PLAN, ROAD, alleyOf, cellAt, inCell, lineAt, planOf } from './city';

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

/** The streets that run along z and along x. After sixteen of them the names start anew. */
const NORTH = ['Nguyễn Trung Trực', 'Nam Kỳ Khởi Nghĩa', 'Pasteur', 'Nguyễn Huệ', 'Đồng Khởi', 'Hai Bà Trưng', 'Thi Sách', 'Chu Mạnh Trinh', 'Tôn Đức Thắng', 'Đinh Tiên Hoàng', 'Mạc Đĩnh Chi', 'Phùng Khắc Khoan', 'Trương Định', 'Lê Quý Đôn', 'Nguyễn Bỉnh Khiêm', 'Cách Mạng Tháng Tám'];
const EAST = ['Nguyễn Du', 'Lý Tự Trọng', 'Lê Thánh Tôn', 'Lê Lợi', 'Mạc Thị Bưởi', 'Huỳnh Thúc Kháng', 'Ngô Đức Kế', 'Hải Triều', 'Hàm Nghi', 'Nguyễn Thị Minh Khai', 'Điện Biên Phủ', 'Võ Văn Tần', 'Nguyễn Đình Chiểu', 'Võ Thị Sáu', 'Lê Duẩn', 'Trần Hưng Đạo'];
const ARRIVING = 18;
/** Facing further away from the way than this means turning round, and how many metres longer another way may be to spare somebody that. */
const ROUND = 2.1;
const TROUBLE = 30;

const line = (i: number) => ORIGIN + i * CELL;
const isLine = (v: number) => Math.abs(v - line(lineAt(v))) < 0.01;
export const walk = (a: Place, b: Place) => Math.abs(a.x - b.x) + Math.abs(a.z - b.z);
const isCrossing = ({ x, z }: Place) => isLine(x) && isLine(z);

/** The street under a place: the axis it runs along, the spot on its centre line and the crossings at both ends. Whoever stands on a crossing goes on from its middle, first of all the way they look. */
function street(p: Place, yaw = 0) {
  const x = line(lineAt(p.x));
  const z = line(lineAt(p.z));
  const [dx, dz] = [Math.abs(p.x - x), Math.abs(p.z - z)];
  if (Math.max(dx, dz) < ROAD / 2) return { along: (Math.abs(Math.sin(yaw)) > Math.SQRT1_2 ? 'x' : 'z') as keyof Place, spot: { x, z }, ends: [{ x, z }] };
  const along: keyof Place = dx <= dz ? 'z' : 'x';
  const put = (v: number): Place => (along === 'z' ? { x, z: v } : { x: v, z });
  const i = cellAt(p[along]);
  return { along, spot: put(p[along]), ends: [put(line(i)), put(line(i + 1))] };
}

/** The ways out of an alley or across open ground: each starts at the place itself and ends in the middle of a street. Whoever is on a street or on the pavement beside it needs none. */
function exits({ x, z }: Place): [Place, Place][] {
  const [bi, bj] = [cellAt(x), cellAt(z)];
  const plan = planOf(bi, bj);
  if (plan === PLAN.houses || Math.max(Math.abs(inCell(x)), Math.abs(inCell(z))) > LOT) return [];
  const along = (at: number) => [bj, bj + 1].map((j): [Place, Place] => [{ x: at, z }, { x: at, z: line(j) }]);
  const across = (at: number) => [bi, bi + 1].map((i): [Place, Place] => [{ x, z: at }, { x: line(i), z: at }]);
  if (plan === PLAN.alleyZ) return along(line(bi + 0.5) + alleyOf(bi, bj));
  if (plan === PLAN.alleyX) return across(line(bj + 0.5) + alleyOf(bi, bj));
  return [...along(x), ...across(z)];
}

/** Shortest way through the streets between two places, as the points where it bends. `round` is how many metres it costs to turn round first. */
export function route(from: Place, to: Place, yaw = 0, round = 0): Place[] {
  const ways = exits(from).map(([start, exit]) => [start, ...byStreet(exit, to, heading(start, exit), round)]);
  if (!ways.length) return byStreet(from, to, yaw, round);
  const cost = (way: Place[]) => length(way) + (Math.abs(bearing(way[0], yaw, way[1])) > ROUND ? round : 0);
  return ways.reduce((a, b) => (cost(b) < cost(a) ? b : a));
}

function byStreet(from: Place, to: Place, yaw: number, round: number): Place[] {
  const a = street(from, yaw);
  const b = street(to);
  const across: keyof Place = a.along === 'z' ? 'x' : 'z';
  if (a.along === b.along && a.spot[across] === b.spot[across]) return [a.spot, b.spot];
  let best: Place[] = [];
  let least = Infinity;
  for (const p of a.ends) {
    for (const q of b.ends) {
      const all = [a.spot, p, a.along === 'z' ? { x: p.x, z: q.z } : { x: q.x, z: p.z }, q, b.spot];
      const way = all.filter((at, i) => i === 0 || walk(at, all[i - 1]) > 0.01);
      const cost = length(way) + (way[1] && Math.abs(bearing(way[0], yaw, way[1])) > ROUND ? round : 0);
      if (cost >= least) continue;
      least = cost;
      best = way;
    }
  }
  return best;
}

/** The way for somebody on the move, who would rather ride on a little than turn round. */
export const wayFor = (from: Place, to: Place, yaw: number) => route(from, to, yaw, TROUBLE);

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
/** The street that a leg of a route follows, or the one it leads to from an alley or a park. */
function named(a: Place, b: Place) {
  const north = Math.abs(b.x - a.x) < Math.abs(b.z - a.z);
  const on = isLine(north ? a.x : a.z);
  const { x, z } = on ? a : b;
  return north === on ? NORTH[lineAt(x) & 15] : EAST[lineAt(z) & 15];
}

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

/** The next thing to do on a route. A corner counts only once no other crossing lies before it, and the goal only once no corner does. */
export function nextStep(from: Place, yaw: number, way: Place[], to: Place): Step {
  const turn = bearing(from, yaw, to);
  const left = Math.hypot(to.x - from.x, to.z - from.z);
  const off = way.length < 2 ? 0 : bearing(way[0], yaw, way[1]);
  const askew = Math.abs(off) > 0.75;
  const [bend] = bends(way);
  const near = left < ARRIVING && !bend && !(askew && Math.abs(off) < ROUND && isCrossing(way[0]));
  if (near || way.length < 2) return { move: 'here', far: left, street: '', turn };
  const street = named(way[0], way[1]);
  if (Math.abs(off) > ROUND) return { move: 'around', far: 0, street, turn };
  if (askew) return { move: off > 0 ? 'left' : 'right', far: 0, street, turn };
  if (bend && bend.far < CELL - ROAD / 2 - 2) return { move: bend.side, far: Math.max(0, bend.far - ROAD / 2), street: bend.street, turn };
  return { move: 'straight', far: bend ? bend.far - ROAD / 2 : left, street, turn };
}
