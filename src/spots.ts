import { smoothstep, uv } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { glow } from './look';

const LIFT = 0.03;

/** Soft dark spots under everyone on the road, for a picture without shadows. */
export class Spots extends THREE.InstancedMesh {
  private dummy = new THREE.Object3D();

  constructor(count: number) {
    const m = glow(0x000000);
    m.opacityNode = smoothstep(0.5, 0.12, (uv() as any).sub(0.5).length()).mul(0.55);
    super(new THREE.PlaneGeometry(1.3, 2.7).rotateX(-Math.PI / 2), m, count);
    this.frustumCulled = false;
  }

  look(at: { p: THREE.Vector3; yaw: number }[]) {
    at.forEach(({ p, yaw }, i) => {
      this.dummy.position.set(p.x, LIFT, p.z);
      this.dummy.rotation.y = yaw;
      this.dummy.updateMatrix();
      this.setMatrixAt(i, this.dummy.matrix);
    });
    this.count = at.length;
    this.instanceMatrix.needsUpdate = true;
  }
}
