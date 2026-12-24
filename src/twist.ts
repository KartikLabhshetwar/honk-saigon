import * as THREE from 'three/webgpu';
import type { Sfx } from './audio';
import type { Bike } from './bike';
import type { Boost } from './boost';
import type { Fares } from './fares';
import type { Run } from './goals';
import type { Litter } from './look';
import type { Place } from './nav';
import type { Party } from './party';
import type { Traffic } from './traffic';

/** What the rule of a level can see and change. */
export interface Stage {
  readonly bike: Bike;
  readonly fares: Fares;
  readonly traffic: Traffic;
  readonly boost: Boost;
  readonly party: Party;
  readonly sfx: Sfx;
  readonly camera: THREE.PerspectiveCamera;
  readonly run: Run;
  /** Seconds left in the shift, without end on a free ride, and the cash that clears it. */
  readonly clock: number;
  readonly goal: number;
  /** Chance, which is the same for every rider on the daily shift. */
  readonly rand: () => number;
}

/** A place that is marked on the street map. */
export interface Dot extends Place {
  color: string;
}

/** The rule that only one level has. */
export class Twist {
  /** What it has to tell just now, and in which mood. */
  note = '';
  tone: '' | 'good' | 'warn' | 'bad' = '';
  dots: Dot[] = [];
  /** The wind in m/s along x and z, and what flies in it: how much of that, from 0 to 1. */
  readonly air = new THREE.Vector2(1.3, 0.6);
  litter: Litter = 'leaves';
  fill = 1;

  /** Dresses the street, also behind the start screen. */
  enter(_stage: Stage) {}

  /** A shift begins. */
  start(_stage: Stage) {}

  update(_dt: number, _stage: Stage) {}

  /** The player honks. */
  honk(_stage: Stage) {}

  /** Puts what belongs to it in its place for this frame. */
  look(_dt: number, _stage: Stage) {}

  /** Leaves the street as it was. */
  leave(_stage: Stage) {}

  protected tell(note: string, tone: Twist['tone'] = '') {
    this.note = note;
    this.tone = tone;
  }
}
