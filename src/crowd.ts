import * as THREE from 'three/webgpu';
import type { Assets } from './assets';
import type { Bike } from './bike';
import { recast } from './cast';
import { HALF_BLOCK, KERB, LOT } from './city';
import { vertexMat } from './mesh';
import { Upright } from './motion';
import { bake, present, type Rig } from './rig';

const SHIRTS = [0xf2a9b8, 0x9cc3e6, 0xf4d47c, 0xb9dfa6, 0xf6f1e4, 0xe07a5f, 0xe9b7d8, 0x6fa8a0];
const SHIRTS_EACH = 2;
const NEAR = 42;
const SEEN = 120;
const RECAST = 0.3;
const WALL = LOT + 0.35;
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
  things: { n: number; t: number; r: number }[];
  next: Pavement[];
}

/** Where someone starts on the pavement and which look they have. */
export interface Passer {
  on: Pavement;
  n: number;
  t: number;
  look: number;
  yaw: number;
  walks: boolean;
}

interface Walker extends Passer {
  lane: number;
  dir: number;
  pace: number;
  drift: number;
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
  far: THREE.InstancedMesh;
}

/** The same skin with its white shirt dyed. */
function dyed(skin: THREE.BufferGeometry, hex: number) {
  const out = new THREE.BufferGeometry();
  out.setIndex(skin.index);
  for (const [name, attribute] of Object.entries(skin.attributes)) out.setAttribute(name, attribute);
  const colors = skin.attributes.color.clone() as THREE.BufferAttribute;
  const c = new THREE.Color(hex);
  for (let i = 0; i < colors.count; i++) if (Math.min(colors.getX(i), colors.getY(i), colors.getZ(i)) > 0.98) colors.setXYZ(i, c.r, c.g, c.b);
  out.setAttribute('color', colors);
  return out;
}

/** People on the pavements: the closest ones walk, look around and jump clear of the bike, the rest stand still. */
export class Crowd {
  private looks: Look[];
  private scene: THREE.Scene;
  private wait = 0;
  private fwd = new THREE.Vector3();
  private dummy = new THREE.Object3D();

  constructor(scene: THREE.Scene, passers: Passer[], assets: Assets, coarse: boolean) {
    this.scene = scene;
    const mat = vertexMat();
    const styles = assets.pedestrians.flatMap((who, i) =>
      Array.from({ length: SHIRTS_EACH }, (_, k) => ({ ...who, skin: dyed(who.skin, SHIRTS[(i * SHIRTS_EACH + k) % SHIRTS.length]) })));
    const people = passers.map((p): Walker => ({
      ...p,
      n: this.clear(p.on, p.n, p.t, 0),
      lane: THREE.MathUtils.clamp(p.n, WALL + 0.2, LIP - 0.3),
      dir: p.n > (WALL + LIP) / 2 ? 1 : -1,
      pace: 1.05 + Math.random() * 0.5,
      drift: 0,
      pos: new THREE.Vector3(),
    }));
    for (const p of people) this.place(p);
    this.looks = styles.map((who, k) => {
      const mine = people.filter((p) => p.look % styles.length === k);
      const actors = Array.from({ length: coarse ? 2 : 4 }, (): Actor => {
        const rig = assets.rig(who);
        present(rig.group, scene, false);
        return { rig, body: new Upright(rig), on: null };
      });
      const { body } = actors[0];
      for (let i = 0; i < 40; i++) body.solve(1 / 30);
      const far = new THREE.InstancedMesh(bake(who, body.pose), mat, Math.max(1, mine.length));
      far.castShadow = true;
      far.receiveShadow = true;
      far.frustumCulled = false;
      far.count = 0;
      scene.add(far);
      return { people: mine, actors, far };
    });
  }

  private place(p: Walker) {
    const { center, nx, nz } = p.on;
    p.pos.set(center.x + nx * p.n - nz * p.t, KERB, center.z + nz * p.n + nx * p.t);
  }

  /** Finds how far out to walk so that poles, trees, carts and parked bikes are passed on their roomier side. */
  private clear(on: Pavement, lane: number, t: number, dir: number) {
    for (const o of on.things) {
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
    if (d < DODGE && d > 0.01) {
      const { nx, nz } = p.on;
      const jump = (4.6 * dt) / d;
      p.n = THREE.MathUtils.clamp(p.n + (ox * nx + oz * nz) * jump, WALL, LIP);
      p.t = THREE.MathUtils.clamp(p.t + (oz * nx - ox * nz) * jump, -LIP, LIP);
      if (fast > 2) body.startle();
    } else if (p.walks) {
      const goal = this.clear(p.on, p.lane, p.t, p.dir);
      p.drift += (THREE.MathUtils.clamp((goal - p.n) * 2.6, -1.1, 1.1) - p.drift) * Math.min(1, dt * 5);
      p.n += p.drift * dt;
      p.t += p.dir * p.pace * dt;
      if (p.t * p.dir > p.n) {
        p.on = p.on.next[p.dir > 0 ? 0 : 1];
        p.t = -p.dir * p.n;
      }
    }
    if (d < 5 && fast > 9) body.startle();
    this.place(p);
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
    bike.forward(this.fwd);
    const m = this.dummy;
    for (const { people, actors, far } of this.looks) {
      recast(
        actors, people, NEAR,
        (p) => p.pos.distanceTo(eye) * ((p.pos.x - bike.pos.x) * this.fwd.x + (p.pos.z - bike.pos.z) * this.fwd.z < -6 ? 2 : 1),
        (a, p) => {
          a.on = p;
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
      const acted = new Set(actors.map((a) => a.on));
      let count = 0;
      for (const p of people) {
        if (acted.has(p) || p.pos.distanceTo(eye) > SEEN) continue;
        m.position.copy(p.pos);
        m.rotation.y = p.walks ? this.heading(p) : p.yaw;
        m.updateMatrix();
        far.setMatrixAt(count++, m.matrix);
      }
      far.count = count;
      far.instanceMatrix.needsUpdate = true;
    }
  }

  private heading(p: Walker) {
    return Math.atan2(-p.on.nz * p.dir, p.on.nx * p.dir);
  }
}
