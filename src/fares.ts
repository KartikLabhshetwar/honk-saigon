import * as THREE from 'three/webgpu';
import { collideCity, nearestDoor, randomSpot, type Spot } from './city';
import type { Bike } from './bike';
import type { Assets } from './assets';
import { Figure, turn } from './anim';
import { glow } from './look';
import { Regulars } from './regulars';
import { DRIVER, PERSONAS, type Mood, type Persona, type PersonaId } from './personas';
import { CARGO, MODIFIER_TAG, RUSH_TIME, STOP_TIME, modifyTip, rollModifier, type Modifier } from './modifiers';

const PLACES = ['Ben Thanh Market', 'the Opera House', 'Bui Vien Street', 'the Flower Market', 'the River Ferry', 'the Old Post Office', 'the Jade Pagoda', 'the Night Market', 'the Bus Station', 'the Fabric Market', 'the Riverside Park', 'Chinatown'];
const BASE_FARE = 12000;
const PER_METER = 150;
const MAX_TIP = 25000;
const STOP_SPEED = 3.5;
const JOG = 4.6;
const STROLL = 1.35;
const MOUNT_T = 0.75;
const LEAVE_T = 9;
const LOOK_BACK = [1.2, 2.9];
const BESIDE = 0.62;
const CHASE = 12;
const BOARD_T = MOUNT_T + 1;
const MOOD_T = 2.6;
const REACT_GAP = 5;
const THOUGHT_GAP = 14;
const FAST = 14;
const DAWDLE = 4;
const CALL_TIP = 1.5;
const CALL_COLOR = 0xff5fa2;
const PICK_COLOR = 0xffb020;

export type FareEvent = 'pickup' | 'stop' | 'drop' | 'fail' | 'slow';

export const vnd = (n: number) => `${Math.round(n).toLocaleString('en-US')} VND`;
const pick = <T,>(a: T[], rand = Math.random) => a[Math.floor(rand() * a.length)];
const tier = <T,>(a: T[], stage: number) => a[Math.min(stage, a.length - 1)];
const manhattan = (a: THREE.Vector3, b: THREE.Vector3) => Math.abs(a.x - b.x) + Math.abs(a.z - b.z);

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
  lastPay = { fare: 0, tip: 0 };
  readonly driver = DRIVER;
  readonly regulars = new Regulars();
  pickup!: Spot;
  dest!: Spot;
  private customer = new THREE.Group();
  private figure: Figure;
  private leaver: Figure;
  private marker: THREE.Mesh;
  private ring: THREE.Mesh;
  private beacon: THREE.Mesh;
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
  private leaveYaw = 0;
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

    this.marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.55), new THREE.MeshBasicNodeMaterial({ color: PICK_COLOR, fog: false }));
    this.marker.position.y = 3;
    this.customer.add(this.marker);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(4.2, 5, 40).rotateX(-Math.PI / 2), glow(0xffb020, 0.75));
    this.beacon = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.6, 40, 32, 1, true).translate(0, 20, 0), glow(0x35e0a0, 0.22, { side: THREE.DoubleSide }));
    this.ring.position.y = 0.05;
    scene.add(this.customer, this.leaver.group, this.ring, this.beacon);
  }

  get name() {
    return this.persona.name;
  }

  /** Relationship stage of the current customer, from 0 (stranger) up to the top tier in STAGE_RIDES. */
  get stage() {
    return this.regulars.stage(this.persona.id);
  }

  get stageLabel() {
    return this.persona.stages[this.stage];
  }

  get memory() {
    return this.regulars.get(this.persona.id);
  }

  /** HUD goal line for the current ride, tagged with its modifier. */
  get rideGoal() {
    const tag = this.modifier ? `${MODIFIER_TAG[this.modifier]} · ` : '';
    return `${tag}Take ${this.name} to ${this.stop ? `${this.stopPlace}, then ${this.place}` : this.place}`;
  }

  /** Portrait URL for whoever is talking (or the current customer), matching their mood. */
  get portrait() {
    const who = this.speechTime > 0 ? this.speaker : this.persona;
    return `${import.meta.env.BASE_URL}portraits/${who.id}${this.mood === 'neutral' ? '' : `_${this.mood}`}.webp`;
  }

  /** Starts a shift; a seeded rand makes every pickup, customer and destination repeatable. */
  reset(from: THREE.Vector3, patience: number, rand = Math.random) {
    this.rand = rand;
    if (rand !== Math.random) this.persona = PERSONAS[0];
    Object.assign(this, { cash: 0, rides: 0, combo: 0, crashes: 0, meter: 0, toast: '', toastTime: 0, speech: '', speechTime: 0, patience, thought: '', thoughtTime: 0, promoted: false });
    this.queue.length = 0;
    this.board = this.leave = this.moodTime = this.thoughtIn = 0;
    this.pendingThought = this.ping = '';
    this.leaver.group.visible = false;
    this.spawnCustomer(from);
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
    if (this.phase !== 'riding' || this.board > 0) {
      this.think(DRIVER.thoughts.nearMiss);
      return;
    }
    const p = this.persona;
    if (p.speedLover) {
      this.thrill = Math.min(0.6, this.thrill + 0.12);
      this.bike?.react('cheer');
      this.react(p.lines.nearMiss, 'happy');
    } else {
      this.thrill = Math.max(-0.3, this.thrill - 0.06);
      this.bike?.react('flinch');
      this.react(p.lines.nearMiss, 'scared');
    }
  }

  onHonk() {
    if (this.phase !== 'riding' || this.board > 0) return;
    const p = this.persona;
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

  private spawnCustomer(from: THREE.Vector3) {
    do this.pickup = randomSpot(this.rand);
    while (this.pickup.pos.distanceTo(from) < 50 || this.pickup.pos.distanceTo(from) > 170);
    this.phase = 'waiting';
    const prev = PERSONAS.indexOf(this.persona);
    const index = (prev + 1 + Math.floor(this.rand() * (PERSONAS.length - 1))) % PERSONAS.length;
    const caller = this.rand === Math.random ? this.regulars.caller(this.persona.id) : null;
    this.persona = PERSONAS.find((p) => p.id === caller) ?? PERSONAS[index];
    this.requested = caller !== null;
    this.ping = this.requested ? `Phone ping! ${this.persona.name} called you for a ride` : '';
    (this.marker.material as THREE.MeshBasicMaterial).color.setHex(this.requested ? CALL_COLOR : PICK_COLOR);
    this.showCustomer(this.persona.id);
    this.queue.length = 0;
    this.board = 0;
    this.waitTime = this.passHeat = this.agitation = this.wave = 0;
    this.customer.position.copy(this.pickup.pos);
    this.customer.rotation.y = this.pickup.facing;
    this.customer.visible = true;
    this.marker.visible = true;
    this.ring.visible = true;
    this.ring.position.set(this.pickup.curb.x, 0.05, this.pickup.curb.z);
    (this.ring.material as THREE.MeshBasicMaterial).color.setHex(PICK_COLOR);
    this.beacon.visible = false;
  }

  hideMarkers() {
    this.customer.visible = this.ring.visible = this.beacon.visible = this.leaver.group.visible = false;
    this.board = this.leave = 0;
  }

  target() {
    return this.phase === 'waiting' ? this.pickup.curb : (this.stop ?? this.dest).curb;
  }

  private markTarget() {
    const t = this.target();
    this.ring.position.set(t.x, 0.05, t.z);
    this.beacon.position.set(t.x, 0, t.z);
  }

  private midStop() {
    for (let i = 0; i < 60; i++) {
      const s = randomSpot(this.rand);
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
    this.leaver.show(this.persona.id);
    this.leaver.setMood(happy ? 'happy' : 'angry');
    this.leaver.group.visible = true;
    this.leave = LEAVE_T;
    this.leaveWave = happy;
    this.leaveYaw = bike.yaw;
    bike.seatPos(this.leaver.group.position);
    this.leaver.group.rotation.y = bike.yaw;
    nearestDoor(bike.pos, this.leaveDir);
    this.leaveDir.sub(bike.pos).setY(0);
    if (this.leaveDir.lengthSq() < 0.01) this.leaveDir.set(1, 0, 0);
    this.leaveDir.normalize();
    this.leaver.mount(0, 1, this.sideOf(bike.yaw, this.leaveDir));
  }

  /** Which side of the bike a direction points to: 1 is its left, -1 its right. */
  private sideOf(yaw: number, dir: THREE.Vector3) {
    return dir.x * Math.cos(yaw) - dir.z * Math.sin(yaw) >= 0 ? 1 : -1;
  }

  /** Climbs off the seat and walks into the nearest shop; happy customers stop on the way to wave. */
  private animateLeaver(dt: number) {
    const g = this.leaver.group;
    const gone = LEAVE_T - this.leave;
    this.leave = Math.max(0, this.leave - dt);
    const from = this.sideOf(this.leaveYaw, this.leaveDir);
    if (gone < MOUNT_T) {
      this.leaver.mount(dt, 1 - gone / MOUNT_T, from);
      if (gone + dt >= MOUNT_T) g.position.add(this.v1.set(Math.cos(this.leaveYaw), 0, -Math.sin(this.leaveYaw)).multiplyScalar(from * BESIDE));
      return;
    }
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

  /** Jogs to the bike, then swings a leg over the seat; a bike that is already moving off hurries them up. */
  private animateBoarding(dt: number, bike: Bike) {
    const c = this.customer.position;
    const hurry = 1 + Math.max(0, Math.abs(bike.speed) - 1) * 0.4;
    bike.seatPos(this.v1);
    if (this.board > MOUNT_T) {
      this.v2.subVectors(c, this.v1).setY(0);
      this.boardFrom = this.sideOf(bike.yaw, this.v2);
      this.v2.set(Math.cos(bike.yaw), 0, -Math.sin(bike.yaw)).multiplyScalar(this.boardFrom * BESIDE).add(this.v1);
      this.v3.subVectors(this.v2, c).setY(0);
      const far = this.v3.length();
      const step = Math.min(far, JOG * hurry * dt);
      if (far > 0.001) c.addScaledVector(this.v3, step / far);
      const left = turn(this.customer, far > 0.5 ? Math.atan2(this.v3.x, this.v3.z) : bike.yaw, dt * 11);
      this.figure.stand(dt, step / Math.max(dt, 0.001), 0, 0, left);
      if (far - step < 0.03) this.board = MOUNT_T;
    } else {
      this.board = Math.max(0, this.board - dt * hurry);
      c.copy(this.v1);
      turn(this.customer, bike.yaw, dt * 16);
      this.figure.mount(dt, 1 - this.board / MOUNT_T, this.boardFrom);
    }
    if (this.board === 0 || Math.abs(bike.speed) > 7 || c.distanceTo(bike.pos) > CHASE) {
      this.board = 0;
      this.customer.visible = false;
      bike.setPassenger(this.persona.id);
    }
  }

  /** Moves the customers' bodies without advancing the shift. */
  animate(dt: number, bike: Bike) {
    const t = this.clock;
    if (this.leave > 0) this.animateLeaver(dt);
    bike.watch = null;
    if (!this.customer.visible) return;
    const c = this.customer.position;
    bike.watch = c.distanceTo(bike.pos) < 14 ? c : null;
    if (this.board > 0) {
      this.animateBoarding(dt, bike);
      return;
    }

    this.marker.rotation.y += dt * 2.5;
    this.marker.position.y = 3 + Math.sin(t * 3) * 0.25;
    const dx = bike.pos.x - c.x;
    const dz = bike.pos.z - c.z;
    const near = dx * dx + dz * dz < 45 * 45;
    const waving = near && (this.agitation < 0.5 || Math.sin(t * 1.1) > -0.2);
    this.wave += ((waving ? 1 : 0) - this.wave) * Math.min(1, dt * 5);
    const left = turn(this.customer, near ? Math.atan2(dx, dz) : this.pickup.facing, dt * 2.6);
    this.figure.stand(dt, 0, this.wave, this.agitation, left, left * 2.6);
  }

  private startRide() {
    const p = this.persona;
    const m = this.memory;
    const stage = this.stage;
    this.phase = 'riding';
    this.board = BOARD_T;
    this.marker.visible = false;
    this.promoted = false;
    do this.dest = randomSpot(this.rand);
    while (this.dest.curb.distanceTo(this.pickup.curb) < 110 || this.dest.curb.distanceTo(this.pickup.curb) > 280);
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
    this.crashes = 0;
    this.thrill = 0;
    this.fastTime = this.slowTime = this.honkHeat = 0;
    this.hurried = false;
    this.reactIn = 4;
    this.storyIn = 9 + Math.random() * 3;
    this.story = m.rides + Math.floor(Math.random() * p.lines.stories.length);
    this.chapter = this.regulars.nextChapter(p.id);
    this.markTarget();
    (this.ring.material as THREE.MeshBasicMaterial).color.setHex(0x35e0a0);
    this.beacon.visible = true;
    this.queue.length = 0;
    this.talk(tier(p.lines.greet, stage).map((l) => l.replace('{place}', this.place).replace(/^./, (ch) => ch.toUpperCase())), 3.6);
    if (this.modifier === 'rush') this.queue.push('I am so late. Double tip if you fly!');
    else if (this.modifier === 'fragile') this.queue.push(`Careful, I have a ${CARGO[p.id]} here. Do not crash!`);
    else if (this.stop) this.queue.push(`Quick stop at ${this.stopPlace} first, okay?`);
    if (m.lastCrashed) this.queue.push(p.lines.memoryCrash);
    else if (m.lastLate) this.queue.push(p.lines.memoryLate);
    else if (m.rides > 0) this.queue.push(p.lines.memorySmooth);
    this.queueGap = 0.4;
    if (stage > 0 || this.agitation < 0.5) this.setMood(stage > 0 ? 'happy' : 'neutral');
    else this.setMood('angry');
    const note = this.modifier === 'rush' ? 'Half the time, double tip' : this.modifier === 'fragile' ? `${CARGO[p.id]} on board, crash and lose the tip` : `${this.stopPlace} first`;
    this.say(this.modifier ? `${MODIFIER_TAG[this.modifier]}: ${note}. Ride to ${this.place}` : `Ride to ${this.place}`, this.modifier ? 3.4 : 2.2);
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
    this.ring.scale.setScalar(1 + Math.sin(this.clock * 4) * 0.04);
    this.animate(dt, bike);
    const slow = Math.abs(bike.speed) < STOP_SPEED;

    if (this.phase === 'waiting') {
      const d = bike.pos.distanceTo(this.pickup.curb);
      this.waitTime += dt;
      this.passCool = Math.max(0, this.passCool - dt);
      this.passHeat = Math.max(0, this.passHeat - dt * 0.02);
      if (d < 16 && Math.abs(bike.speed) > 10 && this.passCool === 0) {
        this.passCool = 4;
        this.passHeat = Math.min(0.6, this.passHeat + 0.3);
        this.setMood('angry');
        if (this.speechTime <= 0) this.talk(this.persona.lines.wait, 2.2);
      }
      this.agitation = Math.min(1, this.waitTime / (40 * this.persona.patience) + this.passHeat);
      if (d < 5.5 && slow) {
        this.startRide();
        return 'pickup';
      }
      if (d < 10 && !slow && this.hintCooldown === 0) {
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
      this.spawnCustomer(this.rand === Math.random ? bike.pos : this.dest.curb);
      return 'fail';
    }
    if (this.stop && bike.pos.distanceTo(this.stop.curb) < 5.5 && slow && this.board === 0) {
      this.stop = null;
      this.markTarget();
      this.say(`Stop done at ${this.stopPlace}! Now on to ${this.place}`, 2.4);
      return 'stop';
    }
    if (!this.stop && bike.pos.distanceTo(this.dest.curb) < 5.5 && slow && this.board === 0) {
      const fare = Math.round(this.meter / 500) * 500;
      if (this.crashes === 0) this.combo++;
      const p = this.persona;
      const fx = this.fx;
      const penalty = 1 - (1 - p.crashPenalty) * fx.crash;
      const raw = (this.rideLeft / this.rideLimit) * MAX_TIP * p.tip * fx.tip * (this.requested ? CALL_TIP : 1) * (1 + 0.25 * this.combo * fx.combo) * penalty ** this.crashes * (1 + this.thrill);
      const tip = Math.max(0, Math.round(modifyTip(raw, this.modifier, this.crashes) / 1000) * 1000);
      const extra = this.modifier === 'rush' ? '  Rush x2' : this.modifier === 'fragile' ? (this.crashes ? `  ${CARGO[p.id]} ruined` : '  Fragile bonus') : '';
      this.cash += fare + tip;
      this.rides++;
      this.lastPay = { fare, tip };
      this.finishRide(bike, true);
      this.say(`+${vnd(fare)} fare  +${vnd(tip)} tip${this.requested ? '  call bonus' : ''}${extra}${this.combo > 1 ? `  combo x${this.combo}` : ''}${this.promoted ? `  ${p.name}: ${p.stages[this.stage]}!` : ''}`, 3.2);
      this.spawnCustomer(this.rand === Math.random ? bike.pos : this.dest.curb);
      return 'drop';
    }
    return null;
  }
}
