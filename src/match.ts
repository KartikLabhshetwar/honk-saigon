import * as THREE from 'three/webgpu';
import { Fn, deltaTime, float, hash, instanceIndex, normalLocal, positionLocal, positionPrevious, sin, texture, time, uv } from 'three/tsl';
import { Herd } from './cast';
import { vnd } from './fares';
import { lamplight } from './look';
import type { Vehicle } from './traffic';
import { Twist, type Stage } from './twist';

const RED = new THREE.Color(0xc4161c);
/** Two of the five kinds of riders wear plain shirts, which can be dyed. */
const KINDS = 5;
const PLAIN = [0, 3];
/** What a fan pays who hears a horn, from how far away, and how many seconds they save up for the next time. */
const SHOUT = 500;
const EARSHOT = 14;
const AGAIN = 12;
/** Seconds until the first goal, between two goals, and that every fare pays double after one. */
const FIRST = [22, 40];
const NEXT = [36, 55];
const PARTY = 15;
const CONFETTI = 9;
/** The flag: how long and how high it is, and where its pole stands on a scooter. */
const FLAG = { long: 1.08, high: 0.72 };
const POLE = { x: -0.2, z: -0.72, low: 0.62, high: 2.5, tilt: 0.16 };
const between = ([from, to]: number[], chance: number) => from + (to - from) * chance;

/** Paints the flag of Vietnam. */
function flag() {
  const canvas = Object.assign(document.createElement('canvas'), { width: 384, height: 256 });
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#c8141b';
  g.fillRect(0, 0, 384, 256);
  g.fillStyle = '#f7d021';
  g.beginPath();
  for (let k = 0; k < 10; k++) {
    const [turn, far] = [(k / 5) * Math.PI - Math.PI / 2, k % 2 ? 29.5 : 77];
    g.lineTo(192 + Math.cos(turn) * far, 128 + Math.sin(turn) * far);
  }
  g.fill();
  const picture = new THREE.CanvasTexture(canvas);
  picture.colorSpace = THREE.SRGBColorSpace;
  picture.anisotropy = 4;
  return picture;
}

/** A pole with a flag that streams behind it. */
function flagged(): [THREE.BufferGeometry, THREE.Material][] {
  const lean = (shape: THREE.BufferGeometry) => shape.rotateX(-POLE.tilt).translate(POLE.x, POLE.low, POLE.z);
  const tall = POLE.high - POLE.low;
  const pole = lean(new THREE.CylinderGeometry(0.011, 0.015, tall, 6).translate(0, tall / 2, 0));
  const cloth = lean(new THREE.PlaneGeometry(FLAG.long, FLAG.high, 14, 3).translate(FLAG.long / 2, 0, 0).rotateY(Math.PI / 2).translate(0, tall - FLAG.high / 2 - 0.03, 0));
  const wood = new THREE.MeshStandardNodeMaterial({ color: 0xb9a37c, roughness: 0.6 });
  wood.emissiveNode = (lamplight as any).mul(0.35);
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.75, flatShading: true });
  m.colorNode = (texture(flag(), uv()) as any).rgb;
  m.emissiveNode = (m.colorNode as any).mul(lamplight.mul(1.15));
  const along: any = uv().x;
  const wave = (t: any) => {
    const beat: any = along.mul(7).sub(t.mul(11)).add((hash(float(instanceIndex)) as any).mul(6.3)).add((uv().y as any).mul(0.8));
    return (normalLocal as any).mul(sin(beat).add(sin(beat.mul(2.1).add(1)).mul(0.35)).mul(along).mul(0.13));
  };
  m.positionNode = Fn((builder: any) => {
    if (builder.needsPreviousData()) positionPrevious.addAssign(wave((time as any).sub(deltaTime)));
    return (positionLocal as any).add(wave(time));
  })();
  return [[pole, wood], [cloth, m]];
}

/** The night of a match: fans with flags ride through the city, and every goal is a party. */
export class Fans extends Twist {
  litter = 'confetti' as const;
  fill = 0;
  private flags: Herd<Vehicle>;
  private fans: { v: Vehicle; dyes: THREE.Color[]; tired: number }[] = [];
  private goals = 0;
  private next = 0;
  private party = 0;
  private rain = 0;
  private news = 0;

  constructor(scene: THREE.Scene, room: number) {
    super();
    this.flags = new Herd<Vehicle>(scene, flagged(), room);
  }

  enter({ traffic }: Stage) {
    this.fans = traffic.list.filter((v) => !v.cyclo && PLAIN.includes(v.slot % KINDS)).map((v) => ({ v, dyes: v.dyes, tired: 0 }));
    for (const { v } of this.fans) traffic.dress(v, [RED]);
    this.party = this.rain = 0;
    this.tell('');
  }

  start({ fares, rand }: Stage) {
    fares.bonus = 1;
    this.goals = this.news = 0;
    this.next = between(FIRST, rand());
  }

  leave({ traffic, fares }: Stage) {
    for (const { v, dyes } of this.fans) {
      this.flags.hide(v);
      traffic.dress(v, dyes);
    }
    this.flags.settle();
    this.fans = [];
    this.fill = 0;
    fares.bonus = 1;
    this.tell('');
  }

  update(dt: number, { fares, sfx, rand }: Stage) {
    for (const fan of this.fans) fan.tired = Math.max(0, fan.tired - dt);
    this.news = Math.max(0, this.news - dt);
    if (this.party > 0) {
      this.party = Math.max(0, this.party - dt);
      fares.bonus = this.party > 0 ? 2 : 1;
    } else if ((this.next -= dt) <= 0) {
      this.goals++;
      this.next = between(NEXT, rand());
      this.party = PARTY;
      this.rain = CONFETTI;
      fares.bonus = 2;
      for (const { v } of this.fans) v.cheer = 3.5 + rand() * 3;
      sfx.cheer();
    }
    if (this.party > 0) this.tell(`GOAL! Every fare pays double for ${Math.ceil(this.party)} s`, 'good');
    else if (this.news === 0) this.tell(`Vietnam ${this.goals} : 0`);
  }

  honk({ bike, fares, run, boost }: Stage) {
    const near = this.fans.filter(({ v, tired }) => tired === 0 && v.p.distanceTo(bike.pos) < EARSHOT);
    if (!near.length) return;
    for (const fan of near) {
      fan.tired = AGAIN;
      fan.v.cheer = 2.4;
      boost.add('fan');
    }
    fares.cash += SHOUT * near.length;
    run.feat('fan', near.length);
    if (this.party > 0) return;
    this.tell(`${near.length === 1 ? 'A fan cheers' : `${near.length} fans cheer`} with you +${vnd(SHOUT * near.length)}`, 'good');
    this.news = 2;
  }

  look(dt: number) {
    this.rain = Math.max(0, this.rain - dt);
    this.fill += (Math.min(1, this.rain) - this.fill) * Math.min(1, dt * 2.5);
    if (this.fill < 0.01) this.fill = 0;
    for (const { v } of this.fans) {
      if (v.seen) this.flags.show(v, [v.place], [RED]);
      else this.flags.hide(v);
    }
    this.flags.settle();
  }
}
