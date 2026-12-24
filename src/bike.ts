import * as THREE from 'three/webgpu';
import { Fn, mix, positionWorld, smoothstep } from 'three/tsl';
import { collideCity, overgrown } from './block';
import { groundHeight } from './city';
import { Flight, type Touch } from './flight';
import { PAINTS } from './garage';
import type { Assets, Machine } from './assets';
import { CUB_SEAT, PILLION_SEAT, Seated, Spring, type Drive } from './motion';
import { PERSONAS, type Mood, type PersonaId } from './personas';
import { present, Rig } from './rig';

interface Rider {
  rig: Rig;
  body: Seated;
}

const LETTER_CODES: Record<string, string> = { w: 'KeyW', a: 'KeyA', s: 'KeyS', d: 'KeyD' };
const codesOf = (e: KeyboardEvent) => [e.code, LETTER_CODES[e.key.toLowerCase()]].filter(Boolean);
const BACK_AFTER = 0.6;

export class Input {
  keys = new Set<string>();
  touch = { up: false, down: false, left: false, right: false, brake: false, steer: 0 };
  private stood = 0;
  honkQueued = false;
  boostQueued = false;

  constructor() {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyH' && !e.repeat) this.honkQueued = true;
      if (e.key === 'Shift' && !e.repeat) this.boostQueued = true;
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
    return this.any('Space') || (this.touch.brake && !this.touch.down);
  }

  /** Lets the brake button of a touch screen reverse once it has been held for a moment at a standstill. */
  settle(dt: number, { speed, waits }: Pick<Bike, 'speed' | 'waits'>) {
    const { touch } = this;
    this.stood = touch.brake && !waits && (touch.down || Math.abs(speed) < 0.5) ? this.stood + dt : 0;
    touch.down = this.stood > BACK_AFTER;
  }

  takeHonk() {
    const h = this.honkQueued;
    this.honkQueued = false;
    return h;
  }

  takeBoost() {
    const b = this.boostQueued;
    this.boostQueued = false;
    return b;
  }
}

/** What moves the bike: the player's hands, or a script. */
export interface Controls {
  readonly throttle: number;
  readonly steer: number;
  readonly brake: boolean;
}

/** The stock top speed in m/s. */
export const MAX = 19;
const ACCEL = 11;
/** What a boost does to the pull and the top speed, and how fast a bike loses what it has above its top speed. */
const BOOST = { pull: 2.4, top: 1.45 };
const EASE = 8;
/** How much the handlebar still does in the air. */
const AIR_STEER = 0.12;
const RADIUS = 0.7;
/** Into a wall faster than this, in m/s, is a crash. Otherwise the bike slides along it: how much of the push that costs on top, and how far it is turned away. */
const KNOCK = 5;
const RUB = 0.2;
const SHUN = 0.1;
/** Whoever hits something this squarely may choose the side to turn to, or is turned to the one that is free so many metres out. */
const SQUARE = 0.3;
const ASIDE = 1.5;
/** What hedges and flower beds do to a bike: the share of its speed that they take each second, and how high it climbs on them. */
const THICKET = 1.6;
const CLIMB = 0.09;
const HALT = 9;
const SPILL = 0.1;
/** A slow walking pace, in m/s. */
export const CRAWL = 1.4;
const WHEEL_R = 0.275;
const CRASH_T = 0.9;
const STEER_AXIS = new THREE.Vector3(0, 2, -1).normalize();
const STILL = new THREE.Vector3();
const PARKED_LEAN = 0.075;
/** How far the driver leans against the wind, in radians for every m/s² of it. */
const AGAINST = 0.022;
/** How much of a full grin the driver shows on the road. */
const SMILE = 0.5;
/** Real paint is darker than the swatch it is sold by. */
const LACQUER = 0.68;
const OPENING = [
  { eye: new THREE.Vector3(0.7, 1.62, 1.9), look: new THREE.Vector3(-0.08, 1.38, 0), fov: 34 },
  { eye: new THREE.Vector3(1.35, 1.2, 1.7), look: new THREE.Vector3(0, 1.12, 0), fov: 42 },
  { eye: new THREE.Vector3(3.3, 1.2, -1.5), look: new THREE.Vector3(0, 1.05, 0.45), fov: 52 },
];
const OPENING_CUTS = [0, 0.34, 0.68, 1];

/** Puts a vehicle together so that the front wheel turns with the handlebar. */
function parts(machine: Machine, material: THREE.Material, userData: object) {
  const made = Object.fromEntries(
    Object.entries(machine).map(([name, { geometry, at }]) => {
      const mesh = Object.assign(new THREE.Mesh(geometry, material), { name, userData });
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.position.copy(at);
      return [name, mesh];
    }),
  );
  made.Fork.attach(made.WheelF);
  return made;
}

export type Reaction = 'cheer' | 'flinch' | 'bounce';
export type Pause = 'wait' | 'ready' | 'win';

const angleTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export class Bike {
  group = new THREE.Group();
  lean = new THREE.Group();
  watch: THREE.Vector3 | null = null;
  /** Keeps to walking pace while someone climbs on or off. */
  waits = false;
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
  boosting = false;
  dust = 0;
  readonly flight = new Flight();
  /** What the wheels met in this frame. */
  touch: Touch | null = null;
  /** What the wind does to it, in m/s². */
  readonly push = new THREE.Vector3();
  /** What is heard of the bike, each from 0 to 1: the hand on the gas, tyres that slide and a wheel that has just hit a kerb or the side of a ramp. */
  gas = 0;
  slide = 0;
  thump = 0;
  private drive: Drive = { speed: 0, pace: 0, steer: 0, bank: 0, surge: 0, planted: 1 };
  private time = 0;
  private prevSpeed = 0;
  private stopped = 0;
  private bank = new Spring(2, 0.62);
  private squat = new Spring(2.1, 0.4);
  private heave = new Spring(3.1, 0.3);
  private ride = new Spring(5, 0.6);
  private kerb = 0;
  private bushes = false;
  private bars = new Spring(4.2, 0.6);
  private wobble = new Spring(2.5, 0.17);
  private tip = new Spring(2.6, 0.7);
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
  private finish = { dye: new THREE.Color(), brake: 0 };
  private camYaw = 0;
  private camAim = new THREE.Vector3();
  private camShove = new THREE.Vector3();
  private camPush = new Spring(1.1, 0.8);
  private camRoll = new Spring(1.3, 0.8);
  private camRise = new Spring(1.6, 0.7);
  private camAir = new Spring(1.3, 0.9);
  private rush = 0;
  private fwd = new THREE.Vector3();
  private back = new THREE.Vector3();
  private aside = new THREE.Vector3();
  private look = new THREE.Vector3();
  private turnQ = new THREE.Quaternion();

  constructor(scene: THREE.Scene, assets: Assets) {
    const { Body, Fork, WheelF, WheelR } = parts(assets.bike, assets.metal, this.finish);
    this.wheels = [WheelF, WheelR];
    this.fork = Fork;
    const driverRig = new Rig(assets.driver);
    this.driver = { rig: driverRig, body: new Seated(driverRig, CUB_SEAT) };
    this.lean.add(Body, Fork, WheelR, driverRig.group);
    for (const p of PERSONAS) {
      const rig = new Rig(assets.personas[p.id]);
      if (rig.prop) rig.prop.visible = false;
      this.seats.set(p.id, { rig, body: new Seated(rig, PILLION_SEAT) });
    }
    this.setPassenger(null);
    this.setPaint(PAINTS[0].color);
    this.headlight = new THREE.SpotLight(0xfff1c8, 0, 55, 0.5, 1, 0.45);
    Object.assign(this.headlight, { colorNode: Fn(() => mix(1, SPILL, smoothstep(0.05, 0.75, positionWorld.y))) });
    this.headlight.position.set(0, 0.9, 0.6);
    this.headlight.target.position.set(0, 0.2, 14);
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
    return out.set(this.pos.x - Math.sin(this.yaw) * 0.5, 0, this.pos.z - Math.cos(this.yaw) * 0.5);
  }

  reset(pos: THREE.Vector3, yaw: number) {
    this.pos.copy(pos);
    this.yaw = this.group.rotation.y = yaw;
    this.speed = 0;
    this.steer = 0;
    this.vel.set(0, 0, 0);
    this.crashCooldown = 0;
    this.crashT = 0;
    this.shakeAmt = 0;
    this.prevSpeed = this.stopped = 0;
    for (const s of [this.bank, this.squat, this.heave, this.bars, this.wobble, this.fishtail, this.ride, this.tip]) s.set(0);
    this.flight.reset();
    this.push.set(0, 0, 0);
    this.boosting = false;
    this.kerb = this.dust = 0;
    this.planted.set(1);
    this.camYaw = yaw;
    this.watch = null;
    this.waits = false;
    this.driver.body.settle();
    this.setPassenger(null);
  }

  /** Repaints the bike body panels. */
  setPaint(hex: number) {
    this.finish.dye.setHex(hex).multiplyScalar(LACQUER);
  }

  /** 1 is enough under street lamps. */
  setHeadlight(strength: number) {
    this.headlight.intensity = 11 * strength;
    this.headlight.distance = 44 + 11 * strength;
  }

  forward(out = this.fwd) {
    return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }

  update(dt: number, input: Controls, grip: number) {
    this.thump = 0;
    const flying = this.flight.air > 0;
    const push = this.boosting && input.throttle >= 0 && !input.brake && !this.waits;
    const thr = push ? 1 : input.throttle;
    this.gas = this.waits ? 0 : Math.max(0, thr);
    const top = MAX * this.topMul * (push ? BOOST.top : 1);
    const most = this.waits ? Math.max(CRAWL, this.speed - HALT * dt) : Math.max(top, this.speed - EASE * dt);
    if (!flying) {
      if (thr > 0) this.speed += ACCEL * thr * this.accelMul * dt * (this.speed < 0 ? 2.5 : push ? BOOST.pull : 1);
      else if (thr < 0) this.speed += (this.speed > 0 ? 22 : 6) * thr * dt;
      if (input.brake) this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), 26 * dt);
      this.speed -= this.speed * ((thr === 0 ? 0.6 : 0.15) + (this.bushes ? THICKET : 0)) * dt;
      this.speed = THREE.MathUtils.clamp(this.speed, this.waits ? -CRAWL : -5, most);
    }

    this.steer += (input.steer - this.steer) * Math.min(1, dt * 9);
    const authority = Math.min(1, Math.abs(this.speed) / 4) * (1 - 0.35 * Math.abs(this.speed) / MAX) * (flying ? AIR_STEER : 1);
    this.yaw += this.steer * 2.5 * authority * Math.sign(this.speed) * dt;

    const f = this.forward();
    if (!flying) this.vel.lerp(f.multiplyScalar(this.speed), 1 - Math.exp(-grip * dt));
    this.vel.addScaledVector(this.push, dt * Math.min(1, Math.abs(this.speed) / 6) * (flying ? 0.5 : 1));
    this.pos.addScaledVector(this.vel, dt);
    this.touch = dt > 0 ? this.flight.update(dt, this.pos, this.vel) : null;
    if (this.touch) this.feel(this.touch);

    this.crashCooldown = Math.max(0, this.crashCooldown - dt);
    this.back.copy(this.pos);
    const crashed = collideCity(this.pos, RADIUS) && this.scrape(this.back.subVectors(this.pos, this.back).normalize());
    this.bushes = !flying && overgrown(this.pos);

    this.group.rotation.y = this.yaw;
    this.driver.body.fist = 0;
    this.driver.body.rest = this.stopped > 1.6 && thr === 0 ? 1 : 0;
    for (const w of this.wheels) w.rotation.x += (this.speed * dt) / WHEEL_R;
    this.animate(dt);
    return crashed;
  }

  /** Runs into something that pushes back this way. Only a hard knock is a crash, otherwise the bike slides along it. */
  private scrape(back: THREE.Vector3) {
    const into = -this.vel.dot(back);
    if (into <= 0) return false;
    if (into > KNOCK) return this.hit(0.35);
    const way = Math.sign(this.speed);
    const round = Math.cos(this.yaw) * back.x - Math.sin(this.yaw) * back.z;
    let side = round < 0 ? -1 : 1;
    if (Math.abs(round) < SQUARE) side = Math.sign(this.steer) || (this.shut(side) ? -side : side);
    this.vel.addScaledVector(back, into);
    this.speed = way * Math.max(0, Math.abs(this.speed) - into * (Math.abs(back.dot(this.forward())) + RUB));
    this.yaw += way * side * SHUN * Math.min(1, into);
    if (into > 1) {
      this.thump = into * 0.12;
      this.shake(into * 0.05);
    }
    return false;
  }

  /** Whether something stands beside the bike: 1 is its left, -1 its right. */
  private shut(side: number) {
    const { x, z } = this.pos;
    return collideCity(this.aside.set(x + Math.cos(this.yaw) * side * ASIDE, 0, z - Math.sin(this.yaw) * side * ASIDE), RADIUS);
  }

  /** What a ramp and the road after it do to the suspension and the riders. */
  private feel(touch: Touch) {
    const { fall } = this.flight;
    if (touch === 'launch') {
      this.dust += 3;
      this.heave.v += 0.5;
      this.driver.body.jolt(0.8);
      this.rider?.body.jolt(1.1);
    } else if (touch === 'land') {
      if (fall < 1) return;
      this.dust += fall * 1.6;
      this.heave.v -= fall * 0.36;
      this.squat.v += fall * 0.16;
      this.driver.body.jolt(fall * 0.42);
      this.rider?.body.jolt(fall * 0.5);
      this.shake(fall * 0.07);
    } else {
      this.speed *= 0.88;
      this.vel.multiplyScalar(0.88);
      this.wobble.v += this.steer >= 0 ? 1.6 : -1.6;
      this.shake(0.2);
      this.thump = 0.7;
    }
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

    const { flight } = this;
    const flying = flight.air > 0;
    const across = Math.abs(this.vel.x * Math.cos(this.yaw) - this.vel.z * Math.sin(this.yaw));
    this.slide = speed > 3 && !flying ? Math.min(1, speed / 9) * Math.max(drive.surge < -11 ? 1 : 0, THREE.MathUtils.clamp((across - 2.5) / 4, 0, 1)) : 0;
    const kerb = flying ? this.kerb : groundHeight(this.pos.x, this.pos.z) + (this.bushes ? CLIMB : 0);
    if (kerb !== this.kerb) {
      const knock = (kerb > this.kerb ? 1 : 0.6) * Math.min(1, 0.25 + drive.pace * 1.4);
      this.squat.v -= knock * 1.1;
      this.driver.body.jolt(knock * 1.6);
      this.rider?.body.jolt(knock * 2.2);
      this.kerb = kerb;
      this.thump = Math.max(this.thump, knock);
      this.dust += knock * 4;
    }
    const biting = flying ? 0 : this.boosting && speed < 20 ? 0.8 : drive.surge < -11 && speed > 3 ? 1 : drive.surge > 5 && speed < 8 ? 0.7 : drive.pace > 0.55 && Math.abs(this.steer) > 0.75 ? 0.45 : 0;
    this.dust += biting * 24 * dt;
    this.finish.brake += ((drive.surge < -5 || speed < 0.4 ? 1 : 0) - this.finish.brake) * Math.min(1, dt * 14);
    const wobble = this.wobble.to(0, dt);
    const fishtail = this.fishtail.to(0, dt);
    const shove = this.push.x * Math.cos(this.yaw) - this.push.z * Math.sin(this.yaw);
    const roll = this.bank.to(this.steer * Math.min(1, speed / 9) * 0.5 - shove * AGAINST, dt) + wobble + drive.planted * PARKED_LEAN;
    drive.bank = roll;
    const pitch = this.squat.to(THREE.MathUtils.clamp(-drive.surge * 0.0055, -0.06, 0.1), dt);
    const uphill = Math.abs(Math.cos(this.yaw)) > Math.SQRT1_2 ? Math.cos(this.yaw) : Math.sin(this.yaw);
    const tip = this.tip.to(flying ? Math.atan2(flight.rise, Math.max(8, speed)) * 0.8 : Math.atan(flight.slope * Math.sign(uphill)), dt);
    this.lean.rotation.set(pitch - tip, fishtail, -roll);
    this.headlight.position.y = 0.9 + flight.high;
    this.lean.position.y = flight.high + this.ride.to(kerb, dt) + this.heave.to(-Math.min(0.03, Math.abs(roll) * 0.06), dt) + (1 - drive.pace) * (Math.random() - 0.5) * 0.0022;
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
    if (this.crashT > 0) rig.setMood('scared');
    else if (this.crashCooldown > 0) rig.setMood('angry');
    else rig.setMood(this.grin > 0 || drive.pace > 0.8 ? 'happy' : 'neutral', SMILE);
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
    this.boosting = false;
    if (dt > 0) this.flight.update(dt, this.pos, STILL);
    this.speed *= Math.exp(-dt * 5);
    this.steer *= Math.exp(-dt * 5);
    this.gas = this.thump = 0;
    const { body } = this.driver;
    body.rest = why === 'wait' ? 1 : 0;
    body.fist = why === 'win' ? 1 : 0;
    if (why === 'win') this.grin = 0.9;
    if (why === 'ready') {
      this.grin = 0.9;
      if (Math.sin(this.time * 5.2) > 0.97) {
        this.squat.v -= 0.22;
        this.gas = 1;
      }
    }
    this.animate(dt);
  }

  /** Low camera at the rear wheel that looks up the street past the driver, for the start screen. */
  titleShot(camera: THREE.PerspectiveCamera, dt: number, snap = false) {
    const tall = Math.max(0, 1 - camera.aspect);
    const t = this.time;
    if (snap) this.camYaw = this.yaw;
    this.camYaw += angleTo(this.camYaw, this.yaw * 0.4) * (1 - Math.exp(-dt * 1.6));
    const sx = Math.sin(this.camYaw);
    const sz = Math.cos(this.camYaw);
    const back = 2.95 + Math.sin(t * 0.21) * 0.2 + tall * 7.5;
    const side = (tall ? tall * -2.1 : 0.5) + Math.sin(t * 0.16) * 0.12;
    const turn = tall ? 0 : 0.3;
    camera.position.set(this.pos.x - sx * back + sz * side, 1.06 + Math.sin(t * 1.7) * 0.01 + tall * 0.55, this.pos.z - sz * back - sx * side);
    this.look.set(this.pos.x + sx * 9 + sz * (side + turn), 1.5 - tall * 6.3 + Math.sin(t * 1.1) * 0.02, this.pos.z + sz * 9 - sx * (side + turn));
    camera.lookAt(this.look);
    camera.fov = 50 + tall * 16;
    camera.updateProjectionMatrix();
  }

  /** Slow turn around the bike, which stands on the left of a wide picture and faces the right. */
  portraitShot(camera: THREE.PerspectiveCamera, t: number) {
    const a = this.yaw - 0.55 - Math.sin(t * 0.22) * 0.32;
    const wide = camera.aspect > 1;
    const far = wide ? 3.9 : 5.4;
    camera.position.set(this.pos.x + Math.sin(a) * far, 1.45, this.pos.z + Math.cos(a) * far);
    collideCity(camera.position, 0.4);
    camera.lookAt(this.pos.x, wide ? 1.0 : 0.1, this.pos.z);
    if (wide) camera.translateX(1.15);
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
      this.dust += 7;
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
      for (const s of [this.camPush, this.camRoll, this.camRise, this.camAir]) s.set(0);
      this.shakeAmt = this.rush = 0;
    }
    this.camYaw += angleTo(this.camYaw, this.yaw) * (1 - Math.exp(-dt * 4.6));
    const push = this.camPush.to(THREE.MathUtils.clamp(this.drive.surge * 0.045, -0.35, 0.5), dt);
    const air = this.camAir.to(this.flight.high, dt);
    const rise = this.camRise.to(this.heave.x * 0.5, dt) + air * 0.4;
    this.rush += ((this.boosting ? 1 : 0) - this.rush) * (1 - Math.exp(-dt * (this.boosting ? 7 : 2.4)));
    const roll = this.camRoll.to(this.bank.x * 0.13, dt);
    const rest = Math.max(0, 1 - fast / 7);
    const back = (4.05 + fast * 0.018 + push) * (1 + tall * 0.95);
    const sx = Math.sin(this.camYaw);
    const sz = Math.cos(this.camYaw);
    const drift = 0.012 + 0.0016 * fast;
    camera.position.set(this.pos.x - sx * back, 1.98 + tall * 1.9 + fast * 0.01 + rise + Math.sin(t * 1.9) * drift, this.pos.z - sz * back);
    this.camAim.copy(camera.position);
    collideCity(this.camAim, 0.4);
    this.camShove.lerp(this.camAim.sub(camera.position), snap ? 1 : 1 - Math.exp(-dt * 7));
    camera.position.add(this.camShove);
    const ahead = 5;
    this.look.set(this.pos.x + sx * ahead, 1.12 - tall * 2.2 - rest * 0.38 + air * 0.55 + Math.sin(t * 2.6 + 1) * drift * 0.7, this.pos.z + sz * ahead);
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
    camera.fov = THREE.MathUtils.lerp(camera.fov, 56 + tall * 15 + fast * 0.6 + this.rush * 9, snap ? 1 : 1 - Math.exp(-dt * 6));
    camera.updateProjectionMatrix();
  }
}
