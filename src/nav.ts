import { CELL, GRID, ORIGIN } from './city';

export interface Place {
  x: number;
  z: number;
}

const line = (i: number) => ORIGIN + i * CELL;
const nearest = (v: number) => Math.min(GRID, Math.max(0, Math.round((v - ORIGIN) / CELL)));
const before = (v: number) => Math.min(GRID - 1, Math.max(0, Math.floor((v - ORIGIN) / CELL)));
export const walk = (a: Place, b: Place) => Math.abs(a.x - b.x) + Math.abs(a.z - b.z);

/** The street under a place: the axis it runs along, the spot on its centre line and the crossings at both ends. */
function street(p: Place) {
  const x = line(nearest(p.x));
  const z = line(nearest(p.z));
  const along: keyof Place = Math.abs(p.x - x) <= Math.abs(p.z - z) ? 'z' : 'x';
  const put = (v: number): Place => (along === 'z' ? { x, z: v } : { x: v, z });
  const i = before(p[along]);
  return { along, spot: put(p[along]), ends: [put(line(i)), put(line(i + 1))] };
}

/** Shortest way through the streets between two places, as the points where it bends. */
export function route(from: Place, to: Place): Place[] {
  const a = street(from);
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

/** The place some way further along a route, or its end. */
export function ahead(way: Place[], far: number): Place {
  for (let i = 1; i < way.length; i++) {
    const [a, b] = [way[i - 1], way[i]];
    const leg = walk(a, b);
    if (leg >= far) return { x: a.x + ((b.x - a.x) * far) / leg, z: a.z + ((b.z - a.z) * far) / leg };
    far -= leg;
  }
  return way[way.length - 1];
}

/** How far to turn from a heading to face a place, in radians; positive is to the left. */
export function bearing(from: Place, yaw: number, to: Place) {
  const turn = Math.atan2(to.x - from.x, to.z - from.z) - yaw;
  return Math.atan2(Math.sin(turn), Math.cos(turn));
}
