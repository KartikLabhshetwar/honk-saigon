import * as THREE from 'three/webgpu';
import { cameraPosition, float, mix, normalView, positionLocal, positionViewDirection, positionWorld, smoothstep, uniform, uv, vec2 } from 'three/tsl';
import { glow, mood } from './look';

const RADIUS = 5;
const TALL = 30;

/** Ring of light on the road, with a faint column over it that shows from far away. */
export class Waypoint {
  private group = new THREE.Group();
  private color = uniform(new THREE.Color());

  constructor(scene: THREE.Scene) {
    const ring = glow(0xffffff);
    const r: any = uv().sub(0.5).mul(vec2(2)).length();
    ring.colorNode = this.color.mul(1.6);
    ring.opacityNode = smoothstep(0.915, 0.94, r).mul(smoothstep(0.985, 0.96, r)).mul(0.85).add(smoothstep(0.55, 0.94, r).mul(smoothstep(0.99, 0.93, r)).mul(0.13));
    const column = glow(0xffffff, 1, { side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    const near: any = positionWorld.xz.sub(cameraPosition.xz).length();
    const facing: any = normalView.dot(positionViewDirection).abs();
    column.colorNode = this.color;
    column.opacityNode = facing.pow(1.6).mul((positionLocal as any).y.div(TALL).oneMinus().pow(1.5)).mul(smoothstep(9, 34, near)).mul(mix(float(0.34), float(0.14), mood.night));
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(RADIUS * 2, RADIUS * 2).rotateX(-Math.PI / 2), ring);
    ground.position.y = 0.05;
    const light = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, TALL, 24, 1, true).translate(0, TALL / 2, 0), column);
    this.group.add(ground, light);
    scene.add(this.group);
  }

  show(at: THREE.Vector3, color: number) {
    this.group.position.set(at.x, 0, at.z);
    this.color.value.setHex(color);
    this.group.visible = true;
  }

  hide() {
    this.group.visible = false;
  }
}
