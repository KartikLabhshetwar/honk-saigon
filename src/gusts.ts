import * as THREE from 'three/webgpu';
import { vnd } from './fares';
import { mood } from './look';
import { Twist, type Stage } from './twist';

/** The wind of the storm in m/s, and how much a gust adds to it. */
const STORM = new THREE.Vector2(2.6, 1.2);
const GUST = 10;
/** How hard a gust pushes the bike, and how hard it tips everybody else, in m/s². */
const SHOVE = 6.5;
const TIPS = 11;
/** Seconds of calm between two gusts, of warning, and of blowing. */
const CALM = [5, 9];
const WARNS = 1.7;
const BLOWS = 2.6;
/** How much of its strength is there already while it warns. */
const HINT = 0.22;
/** How far a bike may drift, turn away or slow down and still have held the line, and what that pays. */
const LINE = { drift: 2, turn: 0.6, speed: 6 };
const HELD = 2000;
/** Seconds between two strikes of lightning, and from the light to its thunder. */
const STRIKES = [11, 20];
const DELAY = [0.4, 2.7];
/** How bright a strike is at which second. */
const FLASH = [[0, 1], [0.07, 0.12], [0.15, 0.8], [0.24, 0.3], [0.6, 0]];
const steady = matchMedia('(prefers-reduced-motion: reduce)').matches;
const between = ([from, to]: number[], chance: number) => from + (to - from) * chance;

/** A typhoon: gusts that push everybody across the street, and lightning. */
export class Gusts extends Twist {
  litter = 'torn' as const;
  private mode: 'calm' | 'warns' | 'blows' = 'calm';
  private left = CALM[0];
  private toward = new THREE.Vector3(1, 0, 0);
  /** How hard it blows, from 0 to 1, and how hard it is about to. */
  private force = 0;
  private want = 0;
  private playing = false;
  private from = 0;
  private yaw = 0;
  private holds = false;
  private time = 0;
  private strike = STRIKES[0] / 2;
  private flash = Infinity;
  private rolls = Infinity;

  enter() {
    this.rest();
    this.playing = false;
  }

  start() {
    this.rest();
    this.playing = true;
    this.tell('Steer into the gusts', 'warn');
  }

  leave({ bike, traffic, sfx }: Stage) {
    this.rest();
    this.playing = false;
    bike.push.set(0, 0, 0);
    traffic.wind.set(0, 0, 0);
    mood.bolt.value = 0;
    sfx.wind(0);
  }

  private rest() {
    this.mode = 'calm';
    this.left = CALM[0];
    this.want = 0;
    this.flash = this.rolls = Infinity;
    this.tell('');
  }

  update(dt: number, stage: Stage) {
    const { bike, rand } = stage;
    if (this.mode === 'blows') this.watch(stage);
    if ((this.left -= dt) <= 0) {
      if (this.mode === 'calm') this.warn(stage);
      else if (this.mode === 'warns') {
        Object.assign(this, { mode: 'blows', left: BLOWS, want: 1, from: bike.pos.dot(this.toward), yaw: bike.yaw, holds: true });
        this.tell(this.fromLeft(bike.yaw) ? 'Steer left!' : 'Steer right!', 'bad');
      } else {
        this.mode = 'calm';
        this.left = between(CALM, rand());
        this.want = 0;
        this.end(stage);
      }
    } else if (this.mode === 'calm' && this.left < CALM[0] - 2.5) this.tell('');
    stage.sfx.wind(0.3 + 0.7 * this.force);
  }

  /** Whether the wind comes from the left of somebody who faces that way. */
  private fromLeft(yaw: number) {
    return this.toward.x * Math.cos(yaw) - this.toward.z * Math.sin(yaw) < 0;
  }

  /** The next gust gathers: it will blow straight across the street that the bike is on. */
  private warn({ bike, rand }: Stage) {
    const side = rand() < 0.5 ? 1 : -1;
    if (Math.abs(Math.sin(bike.yaw)) > Math.SQRT1_2) this.toward.set(0, 0, side);
    else this.toward.set(side, 0, 0);
    this.mode = 'warns';
    this.left = WARNS;
    this.want = HINT;
    this.tell(`Gust from the ${this.fromLeft(bike.yaw) ? 'left' : 'right'}`, 'warn');
  }

  private watch({ bike }: Stage) {
    const turn = bike.yaw - this.yaw;
    if (bike.speed < LINE.speed || bike.crashT > 0 || Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) > LINE.turn) this.holds = false;
  }

  private end({ bike, fares, boost, sfx }: Stage) {
    if (!this.holds || Math.abs(bike.pos.dot(this.toward) - this.from) > LINE.drift) return this.tell('');
    fares.cash += HELD;
    boost.add('near');
    sfx.chainCash();
    this.tell(`You held the line! +${vnd(HELD)}`, 'good');
  }

  look(dt: number, { bike, traffic, sfx, rand }: Stage) {
    this.time += dt;
    const want = this.playing ? this.want : 0.3 + 0.3 * Math.sin(this.time * 0.5);
    this.force += (want - this.force) * Math.min(1, dt * (want > this.force ? 3.4 : 1.6));
    const { force, toward } = this;
    this.air.set(STORM.x + toward.x * GUST * force, STORM.y + toward.z * GUST * force);
    this.fill = 0.3 + 0.7 * force;
    traffic.wind.copy(toward).multiplyScalar(TIPS * force);
    bike.push.copy(toward).multiplyScalar(this.playing ? SHOVE * force : 0);
    if ((this.strike -= dt) <= 0) {
      this.strike = between(STRIKES, rand());
      this.flash = 0;
      this.rolls = between(DELAY, rand());
    }
    if (this.playing && this.rolls < Infinity && (this.rolls -= dt) <= 0) {
      this.rolls = Infinity;
      sfx.thunder(0.35 + 0.65 * rand());
    }
    this.flash += dt;
    mood.bolt.value = steady ? 0 : glare(this.flash);
  }
}

/** How bright a strike still is after so many seconds. */
function glare(t: number) {
  const i = FLASH.findIndex(([at]) => at > t);
  if (i < 1) return 0;
  const [[a, from], [b, to]] = [FLASH[i - 1], FLASH[i]];
  return from + ((to - from) * (t - a)) / (b - a);
}
