import * as THREE from 'three/webgpu';
import type { Assets } from './assets';
import { groundHeight } from './city';
import { PILLION_SEAT, Upright } from './motion';
import { PERSONAS, type Mood, type PersonaId } from './personas';
import { present, type Rig } from './rig';

interface Actor {
  rig: Rig;
  body: Upright;
}

/** Turns an object toward a heading and returns how far it still has to go. */
export function turn(obj: THREE.Object3D, target: number, k: number) {
  const d = target - obj.rotation.y;
  const left = Math.atan2(Math.sin(d), Math.cos(d));
  obj.rotation.y += left * Math.min(1, k);
  return left;
}

/** One of the regular customers on foot: whoever is shown can wait, wave, walk and climb on or off the bike. */
export class Figure {
  group = new THREE.Group();
  private actors = new Map<PersonaId, Actor>();
  private actor!: Actor;
  private mood: Mood = 'neutral';
  private lift = 0;
  private at = new THREE.Vector3();

  constructor(assets: Assets) {
    for (const p of PERSONAS) {
      const rig = assets.rig(assets.personas[p.id]);
      this.actors.set(p.id, { rig, body: new Upright(rig) });
    }
    this.show(PERSONAS[0].id);
  }

  show(id: PersonaId) {
    for (const [k, a] of this.actors) present(a.rig.group, this.group, k === id);
    this.actor = this.actors.get(id)!;
    this.actor.body.settle();
    this.actor.rig.setMood(this.mood);
    this.carry(true);
  }

  setMood(mood: Mood) {
    if (mood === this.mood) return;
    this.mood = mood;
    this.actor.rig.setMood(mood);
  }

  private carry(on: boolean) {
    if (this.actor.rig.prop) this.actor.rig.prop.visible = on;
  }

  /** Stands or walks: speed is in m/s, wave and fidget go from 0 to 1, gaze is where the head turns first. */
  stand(dt: number, speed: number, wave: number, fidget: number, gaze = 0, turning = 0) {
    const { rig, body } = this.actor;
    Object.assign(body, { speed, wave, fidget, gaze, turning });
    this.group.getWorldPosition(this.at);
    this.lift += (groundHeight(this.at.x, this.at.z) - this.lift) * Math.min(1, dt * 14);
    rig.group.position.y = this.lift;
    this.carry(true);
    body.update(dt);
  }

  /** Climbs onto the pillion seat as k goes from 0 to 1, or off it in reverse; from is the side they stand on. */
  mount(dt: number, k: number, from: number) {
    this.lift = 0;
    this.actor.rig.group.position.y = 0;
    this.carry(k < 0.25);
    this.actor.body.mount(dt, PILLION_SEAT, k, from);
  }
}
