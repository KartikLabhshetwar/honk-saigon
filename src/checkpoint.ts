import * as THREE from 'three/webgpu';
import type { Assets } from './assets';
import type { Bike } from './bike';
import { KERB } from './city';
import { mood } from './look';
import { Spring, Upright } from './motion';
import { SIDE, type Person, type Rig } from './rig';
import { cast, fade, grasp, prop, type Show } from './show';
import type { Traffic } from './traffic';

/** How fast a bike may pass, in metres a second. */
export const CHECK_SPEED = 8;
/** How far the zone reaches along the street from its middle. */
export const CHECK_LEN = 3.5;
const GRAVITY = 9.8;
const GUTTER = 5.75;
const TOUCH = 0.42;
const SEEN = 38;
const NEAR = 15;
const ROOM = 1.3;
const LANE = 3.9;
const QUEUE = 22;
const CRAWL = 4;
const BEAT = 1.05;
const LAMP_Y = 1.1;
const RED = new THREE.Color(1, 0.045, 0.025);
const BLUE = new THREE.Color(0.04, 0.13, 1);
const { clamp } = THREE.MathUtils;
const { sin, cos, min, max, abs, hypot, atan2, sign, exp } = Math;
const around = (n: number) => (Math.random() - 0.5) * 2 * n;
const angle = (a: number) => atan2(sin(a), cos(a));

/** A thing on the road: where it stands, half its width, how far its feet reach to the front and to the back, and whether it is a board that can only fall on its face or its back. */
interface Stand {
  x: number;
  z: number;
  wide: number;
  feet: [number, number];
  tall: number;
  board: boolean;
}

/** Seen by a rider who comes from -z on the right side of the road: first the sign, then cones that narrow the lane, then the barrier with the lamps. */
const SIGN: Stand = { x: -5.3, z: -8.2, wide: 0.42, feet: [0.06, 0.46], tall: 1.5, board: true };
const CONES = [[-5.5, -6.6], [-5.3, -5.6], [-5.1, -4.6], [-4.92, -3.6]].map(([x, z]): Stand => ({ x, z, wide: 0.15, feet: [0.185, 0.185], tall: 0.71, board: false }));
const FENCE: Stand = { x: -5, z: -2.5, wide: 0.75, feet: [0.27, 0.27], tall: 1.02, board: true };
const POST = new THREE.Vector3(-5.05, 0, -1.15);
/** Everything here faces the riders. */
const TURNED = new THREE.Quaternion(0, 1, 0, 0);

/** A light thing on the road that a wheel knocks over. */
class Loose {
  readonly group = new THREE.Group();
  private inner = new THREE.Group();
  private stand: Stand;
  private v = new THREE.Vector3();
  private way = new THREE.Vector3();
  private axis = new THREE.Vector3();
  private foot = 0;
  private lean = 0;
  private tip = 0;
  private spin = 0;
  private free = 0;

  constructor(stand: Stand, ...things: THREE.Object3D[]) {
    this.stand = stand;
    this.inner.add(...things);
    this.group.add(this.inner);
  }

  /** Puts it back on its feet. */
  reset() {
    this.group.position.set(this.stand.x, 0, this.stand.z);
    this.group.rotation.y = 0;
    this.v.set(0, 0, 0);
    this.lean = this.tip = this.spin = this.free = 0;
    this.pose();
  }

  /** `at` is where the front wheel is and `v` how it moves. Returns how hard the wheel ran into it. */
  update(dt: number, at: THREE.Vector3, v: THREE.Vector3) {
    const { wide, board } = this.stand;
    const { x, z } = this.group.position;
    const ox = x - at.x;
    const oz = z - at.z;
    const gap = board && !this.lean ? hypot(max(0, abs(ox) - wide), oz) : hypot(ox, oz) - 0.2;
    this.free -= dt;
    const hit = gap < TOUCH && this.free <= 0 && hypot(v.x, v.z) > 0.6 && (board && !this.lean ? oz * v.z : ox * v.x + oz * v.z) > 0;
    if (hit) this.knock(v, ox, oz);
    if (this.lean) this.fall(dt);
    return hit ? min(1, hypot(v.x, v.z) / 14) * (board ? 0.4 : 0.2) : 0;
  }

  private knock(v: THREE.Vector3, ox: number, oz: number) {
    const { board, feet } = this.stand;
    const pace = hypot(v.x, v.z);
    const aside = clamp((ox * v.z - oz * v.x) / pace, -1, 1);
    this.free = 0.3;
    this.v.set(v.x + (v.z / pace) * aside * pace * 0.7, board ? 0 : pace * 0.14, v.z - (v.x / pace) * aside * pace * 0.7).multiplyScalar(board ? 0.42 : 0.7);
    this.spin += aside * pace * (board ? 0.12 : 0.5) + around(0.5);
    this.tip += 1.4 + pace * (board ? 0.16 : 0.4);
    if (this.lean) return;
    this.lean = 0.03;
    this.way.copy(v).setY(0).normalize();
    if (board) this.way.set(0, 0, sign(v.z));
    this.foot = feet[board && v.z < 0 ? 0 : 1];
    this.axis.set(this.way.z, 0, -this.way.x);
  }

  private fall(dt: number) {
    const { v } = this;
    const { position, rotation } = this.group;
    const { tall } = this.stand;
    const flat = Math.PI / 2 + Math.atan(this.foot / tall);
    if (this.lean < flat) this.tip += ((GRAVITY * 1.5) / tall) * sin(this.lean) * dt;
    this.lean += this.tip * dt;
    if (this.lean > flat) {
      this.lean = flat;
      this.tip = this.tip > 1.2 ? this.tip * -0.22 : 0;
    }
    v.y -= GRAVITY * dt;
    position.addScaledVector(v, dt);
    if (position.y < 0) {
      position.y = 0;
      v.y = v.y < -1 ? v.y * -0.3 : 0;
    }
    if (abs(position.x) > GUTTER) {
      position.x = sign(position.x) * GUTTER;
      v.x *= -0.3;
    }
    const kept = max(0, 1 - ((position.y > 0.01 ? 0.4 : 6.5) * dt) / max(0.001, hypot(v.x, v.z)));
    v.x *= kept;
    v.z *= kept;
    this.spin *= exp(-2.4 * dt);
    rotation.y += this.spin * dt;
    this.pose();
  }

  /** Turns it about the edge of its foot, as far as it leans. */
  private pose() {
    this.inner.position.copy(this.way).multiplyScalar(this.foot * (1 - cos(this.lean))).setY(this.foot * sin(this.lean));
    this.inner.quaternion.setFromAxisAngle(this.axis, this.lean).multiply(TURNED);
  }
}

/** What an officer does with the striped stick. The hand is measured from the right shoulder, in arm lengths. */
type Signal = 'rest' | 'slow' | 'stop' | 'pass';
type Triple = [number, number, number];
const SIGNALS: Record<Signal, (t: number) => { hand: Triple; stick: Triple; bend: Triple }> = {
  rest: () => ({ hand: [0.12, -0.8, 0.46], stick: [0.95, 0.2, 0.1], bend: [-0.7, -0.6, -0.5] }),
  slow: (t) => {
    const down = 0.5 - 0.5 * cos(t * 4.4);
    return { hand: [-0.86, 0.12 - 0.55 * down, 0.48], stick: [-0.42, 0.2 - 0.34 * down, 0.9], bend: [-0.3, -1, -0.4] };
  },
  stop: (t) => ({ hand: [-0.26, 0.74, 0.66 + 0.03 * sin(t * 5)], stick: [-0.08, 1, 0.06 + 0.05 * sin(t * 5)], bend: [-0.8, -0.5, 0.1] }),
  pass: (t) => {
    const a = t * 5.2;
    return { hand: [-0.62 - 0.1 * sin(a), 0.0 + 0.16 * sin(a), 0.62 - 0.34 * cos(a)], stick: [-0.4, 0.75, 0.5 - 0.9 * cos(a - 0.5)], bend: [-0.6, -1, -0.3] };
  },
};

/** A vector that is pulled to its goal by springs. */
class Pull {
  readonly at = new THREE.Vector3();
  private springs: Spring[];

  constructor(hz: number, damp: number) {
    this.springs = [0, 1, 2].map(() => new Spring(hz, damp));
  }

  to(goal: Triple, dt: number) {
    return this.at.set(...(this.springs.map((s, k) => s.to(goal[k], dt)) as Triple));
  }

  set(goal: Triple) {
    this.springs.forEach((s, k) => s.set(goal[k]));
  }
}

/** A traffic officer who watches the bikes that come, signals to them and steps out of their way. */
class Officer {
  readonly rig: Rig;
  private body: Upright;
  private hand = new Pull(1.9, 0.8);
  private stick = new Pull(1.7, 0.75);
  private bend = new Pull(1.6, 0.9);
  private clasp = new Spring(1.5, 0.9);
  private height = new Spring(3, 0.8);
  private facing = new Spring(0.8, 0.95);
  private signal: Signal = 'rest';
  private since = 0;
  private v = new THREE.Vector3();

  constructor(who: Person, { kit, stuff }: Assets['events'], coarse: boolean) {
    this.rig = cast(who, coarse);
    this.body = new Upright(this.rig);
    grasp(this.rig, who, 1, prop(kit, 'Baton', stuff));
  }

  reset() {
    this.rig.group.position.copy(POST);
    this.height.set(0);
    this.facing.set(0);
    this.clasp.set(1);
    this.signal = 'rest';
    this.body.settle();
    const { hand, stick, bend } = SIGNALS.rest(0);
    this.hand.set(hand);
    this.stick.set(stick);
    this.bend.set(bend);
  }

  private read(ahead: number, pace: number, others: boolean): Signal {
    if (ahead > 1 && ahead < SEEN && pace > 1) return pace > CHECK_SPEED ? (ahead < NEAR ? 'stop' : 'slow') : ahead < NEAR ? 'pass' : 'rest';
    return others ? 'pass' : 'rest';
  }

  /** `at` and `v` tell where the bike is and how it moves; `others` that somebody else is coming. */
  update(dt: number, at: THREE.Vector3, v: THREE.Vector3, others: boolean) {
    const { rig, body } = this;
    const { position, rotation } = rig.group;
    const moved = this.dodge(dt, at, v);
    const ox = at.x - position.x;
    const oz = at.z - position.z;
    const far = hypot(ox, oz);
    const to = far < SEEN ? angle(atan2(ox, oz) - Math.PI) : 0;
    const turn = this.facing.to(far < 16 ? clamp(to * 0.55, -0.9, 0.9) : 0, dt);
    rotation.y = Math.PI + turn;
    const next = this.read(-oz, abs(ox) < 9 ? v.z : 0, others);
    this.since += dt;
    if (next !== this.signal && this.since > 0.45) {
      this.signal = next;
      this.since = 0;
    }
    body.gaze = clamp(to - turn, -1.15, 1.15);
    body.turning = max(abs(this.facing.v) * 2.4, moved * 0.9);
    body.solve(dt);
    this.gesture(dt);
    rig.apply(body.pose);
  }

  /** Steps aside when the bike is about to come too close, and back to the post once it is gone. Returns how fast. */
  private dodge(dt: number, at: THREE.Vector3, v: THREE.Vector3) {
    const { position } = this.rig.group;
    const { x, z } = position;
    const pace = v.lengthSq();
    const soon = pace > 0.5 ? clamp(((x - at.x) * v.x + (z - at.z) * v.z) / pace, 0, 1.3) : 0;
    const mx = x - at.x - v.x * soon;
    const mz = z - at.z - v.z * soon;
    const miss = hypot(mx, mz);
    let [wx, wz, fastest] = [POST.x - x, POST.z - z, 1.1];
    if (miss < ROOM) {
      const k = miss > 0.05 ? (ROOM - miss) / miss : 0;
      [wx, wz, fastest] = k ? [mx * k, mz * k, 4.6] : [-ROOM, 0, 4.6];
      if (soon < 0.7 && pace > 9) this.body.startle();
    }
    const left = hypot(wx, wz);
    const step = min(left, fastest * dt);
    if (left > 0.01) {
      position.x += (wx / left) * step;
      position.z += (wz / left) * step;
    }
    position.y = this.height.to(abs(position.x) > 6.2 ? KERB : 0, dt);
    return dt > 0 ? step / dt : 0;
  }

  private gesture(dt: number) {
    const { rig, body } = this;
    const { turn, hands } = body.pose;
    const { hand, stick, bend } = SIGNALS[this.signal](this.since);
    const at = this.hand.to(hand, dt);
    const along = this.stick.to(stick, dt);
    const out = this.bend.to(bend, dt);
    const calm = clamp(this.clasp.to(this.signal === 'rest' ? 1 : 0, dt), 0, 1);
    turn.chest.y -= 0.14 * (1 - calm);
    turn.chest.z -= 0.06 * (1 - calm);
    rig.trunk(body.pose);
    const { x, y, z } = rig.joints.UpperArmL;
    const long = rig.armLength;
    const right = hands[1];
    rig.onChest(-x + at.x * long, y + at.y * long, z + at.z * long, right.at);
    right.bend.copy(out);
    right.hold(-along.x, -along.y, -along.z);
    if (calm < 0.01) return;
    const far = this.v.copy(along).normalize().multiplyScalar(0.27).add(right.at);
    const left = hands[0];
    left.at.lerp(far, calm);
    left.bend.lerp(this.v.set(0.7, -0.6, -0.5), calm);
    left.hold(along.x, along.y, along.z, calm);
  }
}

/** Everything on one side of the road, for the riders who come from there. */
class Post {
  readonly group = new THREE.Group();
  readonly lamp = new THREE.Object3D();
  private things: Loose[];
  private officer: Officer;
  private at = new THREE.Vector3();
  private wheel = new THREE.Vector3();
  private v = new THREE.Vector3();
  private way = new THREE.Matrix3();

  constructor(who: Person, events: Assets['events'], red: THREE.Color, blue: THREE.Color, coarse: boolean) {
    const { kit, stuff } = events;
    this.lamp.position.y = LAMP_Y;
    const fence = new Loose(FENCE, prop(kit, 'Fence', stuff), prop(kit, 'Red', stuff, { main: red }), prop(kit, 'Blue', stuff, { pale: blue }), this.lamp);
    this.things = [new Loose(SIGN, prop(kit, 'Warning', stuff)), ...CONES.map((stand) => new Loose(stand, prop(kit, 'Cone', stuff))), fence];
    this.officer = new Officer(who, events, coarse);
    const line = prop(kit, 'Line', stuff);
    line.position.set(0, 0.014, -CHECK_LEN);
    line.castShadow = false;
    this.group.add(...this.things.map((t) => t.group), this.officer.rig.group, line);
  }

  reset() {
    for (const thing of this.things) thing.reset();
    this.officer.reset();
  }

  update(dt: number, bike: Bike, traffic: Traffic) {
    const { group, at, wheel, v } = this;
    group.worldToLocal(at.copy(bike.pos));
    this.way.setFromMatrix4(group.matrixWorld).transpose();
    v.copy(bike.vel).applyMatrix3(this.way);
    bike.forward(wheel).applyMatrix3(this.way).multiplyScalar(v.z * wheel.z + v.x * wheel.x < 0 ? -0.6 : 0.6).add(at);
    for (const thing of this.things) bike.shake(thing.update(dt, wheel, v));
    let others = false;
    for (const car of traffic.list) {
      const { x, z } = group.worldToLocal(wheel.copy(car.p));
      if (x > 0 || x < -6.5 || abs(z) > QUEUE) continue;
      const past = wheel.set(sin(car.yaw), 0, cos(car.yaw)).applyMatrix3(this.way);
      if (past.z < 0.7) continue;
      others ||= z > -14 && z < -2.5;
      this.keepIn(dt, car, x, z);
    }
    this.officer.update(dt, at, v, others);
  }

  /** Leads somebody else's bike past the cones, slowly. */
  private keepIn(dt: number, car: Traffic['list'][number], x: number, z: number) {
    car.lane = min(car.lane, LANE);
    const over = -x - LANE;
    if (over > 0 && z < 4) car.p.addScaledVector(this.wheel.set(1, 0, 0).transformDirection(this.group.matrixWorld), min(over, 1.2 * dt));
    if (z > -13 && z < 3) car.speed = max(CRAWL, car.speed - 9 * dt);
  }
}

/** The police checkpoint of Neon Night: one post for each direction of the street. */
export class Checkpoint implements Show {
  readonly group = new THREE.Group();
  private posts: Post[];
  private red = new THREE.Color();
  private blue = new THREE.Color();
  private t = 0;

  constructor({ events }: Assets, coarse: boolean) {
    this.posts = SIDE.map((_, i) => new Post(events.police[i], events, this.red, this.blue, coarse));
    this.posts[1].group.rotation.y = Math.PI;
    this.group.add(...this.posts.map((p) => p.group));
  }

  begin() {
    this.t = 0;
    for (const post of this.posts) post.reset();
  }

  update(dt: number, here: number, bike: Bike, traffic: Traffic) {
    fade(this.group, here);
    this.t += dt;
    this.group.updateWorldMatrix(true, true);
    for (const post of this.posts) post.update(dt, bike, traffic);
    const beat = (this.t / BEAT) % 1;
    const on = (from: number) => (beat > from && beat < from + 0.13) || (beat > from + 0.2 && beat < from + 0.33);
    this.red.copy(RED).multiplyScalar(on(0) ? 1 : 0.07);
    this.blue.copy(BLUE).multiplyScalar(on(0.5) ? 1 : 0.07);
    mood.flash.value.setRGB(0, 0, 0);
    if (on(0)) mood.flash.value.copy(RED);
    if (on(0.5)) mood.flash.value.copy(BLUE);
    mood.flash.value.multiplyScalar(here);
    this.posts.forEach((post, i) => post.lamp.getWorldPosition(mood.beacons[i].value));
  }
}
