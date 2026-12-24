import * as THREE from 'three/webgpu';
import type { Assets } from './assets';
import type { Bike } from './bike';
import { Checkpoint, CHECK_LEN, CHECK_SPEED } from './checkpoint';
import { CELL, lineAt, nodePos } from './city';
import { vnd, type Fares } from './fares';
import { Flood, FLOOD_SPEED } from './flood';
import type { Track } from './levels';
import { LionDance, LION_SPEED } from './liondance';
import { mood } from './look';
import { rampOn } from './ramps';
import { present } from './rig';
import { steady, type Show } from './show';
import type { Traffic } from './traffic';

export type StreetKind = 'flood' | 'lion' | 'checkpoint';
export type StreetEvent = 'crash' | 'warning' | 'fine' | null;

const KIND_OF: Partial<Record<Track, StreetKind>> = { monsoon: 'flood', storm: 'flood', festival: 'lion', night: 'checkpoint' };
const FIRST = 12;
const GAP = 18;
const RETRY = 3;
const FLOOD_T = 40;
const CHECK_T = 45;
const FLOOD_LEN = 22;
const FLOOD_WIDTH = 18;
export const LION_RADIUS = 3.2;
const LION_HEAD = 1.5;
const LION_TAIL = 10.5;
const BIKE_R = 0.7;
const SLIDE = 6;
export const FINE = 8000;
const BAND = 9.5;
/** From how far a police officer whistles at a bike that comes too fast. */
const EARSHOT = 38;
const OFFSTAGE = new THREE.Vector3(0, -60, 2000);
/** How many crossings around the bike it may happen between. */
const AROUND = 3;

const ANNOUNCE: Record<StreetKind, [string, string]> = {
  flood: ['Monsoon flood! A street ahead is under water. Go around', 'The flood water drains away'],
  lion: ['Festival Eve! A lion dance is blocking a street. Go around', 'The lion dance moves on'],
  checkpoint: ['Police checkpoint ahead! Slow down to pass', 'The checkpoint packs up'],
};

/** Level street events: a monsoon flood, a festival lion dance or a police checkpoint, one at a time. */
export class StreetEvents {
  kind: StreetKind | null = null;
  active = false;
  /** Whether the bike is in the flood. */
  wading = false;
  readonly mid = new THREE.Vector3();
  readonly axis = new THREE.Vector3(1, 0, 0);
  readonly tail = new THREE.Vector3();
  private dir = 1;
  private wait = FIRST;
  /** Seconds since the event began. */
  time = 0;
  private life = 0;
  private inside = false;
  private fined = false;
  private splashed = false;
  private scene: THREE.Scene;
  private shows: Record<StreetKind, Show>;
  private rehearsed = new Set<StreetKind>();
  private v = new THREE.Vector3();
  private w = new THREE.Vector3();
  private loc = new THREE.Vector2();

  constructor(scene: THREE.Scene, assets: Assets, coarse = false) {
    this.scene = scene;
    this.shows = { flood: new Flood(coarse), lion: new LionDance(assets, coarse), checkpoint: new Checkpoint(assets, coarse) };
  }

  /** Arms the event that belongs to a level track (none outside Monsoon Hour, Neon Night and Festival Eve). */
  reset(track: Track | null) {
    this.kind = (track && KIND_OF[track]) ?? null;
    this.wait = FIRST;
    this.hide();
  }

  /** Draws the level's event once out of sight, so that the picture does not freeze when it comes. */
  async rehearse(bike: Bike, traffic: Traffic) {
    if (!this.kind || this.rehearsed.has(this.kind)) return;
    this.rehearsed.add(this.kind);
    const show = this.shows[this.kind];
    const culled: THREE.Object3D[] = [];
    show.group.traverse((o) => o.frustumCulled && culled.push(o));
    for (const o of culled) o.frustumCulled = false;
    show.group.position.copy(OFFSTAGE);
    show.begin();
    show.update(0, 0, bike, traffic);
    present(show.group, this.scene, true);
    await steady();
    for (const o of culled) o.frustumCulled = true;
    if (!this.active) present(show.group, this.scene, false);
  }

  private hide() {
    this.active = this.wading = false;
    mood.flash.value.setRGB(0, 0, 0);
    for (const { group } of Object.values(this.shows)) present(group, this.scene, false);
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
    const show = this.shows[this.kind];
    show.group.position.copy(mid);
    show.group.rotation.y = Math.atan2(axis.x * dir, axis.z * dir);
    this.place();
    show.begin();
    present(show.group, this.scene, true);
  }

  private choose(bike: THREE.Vector3, target: THREE.Vector3) {
    let best = Infinity;
    const [ci, cj] = [lineAt(bike.x), lineAt(bike.z)];
    for (let i = ci - AROUND; i <= ci + AROUND; i++) {
      for (let j = cj - AROUND; j <= cj + AROUND; j++) {
        for (const [di, dj] of [[1, 0], [0, 1]]) {
          const m = nodePos(i, j, this.v).add(nodePos(i + di, j + dj, this.w)).multiplyScalar(0.5);
          const d = m.distanceTo(bike);
          const t = m.distanceTo(target);
          if (d < 40 || d > 140 || t < 30 || rampOn(m.x, m.z)) continue;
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
    const { position } = this.shows.lion.group;
    const along = -CELL / 2 + this.time * LION_SPEED;
    position.copy(this.mid).addScaledVector(this.axis, along * this.dir);
    this.tail.copy(position).addScaledVector(this.axis, -LION_TAIL * this.dir);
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

  /** Lets a running event go on, also while nobody plays, until its time is up. */
  go(dt: number, bike: Bike, traffic: Traffic) {
    if (!this.kind || !this.active) return;
    this.time += dt;
    if (this.time >= this.life) {
      this.hide();
      this.wait = GAP;
      return;
    }
    this.place();
    this.shows[this.kind].update(dt, Math.min(1, this.time, this.life - this.time), bike, traffic);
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
    this.go(dt, bike, traffic);
    if (!this.active) {
      fares.say(ANNOUNCE[this.kind][1], 2);
      return null;
    }
    const loc = this.local(bike.pos, this.loc);
    if (this.kind === 'flood') {
      this.wading = Math.abs(loc.x) < FLOOD_LEN / 2 && Math.abs(loc.y) < FLOOD_WIDTH / 2;
      if (!this.wading) return null;
      if (!this.splashed) {
        this.splashed = true;
        bike.shake(0.25);
        fares.say('Splash! Deep water', 1.4);
      }
      slowInFlood(bike, dt);
      return null;
    }
    if (this.kind === 'checkpoint') {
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
      const coming = loc.x * (bike.vel.x * this.axis.x + bike.vel.z * this.axis.z) < 0;
      return coming && bike.speed > CHECK_SPEED && Math.abs(loc.x) < EARSHOT && Math.abs(loc.y) < BAND ? 'warning' : null;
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
