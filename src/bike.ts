import * as THREE from 'three/webgpu';
import { collideCity, groundHeight } from './city';
import type { Assets } from './assets';
import { CUB_SEAT, PILLION_SEAT, Seated, Spring, type Drive } from './motion';
import { PERSONAS, type Mood, type PersonaId } from './personas';
import { present, type Rig } from './rig';

interface Rider {
  rig: Rig;
  body: Seated;
}

const LETTER_CODES: Record<string, string> = { w: 'KeyW', a: 'KeyA', s: 'KeyS', d: 'KeyD' };
const codesOf = (e: KeyboardEvent) => [e.code, LETTER_CODES[e.key.toLowerCase()]].filter(Boolean);

export class Input {
  keys = new Set<string>();
  touch = { up: false, down: false, left: false, right: false, brake: false, steer: 0 };
  honkQueued = false;

  constructor() {
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (e.code === 'KeyH' && !e.repeat) this.honkQueued = true;
      for (const c of codesOf(e)) this.keys.add(c);
    });
    window.addEventListener('keyup', (e) => {
      for (const c of codesOf(e)) this.keys.delete(c);
    });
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
const WHEEL_R = 0.31;
const CRASH_T = 0.9;
const STEER_AXIS = new THREE.Vector3(0, 0.67, -0.14).normalize();
const PARKED_LEAN = 0.075;
const PAINT = new THREE.Color(0x2a9d8f);
const OPENING = [
  { eye: new THREE.Vector3(0.95, 1.95, 2.3), look: new THREE.Vector3(-0.1, 1.5, 0), fov: 40 },
  { eye: new THREE.Vector3(1.5, 1.55, 1.9), look: new THREE.Vector3(0, 1.4, 0), fov: 42 },
  { eye: new THREE.Vector3(3.9, 1.5, -1.6), look: new THREE.Vector3(0, 1.3, 0.5), fov: 52 },
];
const OPENING_CUTS = [0, 0.34, 0.68, 1];

export type Reaction = 'cheer' | 'flinch' | 'bounce';
export type Pause = 'wait' | 'ready' | 'win';

const angleTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export class Bike {
  group = new THREE.Group();
  lean = new THREE.Group();
  watch: THREE.Vector3 | null = null;
  private headlight: THREE.SpotLight;
  pos = this.group.position;
  vel = new THREE.Vector3();
  yaw = 0;
  speed = 0;
  steer = 0;
  crashCooldown = 0;
  crashT = 0;
  accelMul = 1;
  topMul = 1;
  private drive: Drive = { speed: 0, pace: 0, steer: 0, bank: 0, surge: 0, planted: 1 };
  private time = 0;
  private prevSpeed = 0;
  private stopped = 0;
  private bank = new Spring(2, 0.62);
  private squat = new Spring(2.1, 0.4);
  private heave = new Spring(3.1, 0.3);
  private ride = new Spring(5, 0.6);
  private kerb = 0;
  private bars = new Spring(4.2, 0.6);
  private wobble = new Spring(2.5, 0.17);
  private fishtail = new Spring(2.1, 0.2);
  private planted = new Spring(1.9, 1);
  private nervous = false;
  private flinchLeft = 0;
  private shakeAmt = 0;
  private driver: Rider;
  private grin = 0;
  private seats = new Map<PersonaId, Rider>();
  private rider: Rider | null = null;
  private mood: Mood = 'neutral';
  private wheels: THREE.Object3D[];
  private fork: THREE.Object3D;
  private grips = CUB_SEAT.grips!.map((g) => g.clone()) as [THREE.Vector3, THREE.Vector3];
  private painted: { colors: THREE.BufferAttribute; ids: number[] }[];
  private camYaw = 0;
  private camAim = new THREE.Vector3();
  private camShove = new THREE.Vector3();
  private camPush = new Spring(1.1, 0.8);
  private camRoll = new Spring(1.3, 0.8);
  private camRise = new Spring(1.6, 0.7);
  private fwd = new THREE.Vector3();
  private look = new THREE.Vector3();
  private turnQ = new THREE.Quaternion();

  constructor(scene: THREE.Scene, assets: Assets) {
    const bike = assets.bike.clone();
    this.wheels = ['WheelF', 'WheelR'].map((n) => bike.getObjectByName(n)!);
    this.fork = bike.getObjectByName('Fork')!;
    this.painted = ['Body', 'Fork'].map((name) => {
      const part = bike.getObjectByName(name) as THREE.Mesh;
      part.geometry = part.geometry.clone();
      const colors = part.geometry.getAttribute('color') as THREE.BufferAttribute;
      const ids = [];
      for (let i = 0; i < colors.count; i++) if (Math.abs(colors.getX(i) - PAINT.r) + Math.abs(colors.getY(i) - PAINT.g) + Math.abs(colors.getZ(i) - PAINT.b) < 0.01) ids.push(i);
      return { colors, ids };
    });
    const driverRig = assets.rig(assets.driver);
    this.driver = { rig: driverRig, body: new Seated(driverRig, CUB_SEAT) };
    this.lean.add(bike, driverRig.group);
    for (const p of PERSONAS) {
      const rig = assets.rig(assets.personas[p.id]);
      if (rig.prop) rig.prop.visible = false;
      this.seats.set(p.id, { rig, body: new Seated(rig, PILLION_SEAT) });
    }
    this.setPassenger(null);
    this.headlight = new THREE.SpotLight(0xfff1c8, 0, 45, 0.55, 0.6, 1.2);
    this.headlight.position.set(0, 1.2, 0.7);
    this.headlight.target.position.set(0, 0, 12);
    this.group.add(this.headlight, this.headlight.target);
    this.group.add(this.lean);
    scene.add(this.group);
  }

  setPassenger(id: PersonaId | null) {
    for (const [k, seat] of this.seats) present(seat.rig.group, this.lean, k === id);
    this.rider = id === null ? null : this.seats.get(id)!;
    this.rider?.body.settle();
    this.rider?.body.update(1 / 60, this.drive, null, this.driver.body);
    this.showFace(this.mood);
    this.nervous = id !== null && !PERSONAS.find((p) => p.id === id)!.speedLover;
    this.flinchLeft = 0;
    if (id !== null) this.heave.v -= 0.5;
  }

  /** Triggers a passenger reaction: cheer throws the arms up, flinch hugs the driver, bounce hops on a bump. */
  react(kind: Reaction) {
    if (kind === 'cheer') this.grin = 0.9;
    if (kind === 'flinch') this.flinchLeft = 0.9;
    if (kind === 'cheer') this.rider?.body.celebrate();
    else if (kind === 'flinch') this.rider?.body.startle();
    else this.rider?.body.jolt(2.4);
  }

  /** Shows the passenger face that matches mood. */
  setMood(mood: Mood) {
    if (mood !== this.mood) this.showFace(mood);
  }

  private showFace(mood: Mood) {
    this.mood = mood;
    this.rider?.rig.setMood(mood);
  }

  /** Adds camera shake that decays over about half a second. */
  shake(strength: number) {
    this.shakeAmt = Math.max(this.shakeAmt, strength);
  }

  /** World position of the pillion seat at ground level. */
  seatPos(out: THREE.Vector3) {
    return out.set(this.pos.x - Math.sin(this.yaw) * 0.6, 0, this.pos.z - Math.cos(this.yaw) * 0.6);
  }

  reset(pos: THREE.Vector3, yaw: number) {
    this.pos.copy(pos);
    this.yaw = yaw;
    this.speed = 0;
    this.steer = 0;
    this.vel.set(0, 0, 0);
    this.crashCooldown = 0;
    this.crashT = 0;
    this.shakeAmt = 0;
    this.prevSpeed = this.stopped = 0;
    for (const s of [this.bank, this.squat, this.heave, this.bars, this.wobble, this.fishtail, this.ride]) s.set(0);
    this.kerb = 0;
    this.planted.set(1);
    this.camYaw = yaw;
    this.watch = null;
    this.driver.body.settle();
    this.setPassenger(null);
  }

  /** Repaints the bike body panels. */
  setPaint(hex: number) {
    const c = new THREE.Color(hex);
    for (const { colors, ids } of this.painted) {
      for (const i of ids) colors.setXYZ(i, c.r, c.g, c.b);
      colors.needsUpdate = true;
    }
  }

  setHeadlight(on: boolean) {
    this.headlight.intensity = on ? 60 : 0;
  }

  forward(out = this.fwd) {
    return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }

  update(dt: number, input: Input, grip: number) {
    const thr = input.throttle;
    if (thr > 0) this.speed += ACCEL * this.accelMul * dt * (this.speed < 0 ? 2.5 : 1);
    else if (thr < 0) this.speed -= (this.speed > 0 ? 22 : 6) * dt;
    if (input.brake) this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), 26 * dt);
    this.speed -= this.speed * (thr === 0 ? 0.6 : 0.15) * dt;
    this.speed = THREE.MathUtils.clamp(this.speed, -5, MAX * this.topMul);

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
    this.driver.body.fist = 0;
    this.driver.body.rest = this.stopped > 1.6 && thr === 0 ? 1 : 0;
    for (const w of this.wheels) w.rotation.x += (this.speed * dt) / WHEEL_R;
    this.animate(dt);
    return crashed;
  }

  /** Moves the bike on its suspension and hands its motion to the riders. */
  private animate(dt: number) {
    if (dt <= 0) return;
    this.time += dt;
    const { drive } = this;
    const speed = Math.abs(this.speed);
    const surge = THREE.MathUtils.clamp((this.speed - this.prevSpeed) / dt, -26, 14);
    this.prevSpeed = this.speed;
    drive.surge += (surge - drive.surge) * Math.min(1, dt * 9);
    drive.speed = this.speed;
    drive.pace = Math.min(1, speed / MAX);
    drive.steer = this.steer;
    this.crashT = Math.max(0, this.crashT - dt);
    this.flinchLeft = Math.max(0, this.flinchLeft - dt);
    this.stopped = speed < 0.8 ? this.stopped + dt : 0;
    drive.planted = THREE.MathUtils.clamp(this.planted.to(speed < 1.4 && this.crashT < 0.4 ? 1 : 0, dt), 0, 1);

    const kerb = groundHeight(this.pos.x, this.pos.z);
    if (kerb !== this.kerb) {
      const knock = (kerb > this.kerb ? 1 : 0.6) * Math.min(1, 0.25 + drive.pace * 1.4);
      this.squat.v -= knock * 1.1;
      this.driver.body.jolt(knock * 1.6);
      this.rider?.body.jolt(knock * 2.2);
      this.kerb = kerb;
    }
    const wobble = this.wobble.to(0, dt);
    const fishtail = this.fishtail.to(0, dt);
    const roll = this.bank.to(this.steer * Math.min(1, speed / 9) * 0.5, dt) + wobble + drive.planted * PARKED_LEAN;
    drive.bank = roll;
    const pitch = this.squat.to(THREE.MathUtils.clamp(-drive.surge * 0.0055, -0.06, 0.1), dt);
    this.lean.rotation.set(pitch, fishtail, -roll);
    this.lean.position.y = this.ride.to(kerb, dt) + this.heave.to(-Math.min(0.03, Math.abs(roll) * 0.06), dt) + (1 - drive.pace) * (Math.random() - 0.5) * 0.0022;
    const bars = this.bars.to(this.steer * THREE.MathUtils.lerp(0.55, 0.09, Math.sqrt(drive.pace)) - wobble * 0.8 + drive.planted * 0.1, dt);
    this.fork.quaternion.setFromAxisAngle(STEER_AXIS, bars);
    this.grips.forEach((g, i) => g.copy(CUB_SEAT.grips![i]).sub(this.fork.position).applyQuaternion(this.turnQ.copy(this.fork.quaternion)).add(this.fork.position));

    const { body, rig } = this.driver;
    body.watch = this.watch && speed < 7 ? THREE.MathUtils.clamp(angleTo(this.yaw, Math.atan2(this.watch.x - this.pos.x, this.watch.z - this.pos.z)), -1.15, 1.15) : null;
    body.update(dt, drive, this.grips);
    if (body.bumped > 0) {
      this.heave.v += body.bumped * 0.32;
      this.squat.v += body.bumped * 0.35;
      this.rider?.body.jolt(body.bumped * 1.1);
    }
    this.grin = Math.max(0, this.grin - dt * 0.4);
    rig.setMood(this.crashT > 0 ? 'scared' : this.crashCooldown > 0 ? 'angry' : this.grin > 0 || drive.pace > 0.8 ? 'happy' : 'neutral');
    rig.skin.userData.wind = drive.pace;
    if (!this.rider) return;
    const { body: pillion, rig: riderRig } = this.rider;
    const scared = this.nervous && (speed > 11 || this.flinchLeft > 0);
    pillion.hold = scared || this.crashT > 0 ? 1 : drive.pace > 0.75 || drive.surge > 7 ? 0.85 : 0;
    pillion.update(dt, drive, null, body);
    riderRig.skin.userData.wind = drive.pace * 0.7;
  }

  /** Keeps the riders alive while the bike stands: waiting, revving at the start line or celebrating a win. */
  idle(dt: number, why: Pause) {
    this.speed *= Math.exp(-dt * 5);
    this.steer *= Math.exp(-dt * 5);
    const { body } = this.driver;
    body.rest = why === 'wait' ? 1 : 0;
    body.fist = why === 'win' ? 1 : 0;
    if (why === 'win') this.grin = 0.9;
    if (why === 'ready') {
      this.grin = 0.9;
      if (Math.sin(this.time * 5.2) > 0.97) this.squat.v -= 0.22;
    }
    this.animate(dt);
  }

  /** Slow turn around the bike with the subject held left of centre on wide screens. */
  portraitShot(camera: THREE.PerspectiveCamera, t: number) {
    const a = this.yaw + 0.55 + Math.sin(t * 0.22) * 0.32;
    const wide = camera.aspect > 1;
    const far = wide ? 4.6 : 6.4;
    camera.position.set(this.pos.x + Math.sin(a) * far, 1.75, this.pos.z + Math.cos(a) * far);
    collideCity(camera.position, 0.4);
    camera.lookAt(this.pos.x, wide ? 1.2 : 0.1, this.pos.z);
    if (wide) camera.translateX(1.35);
    camera.fov = 44;
    camera.updateProjectionMatrix();
  }

  hit(keep: number) {
    const hard = Math.abs(this.speed) > 6 && this.crashCooldown === 0;
    this.speed *= keep;
    this.vel.multiplyScalar(keep);
    if (hard) {
      this.crashCooldown = 1.2;
      this.crashT = CRASH_T;
      this.shake(0.8);
      const side = this.steer > 0.1 ? -1 : this.steer < -0.1 ? 1 : Math.random() < 0.5 ? -1 : 1;
      this.wobble.v += side * 7;
      this.fishtail.v -= side * 6;
      this.heave.v += 2.2;
      this.squat.v += 2.4;
      this.driver.body.hit(1, side);
      this.rider?.body.hit(0.85, side);
    }
    return hard;
  }

  /** Flies the camera from a close-up of the driver to the chase view as k goes from 0 to 1. */
  openingShot(camera: THREE.PerspectiveCamera, k: number) {
    this.updateCamera(camera, 0, true);
    const chase = { eye: camera.position.clone(), look: this.look.clone(), fov: camera.fov };
    const world = (v: THREE.Vector3) => v.clone().applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.yaw).add(this.pos);
    const shots = [...OPENING.map((s) => ({ eye: world(s.eye), look: world(s.look), fov: s.fov + Math.max(0, 1 - camera.aspect) * 14 })), chase];
    const at = Math.max(0, OPENING_CUTS.findIndex((c) => c > k) - 1);
    if (k >= 1) return;
    const s = THREE.MathUtils.smootherstep(k, OPENING_CUTS[at], OPENING_CUTS[at + 1]);
    const from = shots[at];
    const to = shots[at + 1];
    camera.position.lerpVectors(from.eye, to.eye, s);
    camera.lookAt(chase.look.lerpVectors(from.look, to.look, s));
    camera.fov = THREE.MathUtils.lerp(from.fov, to.fov, s);
    camera.updateProjectionMatrix();
  }

  /** Chase camera with weight: it swings round after the bike, leans a little with it and breathes like a held camera. */
  updateCamera(camera: THREE.PerspectiveCamera, dt: number, snap = false) {
    const tall = Math.max(0, 1 - camera.aspect);
    const fast = Math.max(0, this.speed);
    const t = this.time;
    if (snap) {
      this.camYaw = this.yaw;
      for (const s of [this.camPush, this.camRoll, this.camRise]) s.set(0);
      this.shakeAmt = 0;
    }
    this.camYaw += angleTo(this.camYaw, this.yaw) * (1 - Math.exp(-dt * 4.6));
    const push = this.camPush.to(THREE.MathUtils.clamp(this.drive.surge * 0.045, -0.6, 0.5), dt);
    const rise = this.camRise.to(this.heave.x * 0.5, dt);
    const roll = this.camRoll.to(this.bank.x * 0.13, dt);
    const back = (4.35 + fast * 0.042 + push) * (1 + tall * 0.95);
    const sx = Math.sin(this.camYaw);
    const sz = Math.cos(this.camYaw);
    const drift = 0.012 + 0.0016 * fast;
    camera.position.set(this.pos.x - sx * back, 2.42 + tall * 2.1 + fast * 0.012 + rise + Math.sin(t * 1.9) * drift, this.pos.z - sz * back);
    this.camAim.copy(camera.position);
    collideCity(this.camAim, 0.4);
    this.camShove.lerp(this.camAim.sub(camera.position), snap ? 1 : 1 - Math.exp(-dt * 7));
    camera.position.add(this.camShove);
    const ahead = 5;
    this.look.set(this.pos.x + sx * ahead, 1.32 - tall * 2.5 + Math.sin(t * 2.6 + 1) * drift * 0.7, this.pos.z + sz * ahead);
    const hold = Math.sin(t * 1.3 + 2) * drift * 1.4 + Math.sin(t * 3.1) * drift * 0.5;
    this.look.x += sz * hold;
    this.look.z -= sx * hold;
    if (this.shakeAmt > 0.01) {
      const s = this.shakeAmt;
      camera.position.y += Math.sin(t * 61) * s * 0.16;
      this.look.y += Math.sin(t * 53 + 1) * s * 0.3;
      this.look.x += sz * Math.sin(t * 47) * s * 0.34;
      this.look.z -= sx * Math.sin(t * 47) * s * 0.34;
      this.shakeAmt *= Math.exp(-dt * 5.5);
    }
    camera.lookAt(this.look);
    camera.rotateZ(roll);
    camera.fov = THREE.MathUtils.lerp(camera.fov, 56 + tall * 15 + fast * 0.6, snap ? 1 : 1 - Math.exp(-dt * 6));
    camera.updateProjectionMatrix();
  }
}
