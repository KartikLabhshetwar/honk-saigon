import * as THREE from 'three/webgpu';
import { CELL, LOT, ORIGIN } from './city';

/** What is stored for every copy: where it stands and its turn, its size, its dye and the colour of its lamps. */
const FIELDS = { place: 4, size: 3, dye: 3, lamp: 3 };
const STRIDE = Object.values(FIELDS).reduce((a, b) => a + b);
const EVERY = 6;
const CLOSE = 26;
const JUMP = 5;
const SLACK = 0.3;
const SOLID = LOT - 2;
const STEP = 7;
const LEVELS = ['near', 'far'] as const;

export interface Copy {
  kind: string;
  data: number[];
}

/** Things that stand together and are shown or skipped as one. */
export interface Spot {
  x: number;
  z: number;
  copies: Copy[];
  /** Only out during the festival. */
  festive?: boolean;
  /** From how far away the simple shapes will do, when not the usual distance. */
  near?: number;
  /** Closes the view down a street, so it is drawn from any distance. */
  end?: boolean;
}

export interface Kit {
  parts: Record<string, THREE.BufferGeometry>;
  solid: THREE.Material;
  leaf: THREE.Material;
  /** Materials of the kinds that are not made of the shared street picture. */
  own: Record<string, THREE.Material>;
  shade: (kind: string, level: (typeof LEVELS)[number]) => boolean;
}

/** All copies of one thing at one distance, drawn together. */
class Rack {
  private buffer: THREE.InstancedInterleavedBuffer;
  private shapes: THREE.InstancedBufferGeometry[] = [];
  private count = 0;

  constructor(group: THREE.Group, parts: [THREE.BufferGeometry | undefined, THREE.Material][], room: number, shadow: boolean) {
    this.buffer = new THREE.InstancedInterleavedBuffer(new Float32Array(room * STRIDE), STRIDE);
    for (const [part, material] of parts) {
      if (!part) continue;
      const shape = new THREE.InstancedBufferGeometry();
      shape.setIndex(part.index);
      for (const [name, data] of Object.entries(part.attributes)) shape.setAttribute(name, data);
      let at = 0;
      for (const [name, size] of Object.entries(FIELDS)) {
        shape.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buffer, size, at));
        at += size;
      }
      shape.instanceCount = 0;
      const mesh = new THREE.Mesh(shape, material);
      mesh.frustumCulled = false;
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      group.add(mesh);
      this.shapes.push(shape);
    }
  }

  clear() {
    this.count = 0;
  }

  put(data: number[]) {
    this.buffer.set(data, this.count++ * STRIDE);
  }

  show() {
    for (const s of this.shapes) s.instanceCount = this.count;
    if (!this.count) return;
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(0, this.count * STRIDE);
    this.buffer.needsUpdate = true;
  }
}

/** Whether a block of houses stands between two points on the ground. */
export function hidden(ax: number, az: number, bx: number, bz: number) {
  const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / STEP);
  for (let i = 1; i < steps; i++) {
    const x = ax + ((bx - ax) * i) / steps - ORIGIN;
    const z = az + ((bz - az) * i) / steps - ORIGIN;
    if (Math.abs((((x % CELL) + CELL) % CELL) - CELL / 2) < SOLID && Math.abs((((z % CELL) + CELL) % CELL) - CELL / 2) < SOLID) return true;
  }
  return false;
}

/** What the camera sees of the city: whatever is close, because its shadow may fall into view, and further away what is ahead of it and not behind houses. */
export class Sight {
  readonly eye = new THREE.Vector3(Infinity, 0, 0);
  readonly way = new THREE.Vector3();
  private flat = 1;
  private edge = 0;

  aim(camera: THREE.PerspectiveCamera) {
    camera.getWorldPosition(this.eye);
    camera.getWorldDirection(this.way);
    this.flat = Math.hypot(this.way.x, this.way.z);
    const wide = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * camera.aspect) / Math.max(this.flat, 0.2) + SLACK;
    this.edge = Math.cos(Math.min(Math.PI, wide));
  }

  /** How far away a place on the ground is, or Infinity where it is out of sight or out of reach. */
  to(x: number, z: number, reach = Infinity) {
    const { eye, way } = this;
    const dx = x - eye.x;
    const dz = z - eye.z;
    const d = Math.hypot(dx, dz);
    if (d < CLOSE) return d;
    return d > reach || (dx * way.x + dz * way.z) / this.flat < this.edge * d || hidden(eye.x, eye.z, x, z) ? Infinity : d;
  }
}

/** Draws what can be seen from the camera: close things in full, the others as simple shapes. */
export class Scenery {
  festival = false;
  private spots: Spot[];
  private near: number;
  private racks: Record<string, Map<string, Rack>>;
  private wait = 0;
  private sight = new Sight();
  private eye = new THREE.Vector3();
  private way = new THREE.Vector3();
  private lastFestival = false;

  constructor(scene: THREE.Scene, { parts, solid, leaf, own, shade }: Kit, spots: Spot[], near: number) {
    this.spots = spots;
    this.near = near;
    const room = new Map<string, number>();
    for (const { copies } of spots) for (const { kind } of copies) room.set(kind, (room.get(kind) ?? 0) + 1);
    const group = new THREE.Group();
    this.racks = Object.fromEntries(LEVELS.map((level) => [level, new Map([...room].map(([kind, n]) =>
      [kind, new Rack(group, [[parts[`${kind}_${level}`], own[kind] ?? solid], [parts[`${kind}_${level}_leaf`], leaf]], n, shade(kind, level))]))]));
    scene.add(group);
  }

  /** Chooses again what to draw, every few frames or as soon as the camera has jumped. */
  update(camera: THREE.PerspectiveCamera, reach: number) {
    const { sight } = this;
    camera.getWorldPosition(this.eye);
    camera.getWorldDirection(this.way);
    if (--this.wait > 0 && this.eye.distanceTo(sight.eye) < JUMP && this.way.dot(sight.way) > 0.97 && this.festival === this.lastFestival) return;
    this.wait = EVERY;
    this.lastFestival = this.festival;
    sight.aim(camera);
    for (const level of LEVELS) for (const rack of this.racks[level].values()) rack.clear();
    for (const spot of this.spots) {
      if (spot.festive && !this.festival) continue;
      const d = sight.to(spot.x, spot.z, spot.end ? Infinity : reach);
      if (d === Infinity) continue;
      const racks = this.racks[d < (spot.near ?? this.near) ? 'near' : 'far'];
      for (const { kind, data } of spot.copies) racks.get(kind)!.put(data);
    }
    for (const level of LEVELS) for (const rack of this.racks[level].values()) rack.show();
  }
}
