import type { Track } from '../levels';
import type { Point } from './mix';
import type { Kind, Place } from './voices';

/** Who is out on the street in each shift. The more often a kind is named, the more of them there are. */
export const CROWDS: Record<Track, readonly Kind[]> = {
  morning: ['seller', 'seller', 'seller', 'market', 'cafe', 'kids', 'caller'],
  noon: ['cafe', 'cafe', 'seller', 'seller', 'market', 'radio', 'caller'],
  monsoon: ['cafe', 'cafe', 'radio', 'caller'],
  night: ['cafe', 'cafe', 'cafe', 'seller', 'radio', 'caller'],
  festival: ['cafe', 'cafe', 'kids', 'kids', 'seller', 'market', 'caller'],
  sunset: ['seller', 'seller', 'kids', 'cafe', 'radio', 'caller'],
  flowers: ['market', 'market', 'seller', 'seller', 'seller', 'kids', 'caller'],
  storm: ['radio', 'cafe', 'caller'],
  match: ['fans', 'fans', 'cafe', 'seller', 'caller'],
  blackout: ['generator', 'generator', 'cafe', 'caller', 'kids'],
};

const BLOCK = 48;
const STEP = 24;
const PAVEMENT = 7.6;
const AROUND = 3;
const SHARE = 0.45;
let last: { track?: Track; cx: number; cz: number; places: Place[] } = { cx: 0, cz: 0, places: [] };

const chance = (x: number, z: number, salt: number) => {
  const v = Math.sin(x * 127.1 + z * 311.7 + salt * 74.7) * 43758.5453;
  return v - Math.floor(v);
};

/** Stands in for the list of the city: makes up people on the pavements around a point, always the same ones in the same street. */
export function placesAround({ x, z }: Point, track: Track): readonly Place[] {
  const cx = Math.round(x / STEP);
  const cz = Math.round(z / STEP);
  if (track === last.track && cx === last.cx && cz === last.cz) return last.places;
  const places: Place[] = [];
  for (let i = cx - AROUND; i <= cx + AROUND; i++) {
    for (let j = cz - AROUND; j <= cz + AROUND; j++) {
      if (chance(i, j, 0) > SHARE) continue;
      const kind = CROWDS[track][Math.floor(chance(i, j, 1) * CROWDS[track].length)];
      const kerb = chance(i, j, 2) < 0.5 ? -PAVEMENT : PAVEMENT;
      const along = (chance(i, j, 3) - 0.5) * STEP;
      const beside = (v: number) => Math.round((v * STEP) / BLOCK) * BLOCK + kerb;
      places.push({ kind, p: chance(i, j, 4) < 0.5 ? { x: beside(i), y: 1.5, z: j * STEP + along } : { x: i * STEP + along, y: 1.5, z: beside(j) } });
    }
  }
  last = { track, cx, cz, places };
  return places;
}
