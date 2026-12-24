import * as THREE from 'three/webgpu';
import {
  Fn, Loop, abs, cameraPosition, cameraViewMatrix, cos, exp, float, floor, int, mix, mrt, positionLocal, positionWorld, sin, smoothstep, step, uniform, uniformArray, vec2, vec3, vec4,
} from 'three/tsl';
import type { Bike } from './bike';
import { KERB } from './city';
import { coarseness, drenched, lamplight, mirrored, ripples } from './look';
import { dice, soft } from './noise';
import type { Show } from './show';
import type { Traffic } from './traffic';

/** How fast anything gets through the water, in metres a second. */
export const FLOOD_SPEED = 4.5;
/** How high the water stands over the road. */
const LEVEL = 0.3;
/** Half the width of the water, which runs into the shops, and half its length. */
const WIDE = 12.6;
const LONG = 13;
/** How fast a wave runs away from what made it, and how far something drives from one wave to the next. */
const RUN = 1.3;
const APART = 0.62;
const TAU = Math.PI * 2;

/** Brown water between two kerbs: it mirrors the houses, rings where rain falls and carries the wakes of whatever drives through it. */
function water(wakes: THREE.Vector4[], clock: any, high: any) {
  const m = drenched(new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false }));
  m.mrtNode = mrt({ velocity: vec4(0) });
  const p: any = positionWorld;
  const x: any = abs((positionLocal as any).x);
  const z: any = abs((positionLocal as any).z);
  const uneven: any = soft(vec3(p.x.mul(0.55), 0, p.z.mul(0.55))).mul(0.6).add(soft(vec3(p.x.mul(1.9), 7, p.z.mul(1.9))).mul(0.25));
  const surface = (away: any): any => high.sub(smoothstep(6.5, LONG - 0.6, away).mul(LEVEL + 0.03));
  m.positionNode = vec3((positionLocal as any).x, surface(z), (positionLocal as any).z);
  const ground = mix(float(0), mix(float(0.25), float(KERB), step(6.32, x)), step(5.98, x));
  const depth: any = surface(z).sub(ground).add(uneven.mul(smoothstep(5.5, 9, z)).mul(0.03)).toVar();

  const sources = uniformArray(wakes, 'vec4');
  const stirred: any = Fn(() => {
    const sum: any = vec3(0).toVar();
    Loop({ start: int(0), end: int(wakes.length), type: 'int', condition: '<' }, ({ i }: any) => {
      const from: any = sources.element(i);
      const away: any = p.xz.sub(from.xy).toVar();
      const far: any = away.length().max(0.02).toVar();
      const age: any = clock.sub(from.z).max(0).toVar();
      const ring: any = far.sub(age.mul(RUN)).div(age.mul(0.22).add(0.13));
      const wave: any = cos(ring.mul(2.6)).mul(exp(ring.mul(ring).negate())).mul(exp(age.mul(-1.25))).mul(from.w);
      const wash: any = far.div(age.mul(0.42).add(0.2));
      const left: any = exp(wash.mul(wash).add(age.mul(1.7)).negate()).mul(from.w);
      sum.addAssign(vec3(away.div(far).mul(wave), left));
    });
    return sum;
  })().toVar();

  const drift: any = clock.mul(0.11);
  const at: any = p.xz.add(vec2(drift, drift.mul(0.6)));
  const lap = (size: number, pace: number, seed: number): any => soft(vec3(at.x.mul(size), clock.mul(pace).add(seed), at.y.mul(size)));
  const wide: any = coarseness().toVar();
  const [short, fine]: any[] = [smoothstep(0.05, 0.14, wide), smoothstep(0.015, 0.045, wide)].map((lost: any) => lost.toVar());
  const swell = vec2(lap(0.8, 0.5, 0), lap(0.8, 0.5, 40)).mul(0.03).add(vec2(lap(3.7, 0.9, 9), lap(3.7, 0.9, 70)).mul(short.oneMinus()).mul(0.026)).add(vec2(lap(12, 1.8, 21), lap(12, 1.8, 90)).mul(fine.oneMinus()).mul(0.03));
  const steep: any = swell.add(ripples.xy.mul(1.4)).add(stirred.xy.mul(0.26));
  const slope: any = steep.div(steep.length().mul(2.2).add(1)).toVar();

  const cell: any = floor(at.div(0.62));
  const own = (k: number): any => dice(vec3(cell, k));
  const turn: any = own(3.3).mul(TAU);
  const off: any = at.div(0.62).sub(cell).sub(vec2(own(1.1), own(2.2)).mul(0.6).add(0.2)).mul(0.62);
  const leaf: any = vec2(off.x.mul(cos(turn)).add(off.y.mul(sin(turn))).div(0.055), off.y.mul(cos(turn)).sub(off.x.mul(sin(turn))).div(0.021)).length();
  const afloat = smoothstep(1.05, 0.9, leaf).mul(step(0.86, own(5.5))).mul(smoothstep(0.004, 0.02, depth));
  const dry = mix(vec3(0.075, 0.045, 0.018), vec3(0.06, 0.066, 0.02), own(7.7));

  const froth: any = soft(vec3(p.x.mul(9), clock.mul(1.1), p.z.mul(9))).mul(0.34).add(soft(vec3(p.x.mul(31), clock.mul(2), p.z.mul(31))).mul(0.4)).add(0.5);
  const foam: any = smoothstep(0.3, 1.15, stirred.z.mul(froth.add(0.35))).mul(0.62);
  const look: any = cameraPosition.sub(p).normalize();
  const through: any = depth.max(0).div(look.y.max(0.22));
  const silt = lap(0.35, 0.06, 5).mul(0.16).add(1);
  m.colorNode = mix(mix(vec3(0.125, 0.092, 0.058).mul(silt), vec3(0.42, 0.37, 0.3), foam), dry, afloat);
  m.normalNode = (cameraViewMatrix as any).transformDirection(mix(vec3(slope.x, 1, slope.y), vec3(0, 1, 0), afloat).normalize());
  m.roughnessNode = mix(float(0.05).add(foam.mul(0.5)), float(0.55), afloat);
  const shine = mirrored(afloat.oneMinus().mul(foam.mul(0.7).oneMinus()), short.add(fine).mul(0.3));
  m.emissiveNode = (m.colorNode as any).mul(lamplight).add(shine.light);
  m.aoNode = shine.open;
  m.opacityNode = exp(through.mul(-14)).oneMinus().max(foam.mul(0.8)).max(afloat).mul(smoothstep(0, 0.006, depth));
  return m;
}

/** The flood of Monsoon Hour: a street under brown water. */
export class Flood implements Show {
  readonly group = new THREE.Group();
  private wakes: THREE.Vector4[];
  private next = 0;
  private clock = uniform(0);
  private high = uniform(0);
  private driven = 0;
  private at = new THREE.Vector3();

  constructor(coarse: boolean) {
    this.wakes = Array.from({ length: coarse ? 9 : 26 }, () => new THREE.Vector4(0, 0, -99, 0));
    const sheet = new THREE.PlaneGeometry(WIDE * 2, LONG * 2, 1, 40).rotateX(-Math.PI / 2);
    sheet.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Math.hypot(WIDE, LONG) + 1);
    const mesh = new THREE.Mesh(sheet, water(this.wakes, this.clock, this.high));
    mesh.receiveShadow = true;
    mesh.renderOrder = -1;
    this.group.add(mesh);
  }

  begin() {
    this.clock.value = 0;
    for (const w of this.wakes) w.set(0, 0, -99, 0);
  }

  update(dt: number, here: number, bike: Bike, traffic: Traffic) {
    this.clock.value += dt;
    this.high.value = THREE.MathUtils.lerp(-0.03, LEVEL, THREE.MathUtils.smoothstep(here, 0, 1));
    this.group.updateWorldMatrix(true, false);
    const pace = Math.abs(bike.speed);
    if ((this.driven += pace * dt) > APART) {
      this.driven = 0;
      if (this.wades(bike.pos)) this.stir(bike.pos.x + Math.sin(bike.yaw) * 0.55, bike.pos.z + Math.cos(bike.yaw) * 0.55, Math.min(1.2, pace / FLOOD_SPEED));
    }
    for (const v of traffic.list) {
      if (!this.wades(v.p)) continue;
      if (v.speed > FLOOD_SPEED) v.speed = Math.max(FLOOD_SPEED, v.speed - 20 * dt);
      const step = APART * 1.4;
      if (Math.floor(v.spin / step) !== Math.floor((v.spin - v.speed * dt) / step)) this.stir(v.p.x, v.p.z, Math.min(1, v.speed / FLOOD_SPEED));
    }
  }

  private wades(p: THREE.Vector3) {
    const { x, z } = this.group.worldToLocal(this.at.copy(p));
    return Math.abs(z) < 11 && Math.abs(x) < 9;
  }

  private stir(x: number, z: number, strength: number) {
    this.wakes[this.next].set(x, z, this.clock.value, strength);
    this.next = (this.next + 1) % this.wakes.length;
  }
}
