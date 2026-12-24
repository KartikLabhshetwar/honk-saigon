import * as THREE from 'three/webgpu';
import type { Assets } from './assets';
import type { Bike } from './bike';
import { Spring, Upright } from './motion';
import { SIDE, type Bone, type Person, type Rig } from './rig';
import { cast, fade, grasp, prop, type Dyes, type Show } from './show';
import { COLS, Silk, type Ball } from './silk';
import type { Traffic } from './traffic';

/** How fast the procession walks. */
export const LION_SPEED = 1.6;
/** How many beats the drum has a second. */
export const BEAT = 2.3;
const TAU = Math.PI * 2;
const FRONT = 0.45;
const REAR = -0.68;
const SECOND = 4.6;
const CART = -8.6;
const DRUMMER = -9.6;
const DRUM = 1.07;
const WHEEL = 0.31;
const STICK = 0.28;
const CURIOUS = 11;
const PARTED = 14.5;
const { clamp, lerp } = THREE.MathUtils;
const { sin, cos, min, max, abs } = Math;
const between = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
const colour = (hex: number) => new THREE.Color(hex);
const RED = colour(0xb8161b);
const GOLD = colour(0xf0b83a);
const CREAM = colour(0xefe6d2).multiplyScalar(1.3);

/** One figure of the dance: how high the head goes, how deep the dancers crouch and how the head sways, turns, tilts and snaps. */
interface Move {
  lasts: [number, number];
  y: number;
  z: number;
  crouch: number;
  pitch: number;
  sway: number;
  turn: number;
  roll: number;
  pace: number;
  jaw: number;
}

const MOVES: Move[] = [
  { lasts: [2.4, 3.8], y: 1.6, z: 0.74, crouch: 0.2, pitch: 0.04, sway: 0.13, turn: 0.34, roll: 0.2, pace: 0.5, jaw: 0.35 },
  { lasts: [1.2, 1.9], y: 1.92, z: 0.68, crouch: 0, pitch: -0.4, sway: 0.07, turn: 0.22, roll: 0.14, pace: 0.5, jaw: 0.9 },
  { lasts: [1.7, 2.7], y: 1.04, z: 0.95, crouch: 1, pitch: 0.16, sway: 0.2, turn: 0.7, roll: 0.26, pace: 0.25, jaw: 0.5 },
  { lasts: [0.9, 1.3], y: 1.64, z: 0.76, crouch: 0.3, pitch: -0.05, sway: 0.03, turn: 0.1, roll: 0.3, pace: 2, jaw: 1 },
];

/** Where the silk rests on a dancer: a bone, a place beside it and how thick the body is there. */
const PADS: [Bone, number, number, number, number][] = [
  ['Hips', 0, 0.04, -0.02, 0.19], ['Spine', 0, 0.05, -0.02, 0.17], ['Chest', 0, 0.1, -0.02, 0.17], ['Head', 0, 0.09, 0.01, 0.13],
  ['ThighL', 0, -0.2, 0, 0.13], ['ThighR', 0, -0.2, 0, 0.13], ['ShinL', 0, 0, 0.02, 0.09], ['ShinR', 0, 0, 0.02, 0.09],
  ['UpperArmL', 0, 0, 0, 0.09], ['UpperArmR', 0, 0, 0, 0.09], ['ForearmL', 0, 0, 0, 0.07], ['ForearmR', 0, 0, 0, 0.07],
];

/** Walks a dancer on the spot, who lifts the feet and sinks into the knees. */
function prance(body: Upright, dt: number, crouch: number, bounce: number) {
  body.solve(dt);
  const { pose } = body;
  const floor = min(pose.feet[0].at.y, pose.feet[1].at.y);
  for (const foot of pose.feet) foot.at.y = floor + (foot.at.y - floor) * 1.7;
  pose.hips.y -= 0.05 + crouch * 0.3 + bounce;
  return pose;
}

/** Two people under one lion: the first carries its head, the second is its back. */
class Lion {
  readonly group = new THREE.Group();
  private head = new THREE.Group();
  private jaw: THREE.Mesh;
  private lids: THREE.Mesh;
  private ears: THREE.Mesh[];
  private rigs: [Rig, Rig];
  private bodies: [Upright, Upright];
  private silk: Silk;
  private rim: THREE.Vector3[];
  private hung: THREE.Vector3[];
  private balls: Ball[];
  private belt = new THREE.Vector3();
  private move = MOVES[0];
  private left = 0;
  private wink = 1;
  private y = new Spring(2, 0.62);
  private z = new Spring(2, 0.8);
  private x = new Spring(3.2, 0.7);
  private crouch = new Spring(1.8, 0.8);
  private pitch = new Spring(2.4, 0.6);
  private yaw = new Spring(2.6, 0.6);
  private roll = new Spring(3.4, 0.55);
  private bite = new Spring(7, 0.7);
  private flap = new Spring(3, 0.25);
  private shut = new Spring(9, 0.9);
  private v = new THREE.Vector3();
  private back = new THREE.Matrix4();

  constructor({ kit, stuff }: Assets['events'], people: [Person, Person], dyes: Dyes, trousers: THREE.Color, coarse: boolean) {
    const part = (name: string) => prop(kit, name, stuff, dyes);
    this.jaw = part('Jaw');
    this.lids = part('Lids');
    this.ears = [part('EarL'), part('EarR')];
    this.head.rotation.order = 'YXZ';
    this.head.add(part('Head'), this.jaw, this.lids, ...this.ears);
    this.silk = new Silk(kit.Silk.geometry, coarse ? 4 : 6);
    const body = new THREE.Mesh(this.silk.geometry, stuff);
    body.castShadow = body.receiveShadow = true;
    body.onAfterRender = (_renderer, _scene, eye) => eye instanceof THREE.PerspectiveCamera && this.silk.settle();
    Object.assign(body.userData, dyes);
    this.rigs = people.map((who) => cast(who, coarse)) as [Rig, Rig];
    this.bodies = this.rigs.map((rig) => new Upright(rig)) as [Upright, Upright];
    this.rigs.forEach((rig, i) => {
      rig.group.position.z = i ? REAR : FRONT;
      rig.skin.userData.dye = trousers;
      for (const side of ['L', 'R'] as const) {
        const cuff = part('Cuff');
        cuff.position.copy(rig.bones[`Foot${side}`].position);
        rig.bones[`Shin${side}`].add(cuff);
      }
    });
    this.rim = Array.from({ length: COLS }, (_, c) => {
      const a = lerp(2.05, -2.05, c / (COLS - 1));
      return new THREE.Vector3(0.3 * sin(a), 0.06 + 0.27 * cos(a), -0.27);
    });
    this.hung = this.rim.map((p) => p.clone());
    this.balls = this.rigs.flatMap(() => PADS.map(([, , , , r]) => ({ at: new THREE.Vector3(), r })));
    this.group.add(this.head, body, ...this.rigs.map((rig) => rig.group));
  }

  /** Gets the dancers into step and lets the silk fall into place. */
  prepare() {
    this.y.set(this.move.y);
    this.z.set(this.move.z);
    this.bodies.forEach((body, i) => {
      body.settle(LION_SPEED);
      body.phase = i * 0.5;
    });
    for (let k = 0; k < 40; k++) this.dance(1 / 60, k / 60, null);
    this.silk.drape(this.hung, this.belt, this.balls);
  }

  /** `eye` is where the bike is, seen from the lion, when it is close enough to look at. */
  update(dt: number, t: number, eye: THREE.Vector3 | null) {
    this.dance(dt, t, eye);
    if (dt > 0) this.silk.update(this.hung, this.belt, this.balls);
  }

  private dance(dt: number, t: number, eye: THREE.Vector3 | null) {
    const { head } = this;
    const b = t * BEAT;
    if ((this.left -= dt) <= 0) {
      const others = MOVES.filter((m) => m !== this.move);
      this.move = this.move === MOVES[0] ? others[Math.floor(Math.random() * others.length)] : MOVES[0];
      this.left = between(...this.move.lasts);
      this.flap.v += 9;
    }
    const m = this.move;
    const swing = sin(b * TAU * m.pace);
    const toEye = eye ? clamp(Math.atan2(eye.x, eye.z - 0.8), -0.95, 0.95) : 0;
    const keen = eye ? 0.75 : 0;
    const dip = 0.05 * cos(b * TAU);
    this.y.to(m.y - dip, dt);
    this.z.to(m.z, dt);
    this.x.to(m.sway * swing, dt);
    this.crouch.to(m.crouch, dt);
    this.pitch.to(m.pitch + 0.09 * sin(b * TAU + 0.6), dt);
    this.yaw.to(lerp(m.turn * sin(b * TAU * m.pace * 0.5 + 0.4), toEye, keen), dt);
    this.roll.to(-m.roll * swing + keen * 0.16 * sin(b * Math.PI * 0.5), dt);
    head.position.set(this.x.x, this.y.x, this.z.x);
    head.rotation.set(this.pitch.x, this.yaw.x, this.roll.x);

    this.jaw.rotation.x = max(-0.04, this.bite.to(0.08 + m.jaw * 0.42 * max(0, sin(b * TAU)), dt));
    if ((this.wink -= dt) < 0) this.wink = Math.random() < 0.35 ? 0.24 : between(0.7, 2.6);
    this.lids.rotation.x = clamp(this.shut.to(this.wink < 0.13 ? 1 : 0, dt), 0, 1) * 1.3 - 0.24;
    this.flap.to(0, dt);
    this.ears.forEach((ear, i) => {
      const twitch = this.flap.x * 0.9 + 0.12 * sin(b * TAU + i * 1.3) * m.jaw;
      ear.rotation.set(twitch * 0.5, SIDE[i] * twitch * 0.7, SIDE[i] * -twitch * 0.45);
    });
    if (dt > 0) this.carry(dt, dip);
    head.updateMatrix();
    this.rim.forEach((p, c) => this.hung[c].copy(p).applyMatrix4(head.matrix));
  }

  /** Puts the dancers under the head: the first holds it up, the second bends down and holds the first by the waist. */
  private carry(dt: number, dip: number) {
    const [front, rear] = this.bodies;
    const crouch = clamp(this.crouch.x, 0, 1.05);
    const lead = prance(front, dt, crouch, dip * 0.4);
    const { turn } = lead;
    lead.hips.x += this.x.x * 0.35;
    lead.hips.z -= crouch * 0.1;
    turn.hips.x += 0.1 + crouch * 0.35;
    turn.spine.x += 0.04 + crouch * 0.3;
    turn.chest.x += crouch * 0.16;
    turn.chest.z += this.roll.x * 0.35;
    turn.chest.y += this.yaw.x * 0.3;
    turn.head.set(-(turn.hips.x + turn.spine.x + turn.chest.x) * 0.7 + this.pitch.x * 0.5, this.yaw.x * 0.5, 0);
    this.head.updateMatrix();
    SIDE.forEach((s, i) => {
      const { x, y, z } = this.v.set(s * 0.2, -0.13, -0.06).applyMatrix4(this.head.matrix);
      lead.hands[i].set(x, y, z - FRONT, s, -0.75, -0.15).hold(s * 0.35, 0, -1, 0.7);
    });
    this.rigs[0].apply(lead);

    const tail = prance(rear, dt, crouch * 0.5 + 0.12, -dip * 0.4);
    tail.hips.x += this.x.x * -0.2;
    tail.turn.hips.set(0.8, -this.x.x * 0.6, tail.turn.hips.z);
    tail.turn.spine.set(0.3, 0, 0);
    tail.turn.chest.set(0.2, 0, 0);
    tail.turn.head.set(-0.55, sin(front.phase * TAU) * 0.1, 0);
    SIDE.forEach((s, i) => tail.hands[i].set(lead.hips.x + s * 0.17, lead.hips.y + 0.08, lead.hips.z + FRONT - REAR - 0.05, s, -0.5, 0.1).hold(0, -1, 0.3, 0.6));
    this.rigs[1].apply(tail);

    this.group.updateWorldMatrix(true, false);
    this.back.copy(this.group.matrixWorld).invert();
    this.rigs.forEach((rig, i) => {
      rig.group.updateMatrixWorld(true);
      PADS.forEach(([bone, x, y, z], k) => this.balls[i * PADS.length + k].at.set(x, y, z).applyMatrix4(rig.bones[bone].matrixWorld).applyMatrix4(this.back));
    });
    this.belt.set(0, 0.1, -0.19).applyMatrix4(this.rigs[1].bones.Hips.matrixWorld).applyMatrix4(this.back);
  }
}

/** Someone who walks with the lions and has something to do with both hands. */
interface Marcher {
  body: Upright;
  rig: Rig;
  /** Changes the walking pose for this moment of the music. */
  play(b: number, dt: number): void;
}

/** The lion dance of Festival Eve: two lions, two flags, a drum on its cart and cymbals. */
export class LionDance implements Show {
  readonly group = new THREE.Group();
  private lions: Lion[];
  private band: Marcher[];
  private wheels: THREE.Mesh[];
  private t = 0;
  private ready = false;
  private eye = new THREE.Vector3();

  constructor({ events }: Assets, coarse: boolean) {
    const { kit, stuff, troupe } = events;
    const [man, woman] = troupe;
    const silks: [Dyes, THREE.Color, [Person, Person]][] = [
      [{ main: RED, trim: GOLD, pale: CREAM }, RED, [man, woman]],
      [{ main: GOLD, trim: colour(0xc4281e), pale: CREAM }, GOLD, [woman, man]],
    ];
    this.lions = silks.map(([dyes, trousers, people], k) => {
      const lion = new Lion(events, people, dyes, trousers, coarse);
      lion.group.position.z = -k * SECOND;
      return lion;
    });
    const march = (who: Person, x: number, z: number, dye: THREE.Color, play: (body: Upright, rig: Rig) => Marcher['play']): Marcher => {
      const rig = cast(who, coarse);
      const body = new Upright(rig);
      rig.group.position.set(x, 0, z);
      rig.skin.userData.dye = dye;
      this.group.add(rig.group);
      return { rig, body, play: play(body, rig) };
    };
    const paint = { main: RED, trim: GOLD, pale: CREAM };
    this.band = [
      march(man, 0, DRUMMER, GOLD, (body, rig) => {
        [0, 1].forEach((i) => grasp(rig, man, i, prop(kit, 'Stick', stuff)));
        return drumming(body);
      }),
      ...SIDE.map((s) => {
        const who = s > 0 ? woman : man;
        return march(who, s * 1.5, -9.4, s > 0 ? RED : GOLD, (body, rig) => {
          [0, 1].forEach((i) => grasp(rig, who, i, prop(kit, 'Cymbal', stuff), true));
          return clashing(body, rig);
        });
      }),
      ...SIDE.map((s) => march(s > 0 ? man : woman, s * 2.4, -2, s > 0 ? GOLD : RED, (body, rig) => {
        const flag = prop(kit, 'Flag', stuff);
        rig.group.add(flag);
        return waving(body, flag, s);
      })),
    ];
    const cart = [prop(kit, 'Cart', stuff), prop(kit, 'Drum', stuff, paint)];
    for (const part of cart) part.position.set(0, 0, CART);
    this.wheels = SIDE.map((s) => {
      const wheel = prop(kit, 'Wheel', stuff);
      wheel.position.set(s * 0.61, WHEEL, CART);
      return wheel;
    });
    this.group.add(...this.lions.map((l) => l.group), ...cart, ...this.wheels);
  }

  begin() {
    this.t = 0;
    if (this.ready) return;
    this.ready = true;
    for (const { body } of this.band) body.settle(LION_SPEED);
    for (const lion of this.lions) lion.prepare();
  }

  update(dt: number, here: number, bike: Bike, traffic: Traffic) {
    fade(this.group, here);
    for (const v of traffic.list) if (v.p.distanceTo(this.group.position) < PARTED) v.nudge = 2.6;
    this.t += dt;
    const b = this.t * BEAT;
    this.group.updateWorldMatrix(true, false);
    for (const [k, lion] of this.lions.entries()) {
      const eye = lion.group.worldToLocal(this.eye.copy(bike.pos));
      lion.update(dt, this.t + k * 0.37, eye.length() < CURIOUS && eye.z > -1 ? eye : null);
    }
    for (const { body, rig, play } of this.band) {
      const at = rig.group.worldToLocal(this.eye.copy(bike.pos));
      body.gaze = at.length() < CURIOUS ? clamp(Math.atan2(at.x, at.z), -1.1, 1.1) : 0;
      body.solve(dt);
      play(b, dt);
      rig.apply(body.pose);
    }
    for (const wheel of this.wheels) wheel.rotation.x = (this.t * LION_SPEED) / WHEEL;
  }
}

/** Both sticks on the drum, the right one on the beat and the left one between. */
function drumming({ pose }: Upright): Marcher['play'] {
  const dir = new THREE.Vector3();
  return (b) => {
    const { spine, chest, head } = pose.turn;
    spine.x += 0.2;
    chest.x += 0.14 + 0.05 * cos(b * TAU * 2);
    head.x += 0.05 - 0.06 * cos(b * TAU);
    SIDE.forEach((s, i) => {
      const f = (b + (i ? 0 : 0.5)) % 1;
      const up = f < 0.12 ? f / 0.12 : f < 0.5 ? 1 : max(0, 1 - ((f - 0.5) / 0.5) ** 3);
      const high = up * up * (3 - 2 * up);
      dir.set(-s * 0.16, lerp(-0.3, 0.72, high), 1).normalize();
      const tip = lerp(DRUM, DRUM + 0.42, high);
      const reach = CART - DRUMMER - 0.2 - high * 0.1;
      pose.hands[i].set(s * (0.13 + high * 0.05) - dir.x * STICK, tip - dir.y * STICK, reach - dir.z * STICK, s, -0.55, -0.35).hold(-dir.x, -dir.y, -dir.z);
    });
  };
}

/** Brass plates that meet on every beat and fly apart again. */
function clashing({ pose }: Upright, rig: Rig): Marcher['play'] {
  const at = new THREE.Vector3();
  return (b) => {
    const f = b % 1;
    const apart = f < 0.08 ? 1 - cos((f / 0.08) * Math.PI * 0.5) : f < 0.4 ? 1 : max(0, 1 - ((f - 0.4) / 0.6) ** 2.6);
    pose.turn.chest.x -= 0.05 * apart;
    pose.turn.head.x -= 0.08 * apart;
    SIDE.forEach((s, i) => {
      rig.onChest(s * (0.085 + 0.17 * apart), rig.joints.UpperArmL.y - 0.12 + s * 0.05 * apart + 0.1 * apart, 0.36, at);
      pose.hands[i].set(at.x, at.y, at.z, s, -0.45, -0.3).hold(-s * 0.12 * apart, -1, -0.15).lay.set(0, 0.2, 4);
    });
  };
}

/** A tall flag that is swept from side to side with both hands. */
function waving({ pose }: Upright, flag: THREE.Mesh, side: number): Marcher['play'] {
  const pole = new THREE.Vector3();
  return (b) => {
    const sweep = sin(b * Math.PI * 0.5 + (side > 0 ? 0 : 1.2));
    flag.rotation.set(-0.12 + 0.05 * sin(b * TAU), 0.25 * sweep, -0.34 * sweep - side * 0.05);
    flag.position.set(-sweep * 0.06, 1.16 + 0.04 * abs(sweep), 0.3);
    pole.set(0, 1, 0).applyQuaternion(flag.quaternion);
    pose.turn.chest.z += -0.1 * sweep;
    pose.turn.chest.y += 0.12 * sweep;
    SIDE.forEach((s, i) => {
      const low = i ? 0.02 : -0.36;
      pose.hands[i].set(flag.position.x + pole.x * low, flag.position.y + pole.y * low, flag.position.z + pole.z * low, s, -0.6, -0.2).hold(-pole.x, -pole.y, -pole.z);
    });
  };
}
