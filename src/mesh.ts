import * as THREE from 'three/webgpu';
import { solid } from './look';

const unitBox = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
const CHUNK = 120;

export class Boxes {
  private mats: THREE.Matrix4[] = [];
  private cols: THREE.Color[] = [];
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private s = new THREE.Vector3();
  private p = new THREE.Vector3();

  add(x: number, y: number, z: number, sx: number, sy: number, sz: number, color: THREE.ColorRepresentation, rotY = 0) {
    this.q.setFromEuler(this.e.set(0, rotY, 0));
    this.push(this.p.set(x, y, z), this.s.set(sx, sy, sz), color);
  }

  private push(p: THREE.Vector3, s: THREE.Vector3, color: THREE.ColorRepresentation) {
    this.mats.push(new THREE.Matrix4().compose(p, this.q, s));
    this.cols.push(new THREE.Color(color));
  }

  /** Adds the boxes as instanced meshes, one per map chunk so off-screen streets are skipped. */
  build(scene: THREE.Scene, shadow = false, material: THREE.Material = solid(), geometry: THREE.BufferGeometry = unitBox, extras: Record<string, { data: number[]; size: number }> = {}) {
    const chunks = new Map<string, number[]>();
    this.mats.forEach((m, i) => {
      const key = `${Math.floor(m.elements[12] / CHUNK)},${Math.floor(m.elements[14] / CHUNK)}`;
      if (!chunks.has(key)) chunks.set(key, []);
      chunks.get(key)!.push(i);
    });
    const group = new THREE.Group();
    for (const ids of chunks.values()) {
      const shape = Object.keys(extras).length ? geometry.clone() : geometry;
      for (const [name, { data, size }] of Object.entries(extras)) {
        shape.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(ids.flatMap((i) => data.slice(i * size, (i + 1) * size))), size));
      }
      const mesh = new THREE.InstancedMesh(shape, material, ids.length);
      ids.forEach((i, k) => {
        mesh.setMatrixAt(k, this.mats[i]);
        mesh.setColorAt(k, this.cols[i]);
      });
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
    scene.add(group);
    return group;
  }
}
