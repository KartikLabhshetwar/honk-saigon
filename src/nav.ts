import * as THREE from 'three/webgpu';
import type { Bike } from './bike';
import { glow, ownInk } from './look';

const PICKUP = 0xffb020;
const DROP = 0x35e0a0;
const AHEAD = 2.6;
const HEIGHT = 2.75;

export interface NavMark {
  x: number;
  y: number;
  angle: number;
  onScreen: boolean;
}

function chevron(offset: number) {
  const s = new THREE.Shape();
  s.moveTo(0, 0.62 + offset);
  s.lineTo(0.78, -0.08 + offset);
  s.lineTo(0.78, -0.46 + offset);
  s.lineTo(0, 0.24 + offset);
  s.lineTo(-0.78, -0.46 + offset);
  s.lineTo(-0.78, -0.08 + offset);
  s.closePath();
  return s;
}

export class NavArrow {
  group = new THREE.Group();
  private pivot = new THREE.Group();
  private fill: THREE.MeshBasicNodeMaterial;
  private side: THREE.MeshBasicNodeMaterial;
  private yaw = 0;
  private t = 0;
  private proj = new THREE.Vector3();
  private col = new THREE.Color();

  constructor(scene: THREE.Scene) {
    const shapes = [chevron(0.32), chevron(-0.42)];
    const geo = new THREE.ExtrudeGeometry(shapes, { depth: 0.22, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, 0.11, 0);
    const edge = new THREE.ExtrudeGeometry(shapes, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.1, bevelSegments: 1 }).rotateX(Math.PI / 2).translate(0, 0.02, 0);
    const mat = (color: number, opacity = 1) => ownInk(glow(color, opacity, { depthTest: false }));
    this.fill = mat(PICKUP);
    this.side = mat(PICKUP);
    const back = new THREE.Mesh(edge, mat(0x1a0e08, 0.5));
    const front = new THREE.Mesh(geo, [this.fill, this.side]);
    back.renderOrder = 998;
    front.renderOrder = 999;
    this.pivot.add(back, front);
    this.pivot.scale.setScalar(1.2);
    this.group.add(this.pivot);
    this.group.rotation.order = 'YXZ';
    this.group.rotation.x = -0.95;
    this.group.visible = false;
    scene.add(this.group);
  }

  hide() {
    this.group.visible = false;
  }

  update(dt: number, bike: Bike, target: THREE.Vector3, riding: boolean, shown = true) {
    this.t += dt;
    const dx = target.x - bike.pos.x;
    const dz = target.z - bike.pos.z;
    const dist = Math.hypot(dx, dz);
    const want = Math.atan2(dx, dz);
    let delta = want - this.yaw;
    delta = Math.atan2(Math.sin(delta), Math.cos(delta));
    this.yaw += delta * Math.min(1, dt * 10);
    const f = bike.forward();
    this.group.position.set(bike.pos.x + f.x * AHEAD, HEIGHT + Math.sin(this.t * 3.2) * 0.08, bike.pos.z + f.z * AHEAD);
    this.group.rotation.y = bike.yaw;
    this.pivot.rotation.y = this.yaw - bike.yaw;
    const pulse = 1 + Math.max(0, Math.sin(this.t * 5)) * 0.1;
    this.group.scale.setScalar(pulse * (dist < 14 ? Math.max(0.5, dist / 14) : 1));
    this.fill.color.setHex(riding ? DROP : PICKUP);
    this.side.color.copy(this.col.setHex(riding ? DROP : PICKUP).multiplyScalar(0.55));
    this.fill.opacity = this.side.opacity = dist < 7 ? Math.max(0, (dist - 3) / 4) : 1;
    this.group.visible = shown && this.fill.opacity > 0.02;
  }

  mark(target: THREE.Vector3, camera: THREE.Camera, w: number, h: number, inset: { top: number; bottom: number; side: number }): NavMark {
    const p = this.proj.set(target.x, 2.2, target.z).project(camera);
    const behind = p.z > 1;
    const nx = behind ? -p.x : p.x;
    const ny = behind ? Math.min(-p.y, -0.4) : p.y;
    const sx = (nx * 0.5 + 0.5) * w;
    const sy = (-ny * 0.5 + 0.5) * h;
    if (!behind && sx > inset.side && sx < w - inset.side && sy > inset.top && sy < h - inset.bottom) return { x: sx, y: sy, angle: Math.PI / 2, onScreen: true };
    const cx = w / 2;
    const cy = (inset.top + h - inset.bottom) / 2;
    const angle = Math.atan2(sy - cy, sx - cx);
    const hx = w / 2 - inset.side;
    const hy = (h - inset.bottom - inset.top) / 2;
    const k = Math.min(hx / Math.max(1e-6, Math.abs(Math.cos(angle))), hy / Math.max(1e-6, Math.abs(Math.sin(angle))));
    return { x: cx + Math.cos(angle) * k, y: cy + Math.sin(angle) * k, angle, onScreen: false };
  }
}
