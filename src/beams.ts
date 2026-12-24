import * as THREE from 'three/webgpu';
import { abs, cameraPosition, float, mix, positionWorld, smoothstep, uv } from 'three/tsl';
import { glow, mood } from './look';
import type { Vehicle } from './traffic';

/** How far ahead of a scooter its light touches the road, how long and how wide it lies there, and how bright it is with and without street lamps. */
const FROM = 0.95;
const LONG = 8.5;
const WIDE = 4.4;
const BRIGHT = [0.16, 0.1];

/** Light that the scooters throw on the road in front of them at night. */
export class Beams {
  private mesh: THREE.InstancedMesh;
  private at = new THREE.Matrix4();
  private lift = new THREE.Matrix4().makeTranslation(0, 0.035, FROM);

  constructor(scene: THREE.Scene, room: number) {
    const m = glow(0xffdca8, 1, { blending: THREE.AdditiveBlending });
    const along: any = uv().y;
    const across: any = abs((uv().x as any).mul(2).sub(1));
    const edge: any = along.mul(0.72).add(0.2);
    const near = smoothstep(120, 60, (positionWorld as any).distance(cameraPosition));
    m.opacityNode = smoothstep(edge, edge.mul(0.3), across).mul(along.oneMinus().pow(1.7)).mul(smoothstep(0, 0.12, along)).mul(near).mul(mood.night).mul(mix(float(BRIGHT[0]), float(BRIGHT[1]), mood.power));
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(WIDE, LONG).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, 0, LONG / 2), m, room);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  look(vehicles: Vehicle[]) {
    this.mesh.visible = mood.night.value > 0;
    if (!this.mesh.visible) return;
    let n = 0;
    for (const v of vehicles) if (v.seen && !v.cyclo) this.mesh.setMatrixAt(n++, this.at.makeRotationY(v.yaw).setPosition(v.p).multiply(this.lift));
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
