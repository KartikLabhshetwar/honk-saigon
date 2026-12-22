import * as THREE from 'three/webgpu';
import { randomSpot, type Spot } from './city';
import type { Bike } from './bike';
import type { Assets } from './assets';
import { PERSONAS, type PersonaId } from './personas';

const NAMES = ['Chị Lan', 'Anh Minh', 'Bà Tư', 'Cô Hằng', 'Ông Sáu', 'Em Vy', 'Anh Khoa', 'Chị Thảo', 'Chú Bảy', 'Cô Mai'];
const PLACES = ['the phở stall', 'the flower market', 'the river ferry', 'the bánh mì cart', 'the night market', 'the cà phê corner', 'the pagoda', 'the old post office', 'the fabric market', 'the hẻm noodle shop'];
const BASE_FARE = 12000;
const PER_METER = 160;
const MAX_TIP = 25000;
const STOP_SPEED = 3.5;

export type FareEvent = 'pickup' | 'drop' | 'fail' | 'slow';

export const vnd = (n: number) => `${Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}₫`;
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
  name = '';
  place = '';
  toast = '';
  toastTime = 0;
  pickup!: Spot;
  dest!: Spot;
  persona: PersonaId = PERSONAS[0].id;
  private customer = new THREE.Group();
  private models = new Map<PersonaId, THREE.Object3D>();
  private arm!: THREE.Object3D;
  private marker: THREE.Mesh;
  private ring: THREE.Mesh;
  private beacon: THREE.Mesh;
  private clock = 0;
  private hintCooldown = 0;

  constructor(scene: THREE.Scene, assets: Assets) {
    for (const p of PERSONAS) {
      const model = assets.standing[p.id].clone();
      this.models.set(p.id, model);
      this.customer.add(model);
    }
    this.showCustomer(this.persona);

    const glow = (color: number, opacity: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, fog: false });
    this.marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.55), new THREE.MeshBasicMaterial({ color: 0xffb020, fog: false }));
    this.marker.position.y = 3;
    this.customer.add(this.marker);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(4.2, 5, 40).rotateX(-Math.PI / 2), glow(0xffb020, 0.75));
    this.beacon = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.6, 40, 32, 1, true).translate(0, 20, 0), glow(0x35e0a0, 0.22));
    this.ring.position.y = 0.05;
    scene.add(this.customer, this.ring, this.beacon);
  }

  reset(from: THREE.Vector3) {
    Object.assign(this, { cash: 0, rides: 0, combo: 0, crashes: 0, meter: 0, toast: '', toastTime: 0 });
    this.spawnCustomer(from);
  }

  showCustomer(id: PersonaId) {
    this.persona = id;
    for (const [k, model] of this.models) model.visible = k === id;
    this.arm = this.models.get(id)!.getObjectByName('ArmR')!;
  }

  say(text: string, time = 2.6) {
    this.toast = text;
    this.toastTime = time;
  }

  private spawnCustomer(from: THREE.Vector3) {
    do this.pickup = randomSpot();
    while (this.pickup.pos.distanceTo(from) < 50 || this.pickup.pos.distanceTo(from) > 170);
    this.phase = 'waiting';
    this.name = pick(NAMES);
    this.showCustomer(pick(PERSONAS).id);
    this.customer.position.copy(this.pickup.pos);
    this.customer.rotation.y = this.pickup.facing;
    this.customer.visible = true;
    this.ring.position.set(this.pickup.curb.x, 0.05, this.pickup.curb.z);
    (this.ring.material as THREE.MeshBasicMaterial).color.setHex(0xffb020);
    this.beacon.visible = false;
  }

  target() {
    return this.phase === 'waiting' ? this.pickup.curb : this.dest.curb;
  }

  onCrash() {
    if (this.phase === 'riding') {
      this.crashes++;
      this.say(this.crashes === 1 ? `${this.name}: "Ối! Careful!" Tip cut` : `${this.name} is furious. Tip shrinking`);
    }
    this.combo = 0;
  }

  update(dt: number, bike: Bike): FareEvent | null {
    this.clock += dt;
    this.toastTime = Math.max(0, this.toastTime - dt);
    this.hintCooldown = Math.max(0, this.hintCooldown - dt);
    this.marker.rotation.y += dt * 2.5;
    this.marker.position.y = 3 + Math.sin(this.clock * 3) * 0.25;
    this.arm.rotation.z = -2.5 + Math.sin(this.clock * 9) * 0.35;
    this.ring.scale.setScalar(1 + Math.sin(this.clock * 4) * 0.04);
    const slow = Math.abs(bike.speed) < STOP_SPEED;

    if (this.phase === 'waiting') {
      const d = bike.pos.distanceTo(this.pickup.curb);
      if (d < 5.5 && slow) {
        this.phase = 'riding';
        bike.setPassenger(this.persona);
        this.customer.visible = false;
        do this.dest = randomSpot();
        while (this.dest.curb.distanceTo(this.pickup.curb) < 110 || this.dest.curb.distanceTo(this.pickup.curb) > 280);
        this.place = pick(PLACES);
        const manhattan = Math.abs(this.dest.curb.x - this.pickup.curb.x) + Math.abs(this.dest.curb.z - this.pickup.curb.z);
        this.rideLimit = Math.round(manhattan / 8.5 + 12);
        this.rideLeft = this.rideLimit;
        this.meter = BASE_FARE;
        this.crashes = 0;
        this.ring.position.set(this.dest.curb.x, 0.05, this.dest.curb.z);
        (this.ring.material as THREE.MeshBasicMaterial).color.setHex(0x35e0a0);
        this.beacon.position.set(this.dest.curb.x, 0, this.dest.curb.z);
        this.beacon.visible = true;
        this.say(`${this.name} hops on: "To ${this.place}, nhanh lên!"`);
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
    if (this.rideLeft <= 0) {
      this.combo = 0;
      bike.setPassenger(null);
      this.say(`Too slow! ${this.name} walked off. No fare`);
      this.spawnCustomer(bike.pos);
      return 'fail';
    }
    if (bike.pos.distanceTo(this.dest.curb) < 5.5 && slow) {
      const fare = Math.round(this.meter / 500) * 500;
      if (this.crashes === 0) this.combo++;
      const tip = Math.round(((this.rideLeft / this.rideLimit) * MAX_TIP * (1 + 0.25 * this.combo) * 0.5 ** this.crashes) / 1000) * 1000;
      this.cash += fare + tip;
      this.rides++;
      bike.setPassenger(null);
      this.say(`+${vnd(fare)} fare  +${vnd(tip)} tip${this.combo > 1 ? `  (combo x${this.combo})` : ''}`, 3.2);
      this.spawnCustomer(bike.pos);
      return 'drop';
    }
    return null;
  }
}
