import * as THREE from 'three/webgpu';
import { Pose, SIDE, type Rig } from './rig';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const TAU = Math.PI * 2;
const between = (lo: number, hi: number) => lo + Math.random() * (hi - lo);

/** A number that follows a goal like a weight on a spring: hz swings a second, damp 1 stops without overshoot. */
export class Spring {
  x = 0;
  v = 0;
  private w: number;
  private damp: number;

  constructor(hz: number, damp: number) {
    this.w = hz * TAU;
    this.damp = damp;
  }

  to(goal: number, dt: number) {
    const { w, damp } = this;
    this.v = (this.v + w * w * dt * (goal - this.x)) / (1 + 2 * damp * w * dt + w * w * dt * dt);
    this.x += this.v * dt;
    return this.x;
  }

  set(x: number) {
    this.x = x;
    this.v = 0;
  }
}

/** Value that hops to a new random spot between -1 and 1 every few seconds. */
class Whim {
  value = 0;
  private left = 0;
  private lo: number;
  private hi: number;

  constructor(lo: number, hi: number) {
    this.lo = lo;
    this.hi = hi;
  }

  next(dt: number) {
    if ((this.left -= dt) <= 0) {
      this.left = between(this.lo, this.hi);
      this.value = (this.value > 0 ? -1 : 1) * between(0.35, 1);
    }
    return this.value;
  }
}

/** Hands and feet anchors of a vehicle in its own space, before it leans. */
export interface Seat {
  hips: THREE.Vector3;
  grips: [THREE.Vector3, THREE.Vector3] | null;
  /** The way the left grip runs, first finger to last. */
  bar: THREE.Vector3 | null;
  pegs: [THREE.Vector3, THREE.Vector3];
  knees: THREE.Vector3;
  lean: number;
}

const pair = (x: number, y: number, z: number): [THREE.Vector3, THREE.Vector3] => [new THREE.Vector3(x, y, z), new THREE.Vector3(-x, y, z)];

export const CUB_SEAT: Seat = { hips: new THREE.Vector3(0, 0.875, -0.15), grips: pair(0.3, 0.98, 0.258), bar: new THREE.Vector3(0.9, -0.1, -0.42), pegs: pair(0.185, 0.365, 0.0), knees: new THREE.Vector3(0.3, 0.5, 1), lean: 0.16 };
export const PILLION_SEAT: Seat = { hips: new THREE.Vector3(0, 0.905, -0.5), grips: null, bar: null, pegs: pair(0.19, 0.405, -0.33), knees: new THREE.Vector3(0.42, 0.5, 1), lean: 0.05 };
export const SCOOTER_SEAT: Seat = { hips: new THREE.Vector3(0, 0.885, -0.2), grips: pair(0.3, 1.032, 0.302), bar: new THREE.Vector3(0.9, -0.08, -0.4), pegs: pair(0.105, 0.37, 0.09), knees: new THREE.Vector3(0.22, 0.5, 1), lean: 0.12 };
export const CYCLIST_SEAT: Seat = { hips: new THREE.Vector3(0, 1.2, -0.86), grips: pair(0.278, 1.176, -0.42), bar: new THREE.Vector3(0.1, -0.05, -1), pegs: pair(0.13, 0.505, -0.62), knees: new THREE.Vector3(0.12, 0.3, 1), lean: 0.24 };
export const FARE_SEAT: Seat = { hips: new THREE.Vector3(0, 0.69, 0.24), grips: null, bar: null, pegs: pair(0.12, 0.45, 0.8), knees: new THREE.Vector3(0.1, 1, 0.3), lean: -0.2 };

/** What the vehicle under a rider is doing: left is positive, surge is forward acceleration in m/s2. */
export interface Drive {
  speed: number;
  pace: number;
  steer: number;
  bank: number;
  surge: number;
  planted: number;
}

const GROUND_REACH = 0.27;
/** How far a palm sits beyond the wrist. */
const PALM = 0.05;

/** A seated body carried by springs: hips follow the bike first, then the chest, then the head and arms. */
export class Seated {
  readonly pose = new Pose();
  hold = 0;
  crank: number | null = null;
  fist = 0;
  rest = 0;
  watch: number | null = null;
  bumped = 0;
  private rig: Rig;
  private seat: Seat;
  private slide = new Spring(2.1, 0.62);
  private heave = new Spring(2.3, 0.34);
  private fore = new Spring(1.9, 0.5);
  private pitch = new Spring(1.55, 0.42);
  private roll = new Spring(1.45, 0.42);
  private twist = new Spring(1.8, 0.5);
  private nod = new Spring(1.7, 0.36);
  private tilt = new Spring(1.3, 0.45);
  private look = new Spring(2.7, 0.8);
  private flail = new Spring(1.5, 0.3);
  private hug = new Spring(2.6, 0.75);
  private cheer = new Spring(2.2, 0.55);
  private grab = new Spring(2, 0.85);
  private raise = new Spring(2.4, 0.6);
  private lap = new Spring(1.3, 0.9);
  private tail = [new Spring(1.2, 0.22), new Spring(1.3, 0.2)];
  private gaze = new Whim(1.1, 3.4);
  private shift = new Whim(1.6, 4.2);
  private hugLeft = 0;
  private cheerLeft = 0;
  private bump = 0.5;
  private side = 1;
  private t = Math.random() * 40;
  private v = new THREE.Vector3();
  private pull = new THREE.Vector3();

  constructor(rig: Rig, seat: Seat) {
    this.rig = rig;
    this.seat = seat;
  }

  /** Forgets all motion so the body can start on another bike. */
  settle() {
    for (const s of [this.slide, this.heave, this.fore, this.pitch, this.roll, this.twist, this.nod, this.tilt, this.look, this.flail, this.hug, this.cheer, this.grab, this.raise, this.lap, ...this.tail]) s.set(0);
    this.pitch.set(this.seat.lean);
    this.hugLeft = this.cheerLeft = this.fist = this.rest = this.hold = 0;
  }

  /** Throws the body off balance to one side; it catches itself over the next second. */
  hit(strength: number, side = Math.random() < 0.5 ? -1 : 1) {
    this.side = side;
    this.slide.v += side * 1.5 * strength;
    this.heave.v += 3.4 * strength;
    this.fore.v += 2.2 * strength;
    this.pitch.v += 6.2 * strength;
    this.roll.v += side * 6.8 * strength;
    this.twist.v -= side * 5 * strength;
    this.nod.v += 7 * strength;
    this.tilt.v += side * 5 * strength;
    this.flail.v += 15 * strength;
  }

  /** Small jolt from the road that travels up the back. */
  jolt(strength: number) {
    this.heave.v += 0.75 * strength;
    this.pitch.v += 0.5 * strength;
    this.nod.v -= 1.5 * strength;
  }

  startle(seconds = 0.9) {
    this.hugLeft = seconds;
    this.heave.v += 0.35;
    this.nod.v += 1.4;
  }

  celebrate(seconds = 1.1) {
    this.cheerLeft = seconds;
    this.heave.v += 0.8;
  }

  /** Advances the body and lays it on the skeleton; grips are the current hand positions on the bars. */
  update(dt: number, drive: Drive, grips = this.seat.grips, around: Seated | null = null) {
    const { rig, seat, pose } = this;
    const { hips, spine, chest, head } = pose.turn;
    const scale = rig.legLength / 0.83;
    const t = (this.t += dt);
    const { pace, bank, steer, surge } = drive;
    const calm = 1 - pace;
    const firm = grips ? 1 : 0;
    this.hugLeft = Math.max(0, this.hugLeft - dt);
    this.cheerLeft = Math.max(0, this.cheerLeft - dt);
    this.bumped = 0;
    if (firm && (this.bump -= dt * (0.25 + pace)) <= 0) {
      this.bump = between(0.22, 0.9);
      const a = (this.bumped = pace * between(0.25, Math.random() < 0.15 ? 1.7 : 1));
      this.jolt(a);
      this.roll.v += between(-0.6, 0.6) * a;
    }
    const hug = clamp(this.hug.to(this.hugLeft > 0 ? 1 : 0, dt), 0, 1.1);
    const cheer = clamp(this.cheer.to(this.cheerLeft > 0 ? 1 : 0, dt), 0, 1.15);
    const grab = clamp(this.grab.to(Math.max(this.hold, hug), dt), 0, 1);
    const raise = clamp(this.raise.to(this.fist, dt), 0, 1.15);
    const lap = clamp(this.lap.to(this.rest, dt), 0, 1);
    const flail = this.flail.to(0, dt);
    const spread = Math.abs(flail);
    const shift = this.shift.next(dt) * calm;
    const loose = firm ? 1 : 1.35;
    const beat = this.crank === null ? 0 : Math.sin(this.crank);

    const lean = seat.lean + firm * pace * pace * 0.2 + grab * 0.2 + hug * 0.14 - cheer * 0.26 - lap * 0.1 - raise * 0.12;
    this.slide.to(bank * 0.13 * (firm ? 1 : 0.7 - this.hold * 1.1) + shift * 0.018 + drive.planted * 0.03, dt);
    this.fore.to(clamp(-surge * 0.0035, -0.03, 0.05) * loose + grab * 0.05, dt);
    this.heave.to(Math.sin(t * 1.55) * 0.004 - Math.abs(bank) * 0.03 - pace * pace * 0.02 * firm + cheer * (0.05 + 0.05 * Math.sin(t * 15)), dt);
    this.pitch.to(lean + clamp(-surge * 0.012, -0.13, 0.26) * loose + Math.sin(t * 1.55) * 0.012, dt);
    this.roll.to(bank * (firm ? 0.32 : 0.16 - this.hold * 0.5) + shift * 0.05 + cheer * Math.sin(t * 7.5) * 0.16 + beat * 0.07, dt);
    this.twist.to(steer * 0.2 * (0.35 + pace) + shift * 0.07 * calm + raise * 0.25 + lap * 0.12 + beat * 0.08, dt);
    this.nod.to(clamp(-surge * 0.006, -0.08, 0.14) + hug * 0.3 - cheer * 0.22, dt);
    this.tilt.to(-bank * 0.4, dt);
    const idle = this.gaze.next(dt);
    const glance = this.watch ?? steer * (0.62 - 0.2 * pace) + idle * (firm ? 0.42 * calm * calm + 0.06 : 0.75 * (1 - grab * 0.7) * (1 - 0.6 * pace));
    this.look.to(clamp(glance, -1.15, 1.15), dt);

    const slide = this.slide.x;
    const roll = this.roll.x;
    const pitch = clamp(this.pitch.x, -0.75, 1.05);
    const twist = this.twist.x;
    const heave = clamp(this.heave.x, -0.05, 0.4);
    pose.hips.set(seat.hips.x + slide, seat.hips.y + heave, seat.hips.z + this.fore.x + Math.max(0, pitch - lean) * 0.05);
    hips.set(pitch * 0.42, twist * 0.35, -slide * 1.3 - roll * 0.3);
    spine.set(pitch * 0.34, twist * 0.3, -roll * 0.38);
    chest.set(pitch * 0.24 + Math.sin(t * 1.55 + 0.6) * 0.014, twist * 0.5, -roll * 0.42);
    const trunkRoll = hips.z + spine.z + chest.z;
    head.set(
      -pitch * 0.8 + this.nod.x + firm * 0.04 + Math.sin(t * 0.83) * 0.02,
      this.look.x - twist * 0.7,
      clamp(-trunkRoll * 0.75 - this.tilt.x + this.look.x * -0.12, -0.6, 0.6),
    );
    pose.turn.tail.set(clamp(0.1 + pace * 0.55 + this.tail[0].to(-this.nod.v * 0.05 - heave * 2, dt) + Math.sin(t * 11) * 0.09 * pace, -0.3, 1.3), 0, this.tail[1].to(-this.look.v * 0.09 + roll * 0.5, dt) + Math.sin(t * 8.3) * 0.12 * pace);

    rig.trunk(pose);
    for (let k = 0; k < 4 && grips; k++) {
      let over = 0;
      SIDE.forEach((s, i) => {
        if (i === 0 && (raise > 0.2 || lap > 0.2)) return;
        const { x, y, z } = rig.joints.UpperArmL;
        rig.onChest(x * s, y, z, this.v).sub(grips[i]);
        const far = this.v.length() - (rig.armLength * 0.97 + PALM);
        if (far > over) this.pull.copy(this.v).setLength((over = far));
      });
      if (!over) break;
      spine.x += over * 1.1;
      chest.x += over * 0.7;
      head.x -= over * 1.4;
      pose.hips.x -= this.pull.x * 0.6;
      pose.hips.y = Math.max(seat.hips.y + Math.min(heave, 0), pose.hips.y - this.pull.y);
      pose.hips.z += over * 0.35;
      rig.trunk(pose);
    }

    SIDE.forEach((s, i) => {
      const hand = pose.hands[i];
      if (grips) hand.set(grips[i].x, grips[i].y, grips[i].z, s * (0.75 + 0.25 * pace), -0.75 - spread * 0.2, -0.3).hold(s * seat.bar!.x, seat.bar!.y, seat.bar!.z);
      else {
        hand.set(pose.hips.x + s * 0.15 * scale, pose.hips.y + 0.1, pose.hips.z + 0.27 * scale, s * 0.9, -0.3, -0.55).hold(s, 0.12, -0.25);
        hand.lay.set(-s * 0.4, -0.5, 3).multiplyScalar(1 - Math.min(1, cheer));
        if (around && grab > 0.001) {
          const target = around.pose.hips;
          this.v.set(target.x + s * lerp(0.17, 0.085, hug), target.y + lerp(0.13, 0.17, hug), target.z + lerp(0.03, 0.16, hug));
          hand.at.lerp(this.v, grab);
          hand.bend.lerp(this.v.set(s, -0.45, -0.25), grab);
          hand.across.lerp(this.v.set(0, -1, 0.15), grab);
          hand.lay.multiplyScalar(1 - grab);
        }
      }
      if (cheer > 0.001) {
        const wave = Math.sin(t * 13 + i * 1.9);
        const free = Math.min(1, cheer) * (1 - firm);
        rig.onChest(s * (0.34 + 0.08 * wave), rig.joints.UpperArmL.y + (0.46 + 0.04 * Math.cos(t * 13 + i)) * scale, 0.04, this.v);
        hand.at.lerp(this.v, free);
        hand.bend.lerp(this.v.set(s, 0.1, -0.35), free);
        hand.firm *= 1 - free;
      }
      if (i === 0 && raise > 0.001) {
        rig.onChest(0.34, rig.joints.UpperArmL.y + (0.3 + 0.16 * Math.max(0, Math.sin(t * 9))) * scale, 0.12, this.v);
        hand.at.lerp(this.v, Math.min(1, raise));
        hand.bend.lerp(this.v.set(1, 0, 0.1), Math.min(1, raise));
        hand.firm *= 1 - Math.min(1, raise);
      }
      if (i === 0 && lap > 0.001) {
        this.v.set(pose.hips.x + 0.16, pose.hips.y + 0.1, pose.hips.z + 0.26);
        hand.at.lerp(this.v, lap);
        hand.at.y += Math.sin(lap * Math.PI) * 0.1;
        hand.bend.lerp(this.v.set(1, -0.1, -0.5), lap);
        hand.across.lerp(this.v.set(1, 0.12, -0.25), lap);
        hand.lay.lerp(this.v.set(-0.4, -0.5, 3), lap);
      }

      const foot = pose.feet[i];
      const peg = seat.pegs[i];
      const kick = spread * (s === this.side ? 0.34 : 0.17);
      foot.set(peg.x + s * kick, peg.y + kick * 0.55 + Math.max(0, heave - 0.08) * 0.6, peg.z - kick * 0.45, s * (seat.knees.x + Math.max(0, bank * s) * 0.9 + spread), seat.knees.y, seat.knees.z, 0.05 + kick * 0.7, s * (0.12 + kick));
      if (this.crank !== null) {
        const a = this.crank + (i === 0 ? 0 : Math.PI);
        foot.at.y += Math.cos(a) * 0.15;
        foot.at.z += Math.sin(a) * 0.15;
        foot.pitch = 0.12 + Math.sin(a) * 0.22;
      }
    });

    if (drive.planted > 0.001) {
      const k = drive.planted;
      const foot = pose.feet[0];
      const c = Math.cos(bank);
      const n = Math.sin(bank);
      const y = rig.ankle + 0.035;
      this.v.set(GROUND_REACH * c - y * n, GROUND_REACH * n + y * c, seat.pegs[0].z - 0.06);
      foot.at.lerp(this.v, k);
      foot.at.y += Math.sin(k * Math.PI) * 0.07;
      foot.bend.lerp(this.v.set(0.5, 0.1, 1), k);
      foot.pitch = lerp(foot.pitch, 0.3, k);
      foot.yaw = lerp(foot.yaw, 0.3, k);
    }
    rig.apply(pose);
  }
}

const RUN = 3;
const LONGEST = 3;

/** A standing body: shifts weight, waves, walks and runs with feet that stay where they land. */
export class Upright {
  readonly pose = new Pose();
  speed = 0;
  wave = 0;
  fidget = 0;
  gaze = 0;
  turning = 0;
  /** How far the body is through its step, from 0 to 1. */
  phase = Math.random();
  private rig: Rig;
  private t = Math.random() * 40;
  private go = new Spring(1.8, 0.9);
  private weight = new Spring(0.75, 0.75);
  private lift = new Spring(2, 0.6);
  private look = new Spring(1.9, 0.75);
  private lag = new Spring(1.4, 0.4);
  private watch = new Spring(1.6, 0.85);
  private hip = new Spring(1.5, 0.85);
  private step = new Spring(2.4, 0.9);
  private fright = new Spring(1.9, 0.5);
  private stance = new Whim(1.8, 4.6);
  private eyes = new Whim(0.9, 3);
  private frightLeft = 0;
  private v = new THREE.Vector3();

  constructor(rig: Rig) {
    this.rig = rig;
  }

  settle(speed = 0) {
    this.speed = speed;
    this.go.set(speed);
    for (const s of [this.lift, this.look, this.lag, this.watch, this.hip, this.step, this.fright]) s.set(0);
    this.frightLeft = 0;
  }

  startle() {
    if (this.frightLeft <= 0) this.lag.v -= 4;
    this.frightLeft = 0.7;
  }

  update(dt: number) {
    this.solve(dt);
    this.rig.apply(this.pose);
  }

  /** Fills the pose without laying it on the skeleton. */
  solve(dt: number) {
    const { rig, pose } = this;
    const { hips, spine, chest, head, tail } = pose.turn;
    const t = (this.t += dt);
    const size = rig.legLength / 0.83;
    const v = Math.max(0, this.go.to(this.speed, dt)) / size;
    const move = smoothstep(v, 0.05, 0.7);
    const run = smoothstep(v, 1.8, RUN + 1);
    const still = 1 - move;
    this.frightLeft = Math.max(0, this.frightLeft - dt);
    const fright = clamp(this.fright.to(this.frightLeft > 0 ? 1 : 0, dt), 0, 1.1);
    const wave = clamp(this.lift.to(this.wave, dt), 0, 1.1);
    const eager = wave * smoothstep(this.fidget, 0.3, 0.9);

    const duty = lerp(0.62, 0.3, run);
    const cycle = clamp(v * lerp(0.9, 0.58, smoothstep(v, 1, 2.6)), 0.5, LONGEST);
    const shuffle = clamp(this.step.to(Math.min(1, Math.abs(this.turning) * 0.7) * still, dt), 0, 1);
    this.phase = (this.phase + (v / cycle) * dt * move + shuffle * dt * 1.7) % 1;
    const p = this.phase;

    const rest = this.weight.to(this.stance.next(dt), dt) * still * (1 - shuffle) * (1 - eager * 0.7);
    const sway = Math.sin(TAU * (p + 0.06)) * move;
    const drop = 0.008 + move * lerp(0.045, 0.065, run);
    const bob = -Math.cos(TAU * 2 * p - 0.5) * move * lerp(0.018, 0.045, run);
    const breath = Math.sin(t * 1.6);
    const hop = eager * Math.max(0, Math.sin(t * 8.5)) * 0.045;
    pose.hips.set(rest * 0.045 + sway * 0.022, rig.standing - drop * size + bob - Math.abs(rest) * 0.01 - fright * 0.05 + hop, -move * 0.01 - fright * 0.09);
    hips.set(move * lerp(0.05, 0.16, run) - fright * 0.1, Math.cos(TAU * p) * move * lerp(0.1, 0.2, run), -rest * 0.075 - sway * 0.05);
    const lean = lerp(0.02, 0.17, run) * move - fright * 0.2 + this.lag.to(move * run * 0.05, dt);
    spine.set(lean * 0.6, -hips.y * 0.7, rest * 0.07 + sway * 0.03 + wave * 0.07);
    const check = this.watch.to(this.fidget > 0.15 && this.wave < 0.3 && this.speed === 0 && Math.sin(t * 0.85) > 0.45 ? 1 : 0, dt) * still;
    const akimbo = this.hip.to(this.fidget > 0.62 && this.wave < 0.3 && check < 0.4 ? 1 : 0, dt) * still * (1 - check);
    chest.set(lean * 0.4 + breath * 0.016, -hips.y * 1.1, rest * 0.05 + wave * 0.06 + wave * Math.sin(t * 8.2) * 0.03);
    this.look.to(clamp(this.gaze + this.eyes.next(dt) * (0.42 * still + 0.22) * (1 - wave) * (1 - check), -1.2, 1.2), dt);
    head.set(-lean * 0.8 + check * 0.42 + fright * 0.12 + Math.sin(t * 0.9) * 0.03 - wave * 0.06 + bob * 0.6, this.look.x * (1 - check * 0.7), -(hips.z + spine.z + chest.z) * 0.85 + wave * Math.sin(t * 8.2 + 0.7) * 0.07 + this.look.x * -0.08);
    tail.set(0.06 + move * 0.12 + bob * 4 * move, 0, sway * 0.16 - this.look.v * 0.06);

    rig.trunk(pose);
    const shoulder = rig.joints.UpperArmL;
    SIDE.forEach((s, i) => {
      const swing = Math.cos(TAU * (p + (i === 0 ? 0.5 : 0) - 0.02)) * move;
      const laden = i === 0 && rig.prop ? 0.25 : 1;
      const hand = pose.hands[i];
      const wrist = rig.hang;
      const flex = run * laden;
      rig.onChest(s * (wrist.x + (laden < 1 ? 0.035 : 0) - run * 0.04), wrist.y + flex * 0.24 * size + Math.max(0, swing) * lerp(0.05, 0.18, run) * laden, wrist.z + swing * lerp(0.2, 0.27, run) * laden * size + flex * 0.1, hand.at);
      hand.at.x += s * breath * 0.004 * still;
      hand.bend.set(s * 0.35, -0.1, -1);
      hand.pitch = hand.yaw = 0;
      if (fright > 0.001) {
        rig.onChest(s * 0.2, shoulder.y + 0.02, 0.3 * size, this.v);
        hand.at.lerp(this.v, fright * laden);
        hand.bend.lerp(this.v.set(s * 0.8, -1, -0.15), clamp(fright * laden, 0, 1));
      }
    });
    const right = pose.hands[1];
    if (check > 0.001) {
      rig.onChest(-0.03, shoulder.y - 0.13 * size, 0.27 * size, this.v);
      right.at.lerp(this.v, clamp(check, 0, 1));
      right.bend.lerp(this.v.set(-1, -0.45, 0.1), clamp(check, 0, 1));
    }
    if (akimbo > 0.001) {
      right.at.lerp(this.v.set(pose.hips.x - 0.21 * size, pose.hips.y + 0.05 * size, pose.hips.z + 0.03), clamp(akimbo, 0, 1));
      right.bend.lerp(this.v.set(-1, 0.05, -0.35), clamp(akimbo, 0, 1));
    }
    if (wave > 0.001) {
      const flap = Math.sin(t * (7.6 + 3 * this.fidget));
      rig.onChest(-(shoulder.x + (0.17 + 0.13 * flap) * size), shoulder.y + (0.44 - 0.05 * Math.abs(flap)) * size, 0.1 * size, this.v);
      right.at.lerp(this.v, clamp(wave, 0, 1));
      right.bend.lerp(this.v.set(-1, -0.15, 0.05), clamp(wave, 0, 1));
      right.yaw = 0;
    }

    SIDE.forEach((s, i) => {
      const foot = pose.feet[i];
      const f = (p + i * 0.5) % 1;
      const reach = ((cycle * duty) / 2) * size;
      const width = lerp(0.1, 0.055, move) * size;
      const roll = lerp(0.62, 0.8, run);
      const strike = 0.28 * (1 - run);
      const ball = 0.13 * size;
      let z = 0;
      let y = rig.ankle;
      let pitch = 0;
      if (f < duty) {
        const u = f / duty;
        const peel = smoothstep(u, 0.62, 1) * roll;
        const heel = (1 - smoothstep(u, 0, 0.16)) * strike;
        z = reach * (1 - 2 * u) + (1 - Math.cos(peel)) * ball;
        y += Math.sin(peel) * ball + heel * 0.03;
        pitch = peel - heel;
      } else {
        const u = (f - duty) / (1 - duty);
        const g = u * u * (3 - 2 * u);
        const back = -2 * reach * (1 / duty - 1);
        z = lerp((1 - Math.cos(roll)) * ball - reach, reach, g) + back * u * (1 - u) * (1 - u - u * lerp(1, 0.5, run));
        y += lerp(Math.sin(roll) * ball, strike * 0.03, g) + Math.sin(Math.PI * u ** lerp(1, 0.7, run)) * lerp(0.05, 0.34, run) * size;
        pitch = lerp(roll, -strike, smoothstep(u, 0, 0.9)) + run * 0.6 * Math.sin(Math.PI * Math.min(1, u * 1.4));
      }
      z -= run * 0.1 * size;
      const idle = Math.max(0, -rest * s);
      const tap = i === 1 ? this.fidget * still * (1 - eager) * Math.max(0, Math.sin(t * (7 + 5 * this.fidget))) * 0.32 : 0;
      const stepUp = shuffle * Math.max(0, Math.sin(TAU * p + i * Math.PI)) * 0.06;
      const tiptoe = hop * 4 + idle * 0.16;
      foot.set(
        s * (width + idle * 0.02),
        lerp(rig.ankle + stepUp + Math.sin(tiptoe) * 0.13, y, move),
        lerp(idle * 0.09 + (1 - Math.cos(tiptoe)) * 0.13 - fright * 0.05, z, move),
        s * lerp(0.22, 0.05, move),
        0.1,
        1,
        lerp(tiptoe - tap, pitch, move),
        s * lerp(0.2 + idle * 0.15, 0.06, move),
      );
    });
  }

  /** Lays the body between standing beside a seat and sitting on it as k goes from 0 to 1; from is -1 or 1. */
  mount(dt: number, seat: Seat, k: number, from: number) {
    this.speed = 0;
    this.wave = this.fidget = 0;
    this.solve(dt);
    const { rig, pose } = this;
    const near = from > 0 ? 0 : 1;
    const far = 1 - near;
    const beside = from * 0.62;
    const over = smoothstep(k, 0.08, 0.78);
    const settle = smoothstep(k, 0.55, 1);
    const drop = seat.hips.z;
    pose.hips.x += beside;
    for (const r of [...pose.hands, ...pose.feet]) r.at.x += beside;
    const stand = pose.hips.y;
    pose.hips.lerp(this.v.set(0, seat.hips.y, 0), over);
    pose.hips.y = lerp(stand, seat.hips.y, over) + Math.sin(over * Math.PI) * 0.17;
    pose.turn.hips.x = lerp(pose.turn.hips.x, 0.03 + Math.sin(k * Math.PI) * 0.2, over);
    pose.turn.hips.z += Math.sin(k * Math.PI) * from * -0.22;
    pose.turn.spine.x += Math.sin(k * Math.PI) * 0.24;
    pose.turn.head.x -= Math.sin(k * Math.PI) * 0.2;
    const swing = smoothstep(k, 0.1, 0.72);
    const farPeg = seat.pegs[far];
    const foot = pose.feet[far];
    foot.at.lerp(this.v.set(farPeg.x, farPeg.y, farPeg.z - drop), swing);
    foot.at.y += Math.sin(swing * Math.PI) * 0.72;
    foot.at.z -= Math.sin(swing * Math.PI) * 0.3;
    foot.bend.lerp(this.v.set(SIDE[far] * seat.knees.x, seat.knees.y, seat.knees.z), swing);
    foot.pitch = lerp(0, 0.7, Math.sin(swing * Math.PI));
    const nearPeg = seat.pegs[near];
    const plant = pose.feet[near];
    const up = smoothstep(k, 0.62, 1);
    plant.at.lerp(this.v.set(nearPeg.x, nearPeg.y, nearPeg.z - drop), up);
    plant.at.x += Math.sin(up * Math.PI) * from * 0.12;
    plant.bend.lerp(this.v.set(SIDE[near] * seat.knees.x, seat.knees.y, seat.knees.z), up);
    const lean = Math.sin(Math.min(1, k * 1.15) * Math.PI);
    SIDE.forEach((s, i) => {
      const hand = pose.hands[i];
      hand.at.lerp(this.v.set(pose.hips.x + s * 0.17, pose.hips.y + 0.13, 0.27), settle);
      hand.at.lerp(this.v.set(s * 0.16, 1.34, 0.3), smoothstep(lean, 0, 0.7) * (1 - settle));
      hand.bend.lerp(this.v.set(s, -0.4, -0.4), smoothstep(k, 0, 0.3));
    });
    rig.apply(pose);
  }
}
