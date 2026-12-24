import * as THREE from 'three/webgpu';
import { blockOf, forget, isBuilt } from './block';
import { CELL, ORIGIN, LOT, cellAt, covered } from './city';
import type { Decor } from './levels';
import { mood } from './look';
import { LAYERS, type Copy, type Layer } from './site';

const PLACE = { place: 4, size: 3 };
/** What is stored for every copy, by what it is made of: where it stands and its turn, its size, its dye and the colour of its lamps, or its picture and how brightly that is lit. */
export const FIELDS = {
  plain: PLACE,
  painted: { ...PLACE, dye: 3 },
  board: { ...PLACE, cell: 4, glow: 1 },
  thing: { ...PLACE, dye: 3, lamp: 3 },
};
type Fields = Record<string, number>;

const EVERY = 6;
const CLOSE = 26;
const JUMP = 5;
const SLACK = 0.3;
const BULK = 7;
const RIM = 2;
const STEP = 7;
const LEVELS = ['near', 'far'] as const;
/** How far everything on a block reaches from its middle. */
const BLOCK = 40;
/** Where houses throw shadows into the picture from: metres to the side of the camera, away from the sun and towards it. */
const SHADE = { aside: 100, behind: 100, sunward: 195 };
/** How far past the last block in sight the city is built ahead of time, and from where on it is forgotten. */
const AHEAD = CELL;
const FORGOTTEN = 700;

export interface Kit {
  parts: Record<string, THREE.BufferGeometry>;
  solid: THREE.Material;
  leaf: THREE.Material;
  /** Materials of the kinds that are not made of the shared street picture. */
  own: Record<string, THREE.Material>;
  shade: (kind: string, level: (typeof LEVELS)[number]) => boolean;
  /** What the boxes of each layer are made of, and whether they throw shadows. */
  layers: Record<Layer, { fields: Fields; material: THREE.Material; shadow: boolean }>;
}

/** All copies of one thing that are in sight, drawn together. */
class Rack {
  private buffer!: THREE.InstancedInterleavedBuffer;
  private meshes: { mesh: THREE.Mesh<THREE.InstancedBufferGeometry>; part: THREE.BufferGeometry }[];
  private stride: number;
  private room = 0;
  private count = 0;
  private seen = 0;
  private fields: Fields;
  private shadow: boolean;

  constructor(group: THREE.Group, parts: [THREE.BufferGeometry | undefined, THREE.Material][], fields: Fields, shadow: boolean) {
    this.fields = fields;
    this.shadow = shadow;
    this.stride = Object.values(fields).reduce((a, b) => a + b);
    this.meshes = parts.flatMap(([part, material]) => {
      if (!part) return [];
      const mesh = new THREE.Mesh(new THREE.InstancedBufferGeometry(), material);
      mesh.frustumCulled = false;
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      mesh.onBeforeShadow = () => void (mesh.geometry.instanceCount = this.count);
      mesh.onAfterShadow = () => void (mesh.geometry.instanceCount = this.seen);
      group.add(mesh);
      return [{ mesh, part }];
    });
    this.widen(16);
  }

  /** Makes room for more copies. */
  private widen(room: number) {
    const data = new Float32Array(room * this.stride);
    if (this.room) data.set(this.buffer.array as Float32Array);
    this.room = room;
    this.buffer = new THREE.InstancedInterleavedBuffer(data, this.stride).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedInterleavedBuffer;
    for (const { mesh, part } of this.meshes) {
      const shape = new THREE.InstancedBufferGeometry();
      shape.setIndex(part.index);
      for (const [name, values] of Object.entries(part.attributes)) shape.setAttribute(name, values);
      let at = 0;
      for (const [name, size] of Object.entries(this.fields)) {
        shape.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buffer, size, at));
        at += size;
      }
      shape.instanceCount = 0;
      mesh.geometry = shape;
    }
  }

  clear() {
    this.count = this.seen = 0;
  }

  /** Adds copies. Those that are behind the camera, where only their shadows can be seen, come after all that are in the picture. */
  put(data: ArrayLike<number>, ahead: boolean) {
    if (!ahead && !this.shadow) return;
    const count = this.count + data.length / this.stride;
    if (count > this.room) this.widen(count * 2);
    this.buffer.set(data, this.count * this.stride);
    this.count = count;
    if (ahead) this.seen = count;
  }

  show() {
    for (const { mesh } of this.meshes) mesh.geometry.instanceCount = this.seen;
    if (!this.count) return;
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(0, this.count * this.stride);
    this.buffer.needsUpdate = true;
  }
}

/** Whether houses stand between two points on the ground. */
export function hidden(ax: number, az: number, bx: number, bz: number) {
  const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / STEP);
  for (let i = 1; i < steps; i++) {
    const x = (ax + ((bx - ax) * i) / steps - ORIGIN) / CELL;
    const z = (az + ((bz - az) * i) / steps - ORIGIN) / CELL;
    const [bi, bj] = [Math.floor(x), Math.floor(z)];
    const [ox, oz] = [(x - bi - 0.5) * CELL, (z - bj - 0.5) * CELL];
    if (Math.abs(ox) < LOT - RIM && Math.abs(oz) < LOT - RIM && covered(bi, bj, ox, oz, RIM)) return true;
  }
  return false;
}

/** What the camera sees of the city: whatever is close, because its shadow may fall into view, and further away what is ahead of it and not behind houses. */
export class Sight {
  readonly eye = new THREE.Vector3(Infinity, 0, 0);
  readonly way = new THREE.Vector3();
  private flat = 1;
  private wide = 0;

  aim(camera: THREE.PerspectiveCamera) {
    camera.getWorldPosition(this.eye);
    camera.getWorldDirection(this.way);
    this.flat = Math.hypot(this.way.x, this.way.z);
    this.wide = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * camera.aspect) / Math.max(this.flat, 0.2) + SLACK;
  }

  /** Whether something of that size on the ground reaches into the picture, houses in between aside. */
  faces(x: number, z: number, size = 0) {
    const dx = x - this.eye.x;
    const dz = z - this.eye.z;
    const d = Math.hypot(dx, dz);
    if (d <= size) return true;
    return Math.acos(THREE.MathUtils.clamp((dx * this.way.x + dz * this.way.z) / (this.flat * d), -1, 1)) < this.wide + Math.asin(size / d);
  }

  /** How far away a place on the ground is, or Infinity where it is out of sight or out of reach. */
  to(x: number, z: number, reach = Infinity) {
    const { eye } = this;
    const d = Math.hypot(x - eye.x, z - eye.z);
    return d < CLOSE || (d < reach && this.faces(x, z) && !hidden(eye.x, eye.z, x, z)) ? d : Infinity;
  }
}

/** A block that counts for the picture: how far away it is, and whether it is in it or only throws its shadow there. */
interface Seen {
  bi: number;
  bj: number;
  far: number;
  ahead: boolean;
}

/** Draws what can be seen of the endless city: close things in full, the others as simple shapes. */
export class Scenery {
  decor?: Decor;
  private near: number;
  private simple: boolean;
  private layers: Record<Layer, Rack>;
  private racks: Record<string, Map<string, Rack>>;
  private wait = 0;
  private sight = new Sight();
  private eye = new THREE.Vector3();
  private way = new THREE.Vector3();
  private lastDecor?: Decor;
  private shown = '';
  /** The block of the camera when everything around it had been built. */
  private built = '';

  constructor(scene: THREE.Scene, { parts, solid, leaf, own, shade, layers }: Kit, near: number, simple: boolean) {
    this.near = near;
    this.simple = simple;
    const group = new THREE.Group();
    const cube = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    this.layers = Object.fromEntries(LAYERS.map((l) => [l, new Rack(group, [[cube, layers[l].material]], layers[l].fields, layers[l].shadow)])) as Record<Layer, Rack>;
    const kinds = new Set(Object.keys(parts).map((name) => name.split('_')[0]));
    this.racks = Object.fromEntries(LEVELS.map((level) => [level, new Map([...kinds].map((kind) =>
      [kind, new Rack(group, [[parts[`${kind}_${level}`], own[kind] ?? solid], [parts[`${kind}_${level}_leaf`], leaf]], FIELDS.thing, shade(kind, level))]))]));
    scene.add(group);
  }

  /** The blocks that count for the picture, the nearest first. */
  private around(reach: number) {
    const { eye } = this.sight;
    const sun = mood.sunDir.value;
    const level = Math.hypot(sun.x, sun.z) || 1;
    const [ci, cj] = [cellAt(eye.x), cellAt(eye.z)];
    const most = Math.ceil((reach + BLOCK) / CELL);
    const found: Seen[] = [];
    for (let bi = ci - most; bi <= ci + most; bi++) {
      for (let bj = cj - most; bj <= cj + most; bj++) {
        const [x, z] = [ORIGIN + (bi + 0.5) * CELL, ORIGIN + (bj + 0.5) * CELL];
        const [dx, dz] = [x - eye.x, z - eye.z];
        const far = Math.hypot(dx, dz);
        if (far > reach + BLOCK) continue;
        const ahead = this.sight.faces(x, z, BLOCK);
        const sunward = (dx * sun.x + dz * sun.z) / level;
        const aside = Math.abs(dx * sun.z - dz * sun.x) / level;
        if (ahead || (aside < SHADE.aside && sunward > -SHADE.behind && sunward < SHADE.sunward)) found.push({ bi, bj, far, ahead });
      }
    }
    return found.sort((a, b) => a.far - b.far);
  }

  /** Builds one more block that will soon come into sight. */
  private prepare(reach: number) {
    const [ci, cj] = [cellAt(this.eye.x), cellAt(this.eye.z)];
    const here = `${ci},${cj}`;
    if (here === this.built) return;
    const most = Math.ceil((reach + BLOCK + AHEAD) / CELL);
    let best = Infinity;
    let next: [number, number] | null = null;
    for (let i = -most; i <= most; i++) {
      for (let j = -most; j <= most; j++) {
        const far = Math.hypot(i, j) * CELL;
        if (far >= best || far > reach + BLOCK + AHEAD || isBuilt(ci + i, cj + j)) continue;
        best = far;
        next = [ci + i, cj + j];
      }
    }
    if (next) return void blockOf(...next);
    this.built = here;
    forget(this.eye, FORGOTTEN);
  }

  /** Chooses again what to draw, every few frames or as soon as the camera has jumped. */
  update(camera: THREE.PerspectiveCamera, reach: number) {
    const { sight } = this;
    camera.getWorldPosition(this.eye);
    camera.getWorldDirection(this.way);
    this.prepare(reach);
    if (--this.wait > 0 && this.eye.distanceTo(sight.eye) < JUMP && this.way.dot(sight.way) > 0.97 && this.decor === this.lastDecor) return;
    this.wait = EVERY;
    this.lastDecor = this.decor;
    sight.aim(camera);
    const seen = this.around(reach);
    this.lay(seen);
    for (const level of LEVELS) for (const rack of this.racks[level].values()) rack.clear();
    const behind: [Copy, Rack][] = [];
    for (const { bi, bj, far, ahead: close } of seen) {
      if (!close && far > CLOSE + BLOCK) continue;
      for (const { x, z, copies, decor, extra, near = 1 } of blockOf(bi, bj).clusters) {
        if ((decor && decor !== this.decor) || (extra && this.simple)) continue;
        const d = sight.to(x, z, reach);
        if (d === Infinity) continue;
        const racks = this.racks[d < near * this.near ? 'near' : 'far'];
        const ahead = sight.faces(x, z, BULK);
        for (const copy of copies) {
          const rack = racks.get(copy.kind)!;
          if (ahead) rack.put(copy.data, true);
          else behind.push([copy, rack]);
        }
      }
    }
    for (const [{ data }, rack] of behind) rack.put(data, false);
    for (const level of LEVELS) for (const rack of this.racks[level].values()) rack.show();
  }

  /** Lays out the boxes of the blocks in sight, unless they are the same as before. */
  private lay(seen: Seen[]) {
    const order = [...seen.filter((s) => s.ahead), ...seen.filter((s) => !s.ahead)];
    const key = order.map(({ bi, bj, ahead }) => `${bi},${bj},${+ahead}`).join();
    if (key === this.shown) return;
    this.shown = key;
    for (const layer of LAYERS) {
      const rack = this.layers[layer];
      rack.clear();
      for (const { bi, bj, ahead } of order) rack.put(blockOf(bi, bj).boxes[layer], ahead);
      rack.show();
    }
  }
}
