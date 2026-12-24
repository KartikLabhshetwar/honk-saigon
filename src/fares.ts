import * as THREE from 'three/webgpu';
import { collideCity, nearestDoor, randomSpot, type Spot } from './block';
import { CRAWL, type Bike } from './bike';
import type { Assets } from './assets';
import { Figure, turn } from './anim';
import { Regulars } from './regulars';
import { DRIVER, PERSONAS, type Mood, type Persona, type PersonaId } from './personas';
import { Waypoint } from './waypoint';
import { CARGO, MODIFIER_TAG, RUSH_TIME, STOP_TIME, THRILLS, rollModifier, tipFactor, type Modifier } from './modifiers';

const PLACES = ['Ben Thanh Market', 'the Opera House', 'Bui Vien Street', 'the Flower Market', 'the River Ferry', 'the Old Post Office', 'the Jade Pagoda', 'the Night Market', 'the Bus Station', 'the Fabric Market', 'the Riverside Park', 'Chinatown'];
const BASE_FARE = 12000;
const PER_METER = 150;
const MAX_TIP = 25000;
/** How far the ring reaches, and how near somebody who stands still may be outside of it, say across the street. */
const RING = 5.5;
const NEARBY = 10;
/** Speeds in m/s: at rest, slow enough for a perfect stop, and slow enough to be met on the roll. */
const RESTS = 1.2;
const SLOW = 3.5;
const ROLLS = 6;
/** Seconds at rest outside of the ring, and of slow riding about inside it, until that counts as a stop. */
const MOMENT = 0.35;
const LINGER = 1.2;
/** How close to the middle of the ring a stop has to be to count as perfect, and what that pays. */
const PERFECT = 2.2;
export const PERFECT_PAY = 3000;
const STROLL = 1.35;
const MOUNT_T = 0.75;
const SEATED = MOUNT_T * 0.25;
const LEAVE_T = 9;
const LOOK_BACK = [1.2, 2.9];
const BESIDE = 0.62;
const CHASE = 16;
const TO_KERB = 1.05;
const KERB_WALK = 3.5;
const BOARD_T = MOUNT_T + 1;
const MOOD_T = 2.6;
const REACT_GAP = 5;
const THOUGHT_GAP = 14;
const FAST = 14;
const DAWDLE = 4;
const CALL_TIP = 1.5;
const CALL_COLOR = 0x5fa8ff;
const PICK_COLOR = 0xffab3d;
const DROP_COLOR = 0x4fe39a;

export type FareEvent = 'pickup' | 'stop' | 'drop' | 'fail' | 'slow';

/** Somebody with a free seat behind them. */
export interface Pillion {
  yaw: number;
  speed: number;
  seatPos(out: THREE.Vector3): THREE.Vector3;
}

/** How far a climb onto a back seat has got: the seconds left and the side it is done from. */
type Climb = [left: number, from: number];

export const vnd = (n: number) => `${Math.round(n).toLocaleString('en-US')} VND`;
const pick = <T,>(a: T[], rand = Math.random) => a[Math.floor(rand() * a.length)];
const tier = <T,>(a: T[], stage: number) => a[Math.min(stage, a.length - 1)];
const hurry = (bike: Pillion) => 1 + Math.max(0, Math.abs(bike.speed) - 1) * 0.4;
const manhattan = (a: THREE.Vector3, b: THREE.Vector3) => Math.abs(a.x - b.x) + Math.abs(a.z - b.z);
/** The heading of the traffic that passes a spot on its own side of the street. */
const inFlow = (s: Spot) => s.facing - Math.PI / 2;

export class Fares {
  phase: 'waiting' | 'riding' = 'waiting';
  cash = 0;
  rides = 0;
  combo = 0;
  crashes = 0;
  meter = 0;
  rideLeft = 0;
  rideLimit = 0;
  persona: Persona = PERSONAS[0];
  speaker: Persona = PERSONAS[0];
  place = '';
  modifier: Modifier | null = null;
  stop: Spot | null = null;
  stopPlace = '';
  toast = '';
  toastTime = 0;
  speech = '';
  speechTime = 0;
  talkCount = 0;
  thought = '';
  thoughtTime = 0;
  mood: Mood = 'neutral';
  agitation = 0;
  promoted = false;
  requested = false;
  patience = 1;
  thrill = 0;
  /** Close calls, jumps and honks on this ride. */
  thrills = 0;
  honks = 0;
  /** Whether the last stop was right in the middle of the ring. */
  perfect = false;
  /** What every fare is multiplied with just now. */
  bonus = 1;
  lastPay = { fare: 0, tip: 0 };
  readonly driver = DRIVER;
  readonly regulars = new Regulars();
  pickup!: Spot;
  dest!: Spot;
  private customer = new THREE.Group();
  private figure: Figure;
  private leaver: Figure;
  readonly waypoint: Waypoint;
  private bike: Bike | null = null;
  private clock = 0;
  private hintCooldown = 0;
  private moodHeld: Mood = 'neutral';
  private moodTime = 0;
  private queue: string[] = [];
  private queueGap = 0;
  private lastLine = '';
  private reactIn = 0;
  private storyIn = 0;
  private story = 0;
  private chapter: number | null = null;
  private fx = this.regulars.effects();
  private ping = '';
  private fastTime = 0;
  private slowTime = 0;
  private honkHeat = 0;
  private hurried = false;
  private waitTime = 0;
  private passHeat = 0;
  private passCool = 0;
  private wave = 0;
  private thoughtIn = 0;
  private pendingThought = '';
  private board = 0;
  private boardFrom = 1;
  private pace = 0;
  private leave = 0;
  private leaveWave = false;
  private leaveDir = new THREE.Vector3();
  private leaveFrom = 1;
  /** The customer who went with somebody else. */
  private taken: { by: Pillion; climb: Climb; pace: number } | null = null;
  private tread = 0;
  /** How near this slow roll through the ring came to its middle, and how long the bike has been slow at the stop. */
  private closest = Infinity;
  private slowFor = 0;
  private v1 = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  private v3 = new THREE.Vector3();
  private rand = Math.random;

  constructor(scene: THREE.Scene, assets: Assets) {
    this.figure = new Figure(assets);
    this.leaver = new Figure(assets);
    this.leaver.group.visible = false;
    this.customer.add(this.figure.group);
    this.showCustomer(this.persona.id);

    this.waypoint = new Waypoint(scene);
    scene.add(this.customer, this.leaver.group);
  }

  /** Someone is climbing on or off: the driver waits for them and the shift clock stands still. */
  get holding() {
    return this.board > SEATED || this.leave > LEAVE_T - MOUNT_T;
  }

  get name() {
    return this.persona.name;
  }

  /** Relationship stage of the current customer, from 0 (stranger) up to the top tier in STAGE_RIDES. */
  get stage() {
    return this.regulars.stage(this.persona.id);
  }

  /** Whoever is talking, or else the current customer. */
  get shown() {
    return this.speechTime > 0 ? this.speaker : this.persona;
  }

  get stageLabel() {
    return this.shown.stages[this.regulars.stage(this.shown.id)];
  }

  get memory() {
    return this.regulars.get(this.persona.id);
  }

  /** HUD goal line for the current ride, tagged with its modifier. */
  get rideGoal() {
    const count = this.modifier === 'thrill' ? ` ${Math.min(this.thrills, THRILLS)}/${THRILLS}` : '';
    const kept = this.modifier !== 'quiet' || this.honks === 0;
    const tag = this.modifier && kept ? `${MODIFIER_TAG[this.modifier]}${count} · ` : '';
    return `${tag}Take ${this.name} to ${this.stop ? `${this.stopPlace}, then ${this.place}` : this.place}`;
  }

  /** Portrait URL for whoever is shown, matching their mood. */
  get portrait() {
    return `${import.meta.env.BASE_URL}portraits/${this.shown.id}${this.mood === 'neutral' ? '' : `_${this.mood}`}.webp`;
  }

  /** Starts a shift; a seeded rand makes every pickup, customer and destination repeatable. */
  reset(from: THREE.Vector3, patience: number, rand = Math.random) {
    this.rand = rand;
    if (rand !== Math.random) this.persona = PERSONAS[0];
    Object.assign(this, { cash: 0, rides: 0, combo: 0, crashes: 0, meter: 0, toast: '', toastTime: 0, speech: '', speechTime: 0, patience, thought: '', thoughtTime: 0, promoted: false });
    this.queue.length = 0;
    this.board = this.leave = this.moodTime = this.thoughtIn = 0;
    this.pendingThought = this.ping = '';
    this.taken = null;
    this.leaver.group.visible = false;
    this.spawnCustomer(from, 0);
    this.think(DRIVER.thoughts.start, true);
  }

  showCustomer(id: PersonaId) {
    this.figure.show(id);
  }

  say(text: string, time = 2.6) {
    this.toast = text;
    this.toastTime = time;
  }

  talk(lines: string[], time = 3.2) {
    let line = pick(lines);
    if (line === this.lastLine && lines.length > 1) line = lines[(lines.indexOf(line) + 1) % lines.length];
    this.line(line, time);
  }

  /** Shows an inner-monologue line from the driver, rate limited unless forced. */
  think(lines: string[], force = false, name = '') {
    if (!force && this.thoughtIn > 0) return;
    this.thoughtIn = THOUGHT_GAP;
    this.thought = pick(lines).replace('{name}', name);
    this.thoughtTime = 3.2;
    this.pendingThought = this.thought;
  }

  setMood(mood: Mood, time = MOOD_T) {
    this.moodHeld = mood;
    this.moodTime = time;
    this.mood = mood;
  }

  onNearMiss() {
    this.dare(this.persona.lines.nearMiss, DRIVER.thoughts.nearMiss);
  }

  onJump() {
    this.dare(this.persona.lines.jump, DRIVER.thoughts.jump);
  }

  /** The passenger takes a close call or a jump the way they take speed. */
  private dare(lines: string[], alone: string[]) {
    if (this.phase !== 'riding' || this.board > 0) {
      this.think(alone);
      return;
    }
    const fun = this.persona.speedLover || this.modifier === 'thrill';
    this.thrill = fun ? Math.min(0.6, this.thrill + 0.12) : Math.max(-0.3, this.thrill - 0.06);
    this.bike?.react(fun ? 'cheer' : 'flinch');
    this.react(lines, fun ? 'happy' : 'scared');
    this.thrills++;
    if (this.modifier === 'thrill' && this.thrills === THRILLS) this.say(`That was the third one! ${this.name} doubles your tip`, 2.2);
  }

  onHonk() {
    if (this.phase !== 'riding' || this.board > 0) return;
    const p = this.persona;
    if (this.modifier === 'quiet' && this.honks++ === 0) {
      this.say('You honked! The extra tip is gone', 2);
      this.react(['I said no honking!'], p.temper, true);
      return;
    }
    if (p.id === 'tourist') this.thrill = Math.min(0.6, this.thrill + 0.03);
    this.honkHeat += 1;
    if (this.honkHeat >= 2.5) {
      this.honkHeat = 0;
      if (p.id === 'tourist') this.bike?.react('cheer');
      this.react(p.lines.honk, p.id === 'tourist' ? 'happy' : p.id === 'business' ? 'angry' : 'neutral');
    }
  }

  onWeather(raining: boolean) {
    this.think(raining ? DRIVER.thoughts.rain : DRIVER.thoughts.dry, true);
  }

  private line(text: string, time: number) {
    this.speech = text;
    this.speechTime = time;
    this.speaker = this.persona;
    this.lastLine = text;
    this.talkCount++;
  }

  private react(lines: string[], mood: Mood, force = false) {
    this.setMood(mood);
    if (!force && (this.reactIn > 0 || this.speechTime > 1)) return;
    this.reactIn = REACT_GAP;
    this.talk(lines, 2.4);
  }

  /** A random spot some way off, further along the street for somebody with this heading wherever there is one. */
  private spotAhead(from: THREE.Vector3, yaw: number, near: number, far: number) {
    for (let k = 0; ; k++) {
      const spot = randomSpot(this.rand, from);
      const way = this.v1.subVectors(spot.curb, from);
      const fits = way.length() >= near && way.length() <= far;
      if (fits && (k > 60 || way.x * Math.sin(yaw) + way.z * Math.cos(yaw) > 25)) return spot;
    }
  }

  private spawnCustomer(from: THREE.Vector3, yaw: number) {
    this.pickup = this.spotAhead(from, yaw, 50, 170);
    this.phase = 'waiting';
    const prev = PERSONAS.indexOf(this.persona);
    const index = (prev + 1 + Math.floor(this.rand() * (PERSONAS.length - 1))) % PERSONAS.length;
    const caller = this.rand === Math.random ? this.regulars.caller(this.persona.id) : null;
    this.persona = PERSONAS.find((p) => p.id === caller) ?? PERSONAS[index];
    this.requested = caller !== null;
    this.ping = this.requested ? `Phone ping! ${this.persona.name} called you for a ride` : '';
    this.showCustomer(this.persona.id);
    this.queue.length = 0;
    this.board = 0;
    this.waitTime = this.passHeat = this.agitation = this.wave = this.tread = 0;
    this.customer.position.copy(this.pickup.pos);
    this.customer.rotation.y = this.pickup.facing;
    this.customer.visible = true;
    this.markTarget();
  }

  /** The next customer turns up: somewhere ahead of the bike, or on the daily shift ahead of the last spot, which is the same for everybody. */
  private next(bike: Bike, last: Spot) {
    if (this.rand === Math.random) this.spawnCustomer(bike.pos, bike.yaw);
    else this.spawnCustomer(last.curb, inFlow(last));
  }

  /** Somebody else was faster: the customer climbs on behind them, and another one turns up. */
  lose(by: Pillion, bike: Bike) {
    const { group } = this.leaver;
    this.leaver.show(this.persona.id);
    this.leaver.setMood('happy');
    group.position.copy(this.customer.position);
    group.rotation.y = this.customer.rotation.y;
    group.visible = true;
    this.leave = 0;
    this.taken = { by, climb: [BOARD_T, 1], pace: this.persona.pace };
    this.next(bike, this.pickup);
  }

  /** Whether the customer who went with somebody else sits on their bike by now. */
  get gone() {
    return this.taken?.climb[0] === 0;
  }

  /** Forgets the customer who went with somebody else. */
  letGo() {
    if (!this.taken) return;
    this.taken = null;
    this.leaver.group.visible = false;
  }

  hideMarkers() {
    this.taken = null;
    this.customer.visible = this.leaver.group.visible = false;
    this.waypoint.hide();
    this.board = this.leave = 0;
  }

  target() {
    return this.phase === 'waiting' ? this.pickup.curb : (this.stop ?? this.dest).curb;
  }

  /** Whether the bike has stopped for the next stop: inside the ring also when it only rolls through slowly, near it once it is at rest. */
  private arrived(dt: number, speed: number, far: number) {
    const inside = far < RING;
    const rolls = inside && speed < ROLLS;
    const leaves = rolls && far > this.closest;
    this.closest = rolls ? Math.min(this.closest, far) : Infinity;
    this.slowFor = far < NEARBY && speed < (inside ? SLOW : RESTS) ? this.slowFor + dt : 0;
    return inside ? speed < RESTS || leaves || this.slowFor > LINGER : this.slowFor > MOMENT;
  }

  private markTarget() {
    this.closest = Infinity;
    this.slowFor = 0;
    this.waypoint.show(this.target(), this.phase === 'riding' ? DROP_COLOR : this.requested ? CALL_COLOR : PICK_COLOR);
  }

  private midStop() {
    for (let i = 0; i < 60; i++) {
      const s = randomSpot(this.rand, this.pickup.curb);
      const a = s.curb.distanceTo(this.pickup.curb);
      const b = s.curb.distanceTo(this.dest.curb);
      if (a > 50 && b > 50 && a + b < 380) return s;
    }
    return null;
  }

  onCrash() {
    if (this.phase === 'riding') {
      this.crashes++;
      const p = this.persona;
      this.react(this.crashes > 1 ? p.lines.crashAgain : p.lines.crash, p.temper, true);
      if (!p.speedLover) this.bike?.react('flinch');
      if (this.modifier === 'fragile') {
        if (this.crashes === 1) this.queue.push(`My ${CARGO[p.id]}! It is ruined. Forget the tip.`);
        this.say(`Crash! The ${CARGO[p.id]} is ruined. No tip`, 2.2);
      } else this.say(this.crashes === 1 ? 'Crash! Tip cut' : 'Another crash! Tip shrinking', 1.8);
    }
    this.think(DRIVER.thoughts.crash);
    this.combo = 0;
  }

  private startLeaving(bike: Bike, happy: boolean) {
    this.taken = null;
    this.leaver.show(this.persona.id);
    this.leaver.setMood(happy ? 'happy' : 'angry');
    this.leaver.group.visible = true;
    this.leave = LEAVE_T;
    this.leaveWave = happy;
    bike.seatPos(this.leaver.group.position);
    this.leaver.group.rotation.y = bike.yaw;
    nearestDoor(bike.pos, this.leaveDir);
    this.leaveDir.sub(bike.pos).setY(0);
    if (this.leaveDir.lengthSq() < 0.01) this.leaveDir.set(1, 0, 0);
    this.leaveDir.normalize();
    this.leaveFrom = this.sideOf(bike.yaw, this.leaveDir);
    this.leaver.mount(0, 1, this.leaveFrom);
  }

  /** Which side of the bike a direction points to: 1 is its left, -1 its right. */
  private sideOf(yaw: number, dir: THREE.Vector3) {
    return dir.x * Math.cos(yaw) - dir.z * Math.sin(yaw) >= 0 ? 1 : -1;
  }

  /** Climbs off the seat once the bike has slowed down and walks into the nearest shop; happy customers stop on the way to wave. */
  private animateLeaver(dt: number, bike: Bike) {
    const g = this.leaver.group;
    const gone = LEAVE_T - this.leave;
    if (gone < MOUNT_T) {
      const step = bike.speed > CRAWL * 1.5 ? 0 : dt * hurry(bike);
      this.leave -= step;
      bike.seatPos(g.position);
      g.rotation.y = bike.yaw;
      this.leaver.mount(dt, 1 - gone / MOUNT_T, this.leaveFrom);
      if (gone + step >= MOUNT_T) g.position.add(this.v1.set(Math.cos(bike.yaw), 0, -Math.sin(bike.yaw)).multiplyScalar(this.leaveFrom * BESIDE));
      return;
    }
    this.leave = Math.max(0, this.leave - dt);
    const walked = gone - MOUNT_T;
    const waving = this.leaveWave && walked > LOOK_BACK[0] && walked < LOOK_BACK[1];
    const heading = Math.atan2(this.leaveDir.x, this.leaveDir.z);
    const left = turn(g, waving ? heading + Math.PI : heading, dt * 5);
    this.pace += ((waving ? 0 : this.leaveWave ? STROLL : STROLL * 1.35) - this.pace) * Math.min(1, dt * 6);
    g.position.x += Math.sin(g.rotation.y) * this.pace * dt * (waving ? 0 : 1);
    g.position.z += Math.cos(g.rotation.y) * this.pace * dt * (waving ? 0 : 1);
    this.leaver.stand(dt, waving ? 0 : this.pace, waving ? 1 : 0, 0, left, left * 5);
    collideCity(g.position, 0.25);
    if (nearestDoor(g.position, this.v1) < 0.3) this.leave = 0;
    g.visible = this.leave > 0;
  }

  /** Walks along the kerb to meet the bike, or back to the door once it has gone; returns the way they walk. */
  private meet(dt: number, bike: Bike, coming: boolean) {
    const c = this.customer.position;
    const { pos, facing } = this.pickup;
    const to = this.v2.copy(pos);
    if (coming) {
      const out = Math.sin(facing);
      const side = Math.cos(facing);
      const along = THREE.MathUtils.clamp((bike.pos.x - pos.x) * side - (bike.pos.z - pos.z) * out, -KERB_WALK, KERB_WALK);
      to.x += out * TO_KERB + side * along;
      to.z += side * TO_KERB - out * along;
    }
    to.sub(c).setY(0);
    const far = to.length();
    const walks = far > 0.3;
    this.tread += ((walks ? STROLL * (coming ? 1.6 : 1) : 0) - this.tread) * Math.min(1, dt * 5);
    if (far > 0.001) c.addScaledVector(to, Math.min(far, this.tread * dt) / far);
    collideCity(c, 0.25);
    return walks ? Math.atan2(to.x, to.z) : null;
  }

  /** Jogs to a bike, then swings a leg over its seat; a bike that rolls on hurries them up. */
  private climbOn(dt: number, bike: Pillion, who: Figure, at: THREE.Object3D, pace: number, [left, from]: Climb): Climb {
    const c = at.position;
    bike.seatPos(this.v1);
    if (left > MOUNT_T) {
      const side = this.sideOf(bike.yaw, this.v2.subVectors(c, this.v1).setY(0));
      this.v2.set(Math.cos(bike.yaw), 0, -Math.sin(bike.yaw)).multiplyScalar(side * BESIDE).add(this.v1);
      this.v3.subVectors(this.v2, c).setY(0);
      const far = this.v3.length();
      const step = Math.min(far, (pace + Math.abs(bike.speed) * 0.5) * dt);
      if (far > 0.001) c.addScaledVector(this.v3, step / far);
      const gaze = turn(at, far > 0.5 ? Math.atan2(this.v3.x, this.v3.z) : bike.yaw, dt * 11);
      who.stand(dt, step / Math.max(dt, 0.001), 0, 0, gaze);
      return [far - step < 0.03 ? MOUNT_T : left, side];
    }
    const now = Math.max(0, left - dt * hurry(bike));
    c.copy(this.v1);
    turn(at, bike.yaw, dt * 16);
    who.mount(dt, 1 - now / MOUNT_T, from);
    return [now, from];
  }

  private animateBoarding(dt: number, bike: Bike) {
    const c = this.customer.position;
    [this.board, this.boardFrom] = this.climbOn(dt, bike, this.figure, this.customer, this.persona.pace, [this.board, this.boardFrom]);
    if (this.board === 0 || c.distanceTo(bike.pos) > CHASE) {
      this.board = 0;
      this.customer.visible = false;
      bike.setPassenger(this.persona.id);
    }
  }

  /** Moves the customers' bodies without advancing the shift. */
  animate(dt: number, bike: Bike) {
    const t = this.clock;
    if (this.leave > 0) this.animateLeaver(dt, bike);
    if (this.taken) {
      const { by, climb, pace } = this.taken;
      this.taken.climb = this.climbOn(dt, by, this.leaver, this.leaver.group, pace, climb);
    }
    bike.waits = this.holding;
    bike.watch = null;
    if (!this.customer.visible) return;
    const c = this.customer.position;
    bike.watch = c.distanceTo(bike.pos) < 14 ? c : null;
    if (this.board > 0) {
      this.animateBoarding(dt, bike);
      return;
    }

    const dx = bike.pos.x - c.x;
    const dz = bike.pos.z - c.z;
    const gap = Math.hypot(dx, dz);
    const near = gap < 45;
    const coming = gap < 26;
    const waving = near && gap > 9 && (this.agitation < 0.5 || Math.sin(t * 1.1) > -0.2);
    this.wave += ((waving ? 1 : 0) - this.wave) * Math.min(1, dt * 5);
    const way = this.meet(dt, bike, coming);
    const left = turn(this.customer, way ?? (near ? Math.atan2(dx, dz) : this.pickup.facing), dt * (way === null ? 2.6 : 6));
    this.figure.stand(dt, this.tread, this.wave, way === null ? this.agitation : 0, left, way === null ? left * 2.6 : 0);
  }

  private startRide(bike: Bike) {
    const p = this.persona;
    const m = this.memory;
    const stage = this.stage;
    this.phase = 'riding';
    this.board = BOARD_T;
    this.promoted = false;
    this.dest = this.spotAhead(this.pickup.curb, this.rand === Math.random ? bike.yaw : inFlow(this.pickup), 110, 280);
    this.place = pick(PLACES, this.rand);
    this.fx = this.regulars.effects();
    this.modifier = rollModifier(this.rand());
    this.stop = this.modifier === 'twoStop' ? this.midStop() : null;
    if (this.modifier === 'twoStop' && !this.stop) this.modifier = null;
    this.stopPlace = pick(PLACES.filter((x) => x !== this.place), this.rand);
    const route = this.stop ? manhattan(this.pickup.curb, this.stop.curb) + manhattan(this.stop.curb, this.dest.curb) : manhattan(this.pickup.curb, this.dest.curb);
    const rush = this.modifier === 'rush' ? RUSH_TIME : 1;
    this.rideLimit = Math.round((route / 8.5 + 12 + (this.stop ? STOP_TIME : 0)) * p.patience * this.patience * rush * this.fx.time);
    this.rideLeft = this.rideLimit;
    this.meter = BASE_FARE;
    this.crashes = this.thrills = this.honks = 0;
    this.thrill = 0;
    this.fastTime = this.slowTime = this.honkHeat = 0;
    this.hurried = false;
    this.reactIn = 4;
    this.storyIn = 9 + Math.random() * 3;
    this.story = m.rides + Math.floor(Math.random() * p.lines.stories.length);
    this.chapter = this.regulars.nextChapter(p.id);
    this.markTarget();
    this.queue.length = 0;
    this.talk(tier(p.lines.greet, stage).map((l) => l.replace('{place}', this.place).replace(/(^|[.!?] )./g, (start) => start.toUpperCase())), 3.6);
    if (this.modifier === 'rush') this.queue.push('I am so late. Double tip if you fly!');
    else if (this.modifier === 'fragile') this.queue.push(`Careful, I have a ${CARGO[p.id]} here. Do not crash!`);
    else if (this.stop) this.queue.push(`Quick stop at ${this.stopPlace} first, okay?`);
    else if (this.modifier === 'thrill') this.queue.push('I need a story to tell. Scare me three times and I double your tip!');
    else if (this.modifier === 'quiet') this.queue.push('Shh, important call. No honking please, and I will tip extra.');
    const memory = this.regulars.memory(p.id);
    if (memory) this.queue.push(memory);
    this.queueGap = 0.4;
    if (stage > 0 || this.agitation < 0.5) this.setMood(stage > 0 ? 'happy' : 'neutral');
    else this.setMood('angry');
    const wish = this.wish(p.id);
    if (this.perfect) this.ping = wish;
    else if (wish) this.say(wish, 3.4);
  }

  /** What a special ride asks for, in short. */
  private wish(id: PersonaId) {
    if (this.modifier === 'rush') return 'Half the time, double tip';
    if (this.modifier === 'fragile') return `Careful! Break the ${CARGO[id]} and the tip is gone`;
    if (this.modifier === 'thrill') return `${THRILLS} near misses or jumps for a double tip`;
    if (this.modifier === 'quiet') return 'No honking on this ride for a bigger tip';
    return '';
  }

  /** Pays for a stop right in the middle of the ring. */
  private grade(speed: number) {
    this.perfect = this.closest < PERFECT && speed < SLOW;
    if (this.perfect) this.cash += PERFECT_PAY;
  }

  private ridingTalk(dt: number, bike: Bike) {
    const p = this.persona;
    const sp = Math.abs(bike.speed);
    this.fastTime = sp > FAST ? this.fastTime + dt : Math.min(0, this.fastTime + dt);
    if (this.fastTime > 3) {
      this.fastTime = -10;
      if (p.speedLover) this.thrill = Math.min(0.6, this.thrill + 0.05);
      this.react(p.lines.fast, p.speedLover ? 'happy' : p.temper);
    }
    const far = bike.pos.distanceTo(this.target()) > 25;
    this.slowTime = sp < DAWDLE && far ? this.slowTime + dt : Math.min(0, this.slowTime + dt);
    if (this.slowTime > 6) {
      this.slowTime = -12;
      this.react(p.lines.slow, p.speedLover ? 'angry' : 'neutral');
    }
    if (!this.hurried && this.rideLeft < this.rideLimit * 0.3) {
      this.hurried = true;
      this.react(p.lines.hurry, p.temper === 'angry' ? 'angry' : 'scared', true);
    }
    this.storyIn -= dt;
    if (this.storyIn <= 0 && this.speechTime <= 0 && this.queue.length === 0) {
      this.storyIn = 16 + Math.random() * 6;
      const arc = p.lines.stories;
      if (this.chapter !== null) {
        this.queue.push(...arc[this.chapter].lines);
        this.regulars.tell(p.id, this.chapter);
        this.say(`New story chapter: ${p.name}, ${arc[this.chapter].title}`, 2.6);
        this.chapter = null;
      } else if (this.regulars.nextChapter(p.id) === null) this.queue.push(...arc[this.story++ % arc.length].lines);
      this.queueGap = 0;
    }
  }

  private finishRide(bike: Bike, delivered: boolean) {
    const p = this.persona;
    const before = this.stage;
    this.regulars.record(p.id, delivered, this.crashes, this.lastPay.tip);
    this.promoted = delivered && this.stage > before;
    this.queue.length = 0;
    bike.setPassenger(null);
    this.startLeaving(bike, delivered && this.crashes < 2);
    if (!delivered) {
      this.talk(p.lines.late, 3);
      this.setMood('angry', 3);
      this.think(DRIVER.thoughts.fail);
      return;
    }
    const early = this.rideLeft > this.rideLimit * 0.5;
    if (this.crashes > 1) this.talk(p.lines.crashAgain, 3.2);
    else if (early) this.line(`${pick(p.lines.early)} ${pick(tier(p.lines.happy, this.stage))}`, 4);
    else this.talk(tier(p.lines.happy, this.stage), 3.2);
    this.setMood(this.crashes > 1 ? p.temper : 'happy', 3.2);
    if (this.promoted) this.think(DRIVER.thoughts.promoted, true, p.name);
    else if (this.combo >= 2) this.think(DRIVER.thoughts.combo);
  }

  update(dt: number, bike: Bike): FareEvent | null {
    this.bike = bike;
    this.clock += dt;
    this.toastTime = Math.max(0, this.toastTime - dt);
    this.speechTime = Math.max(0, this.speechTime - dt);
    this.thoughtTime = Math.max(0, this.thoughtTime - dt);
    this.hintCooldown = Math.max(0, this.hintCooldown - dt);
    this.reactIn = Math.max(0, this.reactIn - dt);
    this.thoughtIn = Math.max(0, this.thoughtIn - dt);
    this.honkHeat = Math.max(0, this.honkHeat - dt * 0.4);
    this.moodTime = Math.max(0, this.moodTime - dt);
    const angryWait = this.phase === 'waiting' && this.agitation > 0.75;
    this.mood = this.moodTime > 0 ? this.moodHeld : angryWait ? 'angry' : 'neutral';
    this.figure.setMood(this.speaker === this.persona || this.moodTime === 0 ? this.mood : angryWait ? 'angry' : 'neutral');
    bike.setMood(this.mood);
    if (this.ping && this.toastTime <= 0 && dt > 0) {
      this.say(this.ping, 3);
      this.ping = '';
    }
    if (this.pendingThought && this.toastTime <= 0 && dt > 0) {
      this.say(`${DRIVER.name}: ${this.pendingThought}`, 3);
      this.pendingThought = '';
    }
    if (this.queue.length > 0 && this.speechTime <= 0 && (this.queueGap -= dt) <= 0) {
      this.line(this.queue.shift()!, 3.4);
      this.queueGap = 0.5;
    }
    this.animate(dt, bike);
    const speed = Math.abs(bike.speed);
    const d = bike.pos.distanceTo(this.target());

    if (this.phase === 'waiting') {
      this.waitTime += dt;
      this.passCool = Math.max(0, this.passCool - dt);
      this.passHeat = Math.max(0, this.passHeat - dt * 0.02);
      if (d < 16 && speed > 10 && this.passCool === 0) {
        this.passCool = 4;
        this.passHeat = Math.min(0.6, this.passHeat + 0.3);
        this.setMood('angry');
        if (this.speechTime <= 0) this.talk(this.persona.lines.wait, 2.2);
      }
      this.agitation = Math.min(1, this.waitTime / (40 * this.persona.patience) + this.passHeat);
      if (this.arrived(dt, speed, d)) {
        this.grade(speed);
        this.startRide(bike);
        if (this.perfect) this.say(`Perfect stop! +${vnd(PERFECT_PAY)}`, 1.8);
        return 'pickup';
      }
      if (d < 14 && speed > ROLLS && this.hintCooldown === 0) {
        this.hintCooldown = 3;
        this.say('Slow down to pick up!', 1.5);
        return 'slow';
      }
      return null;
    }

    this.meter += bike.vel.length() * dt * PER_METER * this.fx.fare;
    if (this.board === 0) this.rideLeft -= dt;
    if (dt > 0) this.ridingTalk(dt, bike);
    if (this.rideLeft <= 0) {
      this.combo = 0;
      if (this.board > 0) {
        this.board = 0;
        this.customer.visible = false;
      }
      this.lastPay = { fare: 0, tip: 0 };
      this.finishRide(bike, false);
      this.say(`Too slow! ${this.name} walked off. No fare`);
      this.next(bike, this.dest);
      return 'fail';
    }
    if (this.board > 0 || !this.arrived(dt, speed, d)) return null;
    this.grade(speed);
    if (this.stop) {
      this.stop = null;
      this.markTarget();
      this.say(`${this.perfect ? `Perfect stop! +${vnd(PERFECT_PAY)}` : `Stop done at ${this.stopPlace}!`} Now on to ${this.place}`, 2.4);
      return 'stop';
    }
    const fare = Math.round((this.meter * this.bonus) / 500) * 500;
    if (this.crashes === 0) this.combo++;
    const p = this.persona;
    const fx = this.fx;
    const penalty = 1 - (1 - p.crashPenalty) * fx.crash;
    const raw = (this.rideLeft / this.rideLimit) * MAX_TIP * p.tip * fx.tip * (this.requested ? CALL_TIP : 1) * (1 + 0.25 * this.combo * fx.combo) * penalty ** this.crashes * (1 + this.thrill);
    const factor = tipFactor(this.modifier, this);
    const tip = Math.max(0, Math.round((raw * factor * this.bonus) / 1000) * 1000);
    const extra = factor === 0 ? `  ${CARGO[p.id]} ruined` : factor > 1 ? `  ${MODIFIER_TAG[this.modifier!].toLowerCase()} x${factor}` : '';
    this.cash += fare + tip;
    this.rides++;
    this.lastPay = { fare, tip };
    this.finishRide(bike, true);
    this.say(`+${vnd(fare)} fare  +${vnd(tip)} tip${this.requested ? '  call bonus' : ''}${extra}${this.bonus > 1 ? '  double pay' : ''}${this.perfect ? '  perfect stop' : ''}${this.combo > 1 ? `  combo x${this.combo}` : ''}${this.promoted ? `  ${p.name}: ${p.stages[this.stage]}!` : ''}`, 3.2);
    this.next(bike, this.dest);
    return 'drop';
  }
}
