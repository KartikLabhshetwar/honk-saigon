import * as THREE from 'three/webgpu';
import { deckAt, putBeside, type Deck } from './ramps';

const GRAVITY = 11;
/** The fastest that a ramp throws a bike upwards, in m/s. */
const THROW = 5.4;
const HOP = 1.2;
/** How far the boards may drop away under the wheels before these hang in the air. */
const SAG = 0.05;

export type Touch = 'launch' | 'land' | 'bump';

/** Takes the wheels up a ramp, through the air and back to the road. */
export class Flight {
  /** Metres between the road and the wheels. */
  high = 0;
  /** Metres a second upwards. */
  rise = 0;
  /** Seconds in the air so far, 0 on the ground. */
  air = 0;
  /** How long the last flight was, and how hard it ended in m/s. */
  flown = 0;
  fall = 0;
  slope = 0;
  private deck: Deck = { high: 0, slope: 0, beside: null };

  reset() {
    this.high = this.rise = this.air = this.flown = this.fall = this.slope = 0;
    this.deck.beside = null;
  }

  update(dt: number, pos: THREE.Vector3, vel: THREE.Vector3): Touch | null {
    const wall = this.deck.beside;
    const deck = deckAt(pos.x, pos.z, this.deck);
    const fly = this.high + (this.rise - GRAVITY * dt) * dt;
    if (this.air > 0 || fly > deck.high + (this.rise > HOP ? 0 : SAG)) {
      const first = this.air === 0;
      this.air += dt;
      this.rise -= GRAVITY * dt;
      this.high = Math.max(fly, deck.high);
      this.slope = 0;
      if (fly > deck.high) return first && this.rise > HOP ? 'launch' : null;
      this.flown = this.air;
      this.fall = -this.rise;
      this.air = this.rise = 0;
      return 'land';
    }
    if (wall && deck.high > 0) {
      putBeside(pos, wall);
      deck.beside = wall;
      return 'bump';
    }
    this.high = deck.high;
    this.slope = deck.slope;
    const climb = deck.slope * (Math.abs(vel.z) > Math.abs(vel.x) ? vel.z : vel.x);
    this.rise = deck.slope ? Math.min(THROW, climb) : Math.max(0, this.rise - GRAVITY * dt);
    return null;
  }
}
