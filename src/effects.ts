import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, float, mix, positionWorld, smoothstep, uv, vec3 } from 'three/tsl';
import type { Bike } from './bike';
import { groundHeight } from './city';
import { air, glow } from './look';
import { soft } from './noise';

const POOL = 72;

interface Kind {
  wet: number;
  life: number;
  grow: [number, number];
  lift: number;
  drag: number;
  thick: number;
}

/** How dust and water behave once a wheel has thrown them into the air. */
const DUST: Kind = { wet: 0, life: 1.5, grow: [0.34, 2.4], lift: 0.42, drag: 2.6, thick: 0.17 };
const SPRAY: Kind = { wet: 1, life: 0.55, grow: [0.14, 1.05], lift: -2.4, drag: 1.6, thick: 0.3 };
const WASH: Kind = { wet: 1, life: 0.6, grow: [0.1, 0.62], lift: -6.5, drag: 1.1, thick: 0.42 };

interface Puff {
  kind: Kind;
  age: number;
  size: number;
  turn: number;
  seed: number;
  at: THREE.Vector3;
  v: THREE.Vector3;
}

const around = (n: number) => (Math.random() - 0.5) * 2 * n;

/** Soft dust and road spray that hang in the light behind the wheels. */
export class Effects {
  private mesh: THREE.InstancedMesh;
  private looks = new THREE.InstancedBufferAttribute(new Float32Array(POOL * 4), 4);
  private pool: Puff[] = Array.from({ length: POOL }, () => ({ kind: DUST, age: Infinity, size: 1, turn: 0, seed: 0, at: new THREE.Vector3(), v: new THREE.Vector3() }));
  private next = 0;
  private owed = 0;
  private dummy = new THREE.Object3D();
  private p = new THREE.Vector3();
  private v = new THREE.Vector3();
  private fwd = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    const material = glow(0xffffff);
    const look: any = attribute('look', 'vec4');
    const c: any = uv().sub(0.5).mul(2);
    const puff: any = vec3(c.mul(1.7), look.y.mul(37).add(look.x.mul(0.7)));
    const cloud: any = soft(puff).add(soft(puff.mul(2)).mul(0.5)).add(soft(puff.mul(4)).mul(0.25)).mul(0.5).add(0.5);
    const light: any = air((positionWorld as any).sub(cameraPosition).normalize());
    material.colorNode = mix(mix(vec3(light.dot(vec3(0.3, 0.5, 0.2))), light, 0.3).mul(vec3(0.6, 0.52, 0.45)).min(0.9), light.mul(0.9).add(0.12), look.z);
    material.opacityNode = smoothstep(float(1), float(0), c.length().add(cloud.mul(0.9)).sub(0.2)).mul(look.w);
    const plane = new THREE.PlaneGeometry(1, 1);
    plane.setAttribute('look', this.looks);
    this.mesh = new THREE.InstancedMesh(plane, material, POOL);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  private emit(kind: Kind, at: THREE.Vector3, v: THREE.Vector3, size = 1) {
    const s = this.pool[this.next];
    this.next = (this.next + 1) % POOL;
    Object.assign(s, { kind, age: 0, size: size * (0.75 + Math.random() * 0.5), turn: around(Math.PI), seed: Math.random() });
    s.at.copy(at);
    s.v.copy(v);
  }

  /** Throws up what the wheels lift from the road: dust while it is dry, water while it is wet, and a wash to both sides where the street is flooded. */
  ride(bike: Bike, wet: number, dt: number, wading = false) {
    bike.forward(this.fwd);
    if (wading) {
      bike.dust = 0;
      this.owed = Math.min(6, this.owed + Math.abs(bike.speed) * 9 * dt);
      for (; this.owed >= 1; this.owed--) this.part(bike);
      return;
    }
    const soaked = wet > 0.35;
    if (soaked) bike.dust = 0;
    this.owed = soaked ? this.owed + Math.max(0, Math.abs(bike.speed) - 4) * 3.4 * dt : 0;
    for (; bike.dust >= 1; bike.dust--) this.behind(bike, DUST, 0.6, 0.7, 0);
    for (; this.owed >= 1; this.owed--) this.behind(bike, SPRAY, 0.72, 0.5, 1.5);
  }

  private behind(bike: Bike, kind: Kind, carried: number, spread: number, up: number) {
    this.p.copy(bike.pos).addScaledVector(this.fwd, -0.66);
    this.p.x += around(0.12);
    this.p.z += around(0.12);
    this.p.y = groundHeight(this.p.x, this.p.z) + 0.06;
    this.v.copy(bike.vel).multiplyScalar(carried).addScaledVector(this.fwd, -1);
    this.v.x += around(spread);
    this.v.z += around(spread);
    this.v.y = up * (0.6 + Math.random() * 0.6);
    this.emit(kind, this.p, this.v);
  }

  /** Water that the front wheel pushes aside. */
  private part(bike: Bike) {
    const side = Math.random() < 0.5 ? -1 : 1;
    const pace = Math.abs(bike.speed);
    this.p.copy(bike.pos).addScaledVector(this.fwd, 0.45 + around(0.25)).setY(0.3);
    this.p.x += this.fwd.z * side * 0.09;
    this.p.z -= this.fwd.x * side * 0.09;
    this.v.copy(bike.vel).multiplyScalar(0.45);
    const out = side * (0.35 + pace * 0.16) * (0.6 + Math.random() * 0.7);
    this.v.x += this.fwd.z * out;
    this.v.z -= this.fwd.x * out;
    this.v.y = (0.5 + pace * 0.24) * (0.5 + Math.random() * 0.7);
    this.emit(WASH, this.p, this.v);
  }

  /** Dust knocked loose at the front wheel. */
  crash(bike: Bike) {
    this.p.copy(bike.pos).addScaledVector(bike.forward(this.fwd), 0.75).setY(0.25);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + around(0.5);
      this.emit(DUST, this.p, this.v.set(Math.sin(a) * 1.9, 0.5 + Math.random(), Math.cos(a) * 1.9), 1.15);
    }
  }

  update(dt: number, camera: THREE.Camera) {
    const m = this.dummy;
    let count = 0;
    for (const s of this.pool) {
      const { kind } = s;
      if ((s.age += dt) >= kind.life) continue;
      const k = s.age / kind.life;
      s.v.multiplyScalar(Math.exp(-kind.drag * dt));
      s.v.y += kind.lift * dt;
      s.at.addScaledVector(s.v, dt);
      m.quaternion.copy(camera.quaternion);
      m.rotateZ(s.turn);
      const wide = Math.max(0.001, THREE.MathUtils.lerp(kind.grow[0], kind.grow[1], Math.sqrt(k)) * s.size);
      m.scale.setScalar(wide);
      m.position.copy(s.at).y += wide * 0.3;
      m.updateMatrix();
      this.mesh.setMatrixAt(count, m.matrix);
      const clear = THREE.MathUtils.smoothstep(s.at.distanceTo(camera.position), 1.2, 3.4);
      this.looks.setXYZW(count++, k, s.seed, kind.wet, kind.thick * Math.min(1, s.age / 0.08) * (1 - k) ** 1.4 * clear);
    }
    this.mesh.count = count;
    this.mesh.visible = count > 0;
    this.mesh.instanceMatrix.needsUpdate = this.looks.needsUpdate = true;
  }
}
