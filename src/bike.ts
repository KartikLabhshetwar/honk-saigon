import * as THREE from 'three/webgpu';
import { collideCity } from './city';
import type { Assets } from './assets';
import { MOODS, PERSONAS, type Mood, type PersonaId } from './personas';

interface Pillion {
  seat: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  cheer: THREE.AnimationAction;
  hug: THREE.AnimationAction;
  faces: THREE.Object3D[];
  head: THREE.Object3D;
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
const CRASH_T = 0.6;
const SEAT = new THREE.Vector3(0, 1.0, -0.6);
const PAINT = new THREE.Color(0x2a9d8f);
const OPENING = [
  { eye: new THREE.Vector3(0.95, 1.95, 2.3), look: new THREE.Vector3(-0.1, 1.5, 0), fov: 40 },
  { eye: new THREE.Vector3(1.5, 1.55, 1.9), look: new THREE.Vector3(0, 1.4, 0), fov: 42 },
  { eye: new THREE.Vector3(3.9, 1.5, -1.6), look: new THREE.Vector3(0, 1.3, 0.5), fov: 52 },
];
const OPENING_CUTS = [0, 0.34, 0.68, 1];

export type Reaction = 'cheer' | 'flinch' | 'bounce';

export class Bike {
  group = new THREE.Group();
  lean = new THREE.Group();
  passenger = new THREE.Group();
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
  private time = 0;
  private prevSpeed = 0;
  private accel = 0;
  private leanAngle = 0;
  private pitch = 0;
  private hold = 0;
  private cheer = 0;
  private flinch = 0;
  private bounce = 0;
  private nervous = false;
  private shakeAmt = 0;
  private driver: THREE.Object3D;
  private driverHead: THREE.Object3D;
  private driverFaces: THREE.Object3D[];
  private grin = 0;
  private camBase = new THREE.Vector3();
  private fwd = new THREE.Vector3();
  private camPos = new THREE.Vector3();
  private look = new THREE.Vector3();
  private seats = new Map<PersonaId, Pillion>();
  private rider: Pillion | null = null;
  private mood: Mood = 'neutral';
  private wheels: THREE.Object3D[];
  private paintColors: THREE.BufferAttribute;
  private paintIdx: number[] = [];

  constructor(scene: THREE.Scene, assets: Assets) {
    const bike = assets.bike.clone();
    this.wheels = ['WheelF', 'WheelR'].map((n) => bike.getObjectByName(n)!);
    const body = bike.getObjectByName('Body') as THREE.Mesh;
    body.geometry = body.geometry.clone();
    this.paintColors = body.geometry.getAttribute('color') as THREE.BufferAttribute;
    for (let i = 0; i < this.paintColors.count; i++) {
      if (Math.abs(this.paintColors.getX(i) - PAINT.r) + Math.abs(this.paintColors.getY(i) - PAINT.g) + Math.abs(this.paintColors.getZ(i) - PAINT.b) < 0.01) this.paintIdx.push(i);
    }
    for (const p of PERSONAS) {
      const seat = assets.seated[p.id].clone();
      seat.position.copy(SEAT).negate();
      const mixer = new THREE.AnimationMixer(seat);
      const once = (clip: THREE.AnimationClip) => mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1);
      const faces = MOODS.map((m) => seat.getObjectByName(`Face_${m}`)!);
      this.seats.set(p.id, { seat, mixer, cheer: once(assets.pillionClips.cheer), hug: once(assets.pillionClips.hug), faces, head: seat.getObjectByName('Head')! });
      this.passenger.add(seat);
    }
    this.passenger.position.copy(SEAT);
    this.setPassenger(null);
    this.driver = assets.driver.clone();
    this.driverHead = this.driver.getObjectByName('Head')!;
    this.driverFaces = MOODS.map((m) => this.driver.getObjectByName(`Face_${m}`)!);
    this.lean.add(bike, this.driver, this.passenger);
    this.headlight = new THREE.SpotLight(0xfff1c8, 0, 45, 0.55, 0.6, 1.2);
    this.headlight.position.set(0, 1.2, 0.7);
    this.headlight.target.position.set(0, 0, 12);
    this.group.add(this.headlight, this.headlight.target);
    this.group.add(this.lean);
    scene.add(this.group);
  }

  setPassenger(id: PersonaId | null) {
    this.passenger.visible = id !== null;
    for (const [k, rig] of this.seats) {
      rig.seat.visible = k === id;
      rig.mixer.stopAllAction();
    }
    this.rider = id === null ? null : this.seats.get(id)!;
    this.showFace(this.mood);
    this.nervous = id !== null && !PERSONAS.find((p) => p.id === id)!.speedLover;
    this.hold = this.cheer = this.flinch = this.bounce = 0;
  }

  /** Triggers a passenger reaction: cheer leans back and bounces, flinch hugs the driver, bounce hops on a bump. */
  react(kind: Reaction) {
    if (kind === 'cheer') this.cheer = this.grin = 0.9;
    else if (kind === 'flinch') this.flinch = 0.9;
    else this.bounce = 0.5;
    if (!this.rider || kind === 'bounce') return;
    const play = kind === 'cheer' ? this.rider.cheer : this.rider.hug;
    (kind === 'cheer' ? this.rider.hug : this.rider.cheer).stop();
    play.reset().play();
  }

  /** Shows the passenger face that matches mood. */
  setMood(mood: Mood) {
    if (mood !== this.mood) this.showFace(mood);
  }

  private showFace(mood: Mood) {
    this.mood = mood;
    if (this.rider) this.rider.faces.forEach((f, i) => (f.visible = MOODS[i] === mood));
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
    this.prevSpeed = this.accel = this.leanAngle = this.pitch = 0;
    this.setPassenger(null);
  }

  /** Repaints the bike body panels. */
  setPaint(hex: number) {
    const c = new THREE.Color(hex);
    for (const i of this.paintIdx) this.paintColors.setXYZ(i, c.r, c.g, c.b);
    this.paintColors.needsUpdate = true;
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
    for (const w of this.wheels) w.rotation.x += (this.speed * dt) / WHEEL_R;
    this.leanAngle = THREE.MathUtils.lerp(this.leanAngle, -this.steer * Math.min(1, Math.abs(this.speed) / 10) * 0.38, Math.min(1, dt * 8));
    this.animate(dt);
    return crashed;
  }

  private animate(dt: number) {
    if (dt <= 0) return;
    this.time += dt;
    const t = this.time;
    this.accel += (THREE.MathUtils.clamp((this.speed - this.prevSpeed) / dt, -40, 40) - this.accel) * Math.min(1, dt * 6);
    this.prevSpeed = this.speed;
    const sp = Math.min(1, Math.abs(this.speed) / MAX);
    this.crashT = Math.max(0, this.crashT - dt);
    const c = this.crashT / CRASH_T;
    const wobble = Math.sin(c * 26) * c;
    const pitch = THREE.MathUtils.clamp(-this.accel * Math.sign(this.speed || 1) * 0.005, -0.05, 0.09);
    this.pitch = THREE.MathUtils.lerp(this.pitch, pitch, Math.min(1, dt * 8));
    this.lean.rotation.x = this.pitch + wobble * 0.05;
    this.lean.rotation.z = this.leanAngle + wobble * 0.35;
    this.lean.rotation.y = wobble * 0.3;
    this.lean.position.y = -Math.min(0.05, Math.abs(this.accel) * 0.003) + Math.sin(t * 14) * 0.012 * sp + Math.sin(c * Math.PI) * 0.12;
    this.driver.position.y = Math.sin(t * 14 + 1) * 0.015 * sp;
    this.driver.rotation.z = -this.steer * sp * 0.1;
    this.driver.rotation.x = Math.max(0, this.pitch) * 0.6;
    this.grin = Math.max(0, this.grin - dt * 0.4);
    const face: Mood = this.crashT > 0 ? 'scared' : this.crashCooldown > 0 ? 'angry' : this.grin > 0 || sp > 0.8 ? 'happy' : 'neutral';
    this.driverFaces.forEach((f, i) => (f.visible = MOODS[i] === face));
    this.driverHead.rotation.y = this.steer * 0.42 + Math.sin(t * 0.8) * 0.16 * (1 - sp) + wobble * 0.4;
    this.driverHead.rotation.z = -this.leanAngle * 0.55;
    this.driverHead.rotation.x = -this.pitch * 1.4 + Math.sin(t * 14 + 0.6) * 0.018 * sp + Math.sin(t * 1.7) * 0.02;
    if (!this.passenger.visible || !this.rider) return;
    this.rider.mixer.update(dt);
    this.cheer = Math.max(0, this.cheer - dt);
    this.flinch = Math.max(0, this.flinch - dt);
    this.bounce = Math.max(0, this.bounce - dt);
    const cheer = Math.sin((this.cheer / 0.9) * Math.PI);
    const flinch = Math.sin((this.flinch / 0.9) * Math.PI);
    const bounce = Math.sin((this.bounce / 0.5) * Math.PI);
    const wantHold = this.nervous && (Math.abs(this.speed) > 12 || this.flinch > 0 || this.crashT > 0) ? 1 : 0;
    this.hold += (wantHold - this.hold) * Math.min(1, dt * 5);
    const idle = (1 - this.hold) * (1 - sp) * (1 - cheer);
    const p = this.passenger;
    this.rider.head.rotation.y = Math.sin(t * 0.9) * 0.5 * idle - this.steer * 0.3 * sp;
    this.rider.head.rotation.z = -this.leanAngle * 0.4 + cheer * Math.sin(t * 13) * 0.14;
    this.rider.head.rotation.x = this.hold * 0.25 + flinch * 0.3 - cheer * 0.2;
    p.position.y = SEAT.y + cheer * 0.1 * Math.abs(Math.sin(t * 14)) + bounce * 0.16 + Math.sin(t * 14 + 2) * 0.015 * sp;
    p.position.z = SEAT.z + this.hold * 0.1 + flinch * 0.05;
    p.rotation.x = this.hold * 0.3 + flinch * 0.15 - cheer * 0.3;
    p.rotation.y = Math.sin(t * 0.6) * 0.45 * idle;
    p.rotation.z = cheer * Math.sin(t * 12) * 0.15 + this.leanAngle * 0.3;
  }

  /** Keeps the riders alive while parked on the finish screen. */
  idle(dt: number, party: boolean) {
    this.speed *= Math.exp(-dt * 5);
    this.steer *= Math.exp(-dt * 5);
    this.leanAngle *= Math.exp(-dt * 5);
    if (party && this.cheer === 0) this.react('cheer');
    if (party) this.grin = 0.9;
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
      this.react('bounce');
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

  updateCamera(camera: THREE.PerspectiveCamera, dt: number, snap = false) {
    const f = this.forward();
    const tall = Math.max(0, 1 - camera.aspect);
    const back = (5.5 + Math.max(0, this.speed) * 0.1) * (1 + tall * 0.8);
    this.camPos.set(this.pos.x - f.x * back, 3.05 + tall * 1.9 + Math.max(0, this.speed) * 0.035, this.pos.z - f.z * back);
    collideCity(this.camPos, 0.4);
    const k = snap ? 1 : 1 - Math.exp(-dt * 6);
    this.camBase.lerp(this.camPos, k);
    camera.position.copy(this.camBase);
    this.look.set(this.pos.x + f.x * 5, 1.3, this.pos.z + f.z * 5);
    if (snap) this.shakeAmt = 0;
    if (this.shakeAmt > 0.01) {
      const s = this.shakeAmt;
      camera.position.x += (Math.random() - 0.5) * s;
      camera.position.y += (Math.random() - 0.5) * s * 0.6;
      this.look.x += (Math.random() - 0.5) * s * 0.5;
      this.look.y += (Math.random() - 0.5) * s * 0.5;
      this.shakeAmt *= Math.exp(-dt * 7);
    }
    camera.lookAt(this.look);
    camera.fov = THREE.MathUtils.lerp(camera.fov, 60 + tall * 14 + Math.max(0, this.speed) * 0.62, k);
    camera.updateProjectionMatrix();
  }
}
