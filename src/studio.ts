import * as THREE from 'three/webgpu';
import { turn } from './anim';
import type { Assets } from './assets';
import type { Bike } from './bike';
import { isOut, sideOf } from './block';
import type { Thing } from './site';
import { CELL, HALF_BLOCK, KERB, LOT, PLAN, blockCenter, planOf } from './city';
import type { Crowd, Yard } from './crowd';
import { Spring, Upright } from './motion';
import { PERSONAS, type Mood, type PersonaId } from './personas';
import { present, Rig } from './rig';
import type { Traffic } from './traffic';

/** Who has their picture taken: the regular customers, or the driver with the bike. */
export type Sitting = 'people' | 'bike';

/** Where the camera stands and how it looks: how far round and away from the subject, how far off the middle of the picture the subject is, and how high the lens and the middle of the picture are. */
interface Frame {
  turn: number;
  far: number;
  fov: number;
  aside: number;
  eye: number;
  look: number;
}

/** How a subject stands: how far out from the middle of the block, how much room it takes, and how it is framed in a wide and in an upright picture. */
interface Pose {
  n: number;
  room: number;
  wide: Frame;
  tall: Frame;
}

const POSES: Record<Sitting, Pose> = {
  people: {
    n: LOT + 2.4,
    room: 0.45,
    wide: { turn: 0.85, far: 2.5, fov: 38, aside: 0.42, eye: 1.46, look: 1.16 },
    tall: { turn: 0.85, far: 3.2, fov: 44, aside: 0, eye: 1.3, look: 0.87 },
  },
  bike: {
    n: LOT + 1.9,
    room: 1.05,
    wide: { turn: 0.75, far: 3.5, fov: 40, aside: 0.42, eye: 1.08, look: 0.78 },
    tall: { turn: 0.75, far: 5.4, fov: 46, aside: 0, eye: 1.08, look: -0.12 },
  },
};
const WIDE = 16 / 9;
const STEP = 0.25;
/** How far apart people stand, and between which places along the kerb. */
const APART = 3.5;
const ENDS = [12.5, -14.5];
/** How many blocks to and fro are searched for the best place. */
const BLOCKS = 8;
/** How much pavement stays free of passers-by before the first subject and behind the last one, short of the corner. */
const FREE = [3, 1.9];
/** From how far out things can stand in the way of the camera, and how far away from the line of sight they no longer disturb. */
const VERGE = LOT + 1.7;
const CLEAR = 1.5;
/** How the bike stands, and where it waits out of the picture while people have theirs taken. */
const BIKE_YAW = 1.2;
const LAMP = { x: HALF_BLOCK + 0.8, z: 5 };
/** How far from the middle of the street riders stay who pass the camera, and how early and fast they move over. */
const BERTH = 2.9;
const EARLY = 16;
const SHIFT = 1.2;

/** Where the camera is as seen from the subject: metres out and metres along the kerb. */
function lens({ turn, far, fov, aside }: Frame, aspect: number) {
  const across = aside * far * Math.tan(THREE.MathUtils.degToRad(fov / 2)) * aspect;
  return [Math.sin(turn) * far - Math.cos(turn) * across, Math.cos(turn) * far + Math.sin(turn) * across] as const;
}

/** How much the things on a pavement disturb the picture of a subject that stands somewhere along the kerb. */
function clutter(things: Thing[], { n, room, wide, tall }: Pose, t: number) {
  let sum = 0;
  for (const [out, along] of [lens(wide, WIDE), lens(tall, 1)]) {
    const far = Math.hypot(out, along);
    for (const o of things) {
      const on = THREE.MathUtils.clamp(((o.n - n) * out + (o.t - t) * along) / far, -0.4, far);
      const gap = Math.hypot(o.n - n - (out / far) * on, o.t - t - (along / far) * on) - o.r - room;
      if (gap < 0) return Infinity;
      if (o.n > VERGE) sum += Math.max(0, 1 - gap / CLEAR);
    }
  }
  return sum;
}

/** The places along a pavement where a number of subjects stand with the least in their way. */
export function line(things: Thing[], pose: Pose, count: number) {
  const [from, to] = ENDS;
  const places = Array.from({ length: (from - to) / STEP + 1 }, (_, i) => from - i * STEP);
  const costs = places.map((t) => clutter(things, pose, t));
  let rows = places.map((t, i) => ({ cost: costs[i], at: [t] }));
  for (let k = 1; k < count; k++) {
    let best = { cost: Infinity, at: [] as number[] };
    const before = rows;
    rows = places.map((t, i) => {
      const row = before[i - APART / STEP];
      if (row && row.cost < best.cost) best = row;
      return { cost: best.cost + costs[i], at: [...best.at, t] };
    });
  }
  return rows.reduce((a, b) => (b.cost < a.cost ? b : a));
}

interface Sitter {
  rig: Rig;
  body: Upright;
  /** How high the top of the hat is. */
  top: number;
  at: THREE.Vector3;
}

/** How each of them passes the time and how eagerly they wave, both from 0 to 1. */
const MANNERS: Record<PersonaId, [wait: number, wave: number]> = {
  aunty: [0, 0.6],
  student: [0, 0.2],
  business: [0.2, 0],
  grandma: [0, 0.1],
  tourist: [0, 0.8],
  chef: [0.17, 0.3],
};
/** How they stand while somebody else is looked at, and how far the one in the picture turns to the camera. */
const ASIDE = [1.3, 1.9, 1.1, 1.7, 1.2, 1.8];
const FACING = 0.6;
/** When somebody waves: how soon at first, how long, and how long they rest their arm after that. */
const WAVE = { first: 0.45, long: 1.8, rest: [7, 13] };
/** How tall the one is for whom the frames are set. */
const TALL = 1.86;
const CHEER = 1.3;
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** A quiet stretch of pavement where the regular customers or the bike stand for their picture, with nothing between them and the camera. */
export class Studio {
  on: Sitting | null = null;
  /** What the lens is focused on. */
  readonly focus = new THREE.Vector3();
  who: PersonaId = PERSONAS[0].id;
  private sitters: Map<PersonaId, Sitter>;
  private scene: THREE.Scene;
  private crowd: Crowd;
  private yard: Yard = { x: 0, z: 0, wide: 0, long: 0 };
  private slide = new Spring(0.5, 1);
  private rise = new Spring(0.5, 1);
  private time = 0;
  private wave = 0;
  private cheerLeft = 0;
  private still = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(scene: THREE.Scene, assets: Assets, crowd: Crowd) {
    this.scene = scene;
    this.crowd = crowd;
    this.sitters = new Map(PERSONAS.map(({ id }) => {
      const rig = new Rig(assets.personas[id]);
      const { geometry } = rig.skin;
      geometry.computeBoundingBox();
      return [id, { rig, body: new Upright(rig), top: geometry.boundingBox!.max.y, at: new THREE.Vector3() }];
    }));
  }

  /** Finds the emptiest stretch of pavement in front of a closed row of houses and lets everybody take their place there. */
  open(on: Sitting, bike: Bike, mood: (id: PersonaId) => Mood) {
    this.on = on;
    const pose = POSES[on];
    const blocks = Array.from({ length: BLOCKS * BLOCKS }, (_, i) => [Math.floor(i / BLOCKS), i % BLOCKS] as const);
    const best = blocks
      .filter(([bi, bj]) => [PLAN.houses, PLAN.alleyZ].some((plan) => plan === planOf(bi, bj)))
      .map(([bi, bj]) => ({ middle: blockCenter(bi, bj), ...line(sideOf(bi, bj, 1, 0).things.filter(isOut), pose, on === 'people' ? PERSONAS.length : 1) }))
      .reduce((a, b) => (b.cost < a.cost ? b : a));
    const { middle: { x, z }, at } = best;
    const [first, last] = [at[0], at[at.length - 1]];
    this.yard = { x: x + LOT + (HALF_BLOCK - LOT) / 2, z: z + (first + FREE[0] + last - FREE[1]) / 2, wide: (HALF_BLOCK - LOT) / 2 + 0.2, long: (first + FREE[0] - last + FREE[1]) / 2 };
    this.crowd.clearOut(this.yard);
    if (on === 'people') bike.reset(new THREE.Vector3(x + LAMP.x, 0, z + first + LAMP.z), Math.PI);
    else bike.reset(new THREE.Vector3(x + pose.n, 0, z + first), BIKE_YAW);
    PERSONAS.forEach(({ id }, i) => {
      const { rig, body, at: place } = this.sitters.get(id)!;
      present(rig.group, this.scene, on === 'people');
      place.set(x + pose.n, KERB, z + (at[i] ?? first));
      rig.group.position.copy(place);
      rig.group.rotation.y = id === this.who ? FACING : ASIDE[i];
      rig.setMood(mood(id));
      body.settle();
    });
    this.focus.set(x + pose.n, 0, z + first);
    this.meet(this.who);
    this.cut();
  }

  close() {
    this.on = null;
    this.crowd.clearOut(null);
    for (const { rig } of this.sitters.values()) present(rig.group, this.scene, false);
  }

  /** Turns to one of the regulars. */
  meet(id: PersonaId) {
    this.who = id;
    this.wave = -WAVE.first;
  }

  /** Lets the driver celebrate for a moment. */
  cheer() {
    this.cheerLeft = CHEER;
  }

  private cut() {
    const { at, top } = this.sitters.get(this.who)!;
    this.slide.set(this.on === 'people' ? at.z : this.focus.z);
    this.rise.set(this.on === 'people' ? top - TALL : 0);
  }

  /** Keeps everybody in the picture alive, and the traffic away from the camera. */
  update(dt: number, camera: THREE.Camera, bike: Bike, traffic: Traffic) {
    this.time += dt;
    this.cheerLeft = Math.max(0, this.cheerLeft - dt);
    bike.watch = this.on === 'bike' ? camera.position : null;
    bike.idle(dt, this.cheerLeft > 0 ? 'win' : 'wait');
    this.keepOff(dt, traffic);
    if (this.on !== 'people') return;
    this.wave += dt;
    if (this.wave > WAVE.long) this.wave = -THREE.MathUtils.randFloat(WAVE.rest[0], WAVE.rest[1]);
    PERSONAS.forEach(({ id }, i) => {
      const { rig: { group }, body, at } = this.sitters.get(id)!;
      const mine = id === this.who;
      const [wait, eager] = MANNERS[id];
      const left = turn(group, mine ? FACING : ASIDE[i], dt * 3);
      const waving = mine && this.wave > 0;
      body.turning = Math.abs(left) > 0.06 ? left * 3 : 0;
      body.gaze = mine ? THREE.MathUtils.clamp(angle(Math.atan2(camera.position.x - at.x, camera.position.z - at.z) - group.rotation.y), -1.1, 1.1) : 0;
      body.wave = waving ? 1 : 0;
      body.fidget = waving ? eager : wait;
      body.update(dt);
    });
  }

  /** Lets riders move over to the middle of the street before they reach the camera. */
  private keepOff(dt: number, traffic: Traffic) {
    const { x, z, wide, long } = this.yard;
    const street = x - LOT - wide + CELL / 2;
    for (const { p } of traffic.list) {
      const out = p.x - street;
      if (out < -BERTH && out > -HALF_BLOCK && Math.abs(p.z - z) < long + EARLY) p.x += Math.min(-BERTH - out, SHIFT * dt);
    }
  }

  /** Frames whoever the picture is of. Between two people the camera glides along the kerb. */
  shoot(camera: THREE.PerspectiveCamera, dt: number) {
    const pose = POSES[this.on!];
    const { turn: round, far, fov, aside, eye, look } = camera.aspect > 1 ? pose.wide : pose.tall;
    if (this.still.matches) this.cut();
    else if (this.on === 'people') {
      const { at, top } = this.sitters.get(this.who)!;
      this.slide.to(at.z, dt);
      this.rise.to(top - TALL, dt);
    }
    const drift = this.still.matches ? 0 : Math.sin(this.time * 0.23) * (this.on === 'bike' ? 0.14 : 0.03);
    const { x } = this.focus;
    const z = this.slide.x;
    const up = this.rise.x + KERB;
    camera.position.set(x + Math.sin(round + drift) * far, eye + up, z + Math.cos(round + drift) * far);
    camera.lookAt(x, look + up, z);
    camera.fov = fov;
    camera.translateX(-aside * far * Math.tan(THREE.MathUtils.degToRad(fov / 2)) * camera.aspect);
    camera.updateProjectionMatrix();
    this.focus.set(x, eye + up, z);
  }
}
