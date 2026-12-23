import * as THREE from 'three/webgpu';
import { GRID, LIMIT, nodePos } from './city';
import { vertexMat } from './mesh';
import type { Bike } from './bike';
import type { Assets, Spinner } from './assets';
import { recast } from './cast';
import { CYCLIST_SEAT, FARE_SEAT, SCOOTER_SEAT, Seated, Spring, type Drive, type Seat } from './motion';
import { bake, present, type Person, type Rig } from './rig';

const DIRS: [number, number][] = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const BODY_COLORS = [0xd8433b, 0x1d5fa8, 0xf2f2f2, 0x222428, 0xe6a82e, 0x2a9d58, 0xcc5a8a, 0x8fd3e8, 0x9a1f2a];
const NEAR = 34;
const RECAST = 0.25;
const PACE_MAX = 16;
const GEARING = 1.6;
const ALERT = 1.2;
const PARKED_LEAN = 0.075;
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

/** People with moving bodies who take over a vehicle's seats while it is close to the player. */
interface Crew {
  group: THREE.Group;
  riders: { rig: Rig; body: Seated }[];
  on: Vehicle | null;
}

/** One type of crew: a few animated ones and a frozen copy of each rider for every far vehicle. */
interface Kind {
  crews: Crew[];
  far: THREE.InstancedMesh[];
}

interface Vehicle {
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
  place: number;
  crew: Crew | null;
  drive: Drive;
  roll: Spring;
  pitch: Spring;
  planted: Spring;
  spin: number;
  crank: number;
  alert: number;
}

export class Traffic {
  list: Vehicle[] = [];
  private all: Vehicle[] = [];
  private fwd = new THREE.Vector3();
  private scooterBody: THREE.InstancedMesh;
  private trike: THREE.InstancedMesh;
  private wheels: { mesh: THREE.InstancedMesh; at: THREE.Vector3 }[];
  private pedals: { mesh: THREE.InstancedMesh; at: THREE.Vector3 };
  private kinds: Kind[];
  private scene: THREE.Scene;
  private wait = 0;
  private dummy = new THREE.Object3D();
  private part = new THREE.Matrix4();
  private spun = new THREE.Matrix4();
  private wp = new THREE.Vector3();
  private tmp = new THREE.Vector3();

  constructor(scene: THREE.Scene, scooters: number, cyclos: number, assets: Assets, coarse = false) {
    this.scene = scene;
    const mat = vertexMat();
    const many = (g: THREE.BufferGeometry, n: number) => {
      const mesh = new THREE.InstancedMesh(g, mat, Math.max(1, n));
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      scene.add(mesh);
      return mesh;
    };
    const spinner = ({ geometry, at }: Spinner) => ({ mesh: many(geometry, cyclos), at });
    this.dummy.rotation.order = 'YXZ';
    this.scooterBody = many(assets.scooter, scooters);
    this.trike = many(assets.cyclo.body, cyclos);
    this.wheels = assets.cyclo.wheels.map(spinner);
    this.pedals = spinner(assets.cyclo.pedals);
    const kind = (seats: [Person, Seat][], crews: number, n: number): Kind => {
      const pool = Array.from({ length: crews }, () => this.crew(scene, seats, assets));
      return { crews: pool, far: seats.map(([who], i) => many(bake(who, this.cruising(pool[0].riders[i].body)), n)) };
    };
    const n = assets.riders.length;
    const styles = assets.riders.map((who, k) => kind([[who, SCOOTER_SEAT]], coarse ? 3 : 6, Math.ceil((scooters - k) / n)));
    const trikes = kind([[assets.cyclist, CYCLIST_SEAT], [assets.fare, FARE_SEAT]], coarse ? 2 : 4, cyclos);
    this.kinds = [...styles, trikes];
    const c = new THREE.Color();
    for (let i = 0; i < scooters; i++) this.scooterBody.setColorAt(i, c.setHex(BODY_COLORS[i % BODY_COLORS.length]));
    for (let i = 0; i < scooters + cyclos; i++) {
      const cyclo = i >= scooters;
      const slot = cyclo ? i - scooters : i;
      const v = {
        cyclo, slot, stuck: 0, ghost: 0, nearCd: 0, crew: null, spin: 0, crank: Math.random() * 6, alert: 0,
        kind: cyclo ? trikes : styles[slot % n],
        place: cyclo ? slot : Math.floor(slot / n),
        drive: { speed: 0, pace: 0, steer: 0, bank: 0, surge: 0, planted: 0 },
        roll: new Spring(1.5, 0.55),
        pitch: new Spring(2, 0.45),
        planted: new Spring(1.8, 1),
      };
      this.all.push(this.spawn(v as unknown as Vehicle));
    }
    this.list = this.all;
  }

  private crew(scene: THREE.Scene, seats: [Person, Seat][], assets: Assets): Crew {
    const group = new THREE.Group();
    group.rotation.order = 'YXZ';
    const riders = seats.map(([who, seat]) => {
      const rig = assets.rig(who);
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
    const active = Math.min(scooters, this.scooterBody.instanceMatrix.count);
    this.scooterBody.count = active;
    const trikes = Math.min(cyclos, this.trike.instanceMatrix.count);
    const styles = this.kinds.length - 1;
    this.kinds.forEach(({ far }, k) => far.forEach((m) => (m.count = k === styles ? trikes : Math.max(0, Math.ceil((active - k) / styles)))));
    for (const m of [this.trike, this.pedals.mesh, ...this.wheels.map((w) => w.mesh)]) m.count = trikes;
    bike.forward(this.fwd);
    for (const v of this.list) if (!keep || !prev.includes(v)) this.spawn(v, bike.pos, this.fwd, keep ? 60 : 12);
    this.cast(bike);
    this.draw();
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
    v.stuck = 0;
    v.ghost = 0;
    v.alert = 0;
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
    return nodePos(v.ti, v.tj, this.wp).add(this.tmp.set(-dz * off, 0, dx * off));
  }

  update(dt: number, bike: Bike) {
    bike.forward(this.fwd);
    for (const v of this.list) {
      if (v.p.distanceTo(bike.pos) > 150) this.spawn(v, bike.pos, this.fwd);
      let wp = this.waypoint(v);
      if (Math.hypot(wp.x - v.p.x, wp.z - v.p.z) < 2.2) {
        const options = DIRS.map((_, k) => k).filter((k) => k !== (v.dir + 2) % 4 && this.valid(v.ti, v.tj, k));
        const straight = options.includes(v.dir) && Math.random() < 0.5;
        v.dir = straight ? v.dir : options.length ? options[Math.floor(Math.random() * options.length)] : (v.dir + 2) % 4;
        v.ti += DIRS[v.dir][0];
        v.tj += DIRS[v.dir][1];
        wp = this.waypoint(v);
      }
      let diff = Math.atan2(wp.x - v.p.x, wp.z - v.p.z) - v.yaw;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      const swing = THREE.MathUtils.clamp(diff, -3 * dt, 3 * dt);
      const was = v.speed;
      v.yaw += swing;

      const fx = Math.sin(v.yaw);
      const fz = Math.cos(v.yaw);
      let target = v.base * (Math.abs(diff) > 0.5 ? 0.55 : 1) + v.nudge * 1.5;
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
      v.nudge = Math.max(0, v.nudge - dt * 0.5);
      v.ghost = Math.max(0, v.ghost - dt);
      v.nearCd = Math.max(0, v.nearCd - dt);
      v.stuck = v.speed < 0.6 ? v.stuck + dt : 0;
      if (v.stuck > 2.5) this.giveWay(v);
      if (dt > 0) this.animate(v, dt, swing / dt, (v.speed - was) / dt, bike);
    }
    if ((this.wait -= dt) <= 0) this.cast(bike);
    this.draw();
  }

  /** Leans and pitches the vehicle on its springs and passes the motion to its crew. */
  private animate(v: Vehicle, dt: number, rate: number, surge: number, bike: Bike) {
    const { drive } = v;
    drive.speed = v.speed;
    drive.pace = Math.min(1, v.speed / PACE_MAX);
    drive.steer = THREE.MathUtils.clamp(rate / 2.5, -1, 1);
    drive.surge += (surge - drive.surge) * Math.min(1, dt * 8);
    drive.planted = v.cyclo ? 0 : THREE.MathUtils.clamp(v.planted.to(v.speed < 1 ? 1 : 0, dt), 0, 1);
    const force = THREE.MathUtils.clamp(rate * v.speed * 0.04, -0.48, 0.48);
    const roll = v.roll.to(v.cyclo ? force * -0.12 : force, dt) + drive.planted * PARKED_LEAN;
    drive.bank = v.cyclo ? force * 0.4 : roll;
    v.pitch.to(THREE.MathUtils.clamp(-drive.surge * 0.006, -0.05, 0.07), dt);
    v.spin += v.speed * dt;
    v.crank += v.speed * GEARING * dt;
    v.alert = Math.max(0, v.alert - dt);
    if (!v.crew) return;
    const toBike = Math.atan2(bike.pos.x - v.p.x, bike.pos.z - v.p.z) - v.yaw;
    const watch = v.alert > 0 ? THREE.MathUtils.clamp(Math.atan2(Math.sin(toBike), Math.cos(toBike)), -1.15, 1.15) : null;
    v.crew.riders.forEach(({ rig, body }, i) => {
      body.watch = watch;
      body.crank = v.cyclo && i === 0 ? v.crank : null;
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
        for (const { body } of crew.riders) {
          body.settle();
          body.update(1 / 60, v.drive);
        }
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

  collide(bike: Bike) {
    let crashed = false;
    let near = 0;
    for (const v of this.list) {
      if (v.ghost > 0) continue;
      const ox = bike.pos.x - v.p.x;
      const oz = bike.pos.z - v.p.z;
      const d = Math.hypot(ox, oz);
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
    return { crashed, near };
  }

  private draw() {
    const d = this.dummy;
    const turned = ({ mesh, at }: { mesh: THREE.InstancedMesh; at: THREE.Vector3 }, slot: number, angle: number) =>
      mesh.setMatrixAt(slot, this.part.makeTranslation(at).multiply(this.spun.makeRotationX(angle)).premultiply(d.matrix));
    for (const v of this.list) {
      d.position.copy(v.p);
      d.rotation.set(v.pitch.x, v.yaw, -v.roll.x - v.drive.planted * PARKED_LEAN);
      d.updateMatrix();
      if (v.cyclo) {
        this.trike.setMatrixAt(v.slot, d.matrix);
        for (const w of this.wheels) turned(w, v.slot, v.spin / w.at.y);
        turned(this.pedals, v.slot, v.crank);
      } else this.scooterBody.setMatrixAt(v.slot, d.matrix);
      if (v.crew) {
        v.crew.group.position.copy(d.position);
        v.crew.group.rotation.copy(d.rotation);
      }
      const seen = v.crew ? HIDDEN : d.matrix;
      for (const m of v.kind.far) m.setMatrixAt(v.place, seen);
    }
    for (const m of [this.scooterBody, this.trike, this.pedals.mesh, ...this.wheels.map((w) => w.mesh), ...this.kinds.flatMap((k) => k.far)]) m.instanceMatrix.needsUpdate = true;
  }
}
