import * as THREE from 'three/webgpu';
import { Fn, floor, float, hash, int, ivec3, select, texture3D, uint, vec2, vec3 } from 'three/tsl';
import { makeRng } from './city';

/** How many waves of soft noise there are before it repeats, and how many stored points make up one wave. */
const WAVES = 16;
const POINTS = 4;
const SLOPES = [[1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0], [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1], [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1]];
/** The block is cut at a slant, so that straight walls and flat roads never meet the same piece of it twice. */
const SLANT = [[0.7986, 0.3622, 0.4808], [-0.5427, 0.7618, 0.3536], [-0.2602, -0.5371, 0.8024]].map((row) => new THREE.Vector3(...row));

/** Works out a block of soft noise once. Every surface needs it at every point of the picture, and doing it anew each time would cost more than all their light and colour. */
function block() {
  const size = WAVES * POINTS;
  const rng = makeRng(23);
  const slopes = Array.from({ length: WAVES ** 3 }, () => SLOPES[Math.floor(rng() * SLOPES.length)]);
  const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const sides = Array.from({ length: size }, (_, i) => [0, 1].map((side) => {
    const wave = Math.floor(i / POINTS) + side;
    const off = (i + 0.5) / POINTS - wave;
    return { wave: wave % WAVES, off, share: ease(1 - Math.abs(off)) };
  }));
  const data = new Uint8Array(size ** 3);
  let i = 0;
  for (const deep of sides) {
    for (const down of sides) {
      for (const along of sides) {
        let sum = 0;
        for (const c of deep) {
          for (const b of down) {
            for (const a of along) {
              const [x, y, z] = slopes[(c.wave * WAVES + b.wave) * WAVES + a.wave];
              sum += (x * a.off + y * b.off + z * c.off) * a.share * b.share * c.share;
            }
          }
        }
        data[i++] = Math.max(0, Math.min(255, 127.5 + 127.5 * sum));
      }
    }
  }
  const out = new THREE.Data3DTexture(data, size, size, size);
  out.format = THREE.RedFormat;
  out.minFilter = out.magFilter = THREE.LinearFilter;
  out.wrapS = out.wrapT = out.wrapR = THREE.RepeatWrapping;
  out.needsUpdate = true;
  return out;
}

const stored = block();

/** Soft noise between about -0.8 and 0.8, with one wave to a metre. A plain picture does without. */
export const soft = Fn(([at]: any, builder: any) => {
  if (builder.context.plain) return float(0);
  const q: any = vec3(...(SLANT.map((row) => at.dot(row)) as [any, any, any])).mul(POINTS).sub(0.5).toVar();
  const cell: any = floor(q).toVar();
  const t: any = q.sub(cell).toVar();
  return texture3D(stored, cell.add(t.mul(t).mul(t.mul(-2).add(3))).add(0.5).div(WAVES * POINTS)).level(int(0)).r.mul(2).sub(1);
}) as (at: any) => any;

/** A random number from 0 to 1 for every whole place. */
export const dice = Fn(([at]: any) => {
  const cell: any = (ivec3 as any)(floor(at)).toVar();
  return hash(uint(cell.x.mul(73856093).bitXor(cell.y.mul(19349663)).bitXor(cell.z.mul(83492791))));
}) as (at: any) => any;

/** The two nearest of the points that are scattered over a plane, one to a square metre, as seen from `at`. */
export function nearest(at: any) {
  const cell: any = floor(at).toVar();
  const from: any = at.sub(cell).toVar();
  const first: any = vec2(9).toVar();
  const second: any = vec2(9).toVar();
  const best: any = float(99).toVar();
  const next: any = float(99).toVar();
  for (const x of [-1, 0, 1]) {
    for (const y of [-1, 0, 1]) {
      const own: any = dice(vec3(cell.add(vec2(x, y)), 0)).toVar();
      const to: any = vec2(own, own.mul(4096).fract()).add(vec2(x, y)).sub(from).toVar();
      const far: any = to.dot(to).toVar();
      const closer: any = far.lessThan(best).toVar();
      const between: any = closer.not().and(far.lessThan(next)).toVar();
      second.assign(select(closer, first, select(between, to, second)));
      next.assign(select(closer, best, select(between, far, next)));
      first.assign(select(closer, to, first));
      best.assign(select(closer, far, best));
    }
  }
  return { first, second };
}
