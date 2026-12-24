import * as THREE from 'three/webgpu';

const NOWHERE = new THREE.Matrix4().makeScale(0, 0, 0);

/** Copies of a few shapes that are drawn together. A copy keeps its number for as long as it is seen, because the renderer remembers by number where each was a frame ago and blurs it from there. */
export class Herd<T> {
  private meshes: THREE.InstancedMesh[];
  private held = new Map<T, number>();
  private room: number;

  constructor(scene: THREE.Scene, parts: [THREE.BufferGeometry, THREE.Material][], room: number) {
    this.room = room;
    this.meshes = parts.map(([shape, material]) => {
      const dyed = shape.clone().setAttribute('dye', new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, room) * 3), 3));
      const mesh = new THREE.InstancedMesh(dyed, material, Math.max(1, room));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.count = 0;
      scene.add(mesh);
      return mesh;
    });
  }

  /** Puts every part of a copy in its place, as long as there is room for it. */
  show(thing: T, places: THREE.Matrix4[], dyes: THREE.Color[]) {
    let i = this.held.get(thing);
    if (i === undefined) {
      if (this.held.size >= this.room) return;
      const taken = new Set(this.held.values());
      for (i = 0; taken.has(i); i++);
      this.held.set(thing, i);
      this.meshes.forEach(({ geometry: { attributes: { dye } } }, k) => {
        dye.setXYZ(i!, ...(dyes[k % dyes.length].toArray() as [number, number, number]));
        dye.needsUpdate = true;
      });
    }
    this.meshes.forEach((m, k) => m.setMatrixAt(i!, places[k % places.length]));
  }

  hide(thing: T) {
    const i = this.held.get(thing);
    if (i === undefined) return;
    this.held.delete(thing);
    for (const m of this.meshes) m.setMatrixAt(i, NOWHERE);
  }

  /** Hands the places of this frame to the graphics chip. */
  settle() {
    const count = Math.max(-1, ...this.held.values()) + 1;
    for (const m of this.meshes) {
      m.count = count;
      m.instanceMatrix.needsUpdate = true;
    }
  }
}

/** Moves a small pool of actors onto the nearest things in reach; actors already on one of those stay put. */
export function recast<T, A extends { on: T | null }>(pool: A[], things: T[], reach: number, distance: (thing: T) => number, enter: (actor: A, thing: T) => void, leave: (actor: A) => void) {
  const wanted = things
    .map((thing) => ({ thing, d: distance(thing) }))
    .filter(({ d }) => d < reach)
    .sort((a, b) => a.d - b.d)
    .slice(0, pool.length)
    .map(({ thing }) => thing);
  for (const actor of pool) if (actor.on && !wanted.includes(actor.on)) leave(actor);
  const free = pool.filter((actor) => !actor.on);
  const held = new Set(pool.map((actor) => actor.on));
  for (const thing of wanted) if (!held.has(thing)) enter(free.pop()!, thing);
}
