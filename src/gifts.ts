import * as THREE from 'three/webgpu';
import { mix, positionWorld, smoothstep, texture, uv } from 'three/tsl';
import type { Bike } from './bike';
import { vnd } from './fares';
import { lamplight } from './look';
import { alongRoute, bends, length, route, type Place } from './nav';
import { rampOn } from './ramps';
import { Twist, type Stage } from './twist';

/** How many envelopes hang in a row, how far apart, and how many rows a route has at most. */
export const ROW = 5;
const GAP = 3.2;
const LONG = GAP * (ROW - 1);
const MOST = 9;
/** Metres to the first row, between two rows, and kept free before and after a corner and before the stop. */
const FIRST = 34;
const EVERY = 46;
const CLEAR = 10;
/** Metres to the right of the middle of the road. */
const LANE = 2.3;
const HIGH = 1.05;
/** Where they hang over the far side of a ramp: metres past its top and metres up. */
const ARC = [[1.5, 1.7], [4.5, 2.05], [7.5, 2.05], [10.5, 1.7], [13.5, 1.3]];
const ARC_NEEDS = { before: 22, after: 32 };
const ARC_FREE = 30;
/** How near the bike has to come, to the side and up or down. */
const REACH = 1.45;
const TALL = 1.4;
const CHEST = 0.9;
const LUCKY = 1000;
const FULL = 6000;
const GROW = 0.4;
const BURST = 0.3;
const DOT = '#ff4b3a';
const NOWHERE = new THREE.Matrix4().makeScale(0, 0, 0);

export interface Hung extends Place {
  y: number;
  yaw: number;
}

/** Hangs rows of envelopes along a route: over its ramps, and in the right lane between its corners. */
export function rows(way: Place[], rand: () => number): Hung[][] {
  const total = length(way);
  const corners = bends(way);
  const found: { from: number; row: Hung[] }[] = [];
  const hang = (far: number, right: number, y: number): Hung => {
    const { x, z, yaw } = alongRoute(way, far);
    return { x: x - Math.cos(yaw) * right, y, z: z + Math.sin(yaw) * right, yaw };
  };
  const ramps = new Set<Place>();
  for (let far = ARC_NEEDS.before; far < total - ARC_NEEDS.after; far += 6) {
    const { x, z, yaw } = alongRoute(way, far);
    const ramp = rampOn(x, z);
    if (!ramp || ramps.has(ramp)) continue;
    ramps.add(ramp);
    const top = far + (ramp.x - x) * Math.sin(yaw) + (ramp.z - z) * Math.cos(yaw);
    if (top < ARC_NEEDS.before || top > total - ARC_NEEDS.after || corners.some((c) => c.far > top - CLEAR && c.far < top + ARC_NEEDS.after)) continue;
    found.push({ from: top, row: ARC.map(([past, y]) => hang(top + past, 0, y)) });
  }
  for (let far = FIRST; far + LONG < total - CLEAR; ) {
    const corner = corners.find((c) => c.far + CLEAR > far && c.far < far + LONG + CLEAR);
    const arc = found.find(({ from }) => from + ARC_FREE > far && from < far + LONG + CLEAR);
    if (corner || arc) {
      far = corner ? corner.far + CLEAR : arc!.from + ARC_FREE;
      continue;
    }
    const middle = alongRoute(way, far + LONG / 2);
    const wave = !rampOn(middle.x, middle.z) && rand() < 0.5;
    const start = far;
    found.push({ from: start, row: Array.from({ length: ROW }, (_, k) => hang(start + k * GAP, LANE + (wave ? Math.sin((k / (ROW - 1)) * Math.PI * 2) * 1.25 : 0), HIGH)) });
    far += LONG + EVERY;
  }
  return found.sort((a, b) => a.from - b.from).slice(0, MOST).map(({ row }) => row);
}

/** Paints a red envelope with a gold blossom. */
function packet() {
  const canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 384 });
  const g = canvas.getContext('2d')!;
  const red = g.createLinearGradient(0, 0, 0, 384);
  red.addColorStop(0, '#c2161c');
  red.addColorStop(1, '#94090f');
  g.fillStyle = red;
  g.fillRect(0, 0, 256, 384);
  g.strokeStyle = g.fillStyle = '#e9b949';
  g.lineWidth = 7;
  g.strokeRect(15, 15, 226, 354);
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(15, 92);
  g.quadraticCurveTo(128, 176, 241, 92);
  g.stroke();
  g.lineWidth = 6;
  g.beginPath();
  g.arc(128, 236, 74, 0, Math.PI * 2);
  g.stroke();
  for (let k = 0; k < 5; k++) {
    const turn = (k / 5) * Math.PI * 2 - Math.PI / 2;
    g.beginPath();
    g.ellipse(128 + Math.cos(turn) * 33, 236 + Math.sin(turn) * 33, 27, 22, turn, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = '#a30d13';
  g.beginPath();
  g.arc(128, 236, 13, 0, Math.PI * 2);
  g.fill();
  const picture = new THREE.CanvasTexture(canvas);
  picture.colorSpace = THREE.SRGBColorSpace;
  picture.anisotropy = 4;
  return picture;
}

interface Gift extends Hung {
  row: number;
  /** Seconds since it was hung up, and since it was caught, or -1. */
  age: number;
  caught: number;
}

/** Red envelopes with lucky money that hang over the way of the player. */
export class Gifts extends Twist {
  litter = 'blossom' as const;
  private mesh: THREE.InstancedMesh;
  private gifts: Gift[] = [];
  private caught: number[] = [];
  private goal: THREE.Vector3 | null = null;
  private found = 0;
  private won = 0;
  private news = 0;
  private time = 0;
  private place = new THREE.Object3D();

  constructor(scene: THREE.Scene) {
    super();
    const m = new THREE.MeshStandardNodeMaterial();
    const image: any = texture(packet(), uv());
    const gold: any = smoothstep(0.22, 0.4, image.g);
    m.colorNode = image.rgb;
    m.metalnessNode = gold.mul(0.75);
    m.roughnessNode = mix(0.62, 0.34, gold);
    m.emissiveNode = image.rgb.mul(lamplight.add(0.35).add(smoothstep(2.6, 0.4, (positionWorld as any).y).mul(0.1)));
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.4, 0.6, 0.02), m, MOST * ROW);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    for (let i = 0; i < MOST * ROW; i++) this.mesh.setMatrixAt(i, NOWHERE);
    this.place.rotation.order = 'YXZ';
    scene.add(this.mesh);
    this.mesh.visible = false;
  }

  start() {
    this.found = this.won = this.news = 0;
    this.goal = null;
    this.gifts = [];
    this.tell('Lucky money hangs along your way');
    this.news = 6;
  }

  leave() {
    this.gifts = [];
    this.dots = [];
    this.mesh.visible = false;
    this.tell('');
  }

  update(dt: number, stage: Stage) {
    const { bike, fares, rand } = stage;
    const goal = fares.target();
    if (goal !== this.goal) {
      this.goal = goal;
      this.hang(rows(route(bike.pos, goal, bike.yaw), rand));
    }
    for (const gift of this.gifts) {
      gift.age += dt;
      if (gift.caught >= 0) gift.caught += dt;
      else if (Math.hypot(gift.x - bike.pos.x, gift.z - bike.pos.z) < REACH && Math.abs(gift.y - bike.flight.high - CHEST) < TALL) this.take(gift, stage);
    }
    const left = new Map<number, Gift>();
    for (const gift of this.gifts) if (gift.caught < 0 && !left.has(gift.row) && !behind(bike, gift)) left.set(gift.row, gift);
    this.dots = [...left.values()].map(({ x, z }) => ({ x, z, color: DOT }));
    this.news = Math.max(0, this.news - dt);
    if (this.news === 0) this.tell(this.found ? `Lucky money +${vnd(this.won)}` : '', 'good');
  }

  private hang(all: Hung[][]) {
    this.caught = all.map(() => 0);
    this.gifts = all.flatMap((row, i) => row.map((at, k) => ({ ...at, row: i, age: -k * 0.05, caught: -1 })));
  }

  private take(gift: Gift, { fares, run, boost, sfx }: Stage) {
    gift.caught = 0;
    const n = ++this.caught[gift.row];
    this.found++;
    const pay = LUCKY + (n === ROW ? FULL : 0);
    this.won += pay;
    fares.cash += pay;
    boost.add('envelope');
    run.feat('envelope');
    sfx.gift(n);
    if (n < ROW) return;
    run.feat('trail');
    this.tell(`All ${ROW}! +${vnd(ROW * LUCKY + FULL)}`, 'good');
    this.news = 2.4;
  }

  look(dt: number, { camera }: Stage) {
    this.mesh.visible = this.gifts.length > 0;
    if (!this.mesh.visible) return;
    this.time += dt;
    const { place } = this;
    for (let i = 0; i < MOST * ROW; i++) {
      const gift = this.gifts[i];
      const gone = gift && gift.caught >= 0 ? Math.min(1, gift.caught / BURST) : 0;
      if (!gift || gift.age <= 0 || gone === 1) {
        this.mesh.setMatrixAt(i, NOWHERE);
        continue;
      }
      const far = Math.hypot(gift.x - camera.position.x, gift.z - camera.position.z);
      const grown = THREE.MathUtils.smoothstep(gift.age / GROW, 0, 1);
      place.position.set(gift.x, gift.y + Math.sin(this.time * 2.4 + i * 0.8) * 0.05 + gone * 1.1, gift.z);
      place.rotation.set(0, gift.yaw + Math.sin(this.time * 1.5 + i * 0.8) * 0.6 + gone * 7, 0);
      place.scale.setScalar(grown * (1 + THREE.MathUtils.smoothstep(far, 14, 70) * 0.9) * (1 - gone * gone));
      place.updateMatrix();
      this.mesh.setMatrixAt(i, place.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Whether the bike has already passed something. */
function behind(bike: Bike, at: Place) {
  return (at.x - bike.pos.x) * Math.sin(bike.yaw) + (at.z - bike.pos.z) * Math.cos(bike.yaw) < -2;
}
