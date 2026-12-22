import * as THREE from 'three/webgpu';
import { CELL, GRID, nodePos } from './city';
import { bx, cone, cyl, model, sph, vertexMat } from './mesh';
import { vnd } from './fares';
import type { Bike } from './bike';
import type { Fares } from './fares';
import type { Traffic } from './traffic';
import type { Track } from './levels';

export type StreetKind = 'flood' | 'lion' | 'checkpoint';
export type StreetEvent = 'crash' | 'fine' | null;

const KIND_OF: Partial<Record<Track, StreetKind>> = { monsoon: 'flood', festival: 'lion', night: 'checkpoint' };
const FIRST = 12;
const GAP = 18;
const RETRY = 3;
const FLOOD_T = 40;
const CHECK_T = 45;
const FLOOD_LEN = 22;
const FLOOD_WIDTH = 18;
export const FLOOD_SPEED = 4.5;
export const LION_SPEED = 1.6;
export const LION_RADIUS = 3.2;
const LION_HEAD = 1.5;
const LION_TAIL = 10.5;
const BIKE_R = 0.7;
const SLIDE = 6;
const CHECK_LEN = 3.5;
export const CHECK_SPEED = 8;
export const FINE = 8000;
const BAND = 9.5;

const ANNOUNCE: Record<StreetKind, [string, string]> = {
  flood: ['Monsoon flood! A street ahead is under water. Go around', 'The flood water drains away'],
  lion: ['Festival Eve! A lion dance is blocking a street. Go around', 'The lion dance moves on'],
  checkpoint: ['Police checkpoint ahead! Slow down to pass', 'The checkpoint packs up'],
};

function lionModel(head: number, body: number) {
  const legs = [-0.35, 0.35].flatMap((x) => [cyl(0.13, 0.8, 0x2b2b38, x, 0.4, 0.9), cyl(0.13, 0.8, 0x2b2b38, x, 0.4, -2)]);
  return model([
    bx(1.5, 1.2, 1.3, head, 0, 1.5, 1.1),
    bx(1.7, 0.3, 0.35, 0xf2c230, 0, 2.2, 1.2),
    sph(0.24, 0xffffff, 0.42, 1.75, 1.78),
    sph(0.24, 0xffffff, -0.42, 1.75, 1.78),
    sph(0.11, 0x1d1a18, 0.42, 1.75, 1.98),
    sph(0.11, 0x1d1a18, -0.42, 1.75, 1.98),
    bx(1.1, 0.35, 0.25, 0xf4f1e8, 0, 1.05, 1.78),
    cone(0.22, 0.6, 0xf2c230, 0, 2.6, 1.0),
    bx(1.3, 0.9, 2.8, body, 0, 1.25, -0.9),
    bx(1.4, 0.22, 2.9, 0xf4f1e8, 0, 0.72, -0.9),
    cone(0.2, 0.9, body, 0, 1.4, -2.5),
    ...legs,
  ]);
}

function person(x: number, z: number, shirt: number) {
  return [cyl(0.3, 1.1, shirt, x, 1.0, z), sph(0.24, 0xc68a5e, x, 1.78, z), cyl(0.12, 0.6, 0x2b2b38, x, 0.3, z)];
}

function crewModel() {
  return model([
    ...person(-2.4, -2, 0xc0262d),
    bx(0.08, 2.6, 0.08, 0x8a6a3a, -2.4, 1.3, -1.6),
    bx(0.05, 0.9, 1.3, 0xf2c230, -2.4, 2.2, -2.2),
    ...person(2.4, -2, 0xc0262d),
    bx(0.08, 2.6, 0.08, 0x8a6a3a, 2.4, 1.3, -1.6),
    bx(0.05, 0.9, 1.3, 0xd8312b, 2.4, 2.2, -2.2),
    cyl(0.75, 0.8, 0xc0262d, 0, 1.1, -8.6, Math.PI / 2),
    cyl(0.78, 0.08, 0xf2c230, 0, 1.1, -8.18, Math.PI / 2),
    bx(1.6, 0.2, 1.4, 0x5a3a22, 0, 0.55, -8.6),
    ...person(-1.4, -9.6, 0xf2c230),
    ...person(1.4, -9.6, 0xf2c230),
    ...person(0, -10, 0xd8312b),
  ]);
}

function checkpointModel() {
  const cones = [-6.4, 6.4].flatMap((x) => [-3, -1, 1, 3].map((z) => cone(0.3, 0.75, 0xff6a1a, x, 0.38, z)));
  return model([
    bx(11.5, 0.03, 0.45, 0xf4f1e8, 0, 0.03, CHECK_LEN),
    bx(11.5, 0.03, 0.45, 0xf4f1e8, 0, 0.03, -CHECK_LEN),
    ...cones,
    ...[-7.6, 7.6].flatMap((x) => [bx(0.2, 0.32, 3.4, 0xf4f1e8, x, 0.95, 0), bx(0.22, 0.12, 3.4, 0xd8312b, x, 0.95, 0), bx(0.14, 0.95, 0.14, 0x2b2b38, x, 0.47, -1.5), bx(0.14, 0.95, 0.14, 0x2b2b38, x, 0.47, 1.5)]),
    ...person(7.4, 4.6, 0x4f6b3a),
    cyl(0.27, 0.16, 0x2f4a2a, 7.4, 2.05, 4.6),
    bx(0.12, 2.6, 0.12, 0x2b2b38, -7.9, 1.3, 4.6),
  ]);
}

/** Level street events: a monsoon flood, a festival lion dance or a police checkpoint, one at a time. */
export class StreetEvents {
  kind: StreetKind | null = null;
  active = false;
  readonly mid = new THREE.Vector3();
  readonly axis = new THREE.Vector3(1, 0, 0);
  readonly tail = new THREE.Vector3();
  private dir = 1;
  private wait = FIRST;
  private time = 0;
  private life = 0;
  private inside = false;
  private fined = false;
  private splashed = false;
  private flood: THREE.Mesh;
  private lion = new THREE.Group();
  private lions: THREE.Mesh[];
  private check = new THREE.Group();
  private lamps: THREE.Mesh[];
  private v = new THREE.Vector3();
  private w = new THREE.Vector3();
  private loc = new THREE.Vector2();

  constructor(scene: THREE.Scene) {
    const water = new THREE.MeshStandardMaterial({ color: 0x3d6f8f, transparent: true, opacity: 0.72, roughness: 0.05, metalness: 0.2 });
    this.flood = new THREE.Mesh(new THREE.BoxGeometry(FLOOD_WIDTH, 0.26, FLOOD_LEN).translate(0, 0.13, 0), water);
    const mat = vertexMat();
    this.lions = [lionModel(0xd8312b, 0xf2c230), lionModel(0xf2c230, 0xd8312b)].map((g, k) => {
      const m = new THREE.Mesh(g, mat);
      m.position.z = -k * 4.6;
      m.castShadow = true;
      return m;
    });
    const crew = new THREE.Mesh(crewModel(), mat);
    crew.castShadow = true;
    this.lion.add(...this.lions, crew);
    const post = new THREE.Mesh(checkpointModel(), mat);
    this.lamps = [0xff2a3a, 0x2a6aff].map((c, k) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.3, 0.35), new THREE.MeshBasicMaterial({ color: c, fog: false }));
      m.position.set(-7.9 + (k ? 0.2 : -0.2), 2.75, 4.6);
      return m;
    });
    this.check.add(post, ...this.lamps);
    this.hide();
    scene.add(this.flood, this.lion, this.check);
  }

  /** Arms the event that belongs to a level track (none outside Monsoon Hour, Neon Night and Festival Eve). */
  reset(track: Track) {
    this.kind = KIND_OF[track] ?? null;
    this.wait = FIRST;
    this.hide();
  }

  private hide() {
    this.active = false;
    this.flood.visible = this.lion.visible = this.check.visible = false;
  }

  /** Starts the level's event on the road segment centered at mid along axis. */
  start(mid: THREE.Vector3, axis: THREE.Vector3, dir = 1) {
    if (!this.kind) return;
    this.mid.copy(mid);
    this.axis.copy(axis);
    this.dir = dir;
    this.active = true;
    this.time = 0;
    this.inside = this.fined = this.splashed = false;
    this.life = this.kind === 'flood' ? FLOOD_T : this.kind === 'checkpoint' ? CHECK_T : CELL / LION_SPEED;
    const yaw = Math.atan2(axis.x * dir, axis.z * dir);
    const obj = this.kind === 'flood' ? this.flood : this.kind === 'lion' ? this.lion : this.check;
    obj.position.copy(mid);
    obj.rotation.y = yaw;
    obj.scale.setScalar(1);
    obj.visible = true;
    this.place();
  }

  private choose(bike: THREE.Vector3, target: THREE.Vector3) {
    let best = Infinity;
    for (let i = 0; i <= GRID; i++) {
      for (let j = 0; j <= GRID; j++) {
        for (const [di, dj] of [[1, 0], [0, 1]]) {
          if (i + di > GRID || j + dj > GRID) continue;
          const m = nodePos(i, j, this.v).add(nodePos(i + di, j + dj, this.w)).multiplyScalar(0.5);
          const d = m.distanceTo(bike);
          const t = m.distanceTo(target);
          if (d < 40 || d > 140 || t < 30) continue;
          const score = d + t + Math.random() * 40;
          if (score < best) {
            best = score;
            this.mid.copy(m);
            this.axis.set(di, 0, dj);
          }
        }
      }
    }
    return best < Infinity;
  }

  private place() {
    if (this.kind !== 'lion') return;
    const along = -CELL / 2 + this.time * LION_SPEED;
    this.lion.position.copy(this.mid).addScaledVector(this.axis, along * this.dir);
    this.tail.copy(this.lion.position).addScaledVector(this.axis, -LION_TAIL * this.dir);
  }

  /** Local coordinates of p in the event frame: x along the road, y across it. */
  private local(p: THREE.Vector3, out: THREE.Vector2) {
    const dx = p.x - this.mid.x;
    const dz = p.z - this.mid.z;
    return out.set(dx * this.axis.x + dz * this.axis.z, dz * this.axis.x - dx * this.axis.z);
  }

  /** Pushes the bike out of the lion dance along its shallowest side and slides it off a head-on contact, so it is never pinned. */
  pushOut(bike: Bike, dt = 0) {
    const ux = this.axis.x * this.dir;
    const uz = this.axis.z * this.dir;
    const lx = bike.pos.x - this.tail.x;
    const lz = bike.pos.z - this.tail.z;
    const along = lx * ux + lz * uz;
    const across = lz * ux - lx * uz;
    const min = LION_RADIUS + BIKE_R;
    const len = LION_HEAD + LION_TAIL;
    const side = min - Math.abs(across);
    const front = len + min - along;
    const back = along + min;
    const depth = Math.min(side, front, back);
    if (depth <= 0) return false;
    const c = THREE.MathUtils.clamp(along, 0, len);
    const into = bike.vel.x * (lx - ux * c) + bike.vel.z * (lz - uz * c) < 0;
    if (depth === side) {
      const s = across < 0 ? -side : side;
      bike.pos.x -= uz * s;
      bike.pos.z += ux * s;
    } else {
      const s = depth === front ? front : -back;
      const slide = (across < 0 ? -SLIDE : SLIDE) * dt;
      bike.pos.x += ux * s - uz * slide;
      bike.pos.z += uz * s + ux * slide;
    }
    return into && bike.crashCooldown === 0 && bike.hit(0.35);
  }

  update(dt: number, bike: Bike, fares: Fares, traffic: Traffic): StreetEvent {
    if (!this.kind) return null;
    if (!this.active) {
      if ((this.wait -= dt) > 0) return null;
      if (!this.choose(bike.pos, fares.target())) {
        this.wait = RETRY;
        return null;
      }
      this.start(this.mid, this.axis, Math.random() < 0.5 ? 1 : -1);
      fares.say(ANNOUNCE[this.kind][0], 3.2);
      return null;
    }
    this.time += dt;
    if (this.time >= this.life) {
      this.hide();
      this.wait = GAP;
      fares.say(ANNOUNCE[this.kind][1], 2);
      return null;
    }
    const fade = Math.min(1, this.time, this.life - this.time);
    const loc = this.local(bike.pos, this.loc);
    if (this.kind === 'flood') {
      this.flood.scale.set(1, fade, 1);
      if (Math.abs(loc.x) >= FLOOD_LEN / 2 || Math.abs(loc.y) >= FLOOD_WIDTH / 2) return null;
      if (!this.splashed) {
        this.splashed = true;
        bike.shake(0.25);
        fares.say('Splash! Deep water', 1.4);
      }
      slowInFlood(bike, dt);
      return null;
    }
    if (this.kind === 'checkpoint') {
      this.check.scale.setScalar(fade);
      this.lamps.forEach((m, k) => (m.visible = Math.sin(this.time * 9) > 0 === (k === 0)));
      const inside = Math.abs(loc.x) < CHECK_LEN && Math.abs(loc.y) < BAND;
      if (inside && !this.fined && Math.abs(bike.speed) > CHECK_SPEED) {
        this.fined = true;
        const fine = Math.min(FINE, fares.cash);
        fares.cash -= fine;
        fares.say(`Speeding through the checkpoint! Police fine -${vnd(fine)}`, 2.4);
        this.inside = inside;
        return 'fine';
      }
      if (this.inside && !inside) {
        if (!this.fined) fares.say('Waved through. Nice and easy', 1.4);
        this.fined = false;
      }
      this.inside = inside;
      return null;
    }
    this.place();
    this.lion.scale.setScalar(fade);
    this.lions.forEach((m, k) => {
      m.position.y = Math.abs(Math.sin(this.time * 5 + k * 1.7)) * 0.35;
      m.rotation.y = Math.sin(this.time * 2.2 + k) * 0.35;
    });
    for (const v of traffic.list) {
      if (v.p.distanceTo(this.lion.position) < LION_TAIL + 4) v.nudge = 2.6;
    }
    return this.pushOut(bike, dt) ? 'crash' : null;
  }
}

/** Drags the bike speed down to a crawl in flood water; throttle still holds the crawl, so it never stalls. */
export function slowInFlood(bike: Bike, dt: number) {
  if (Math.abs(bike.speed) <= FLOOD_SPEED) return;
  const k = Math.min(1, dt * 5);
  const s = bike.speed;
  bike.speed += (Math.sign(s) * FLOOD_SPEED - s) * k;
  bike.vel.multiplyScalar(bike.speed / s);
}
