import * as THREE from 'three/webgpu';
import { CELL, lineAt, nodePos } from './city';
import { vnd, type Pillion } from './fares';
import { length, remaining, rounded, route, walk, type Place } from './nav';
import type { Traffic } from './traffic';
import { Twist, type Stage } from './twist';
import { Waypoint } from './waypoint';

const NAME = 'Khoa';
const BOUNTY = 4000;
const COLOR = 0xff5a3c;
const DOT = '#ff7d62';
/** How a good rider gets to a customer: metres a second on the way and seconds for the stop. */
const PAR = { pace: 11.5, stop: 3 };
/** How much longer Khoa takes than that: for the first customer, less for every further one, and never less than this. */
const SLACK = { first: 1.6, less: 0.06, least: 1.2 };
/** How fast he may ride in m/s, and how much of that corners and traffic leave him. */
const PACE = { least: 6, usual: 10.5, most: 14.5 };
const REAL = 0.91;
/** How near he has to stop to a customer, and how near the player must be so that he keeps his hands off. */
const REACHED = 2.6;
const MINE = 9;
/** From this far away nobody sees him being moved. */
const UNSEEN = 75;
/** How far behind the middle of his scooter his passenger sits. */
const SEAT = 0.42;
/** Seconds that he takes a customer away for, and at the most. */
const AWAY = 8;
const LONGEST = 24;
const CHEEKY = ['Too slow, my friend!', 'Thanks, I needed that one!', 'See you at the next corner!'];
const SORE = ['The next one is mine!', 'I had a red light!', 'Fine. Best of three!'];
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;
/** How many crossings away he rides off to, and from how many of them around a customer he may come. */
const OFF = 5;

/** Khoa, who rides for the same customers as the player. */
export class Rival extends Twist {
  private mark: Waypoint;
  private seat!: Pillion;
  private mode: 'idle' | 'race' | 'load' | 'away' = 'idle';
  private seen: object | null = null;
  private races = 0;
  /** Seconds until he gets going, until he should be there, and since he left with a customer. */
  private rests = 0;
  private due = 0;
  private away = 0;
  private friend = '';
  /** Seconds that the latest news stay up. */
  private news = 0;

  constructor(scene: THREE.Scene) {
    super();
    this.mark = new Waypoint(scene, 1.35, 9);
    this.mark.hide();
  }

  enter({ traffic }: Stage) {
    const { guest } = traffic;
    this.seat = {
      get yaw() {
        return guest.yaw;
      },
      get speed() {
        return guest.speed;
      },
      seatPos: (out) => out.set(guest.p.x - Math.sin(guest.yaw) * SEAT, 0, guest.p.z - Math.cos(guest.yaw) * SEAT),
    };
    traffic.invite(true);
    this.rest(traffic);
  }

  start({ traffic }: Stage) {
    this.races = 0;
    this.seen = null;
    this.rest(traffic);
  }

  leave({ traffic, fares }: Stage) {
    fares.letGo();
    traffic.invite(false);
    this.rest(traffic);
  }

  /** Sends him back into the traffic. */
  private rest({ guest }: Traffic) {
    this.mode = 'idle';
    this.news = 0;
    this.tell('');
    guest.errand = null;
    guest.base = 9;
    this.dots = [];
    this.mark.hide();
  }

  private say(text: string, tone: Twist['tone'], seconds: number) {
    this.tell(text, tone);
    this.news = seconds;
  }

  update(dt: number, stage: Stage) {
    const { bike, fares, traffic } = stage;
    const { guest } = traffic;
    this.news = Math.max(0, this.news - dt);
    if (this.mode === 'race' && fares.phase === 'riding') this.beaten(stage);
    if (fares.phase === 'waiting' && fares.pickup !== this.seen) {
      this.seen = fares.pickup;
      if (this.mode === 'idle') this.challenge(stage);
    }
    if (this.mode === 'race') this.race(dt, stage);
    else if (this.mode === 'load' && fares.gone) {
      this.mode = 'away';
      this.away = 0;
      const [i, j] = (['x', 'z'] as const).map((k) => lineAt(guest.p[k]) + (guest.p[k] < bike.pos[k] ? -OFF : OFF));
      traffic.send(nodePos(i, j), PACE.usual);
    } else if (this.mode === 'away' && (this.away += dt) > AWAY && (!guest.seen || this.away > LONGEST)) {
      fares.letGo();
      this.rest(traffic);
    }
    if (this.mode !== 'race' && this.news === 0) this.tell(this.mode === 'idle' ? '' : `${NAME} is busy with ${this.friend}`);
  }

  look(_dt: number, { traffic: { guest } }: Stage) {
    if (this.mode === 'idle') return;
    this.dots = [{ x: guest.p.x, z: guest.p.z, color: DOT }];
    this.mark.show(guest.p, COLOR);
  }

  /** A new customer waits: he sets out for them too, from somewhere that makes it a close thing. */
  private challenge({ bike, fares, traffic }: Stage) {
    if (fares.requested) return this.say(`${fares.name} waits only for you`, 'good', 4);
    const { curb } = fares.pickup;
    const { guest } = traffic;
    const par = length(route(bike.pos, curb, bike.yaw)) / PAR.pace + PAR.stop;
    this.due = par * Math.max(SLACK.least, SLACK.first - SLACK.less * this.races++);
    if (!guest.seen || guest.p.distanceTo(bike.pos) > UNSEEN) this.place(traffic, bike.pos, curb, this.due * PACE.usual * REAL);
    this.rests = Math.max(0, this.due - length(route(guest.p, curb, guest.yaw)) / (PACE.least * REAL));
    this.mode = 'race';
    this.say(`${NAME} wants ${fares.name} too`, 'warn', 2.6);
  }

  /** Moves him, out of sight, to where his way to the customer is about so long. */
  private place(traffic: Traffic, eye: THREE.Vector3, curb: Place, want: number) {
    const [node, back] = [new THREE.Vector3(), new THREE.Vector3()];
    let best = Infinity;
    let spot: [number, number, number] | null = null;
    const [ci, cj] = [lineAt(curb.x), lineAt(curb.z)];
    for (let i = ci - OFF; i <= ci + OFF; i++) {
      for (let j = cj - OFF; j <= cj + OFF; j++) {
        DIRS.forEach(([dx, dz], dir) => {
          nodePos(i, j, node);
          nodePos(i - dx, j - dz, back);
          const left = walk(node, curb);
          if (walk(back, curb) <= left || back.lerp(node, 0.5).distanceTo(eye) < UNSEEN) return;
          const off = Math.abs(CELL / 2 + left - want);
          if (off >= best) return;
          best = off;
          spot = [i, j, dir];
        });
      }
    }
    if (spot) traffic.drop(...(spot as [number, number, number]), CELL / 2);
  }

  private race(dt: number, stage: Stage) {
    const { bike, fares, traffic } = stage;
    const { guest } = traffic;
    const { curb } = fares.pickup;
    this.due -= dt;
    const his = remaining(guest.p, route(guest.p, curb, guest.yaw));
    if (this.rests > 0) this.rests -= dt;
    else if (!guest.errand) traffic.send(curb, THREE.MathUtils.clamp(his / Math.max(1, this.due) / REAL, PACE.least, PACE.most));
    if (guest.speed < 1 && walk(guest.p, curb) < REACHED && bike.pos.distanceTo(curb) > MINE) return this.grab(stage);
    if (this.news > 0) return;
    const ahead = his < remaining(bike.pos, route(bike.pos, curb, bike.yaw));
    this.tell(`${NAME} has ${rounded(his)} m to go`, ahead ? 'bad' : '');
  }

  private grab({ bike, fares, traffic, sfx }: Stage) {
    const { name } = fares;
    this.friend = name;
    traffic.send(fares.pickup.curb, 0);
    fares.lose(this.seat, bike);
    fares.say(`${NAME} took ${name}. Somebody else is waving`, 2.6);
    sfx.chime(false);
    this.seen = fares.pickup;
    this.mode = 'load';
    this.say(`${NAME}: ${CHEEKY[this.races % CHEEKY.length]}`, 'bad', 4);
  }

  private beaten({ fares, traffic, run, boost, sfx }: Stage) {
    fares.cash += BOUNTY;
    run.feat('rival');
    boost.add('rival');
    sfx.chainCash();
    this.rest(traffic);
    this.say(`You beat ${NAME}! +${vnd(BOUNTY)}. "${SORE[this.races % SORE.length]}"`, 'good', 3.6);
  }
}
