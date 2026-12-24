import * as THREE from 'three/webgpu';
import type { Assets } from './assets';
import type { Bike } from './bike';
import { blockOf, isOut, keyOf } from './block';
import { Herd, recast } from './cast';
import { CELL, HALF_BLOCK, KERB, LOT, cellAt } from './city';
import { Upright } from './motion';
import { bake, DYES, present, Rig } from './rig';
import { Sight } from './scenery';
import type { Thing } from './site';

const NEAR = 42;
const SEEN = 120;
/** How many blocks around are full of people, from how far away their people are forgotten, and how many of one look can be seen at once. */
const AROUND = Math.ceil(SEEN / CELL);
const GONE = SEEN + CELL * 2;
const ROOM = 64;
const RECAST = 0.3;
const WALL = LOT + 1.5;
const LIP = HALF_BLOCK - 0.15;
const SHOULDER = 0.32;
const DODGE = 1.9;
const LOOK_AHEAD = 2.8;
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** One side of a block's pavement: n is metres out from the block centre, t is metres along the kerb. */
export interface Pavement {
  center: THREE.Vector3;
  nx: number;
  nz: number;
  things: Thing[];
  next: Pavement[];
  /** Where along the kerb an alley opens. */
  mouth?: number;
}

/** A piece of ground that somebody keeps to, from where to where. */
export interface Room {
  n: [low: number, high: number];
  t: [low: number, high: number];
}
const PAVED: Room = { n: [WALL, LIP], t: [-LIP, LIP] };

/** Where someone starts on a block and which look they have. */
export interface Passer {
  on: Pavement;
  n: number;
  t: number;
  look: number;
  yaw: number;
  walks: boolean;
  /** Stays at home where the picture has to be simple. */
  extra: boolean;
  /** Somewhere in a park or an alley that they keep to. Everybody else goes round the block on its pavement. */
  room?: Room;
}

interface Walker extends Passer {
  lane: number;
  dir: number;
  pace: number;
  drift: number;
  dye: THREE.Color;
  pos: THREE.Vector3;
}

interface Actor {
  rig: Rig;
  body: Upright;
  on: Walker | null;
}

interface Look {
  people: Walker[];
  actors: Actor[];
  far: Herd<Walker>;
}

/** A piece of ground: its middle, and how far it reaches along x and z from there. */
export interface Yard {
  x: number;
  z: number;
  wide: number;
  long: number;
}

/** People on the pavements: the closest ones walk, look around and jump clear of the bike, the rest stand still. */
export class Crowd {
  private looks: Look[];
  /** The people of every block close by. */
  private homes = new Map<number, Walker[]>();
  private simple: boolean;
  private scene: THREE.Scene;
  private wait = 0;
  private yard: Yard | null = null;
  private sight = new Sight();
  private fwd = new THREE.Vector3();
  private dummy = new THREE.Object3D();

  constructor(scene: THREE.Scene, assets: Assets, coarse: boolean) {
    this.scene = scene;
    this.simple = coarse;
    this.looks = assets.pedestrians.map((who) => {
      const actors = Array.from({ length: coarse ? 2 : 5 }, (): Actor => {
        const rig = new Rig(who);
        present(rig.group, scene, false);
        return { rig, body: new Upright(rig), on: null };
      });
      const { body } = actors[0];
      for (let i = 0; i < 40; i++) body.solve(1 / 30);
      return { people: [], actors, far: new Herd<Walker>(scene, [[bake(who, body.pose), who.crowd]], ROOM) };
    });
  }

  /** Brings somebody to life. People of one block who stand side by side never wear the same colour. */
  private walker(p: Passer, tint: number): Walker {
    const [low, high] = (p.room ?? PAVED).n;
    const walker = {
      ...p,
      n: p.room ? p.n : this.clear(p.on, Math.max(p.n, WALL), p.t, 0),
      lane: THREE.MathUtils.clamp(p.n, low + 0.2, high - 0.3),
      dir: p.n > (low + high) / 2 ? 1 : -1,
      pace: 1.05 + Math.random() * 0.5,
      drift: 0,
      dye: DYES[(p.look * 5 + tint) % DYES.length],
      pos: new THREE.Vector3(),
    };
    this.place(walker);
    return walker;
  }

  /** Brings people to the blocks that come close, and lets go of those far behind. */
  private gather({ x, z }: THREE.Vector3) {
    const { homes } = this;
    const [ci, cj] = [cellAt(x), cellAt(z)];
    let moved = false;
    for (let bi = ci - AROUND; bi <= ci + AROUND; bi++) {
      for (let bj = cj - AROUND; bj <= cj + AROUND; bj++) {
        const key = keyOf(bi, bj);
        if (homes.has(key)) continue;
        const tint = Math.floor(Math.random() * DYES.length);
        homes.set(key, blockOf(bi, bj).passers.filter((p) => !p.extra || !this.simple).map((p) => this.walker(p, tint)));
        moved = true;
      }
    }
    for (const [key, people] of homes) {
      if (!people.length || Math.hypot(people[0].on.center.x - x, people[0].on.center.z - z) < GONE) continue;
      homes.delete(key);
      for (const { far } of this.looks) for (const p of people) far.hide(p);
      moved = true;
    }
    if (!moved) return;
    const all = [...homes.values()].flat();
    this.looks.forEach((look, k) => (look.people = all.filter((p) => p.look % this.looks.length === k)));
  }

  private place(p: Walker) {
    const { center, nx, nz } = p.on;
    p.pos.set(center.x + nx * p.n - nz * p.t, KERB, center.z + nz * p.n + nx * p.t);
  }

  /** Finds how far out to walk so that poles, trees, carts and parked bikes are passed on their roomier side. Whoever stands still keeps clear of what other occasions put out, too. */
  private clear(on: Pavement, lane: number, t: number, dir: number) {
    for (const o of on.things) {
      if (dir && !isOut(o)) continue;
      const ahead = (o.t - t) * (dir || 1);
      const room = o.r + SHOULDER;
      if (ahead < -room || ahead > room + (dir ? LOOK_AHEAD : 0) || Math.abs(o.n - lane) > room) continue;
      const inside = o.n - room;
      const outside = o.n + room;
      if (inside >= WALL && (outside > LIP || lane - inside < outside - lane)) return inside;
      return Math.min(LIP, outside);
    }
    return lane;
  }

  /** Keeps a piece of ground free of people, or opens it again: whoever stood there is not seen, and walkers turn round before it. */
  clearOut(yard: Yard | null) {
    this.yard = yard;
    this.wait = 0;
  }

  private barred({ pos }: Walker) {
    const { yard } = this;
    return yard !== null && Math.abs(pos.x - yard.x) < yard.wide && Math.abs(pos.z - yard.z) < yard.long;
  }

  update(dt: number, eye: THREE.Vector3, bike: Bike) {
    if ((this.wait -= dt) <= 0) this.cast(eye, bike);
    if (dt > 0) for (const { actors } of this.looks) for (const a of actors) if (a.on) this.step(a, a.on, dt, bike);
  }

  /** Makes people near the bike turn to it, as they do for a horn or a crash. */
  startle(at: THREE.Vector3, reach: number) {
    for (const { actors } of this.looks) for (const a of actors) if (a.on && a.on.pos.distanceTo(at) < reach) a.body.startle();
  }

  private step({ rig, body }: Actor, p: Walker, dt: number, bike: Bike) {
    const ox = p.pos.x - bike.pos.x;
    const oz = p.pos.z - bike.pos.z;
    const d = Math.hypot(ox, oz);
    const fast = Math.abs(bike.speed);
    const wasX = p.pos.x;
    const wasZ = p.pos.z;
    const { n, t } = p.room ?? PAVED;
    if (d < DODGE && d > 0.01) {
      const { nx, nz } = p.on;
      const jump = (4.6 * dt) / d;
      p.n = THREE.MathUtils.clamp(p.n + (ox * nx + oz * nz) * jump, ...n);
      p.t = THREE.MathUtils.clamp(p.t + (oz * nx - ox * nz) * jump, ...t);
      if (fast > 2) body.startle();
    } else if (p.walks) {
      const goal = this.clear(p.on, p.lane, p.t, p.dir);
      p.drift += (THREE.MathUtils.clamp((goal - p.n) * 2.6, -1.1, 1.1) - p.drift) * Math.min(1, dt * 5);
      p.n += p.drift * dt;
      p.t += p.dir * p.pace * dt;
      if (!p.room && p.t * p.dir > p.n) {
        p.on = p.on.next[p.dir > 0 ? 0 : 1];
        p.t = -p.dir * p.n;
      }
    }
    if (d < 5 && fast > 9) body.startle();
    this.place(p);
    if (p.walks && (this.barred(p) || p.t < t[0] || p.t > t[1])) {
      p.t -= p.dir * p.pace * dt;
      p.dir = -p.dir;
      this.place(p);
    }
    const dx = p.pos.x - wasX;
    const dz = p.pos.z - wasZ;
    const speed = Math.min(4.6, Math.hypot(dx, dz) / dt);
    const left = angle((speed > 0.3 ? Math.atan2(dx, dz) : p.yaw) - rig.group.rotation.y);
    if (speed > 0.3 && !p.walks) p.yaw = Math.atan2(dx, dz);
    rig.group.rotation.y += left * Math.min(1, dt * (speed > 2 ? 12 : 5));
    rig.group.position.copy(p.pos);
    body.speed = speed;
    body.turning = speed > 0.3 ? 0 : left * 4;
    body.gaze = d < 13 && fast > 4 ? THREE.MathUtils.clamp(angle(Math.atan2(-ox, -oz) - rig.group.rotation.y), -1.15, 1.15) : 0;
    body.update(dt);
  }

  private cast(eye: THREE.Vector3, bike: Bike) {
    this.wait = RECAST;
    this.gather(eye);
    bike.forward(this.fwd);
    for (const { people, actors } of this.looks) {
      recast(
        actors, people.filter((p) => !this.barred(p)), NEAR,
        (p) => p.pos.distanceTo(eye) * ((p.pos.x - bike.pos.x) * this.fwd.x + (p.pos.z - bike.pos.z) * this.fwd.z < -6 ? 2 : 1),
        (a, p) => {
          a.on = p;
          a.rig.skin.userData.dye = p.dye;
          present(a.rig.group, this.scene, true);
          a.rig.group.position.copy(p.pos);
          a.rig.group.rotation.y = p.walks ? this.heading(p) : p.yaw;
          a.body.settle(p.walks ? p.pace : 0);
          a.body.update(1 / 60);
        },
        (a) => {
          if (a.on!.walks) a.on!.yaw = a.rig.group.rotation.y;
          a.on = null;
          present(a.rig.group, this.scene, false);
        },
      );
    }
  }

  /** Draws the people that the camera can see. */
  look(camera: THREE.PerspectiveCamera) {
    const { dummy: d, sight } = this;
    sight.aim(camera);
    for (const { people, actors, far } of this.looks) {
      const acted = new Set(actors.map((a) => a.on));
      for (const p of people) {
        if (acted.has(p) || this.barred(p) || sight.to(p.pos.x, p.pos.z, SEEN) === Infinity) {
          far.hide(p);
          continue;
        }
        d.position.copy(p.pos);
        d.rotation.y = p.walks ? this.heading(p) : p.yaw;
        d.updateMatrix();
        far.show(p, [d.matrix], [p.dye]);
      }
      for (const a of actors) if (a.on) a.rig.group.visible = sight.to(a.on.pos.x, a.on.pos.z) < Infinity;
      far.settle();
    }
  }

  private heading(p: Walker) {
    return Math.atan2(-p.on.nz * p.dir, p.on.nx * p.dir);
  }
}
