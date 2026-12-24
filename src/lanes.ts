import * as THREE from 'three/webgpu';
import { groundHeight } from './city';
import { bends, type Bend, type Place } from './nav';

const LANE = 2.6;
const BEFORE = [27, 14.5];
const MOST = 8;
const LEFT: [number, number][] = [[0.34, 0], [0.6, 0], [0.6, 3], [0.4, 3.62], [-0.12, 4.06], [-0.12, 4.86], [-1.2, 3.6], [-0.12, 2.34], [-0.12, 3.1], [0.22, 2.82], [0.34, 2.5]];

/** Turn arrows painted in the lane before every corner of the route. */
export class Lanes {
  private marks: Record<Bend['side'], THREE.InstancedMesh>;
  private shown = '';
  private at = new THREE.Object3D();

  constructor(scene: THREE.Scene, paint: THREE.Material) {
    const mark = (side: number) => {
      const outline = LEFT.map(([x, y]) => new THREE.Vector2(x * side, y));
      const shape = new THREE.ShapeGeometry(new THREE.Shape(outline)).rotateX(-Math.PI / 2).rotateY(Math.PI);
      const mesh = new THREE.InstancedMesh(shape, paint, MOST);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      scene.add(mesh);
      return mesh;
    };
    this.marks = { left: mark(1), right: mark(-1) };
  }

  show(way: Place[]) {
    const corners = bends(way);
    const key = corners.map((b) => `${b.at.x},${b.at.z},${b.yaw.toFixed(1)}${b.side}`).join();
    if (key === this.shown) return;
    this.shown = key;
    for (const mesh of Object.values(this.marks)) mesh.count = 0;
    for (const { at, yaw, side } of corners) {
      const mesh = this.marks[side];
      for (const back of BEFORE) {
        this.at.position.set(at.x - Math.sin(yaw) * back - Math.cos(yaw) * LANE, 0.012, at.z - Math.cos(yaw) * back + Math.sin(yaw) * LANE);
        this.at.rotation.y = yaw;
        this.at.updateMatrix();
        if (mesh.count < MOST && groundHeight(this.at.position.x, this.at.position.z) === 0) mesh.setMatrixAt(mesh.count++, this.at.matrix);
      }
    }
    for (const mesh of Object.values(this.marks)) mesh.instanceMatrix.needsUpdate = true;
  }
}
