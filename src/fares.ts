import * as THREE from 'three/webgpu';
import { randomSpot, type Spot } from './city';
import { bx, model, pedestrian, vertexMat } from './mesh';
import type { Bike } from './bike';
import { PERSONAS, type Persona } from './personas';

const PLACES = ['Ben Thanh Market', 'the Opera House', 'Bui Vien Street', 'the Flower Market', 'the River Ferry', 'the Old Post Office', 'the Jade Pagoda', 'the Night Market', 'the Bus Station', 'the Fabric Market', 'the Riverside Park', 'Chinatown'];
const BASE_FARE = 12000;
const PER_METER = 150;
const MAX_TIP = 25000;
const STOP_SPEED = 3.5;

export type FareEvent = 'pickup' | 'drop' | 'fail' | 'slow';

export const vnd = (n: number) => `${Math.round(n).toLocaleString('en-US')}₫`;
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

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
  place = '';
  toast = '';
  toastTime = 0;
  speech = '';
  speechTime = 0;
  patience = 1;
  thrill = 0;
  lastPay = { fare: 0, tip: 0 };
  private chatterIn = 0;
  pickup!: Spot;
  dest!: Spot;
  private customer = new THREE.Group();
  private arm: THREE.Mesh;
  private looks: THREE.BufferGeometry[];
  private body: THREE.Mesh;
  private marker: THREE.Mesh;
  private ring: THREE.Mesh;
  private beacon: THREE.Mesh;
  private clock = 0;
  private hintCooldown = 0;

  constructor(scene: THREE.Scene) {
    const mat = vertexMat();
    this.looks = PERSONAS.map((p) => pedestrian(p.look.shirt, p.look.hat === 'conical'));
    this.body = new THREE.Mesh(this.looks[0], mat);
    this.arm = new THREE.Mesh(model([bx(0.1, 0.6, 0.1, 0xc98f62, 0, 0.3, 0)]), mat);
    this.arm.position.set(0.26, 1.3, 0);
    this.body.castShadow = true;
    this.customer.add(this.body, this.arm);

    const glow = (color: number, opacity: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, fog: false });
    this.marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.55), new THREE.MeshBasicMaterial({ color: 0xffb020, fog: false }));
    this.marker.position.y = 3;
    this.customer.add(this.marker);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(4.2, 5, 40).rotateX(-Math.PI / 2), glow(0xffb020, 0.75));
    this.beacon = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.6, 40, 32, 1, true).translate(0, 20, 0), glow(0x35e0a0, 0.22));
    this.ring.position.y = 0.05;
    scene.add(this.customer, this.ring, this.beacon);
  }

  get name() {
    return this.persona.name;
  }

  reset(from: THREE.Vector3, patience: number) {
    Object.assign(this, { cash: 0, rides: 0, combo: 0, crashes: 0, meter: 0, toast: '', toastTime: 0, speech: '', speechTime: 0, patience });
    this.spawnCustomer(from);
  }

  say(text: string, time = 2.6) {
    this.toast = text;
    this.toastTime = time;
  }

  talk(lines: string[], time = 3.2) {
    this.speech = pick(lines);
    this.speechTime = time;
  }

  private showCustomer(index: number) {
    this.body.geometry = this.looks[index];
  }

  onNearMiss() {
    if (this.phase !== 'riding') return;
    if (this.persona.speedLover) {
      this.thrill = Math.min(0.6, this.thrill + 0.12);
      if (this.speechTime <= 0) this.talk(['Woohoo! Again!', 'That was so close! Love it!', 'Faster!'], 1.8);
    } else {
      this.thrill = Math.max(-0.3, this.thrill - 0.06);
      if (this.speechTime <= 0) this.talk(['Too close!', 'Please, not so fast!', 'My heart!'], 1.8);
    }
  }

  onHonk() {
    if (this.phase === 'riding' && this.persona.id === 'tourist') this.thrill = Math.min(0.6, this.thrill + 0.03);
  }

  private spawnCustomer(from: THREE.Vector3) {
    do this.pickup = randomSpot();
    while (this.pickup.pos.distanceTo(from) < 50 || this.pickup.pos.distanceTo(from) > 170);
    this.phase = 'waiting';
    const prev = PERSONAS.indexOf(this.persona);
    const index = (prev + 1 + Math.floor(Math.random() * (PERSONAS.length - 1))) % PERSONAS.length;
    this.persona = PERSONAS[index];
    this.showCustomer(index);
    this.customer.position.copy(this.pickup.pos);
    this.customer.rotation.y = this.pickup.facing;
    this.customer.visible = true;
    this.ring.visible = true;
    this.ring.position.set(this.pickup.curb.x, 0.05, this.pickup.curb.z);
    (this.ring.material as THREE.MeshBasicMaterial).color.setHex(0xffb020);
    this.beacon.visible = false;
  }

  hideMarkers() {
    this.customer.visible = this.ring.visible = this.beacon.visible = false;
  }

  target() {
    return this.phase === 'waiting' ? this.pickup.curb : this.dest.curb;
  }

  onCrash() {
    if (this.phase === 'riding') {
      this.crashes++;
      this.talk(this.persona.lines.crash, 2.4);
      this.say(this.crashes === 1 ? 'Crash! Tip cut' : 'Another crash! Tip shrinking', 1.8);
    }
    this.combo = 0;
  }

  update(dt: number, bike: Bike): FareEvent | null {
    this.clock += dt;
    this.toastTime = Math.max(0, this.toastTime - dt);
    this.speechTime = Math.max(0, this.speechTime - dt);
    this.hintCooldown = Math.max(0, this.hintCooldown - dt);
    this.marker.rotation.y += dt * 2.5;
    this.marker.position.y = 3 + Math.sin(this.clock * 3) * 0.25;
    this.arm.rotation.z = -0.45 + Math.sin(this.clock * 9) * 0.4;
    this.ring.scale.setScalar(1 + Math.sin(this.clock * 4) * 0.04);
    const slow = Math.abs(bike.speed) < STOP_SPEED;

    if (this.phase === 'waiting') {
      const d = bike.pos.distanceTo(this.pickup.curb);
      if (d < 5.5 && slow) {
        this.phase = 'riding';
        bike.setPassenger(this.persona.id);
        this.customer.visible = false;
        do this.dest = randomSpot();
        while (this.dest.curb.distanceTo(this.pickup.curb) < 110 || this.dest.curb.distanceTo(this.pickup.curb) > 280);
        this.place = pick(PLACES);
        const manhattan = Math.abs(this.dest.curb.x - this.pickup.curb.x) + Math.abs(this.dest.curb.z - this.pickup.curb.z);
        this.rideLimit = Math.round((manhattan / 8.5 + 12) * this.persona.patience * this.patience);
        this.rideLeft = this.rideLimit;
        this.meter = BASE_FARE;
        this.crashes = 0;
        this.thrill = 0;
        this.chatterIn = 9 + Math.random() * 4;
        this.ring.position.set(this.dest.curb.x, 0.05, this.dest.curb.z);
        (this.ring.material as THREE.MeshBasicMaterial).color.setHex(0x35e0a0);
        this.beacon.position.set(this.dest.curb.x, 0, this.dest.curb.z);
        this.beacon.visible = true;
        this.talk(this.persona.lines.pickup.map((l) => l.replace('{place}', this.place).replace(/^./, (c) => c.toUpperCase())), 3.6);
        this.say(`Ride to ${this.place}`, 2.2);
        return 'pickup';
      }
      if (d < 10 && !slow && this.hintCooldown === 0) {
        this.hintCooldown = 3;
        this.say('Slow down to pick up!', 1.5);
        return 'slow';
      }
      return null;
    }

    this.meter += bike.vel.length() * dt * PER_METER;
    this.rideLeft -= dt;
    this.chatterIn -= dt;
    if (this.chatterIn <= 0 && this.speechTime <= 0) {
      this.chatterIn = 10 + Math.random() * 6;
      this.talk(this.persona.lines.chatter, 3.4);
    }
    if (this.rideLeft <= 0) {
      this.combo = 0;
      bike.setPassenger(null);
      this.talk(this.persona.lines.late, 3);
      this.say(`Too slow! ${this.name} walked off. No fare`);
      this.spawnCustomer(bike.pos);
      return 'fail';
    }
    if (bike.pos.distanceTo(this.dest.curb) < 5.5 && slow) {
      const fare = Math.round(this.meter / 500) * 500;
      if (this.crashes === 0) this.combo++;
      const p = this.persona;
      const raw = (this.rideLeft / this.rideLimit) * MAX_TIP * p.tip * (1 + 0.25 * this.combo) * p.crashPenalty ** this.crashes * (1 + this.thrill);
      const tip = Math.max(0, Math.round(raw / 1000) * 1000);
      this.cash += fare + tip;
      this.rides++;
      this.lastPay = { fare, tip };
      bike.setPassenger(null);
      this.talk(this.crashes > 1 ? p.lines.crash : p.lines.happy, 3.2);
      this.say(`+${vnd(fare)} fare  +${vnd(tip)} tip${this.combo > 1 ? `  combo x${this.combo}` : ''}`, 3.2);
      this.spawnCustomer(bike.pos);
      return 'drop';
    }
    return null;
  }
}
