import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, cos, exp, float, hash, instanceIndex, mix, positionGeometry, sin, smoothstep, step, uniform, uv, vec3 } from 'three/tsl';
import type { Sfx } from './audio';
import { calm, glow } from './look';

/** How many bursts can hang in the sky at once, and how many sparks each has on a computer and on a phone. */
const BURSTS = 8;
const SPARKS = { fine: 150, coarse: 70 };
/** How a spark flies: metres a second at first, how fast the air stops it, how fast it sinks, and how many seconds it glows. */
const PACE = 29;
const DRAG = 1.9;
const FALL = 5.5;
const GLOW = 2.4;
/** Seconds between two bursts, and where they open: metres ahead, to either side of the street and up. */
const GAP = [0.22, 0.6];
const AHEAD = [88, 135];
const ASIDE = 7;
const UP = [18, 31];
const TINTS = [0xffa51f, 0xff2a14, 0xff3f96, 0x2f9dff, 0x46ff5a, 0xffd98a];
/** Sound takes about this long to come from there, in seconds. */
const LATE = 0.24;
const between = ([from, to]: number[]) => from + (to - from) * Math.random();

/** A party in the street: confetti, and fireworks over the roofs by night. */
export class Party {
  /** How much confetti flies, from 0 to 1. */
  confetti = 0;
  private left = 0;
  private rockets = false;
  private next = 0;
  private burst = 0;
  private now = uniform(0);
  private mesh: THREE.InstancedMesh;
  private sparks: number;

  constructor(scene: THREE.Scene, coarse: boolean) {
    this.sparks = SPARKS[coarse ? 'coarse' : 'fine'];
    const count = BURSTS * this.sparks;
    const shape = new THREE.PlaneGeometry(1, 1);
    shape.setAttribute('origin', new THREE.InstancedBufferAttribute(new Float32Array(count * 4).fill(-100), 4));
    shape.setAttribute('tint', new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3));
    const m = glow(0xffffff, 1, { side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    const i = float(instanceIndex);
    const seed: any = vec3(hash(i), hash(i.add(577)), hash(i.add(1291)));
    const origin: any = attribute('origin', 'vec4');
    const age: any = (this.now as any).sub(origin.w);
    const turn: any = seed.x.mul(Math.PI * 2);
    const rise: any = seed.y.mul(2).sub(1);
    const flat: any = rise.mul(rise).oneMinus().sqrt();
    const away: any = (vec3 as any)(cos(turn).mul(flat), rise, sin(turn).mul(flat)).mul(seed.z.mul(0.35).add(0.75).mul(PACE));
    const kept: any = exp(age.mul(-DRAG));
    const gone: any = kept.oneMinus().div(DRAG);
    const at: any = origin.xyz.add(away.mul(gone)).sub(vec3(0, age.sub(gone).mul(FALL / DRAG), 0));
    const going: any = away.mul(kept).sub(vec3(0, kept.oneMinus().mul(FALL / DRAG), 0));
    const life: any = age.div(seed.z.mul(0.4).add(0.6).mul(GLOW)).toVarying();
    const lit: any = step(0, age).mul(step(life, 1));
    const along: any = going.normalize();
    const side: any = along.cross(at.sub(cameraPosition)).normalize();
    const long: any = going.length().mul(0.085).add(0.45);
    m.positionNode = at.add(along.mul((positionGeometry as any).y.mul(long).mul(lit))).add(side.mul((positionGeometry as any).x.mul(0.36).mul(lit)));
    const blink: any = mix(float(1), step(0.45, hash(i.add((this.now as any).mul(14).floor().mul(37)))), smoothstep(0.55, 0.8, life));
    const edge: any = (uv() as any).sub(0.5).abs().mul(2).oneMinus();
    m.colorNode = mix(vec3(1, 0.95, 0.85), attribute('tint', 'vec3') as any, smoothstep(0, 0.16, life)).mul(mix(float(15), float(3.4), smoothstep(0, 0.35, life)));
    m.opacityNode = smoothstep(0, 0.7, edge.x).mul(smoothstep(0, 0.5, edge.y)).mul(smoothstep(1, 0.6, life)).mul(blink);
    this.mesh = new THREE.InstancedMesh(shape, m, count);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    const still = new THREE.Matrix4();
    for (let k = 0; k < count; k++) this.mesh.setMatrixAt(k, still);
    scene.add(this.mesh);
  }

  /** Lets it rain confetti for so many seconds, with rockets when it is dark, unless the player asked for a calm picture. */
  start(seconds: number, dark: boolean) {
    this.left = Math.max(this.left, seconds);
    this.rockets = dark && !calm;
    this.next = 0;
  }

  stop() {
    this.left = 0;
  }

  update(dt: number, camera: THREE.Camera, sfx: Sfx) {
    this.now.value += dt;
    this.left = Math.max(0, this.left - dt);
    this.confetti += (Math.min(1, this.left) - this.confetti) * Math.min(1, dt * 2.5);
    if (this.confetti < 0.01) this.confetti = 0;
    if (this.left > 0 && this.rockets && (this.next -= dt) <= 0) {
      this.next = between(GAP);
      this.fire(camera);
      sfx.firework(LATE);
    }
    this.mesh.visible = this.now.value < (this.mesh.geometry.attributes.origin as THREE.InstancedBufferAttribute).getW((this.burst + BURSTS - 1) % BURSTS * this.sparks) + GLOW;
  }

  /** Opens a burst over the street that the camera looks along. */
  private fire(camera: THREE.Camera) {
    const { origin, tint } = this.mesh.geometry.attributes as Record<string, THREE.InstancedBufferAttribute>;
    const { position: pos } = camera;
    const look = camera.getWorldDirection(new THREE.Vector3());
    const quarter = (Math.round(Math.atan2(look.x, look.z) / (Math.PI / 2)) * Math.PI) / 2;
    const [ahead, aside, up] = [between(AHEAD), between([-ASIDE, ASIDE]), between(UP)];
    const [x, z] = [Math.sin(quarter), Math.cos(quarter)];
    const color = new THREE.Color(TINTS[Math.floor(Math.random() * TINTS.length)]);
    const second = Math.random() < 0.35 ? new THREE.Color(TINTS[Math.floor(Math.random() * TINTS.length)]) : color;
    for (let k = 0; k < this.sparks; k++) {
      const at = this.burst * this.sparks + k;
      origin.setXYZW(at, pos.x + x * ahead + z * aside, up, pos.z + z * ahead - x * aside, this.now.value);
      const { r, g, b } = k % 2 ? second : color;
      tint.setXYZ(at, r, g, b);
    }
    origin.needsUpdate = tint.needsUpdate = true;
    this.burst = (this.burst + 1) % BURSTS;
  }
}
