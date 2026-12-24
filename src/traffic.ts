import * as THREE from 'three/webgpu';
import { CELL, GRID, LIMIT, ROAD, nodePos } from './city';
import type { Bike } from './bike';
import { COATS, joined, type Assets, type Machine } from './assets';
import { Beams } from './beams';
import { Herd, recast } from './cast';
import { walk, type Place } from './nav';
import { passRamp } from './ramps';
import { CUB_SEAT, CYCLIST_SEAT, FARE_SEAT, SCOOTER_SEAT, Seated, Spring, type Drive, type Seat } from './motion';
import { bake, DYES, present, Rig, type Person } from './rig';
import { Sight } from './scenery';

const DIRS: [number, number][] = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const FRAMES = [0x14352b, 0x16284a, 0x5f1a16, 0x1b1d20].map((hex) => new THREE.Color(hex));
const MODEL_SEATS = [CUB_SEAT, SCOOTER_SEAT];
const NEAR = 34;
const RECAST = 0.25;
const PACE_MAX = 16;
const GEARING = 1.6;
const ALERT = 1.2;
/** From how high up a bike clears the others, and how close below it they count as flown over. */
const CLEAR = 0.85;
const UNDER = 1.7;
/** The style and paint of the one rider who can be sent somewhere. */
const GUEST = { style: 4, coat: new THREE.Color(0xc8480f) };
/** How far ahead that rider steers, looks for others to pass and turns towards the kerb, in metres. */
const AHEAD = 9;
const PASSING = 14;
const KERBWARD = 15;
/** How far to the side the wind tips a rider, in radians for every m/s² of it. */
const TIPS = 0.016;
const PARKED_LEAN = 0.075;
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** People with moving bodies who take over a vehicle's seats while it is close to the player. */
interface Crew {
  group: THREE.Group;
  riders: { rig: Rig; body: Seated }[];
  on: Vehicle | null;
}

/** One type of crew: a few animated ones and frozen riders for the far vehicles. */
interface Kind {
  crews: Crew[];
  far: Herd<Vehicle>;
}

/** Every vehicle of one model: its body with the parts that turn on it, and the simple shape for far away. */
interface Fleet {
  full: Herd<Vehicle>;
  turning: { at: THREE.Vector3; pedals: boolean; spun: THREE.Matrix4 }[];
  plain: Herd<Vehicle> | null;
}

/** Where somebody has to be, and how fast they ride there. */
export interface Errand {
  to: Place;
  pace: number;
}

export interface Vehicle {
  p: THREE.Vector3;
  yaw: number;
  speed: number;
  base: number;
  dir: number;
  ti: number;
  tj: number;
  lane: number;
  nudge: number;
  cyclo: boolean;
  slot: number;
  stuck: number;
  ghost: number;
  nearCd: number;
  kind: Kind;
  fleet: Fleet;
  coat: THREE.Color;
  dyes: THREE.Color[];
  crew: Crew | null;
  drive: Drive;
  roll: Spring;
  pitch: Spring;
  planted: Spring;
  spin: number;
  crank: number;
  alert: number;
  /** The player is flying over it just now. */
  under: boolean;
  errand: Errand | null;
  /** Seconds that the rider still holds a fist up. */
  cheer: number;
  /** Where it stands in this frame, and whether the camera sees it. */
  place: THREE.Matrix4;
  seen: boolean;
}

export class Traffic {
  list: Vehicle[] = [];
  /** A rider in orange who is only there when invited, and who can be sent on errands. */
  readonly guest: Vehicle;
  /** Pushes everybody to one side, in m/s². */
  readonly wind = new THREE.Vector3();
  private all: Vehicle[] = [];
  private fwd = new THREE.Vector3();
  private fleets: Fleet[];
  private kinds: Kind[];
  private beams: Beams;
  private scene: THREE.Scene;
  private wait = 0;
  private sight = new Sight();
  private dummy = new THREE.Object3D();
  private spin = new THREE.Matrix4();
  private wp = new THREE.Vector3();
  private tmp = new THREE.Vector3();

  constructor(scene: THREE.Scene, scooters: number, cyclos: number, assets: Assets, coarse = false) {
    this.scene = scene;
    this.beams = new Beams(scene, scooters + 1);
    this.dummy.rotation.order = 'YXZ';
    const fleet = (machine: Machine, plain: THREE.BufferGeometry | undefined, n: number): Fleet => {
      const herd = (shapes: THREE.BufferGeometry[]) => new Herd<Vehicle>(scene, shapes.map((shape) => [shape, assets.fleet]), n);
      const turns = Object.entries(machine).filter(([name]) => /Wheel|Pedals/.test(name));
      const still = Object.entries(machine).filter(([name]) => !/Wheel|Pedals/.test(name));
      return {
        full: herd([joined(still.map(([, piece]) => piece)), ...turns.map(([, { geometry }]) => geometry)]),
        turning: turns.map(([name, { at }]) => ({ at, pedals: name === 'Pedals', spun: new THREE.Matrix4() })),
        plain: plain ? herd([plain]) : null,
      };
    };
    const kind = (seats: [Person, Seat][], crews: number, n: number): Kind => {
      const pool = Array.from({ length: crews }, () => this.crew(scene, seats));
      return { crews: pool, far: new Herd<Vehicle>(scene, seats.map(([who], i) => [bake(who, this.cruising(pool[0].riders[i].body)), who.crowd]), n + 1) };
    };
    const n = assets.riders.length;
    const models = assets.scooters.length;
    const styles = assets.riders.map((who, k) => kind([[who, MODEL_SEATS[k % models]]], coarse ? 2 : 4, Math.ceil((scooters - k) / n)));
    const trikes = kind([[assets.cyclist, CYCLIST_SEAT], [assets.fare, FARE_SEAT]], coarse ? 2 : 4, cyclos);
    this.kinds = [...styles, trikes];
    const modelOf = (slot: number) => (slot % n) % models;
    this.fleets = [...assets.scooters.map((machine, m) => fleet(machine, assets.parked[m]?.far, range(scooters).filter((slot) => modelOf(slot) === m).length + 1)), fleet(assets.cyclo, undefined, cyclos)];
    const make = (cyclo: boolean, slot: number, coat: THREE.Color, dyes: THREE.Color[]) => {
      const v = {
        cyclo, slot, coat, dyes, crew: null, spin: 0, crank: Math.random() * 6, under: false, place: new THREE.Matrix4(), seen: false,
        kind: cyclo ? trikes : styles[slot % n],
        fleet: this.fleets[cyclo ? models : modelOf(slot)],
        drive: { speed: 0, pace: 0, steer: 0, bank: 0, surge: 0, planted: 0 },
        roll: new Spring(1.5, 0.55),
        pitch: new Spring(2, 0.45),
        planted: new Spring(1.8, 1),
      };
      return this.spawn(v as unknown as Vehicle);
    };
    const dyes = (i: number, seats: number) => range(seats).map((k) => DYES[(i * 5 + k * 3) % DYES.length]);
    for (const slot of range(scooters)) this.all.push(make(false, slot, COATS[(slot * 7) % COATS.length], dyes(slot, 1)));
    for (const slot of range(cyclos)) this.all.push(make(true, slot, FRAMES[slot % FRAMES.length], dyes(scooters + slot, 2)));
    this.guest = make(false, GUEST.style, GUEST.coat, dyes(0, 1));
    this.list = this.all;
  }

  private crew(scene: THREE.Scene, seats: [Person, Seat][]): Crew {
    const group = new THREE.Group();
    group.rotation.order = 'YXZ';
    const riders = seats.map(([who, seat]) => {
      const rig = new Rig(who);
      group.add(rig.group);
      return { rig, body: new Seated(rig, seat) };
    });
    present(group, scene, false);
    return { group, riders, on: null };
  }

  /** The pose a body falls into on a straight road. */
  private cruising(body: Seated) {
    body.settle();
    for (let i = 0; i < 40; i++) body.update(1 / 30, { speed: 8, pace: 0.45, steer: 0, bank: 0, surge: 0, planted: 0 });
    return body.pose;
  }

  setDensity(scooters: number, cyclos: number, bike: Bike, keep = false) {
    const prev = this.list;
    this.list = this.all.filter((v) => v.slot < (v.cyclo ? cyclos : scooters));
    for (const v of prev) if (!this.list.includes(v)) this.leave(v);
    bike.forward(this.fwd);
    for (const v of this.list) if (!keep || !prev.includes(v)) this.spawn(v, bike.pos, this.fwd, keep ? 60 : 12);
    this.cast(bike);
  }

  /** Lets the guest take part, or sends them home. */
  invite(on: boolean) {
    if (on === this.list.includes(this.guest)) return;
    this.list = on ? [...this.list, this.guest] : this.list.filter((v) => v !== this.guest);
    this.guest.errand = null;
    if (!on) this.leave(this.guest);
  }

  /** Gives the guest somewhere to be. They turn round on the spot if that is the shorter way. */
  send(to: Place, pace: number) {
    const v = this.guest;
    v.errand = { to, pace };
    v.base = pace;
    const [dx, dz] = DIRS[v.dir];
    const onto = nodePos(v.ti, v.tj, this.wp);
    const back = nodePos(v.ti - dx, v.tj - dz, this.tmp);
    const here = (v.p.x - to.x) * dx + (v.p.z - to.z) * dz;
    const past = this.along(v, to) === null ? walk(v.p, back) + walk(back, to) + AHEAD < walk(v.p, onto) + walk(onto, to) : here > 0;
    if (past) this.turnRound(v);
  }

  /** Puts the guest on the road just before a crossing, on the way to it. */
  drop(i: number, j: number, dir: number, from: number) {
    const v = this.guest;
    const [dx, dz] = DIRS[dir];
    Object.assign(v, { dir, ti: i, tj: j, yaw: Math.atan2(dx, dz), nudge: 0 });
    nodePos(i, j, v.p).add(this.tmp.set(-dx * from - dz * v.lane, 0, -dz * from + dx * v.lane));
  }

  private turnRound(v: Vehicle) {
    const [dx, dz] = DIRS[v.dir];
    Object.assign(v, { ti: v.ti - dx, tj: v.tj - dz, dir: (v.dir + 2) % 4 });
  }

  /** How many metres of the street under somebody's wheels lie between a place and its next crossing, or nothing if the place is not on it. */
  private along(v: Vehicle, { x, z }: Place) {
    const [dx, dz] = DIRS[v.dir];
    const end = nodePos(v.ti, v.tj, this.wp);
    const left = (end.x - x) * dx + (end.z - z) * dz;
    const off = Math.abs((end.x - x) * dz) + Math.abs((end.z - z) * dx);
    return off < ROAD / 2 && left > 0 && left < CELL ? left : null;
  }

  /** Puts other clothes on whoever rides a vehicle. */
  dress(v: Vehicle, dyes: THREE.Color[]) {
    v.dyes = dyes;
    this.leave(v);
  }

  /** Takes a vehicle off the street. */
  private leave(v: Vehicle) {
    if (v.crew) this.release(v.crew);
    v.fleet.full.hide(v);
    v.fleet.plain?.hide(v);
    v.kind.far.hide(v);
  }

  private spawn(v: Vehicle, near?: THREE.Vector3, fwd?: THREE.Vector3, minDist = 60) {
    let i = 0;
    let j = 0;
    for (let tries = 0; tries < 40; tries++) {
      i = Math.floor(Math.random() * (GRID + 1));
      j = Math.floor(Math.random() * (GRID + 1));
      if (!near || !fwd) break;
      const n = nodePos(i, j, this.tmp).sub(near);
      const d = n.length();
      const ahead = n.x * fwd.x + n.z * fwd.z;
      if (d > minDist && d < 130 && (minDist < 60 || ahead < 0 || d > 100)) break;
    }
    v.stuck = v.ghost = v.nearCd = v.alert = v.cheer = 0;
    v.errand = null;
    for (const s of [v.roll, v.pitch, v.planted]) s.set(0);
    if (v.crew) this.release(v.crew);
    const options = DIRS.map((_, k) => k).filter((k) => this.valid(i, j, k));
    v.dir = options[Math.floor(Math.random() * options.length)];
    v.ti = i + DIRS[v.dir][0];
    v.tj = j + DIRS[v.dir][1];
    v.lane = v.cyclo ? 4.6 : 1.4 + Math.random() * 3.6;
    v.base = v.cyclo ? 3.5 + Math.random() : 7 + Math.random() * 5;
    v.speed = v.base;
    v.nudge = 0;
    v.yaw = Math.atan2(DIRS[v.dir][0], DIRS[v.dir][1]);
    const t = 0.15 + Math.random() * 0.7;
    v.p = nodePos(i, j).lerp(nodePos(v.ti, v.tj, this.wp), t);
    v.p.x += -DIRS[v.dir][1] * v.lane;
    v.p.z += DIRS[v.dir][0] * v.lane;
    return v;
  }

  private valid(i: number, j: number, k: number) {
    const ni = i + DIRS[k][0];
    const nj = j + DIRS[k][1];
    return ni >= 0 && nj >= 0 && ni <= GRID && nj <= GRID;
  }

  private waypoint(v: Vehicle) {
    const [dx, dz] = DIRS[v.dir];
    const off = Math.min(LIMIT, v.lane + v.nudge);
    const at = nodePos(v.ti, v.tj, this.wp).add(this.tmp.set(-dz * off, 0, dx * off));
    const spare = v.errand ? Math.max(0, (at.x - v.p.x) * dx + (at.z - v.p.z) * dz - AHEAD) : 0;
    return at.set(at.x - dx * spare, 0, at.z - dz * spare);
  }

  /** Moves somebody in a hurry over to where the next rider ahead leaves more room. */
  private pass(v: Vehicle, dt: number, bike: Bike) {
    const fx = Math.sin(v.yaw);
    const fz = Math.cos(v.yaw);
    let near = PASSING;
    let side = 0;
    for (const { x, z } of [bike.pos, ...this.list.map((o) => o.p)]) {
      const ahead = (x - v.p.x) * fx + (z - v.p.z) * fz;
      const right = (z - v.p.z) * fx - (x - v.p.x) * fz;
      if (ahead <= 0.5 || ahead >= near || Math.abs(right) > 1.7) continue;
      near = ahead;
      side = right > 0 ? -1 : 1;
    }
    v.lane = side ? THREE.MathUtils.clamp(v.lane + side * 5 * dt, 0.9, LIMIT) : v.lane + (2.4 - v.lane) * Math.min(1, dt);
  }

  update(dt: number, bike: Bike) {
    bike.forward(this.fwd);
    for (const v of this.list) {
      const { errand } = v;
      if (v !== this.guest && v.p.distanceTo(bike.pos) > 150) this.spawn(v, bike.pos, this.fwd);
      if (errand) this.pass(v, dt, bike);
      const gap = errand && this.along(v, errand.to) !== null ? walk(v.p, errand.to) : Infinity;
      let wp = gap < KERBWARD ? this.wp.set(errand!.to.x, 0, errand!.to.z) : this.waypoint(v);
      if (gap === Infinity && Math.hypot(wp.x - v.p.x, wp.z - v.p.z) < 2.2) {
        const options = DIRS.map((_, k) => k).filter((k) => k !== (v.dir + 2) % 4 && this.valid(v.ti, v.tj, k));
        const straight = options.includes(v.dir) && Math.random() < 0.5;
        const far = (k: number) => walk(nodePos(v.ti + DIRS[k][0], v.tj + DIRS[k][1], this.tmp), errand!.to) + (k === v.dir ? 0 : 1);
        v.dir = errand ? options.reduce((a, b) => (far(b) < far(a) ? b : a)) : straight ? v.dir : options.length ? options[Math.floor(Math.random() * options.length)] : (v.dir + 2) % 4;
        v.ti += DIRS[v.dir][0];
        v.tj += DIRS[v.dir][1];
        wp = this.waypoint(v);
      }
      let diff = Math.atan2(wp.x - v.p.x, wp.z - v.p.z) - v.yaw;
      diff = gap < 2 ? 0 : Math.atan2(Math.sin(diff), Math.cos(diff));
      const swing = THREE.MathUtils.clamp(diff, -3 * dt, 3 * dt);
      const was = v.speed;
      v.yaw += swing;

      const fx = Math.sin(v.yaw);
      const fz = Math.cos(v.yaw);
      let target = Math.min(v.base * (Math.abs(diff) > 0.5 ? 0.55 : 1) + v.nudge * 1.5, gap < 1.6 ? 0 : gap * 1.1);
      const blocked = (x: number, z: number, reach: number, width: number) => {
        const ox = x - v.p.x;
        const oz = z - v.p.z;
        const ahead = ox * fx + oz * fz;
        return ahead > 0 && ahead < reach && Math.abs(ox * fz - oz * fx) < width;
      };
      if (v.ghost <= 0) {
        if (blocked(bike.pos.x, bike.pos.z, 6, 1.6)) target = 0;
        for (const o of this.list) {
          if (o === v) continue;
          const same = Math.cos(o.yaw - v.yaw) > 0.5;
          if (blocked(o.p.x, o.p.z, same ? 3.5 : 1.8, 1.1)) target = Math.min(target, same ? o.speed * 0.8 : 0.5);
        }
      }
      v.speed += THREE.MathUtils.clamp(target - v.speed, -14 * dt, 5 * dt);
      v.p.x += fx * v.speed * dt;
      v.p.z += fz * v.speed * dt;
      passRamp(v.p, dt);
      v.nudge = Math.max(0, v.nudge - dt * 0.5);
      v.ghost = Math.max(0, v.ghost - dt);
      v.nearCd = Math.max(0, v.nearCd - dt);
      v.stuck = v.speed < 0.6 ? v.stuck + dt : 0;
      if (v.stuck > 2.5) this.giveWay(v);
      if (dt > 0) this.animate(v, dt, swing / dt, (v.speed - was) / dt, bike);
    }
    if ((this.wait -= dt) <= 0) this.cast(bike);
  }

  /** Leans and pitches the vehicle on its springs and passes the motion to its crew. */
  private animate(v: Vehicle, dt: number, rate: number, surge: number, bike: Bike) {
    const { drive } = v;
    drive.speed = v.speed;
    drive.pace = Math.min(1, v.speed / PACE_MAX);
    drive.steer = THREE.MathUtils.clamp(rate / 2.5, -1, 1);
    drive.surge += (surge - drive.surge) * Math.min(1, dt * 8);
    drive.planted = v.cyclo ? 0 : THREE.MathUtils.clamp(v.planted.to(v.speed < 1 ? 1 : 0, dt), 0, 1);
    const shove = this.wind.x * Math.cos(v.yaw) - this.wind.z * Math.sin(v.yaw);
    const force = THREE.MathUtils.clamp(rate * v.speed * 0.04 - shove * TIPS, -0.48, 0.48);
    const roll = v.roll.to(v.cyclo ? force * -0.12 : force, dt) + drive.planted * PARKED_LEAN;
    drive.bank = v.cyclo ? force * 0.4 : roll;
    v.pitch.to(THREE.MathUtils.clamp(-drive.surge * 0.006, -0.05, 0.07), dt);
    v.spin += v.speed * dt;
    v.crank += v.speed * GEARING * dt;
    v.alert = Math.max(0, v.alert - dt);
    v.cheer = Math.max(0, v.cheer - dt);
    if (!v.crew) return;
    const toBike = Math.atan2(bike.pos.x - v.p.x, bike.pos.z - v.p.z) - v.yaw;
    const watch = v.alert > 0 ? THREE.MathUtils.clamp(Math.atan2(Math.sin(toBike), Math.cos(toBike)), -1.15, 1.15) : null;
    v.crew.riders.forEach(({ rig, body }, i) => {
      body.watch = watch;
      body.crank = v.cyclo && i === 0 ? v.crank : null;
      body.fist = v.cheer > 0 ? 1 : 0;
      body.update(dt, drive);
      rig.skin.userData.wind = drive.pace * 0.8;
      if (body.bumped > 0) v.pitch.v += body.bumped * 0.35;
    });
  }

  private release(crew: Crew) {
    if (crew.on) crew.on.crew = null;
    crew.on = null;
    present(crew.group, this.scene, false);
  }

  /** Hands the animated crews to the closest vehicles; those behind the player count as further away. */
  private cast(bike: Bike) {
    this.wait = RECAST;
    bike.forward(this.fwd);
    const reach = (v: Vehicle) => {
      const ox = v.p.x - bike.pos.x;
      const oz = v.p.z - bike.pos.z;
      return Math.hypot(ox, oz) * (ox * this.fwd.x + oz * this.fwd.z < -4 ? 2.5 : 1);
    };
    for (const kind of this.kinds) {
      const theirs = this.list.filter((v) => v.kind === kind);
      const enter = (crew: Crew, v: Vehicle) => {
        crew.on = v;
        v.crew = crew;
        present(crew.group, this.scene, true);
        crew.riders.forEach(({ rig, body }, i) => {
          rig.skin.userData.dye = v.dyes[i];
          body.settle();
          body.update(1 / 60, v.drive);
        });
      };
      recast(kind.crews, theirs, NEAR, reach, enter, (crew) => this.release(crew));
    }
  }

  /** Lets a rider pass through others and swerve aside for a moment. */
  private giveWay(v: Vehicle) {
    v.stuck = 0;
    v.ghost = 1.6;
    v.nudge = 2.6;
  }

  honk(bike: Bike, radius = 18) {
    const f = bike.forward(new THREE.Vector3());
    let n = 0;
    for (const v of this.list) {
      const ox = v.p.x - bike.pos.x;
      const oz = v.p.z - bike.pos.z;
      if (Math.hypot(ox, oz) < radius && ox * f.x + oz * f.z > -2) {
        v.nudge = 2.6;
        v.alert = ALERT;
        n++;
      }
    }
    return n;
  }

  /** What happens between the player and everyone close by: a crash, how many were passed by a hair, and how many were flown over. */
  collide(bike: Bike) {
    let crashed = false;
    let near = 0;
    let over = 0;
    const above = bike.flight.high > CLEAR;
    for (const v of this.list) {
      const ox = bike.pos.x - v.p.x;
      const oz = bike.pos.z - v.p.z;
      const d = Math.hypot(ox, oz);
      const under = above && d < UNDER;
      if (under && !v.under) over++;
      v.under = under;
      if (v.ghost > 0 || above) continue;
      const min = v.cyclo ? 1.6 : 1.2;
      if (d < min && d > 0.001) {
        bike.pos.x = v.p.x + (ox / d) * min;
        bike.pos.z = v.p.z + (oz / d) * min;
        if (bike.vel.x * ox + bike.vel.z * oz < 0 && bike.hit(0.35)) {
          crashed = true;
          const side = ox * Math.cos(v.yaw) - oz * Math.sin(v.yaw) > 0 ? -1 : 1;
          v.roll.v += side * (v.cyclo ? 0.8 : 3.4);
          v.pitch.v += 1.2;
          v.alert = ALERT;
          for (const { body } of v.crew?.riders ?? []) body.hit(0.8, side);
        }
        this.giveWay(v);
        v.nearCd = 3;
      } else if (d < min + 1.2 && Math.abs(bike.speed) > 9 && v.nearCd === 0 && bike.crashCooldown === 0) {
        v.nearCd = 3;
        near++;
      }
    }
    return { crashed, near, over };
  }

  /** Draws the vehicles that the camera can see, those further away than `plain` metres as one simple shape. */
  look(camera: THREE.PerspectiveCamera, plain: number) {
    const { dummy: d, sight } = this;
    sight.aim(camera);
    for (const v of this.list) {
      const away = sight.to(v.p.x, v.p.z);
      const seen = (v.seen = away < Infinity);
      const simple = v.fleet.plain !== null && away > plain;
      d.position.copy(v.p);
      d.rotation.set(v.pitch.x, v.yaw, -v.roll.x - v.drive.planted * PARKED_LEAN);
      d.updateMatrix();
      v.place.copy(d.matrix);
      if (seen && !simple) {
        for (const { at, pedals, spun } of v.fleet.turning) spun.makeTranslation(at).multiply(this.spin.makeRotationX(pedals ? v.crank : v.spin / at.y)).premultiply(d.matrix);
        v.fleet.full.show(v, [d.matrix, ...v.fleet.turning.map((t) => t.spun)], [v.coat]);
      } else v.fleet.full.hide(v);
      if (seen && simple) v.fleet.plain!.show(v, [d.matrix], [v.coat]);
      else v.fleet.plain?.hide(v);
      if (seen && !v.crew) v.kind.far.show(v, [d.matrix], v.dyes);
      else v.kind.far.hide(v);
      if (!v.crew) continue;
      v.crew.group.visible = seen;
      v.crew.group.position.copy(d.position);
      v.crew.group.rotation.copy(d.rotation);
    }
    this.beams.look(this.list);
    for (const herd of [...this.fleets.flatMap(({ full, plain }) => (plain ? [full, plain] : [full])), ...this.kinds.map((k) => k.far)]) herd.settle();
  }
}
