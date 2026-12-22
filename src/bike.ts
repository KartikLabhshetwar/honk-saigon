import * as THREE from 'three/webgpu';
import { collideCity } from './city';
import { bx, cyl, model, sph, cone, vertexMat } from './mesh';
import { PERSONAS, type PersonaId } from './personas';

export class Input {
  keys = new Set<string>();
  touch = { up: false, down: false, left: false, right: false, brake: false, steer: 0 };
  honkQueued = false;

  constructor() {
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (e.code === 'KeyH' && !e.repeat) this.honkQueued = true;
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  private any(...codes: string[]) {
    return codes.some((c) => this.keys.has(c));
  }

  get throttle() {
    return (this.any('KeyW', 'ArrowUp') || this.touch.up ? 1 : 0) - (this.any('KeyS', 'ArrowDown') || this.touch.down ? 1 : 0);
  }

  get steer() {
    const keys = (this.any('KeyA', 'ArrowLeft') || this.touch.left ? 1 : 0) - (this.any('KeyD', 'ArrowRight') || this.touch.right ? 1 : 0);
    return keys !== 0 ? keys : this.touch.steer;
  }

  get brake() {
    return this.any('Space') || this.touch.brake;
  }

  takeHonk() {
    const h = this.honkQueued;
    this.honkQueued = false;
    return h;
  }
}

const MAX = 19;
const ACCEL = 11;
const RADIUS = 0.7;

export class Bike {
  group = new THREE.Group();
  lean = new THREE.Group();
  private passengers = new Map<PersonaId, THREE.Mesh>();
  private headlight: THREE.SpotLight;
  pos = this.group.position;
  vel = new THREE.Vector3();
  yaw = 0;
  speed = 0;
  steer = 0;
  crashCooldown = 0;
  private fwd = new THREE.Vector3();
  private camPos = new THREE.Vector3();
  private look = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    const mat = vertexMat();
    const body = 0x2a9d8f;
    const bike = new THREE.Mesh(
      model([
        cyl(0.32, 0.12, 0x1b1b1b, 0, 0.32, 0.64, 0, Math.PI / 2),
        cyl(0.32, 0.12, 0x1b1b1b, 0, 0.32, -0.62, 0, Math.PI / 2),
        bx(0.08, 0.7, 0.08, 0x9aa0a6, 0, 0.62, 0.6, -0.25),
        bx(0.52, 0.72, 0.18, body, 0, 0.78, 0.42),
        bx(0.2, 0.22, 0.9, body, 0, 0.55, 0),
        bx(0.44, 0.36, 0.7, body, 0, 0.76, -0.36),
        bx(0.38, 0.1, 0.8, 0x1c1c1c, 0, 0.98, -0.3),
        bx(0.86, 0.06, 0.06, 0xb8bec4, 0, 1.18, 0.5),
        bx(0.3, 0.2, 0.16, 0xf6f0d2, 0, 1.16, 0.6),
        bx(0.16, 0.08, 0.05, 0xd03030, 0, 0.92, -0.73),
        bx(0.42, 0.22, 0.55, 0x1f3550, 0, 1.08, -0.08),
        bx(0.48, 0.62, 0.3, 0x2f7d4f, 0, 1.42, -0.22, -0.15),
        bx(0.1, 0.1, 0.62, 0x2f7d4f, 0.27, 1.38, 0.15, 0.35),
        bx(0.1, 0.1, 0.62, 0x2f7d4f, -0.27, 1.38, 0.15, 0.35),
        sph(0.16, 0xc98f62, 0, 1.86, -0.16),
        sph(0.19, 0xf2c230, 0, 1.92, -0.18),
        bx(0.3, 0.05, 0.12, 0x222222, 0, 1.86, 0.02),
      ]),
      mat,
    );
    bike.castShadow = true;
    this.lean.add(bike);
    for (const p of PERSONAS) {
      const l = p.look;
      const hat = l.hat === 'conical' ? cone(0.42, 0.26, l.hatColor, 0, 2.06, -0.66) : l.hat === 'none' ? sph(0.16, l.hair, 0, 1.9, -0.68) : sph(0.18, l.hat === 'bun' ? l.hair : l.hatColor, 0, 1.92, -0.68);
      const mesh = new THREE.Mesh(
        model([
          bx(0.42, 0.22, 0.5, l.pants, 0, 1.08, -0.62),
          bx(0.46, 0.6, 0.28, l.shirt, 0, 1.42, -0.66),
          sph(0.15, l.skin, 0, 1.85, -0.66),
          hat,
        ]),
        mat,
      );
      mesh.castShadow = true;
      mesh.visible = false;
      this.passengers.set(p.id, mesh);
      this.lean.add(mesh);
    }
    this.headlight = new THREE.SpotLight(0xfff1c8, 0, 45, 0.55, 0.6, 1.2);
    this.headlight.position.set(0, 1.2, 0.7);
    this.headlight.target.position.set(0, 0, 12);
    this.group.add(this.headlight, this.headlight.target);
    this.group.add(this.lean);
    scene.add(this.group);
  }

  reset(pos: THREE.Vector3, yaw: number) {
    this.pos.copy(pos);
    this.yaw = yaw;
    this.speed = 0;
    this.steer = 0;
    this.vel.set(0, 0, 0);
    this.crashCooldown = 0;
    this.setPassenger(null);
  }

  setPassenger(id: PersonaId | null) {
    this.passengers.forEach((m, k) => (m.visible = k === id));
  }

  setHeadlight(on: boolean) {
    this.headlight.intensity = on ? 60 : 0;
  }

  forward(out = this.fwd) {
    return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }

  update(dt: number, input: Input, grip: number) {
    const thr = input.throttle;
    if (thr > 0) this.speed += ACCEL * dt * (this.speed < 0 ? 2.5 : 1);
    else if (thr < 0) this.speed -= (this.speed > 0 ? 22 : 6) * dt;
    if (input.brake) this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), 26 * dt);
    this.speed -= this.speed * (thr === 0 ? 0.6 : 0.15) * dt;
    this.speed = THREE.MathUtils.clamp(this.speed, -5, MAX);

    this.steer += (input.steer - this.steer) * Math.min(1, dt * 9);
    const authority = Math.min(1, Math.abs(this.speed) / 4) * (1 - 0.35 * Math.abs(this.speed) / MAX);
    this.yaw += this.steer * 2.5 * authority * Math.sign(this.speed) * dt;

    const f = this.forward();
    this.vel.lerp(f.multiplyScalar(this.speed), 1 - Math.exp(-grip * dt));
    this.pos.addScaledVector(this.vel, dt);

    this.crashCooldown = Math.max(0, this.crashCooldown - dt);
    let crashed = false;
    if (collideCity(this.pos, RADIUS)) {
      crashed = this.hit(0.35);
    }

    this.group.rotation.y = this.yaw;
    this.lean.rotation.z = THREE.MathUtils.lerp(this.lean.rotation.z, -this.steer * Math.min(1, Math.abs(this.speed) / 10) * 0.38, Math.min(1, dt * 8));
    return crashed;
  }

  hit(keep: number) {
    const hard = Math.abs(this.speed) > 6 && this.crashCooldown === 0;
    this.speed *= keep;
    this.vel.multiplyScalar(keep);
    if (hard) this.crashCooldown = 1.2;
    return hard;
  }

  updateCamera(camera: THREE.PerspectiveCamera, dt: number, snap = false) {
    const f = this.forward();
    const tall = Math.max(0, 1 - camera.aspect);
    const back = (7 + Math.max(0, this.speed) * 0.12) * (1 + tall * 0.8);
    this.camPos.set(this.pos.x - f.x * back, 3.6 + tall * 2 + Math.max(0, this.speed) * 0.05, this.pos.z - f.z * back);
    collideCity(this.camPos, 0.4);
    const k = snap ? 1 : 1 - Math.exp(-dt * 6);
    camera.position.lerp(this.camPos, k);
    this.look.set(this.pos.x + f.x * 5, 1.3, this.pos.z + f.z * 5);
    camera.lookAt(this.look);
    camera.fov = THREE.MathUtils.lerp(camera.fov, 62 + tall * 16 + Math.max(0, this.speed) * 0.7, k);
    camera.updateProjectionMatrix();
  }
}
