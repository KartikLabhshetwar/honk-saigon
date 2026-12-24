import * as THREE from 'three/webgpu';

export const COLS = 15;
export const ROWS = 25;
const ACROSS = 0.125;
const ALONG = 0.087;
const STEP = 1 / 60;
const FALL = 9.8 * STEP * STEP;
const KEEP = 0.982;
const FLOOR = 0.06;
const SOFT = 0.35;
/** How firmly the spine of the cloth is tied over the backs below it. */
const TIED = 0.12;
const SPINE = (COLS - 1) / 2;
/** The row that is belted to the second dancer. */
const BELT = 20;
const KNOTS = [SPINE - 1, SPINE, SPINE + 1];

/** Something round that the cloth rests on. */
export interface Ball {
  at: THREE.Vector3;
  r: number;
}

/** A sheet of silk that hangs from its first row and rests on what is under it. */
export class Silk {
  readonly geometry: THREE.BufferGeometry;
  private now = new Float32Array(COLS * ROWS * 3);
  private was = new Float32Array(COLS * ROWS * 3);
  private links: Uint16Array;
  private rest: Float32Array;
  private limp: Float32Array;
  private loose = new Uint8Array(COLS * ROWS).fill(1);
  private pattern: { point: Uint16Array; out: Float32Array; hair: Uint8Array };
  private back = new Float32Array(COLS * ROWS * 3);
  private side = new Float32Array(COLS * ROWS * 3);
  private up = new Float32Array(COLS * ROWS * 3);
  private rounds: number;
  private drawn = -1;

  constructor(pattern: THREE.BufferGeometry, rounds: number) {
    this.rounds = rounds;
    const links: number[] = [];
    const rest: number[] = [];
    const limp: number[] = [];
    const link = (c: number, r: number, dc: number, dr: number) => {
      if (c + dc < 0 || c + dc >= COLS || r + dr >= ROWS) return;
      links.push(r * COLS + c, (r + dr) * COLS + c + dc);
      rest.push(Math.hypot(dc * ACROSS, dr * ALONG));
      limp.push(Math.max(dc, dr) > 1 ? 0.08 : 0.25);
    };
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) for (const [dc, dr] of [[1, 0], [0, 1], [1, 1], [-1, 1], [2, 0], [0, 2]]) link(c, r, dc, dr);
    this.links = new Uint16Array(links);
    this.rest = new Float32Array(rest);
    this.limp = new Float32Array(limp);
    this.loose.fill(0, 0, COLS);
    for (const c of KNOTS) this.loose[BELT * COLS + c] = 0;
    const { position, normal } = pattern.attributes;
    const point = new Uint16Array(position.count);
    const out = new Float32Array(position.count * 3);
    const hair = new Uint8Array(position.count);
    for (let i = 0; i < position.count; i++) {
      point[i] = Math.round(position.getY(i) * 10) * COLS + Math.round(position.getX(i) * 10);
      out.set([position.getZ(i), normal.getX(i), normal.getY(i)], i * 3);
      hair[i] = pattern.attributes.look.getZ(i) > 0.1 ? 1 : 0;
    }
    this.pattern = { point, out, hair };
    this.geometry = pattern.clone();
    this.geometry.setAttribute('before', position.clone());
    for (const name of ['position', 'normal', 'before']) (this.geometry.attributes[name] as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, -0.8), 2.4);
  }

  /** Lays the sheet out flat from its rim to the belt and beyond, and lets it fall. */
  drape(rim: THREE.Vector3[], belt: THREE.Vector3, balls: Ball[]) {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const i = (r * COLS + c) * 3;
        const k = Math.min(1, r / 4);
        const { x, y, z } = rim[c];
        this.now[i] = x + ((SPINE - c) * ACROSS * 0.8 - x) * k;
        this.now[i + 1] = y + (1.75 - Math.abs(c - SPINE) * 0.08 - y) * k;
        this.now[i + 2] = z + ((belt.z - z) * r) / BELT;
      }
    }
    this.was.set(this.now);
    for (let k = 0; k < 90; k++) this.swing(rim, belt, balls);
    this.was.set(this.now);
    this.shape();
    this.settle();
  }

  /** Remembers where the cloth has just been seen, because the next frame is blended from there. The shadows are drawn before that and do not count. */
  settle() {
    const { position, before } = this.geometry.attributes as Record<string, THREE.BufferAttribute>;
    if (this.drawn === position.version) return;
    this.drawn = position.version;
    before.copyArray(position.array);
    before.needsUpdate = true;
  }

  update(rim: THREE.Vector3[], belt: THREE.Vector3, balls: Ball[]) {
    this.swing(rim, belt, balls);
    this.shape();
  }

  private swing(rim: THREE.Vector3[], belt: THREE.Vector3, balls: Ball[]) {
    const { now, was, links, rest, limp, loose } = this;
    for (let i = COLS * 3; i < now.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        const p = now[i + k];
        now[i + k] += (p - was[i + k]) * KEEP;
        was[i + k] = p;
      }
      now[i + 1] -= FALL;
    }
    for (let r = 2; r < ROWS; r++) {
      const off = now[(r * COLS + SPINE) * 3] * TIED;
      for (let c = 0; c < COLS; c++) {
        now[(r * COLS + c) * 3] -= off;
        was[(r * COLS + c) * 3] -= off;
      }
    }
    rim.forEach((p, c) => p.toArray(now, c * 3));
    for (const c of KNOTS) now.set([belt.x + (SPINE - c) * ACROSS * 0.9, belt.y, belt.z], (BELT * COLS + c) * 3);
    for (let round = 0; round < this.rounds; round++) {
      for (let l = 0; l < rest.length; l++) {
        const [p, q] = [links[l * 2], links[l * 2 + 1]];
        const free = loose[p] + loose[q];
        if (free === 0) continue;
        const a = p * 3;
        const b = q * 3;
        const x = now[b] - now[a];
        const y = now[b + 1] - now[a + 1];
        const z = now[b + 2] - now[a + 2];
        const far = Math.sqrt(x * x + y * y + z * z) || 1e-6;
        const pull = (((far - rest[l]) / far) * (far < rest[l] ? limp[l] * 2 : 1)) / free;
        if (loose[p]) {
          now[a] += x * pull;
          now[a + 1] += y * pull;
          now[a + 2] += z * pull;
        }
        if (loose[q]) {
          now[b] -= x * pull;
          now[b + 1] -= y * pull;
          now[b + 2] -= z * pull;
        }
      }
      if (round % 2 === 0) this.press(balls);
    }
    this.press(balls);
  }

  private press(balls: Ball[]) {
    const { now, was } = this;
    for (const { at, r } of balls) {
      for (let i = COLS * 3; i < now.length; i += 3) {
        const x = now[i] - at.x;
        const y = now[i + 1] - at.y;
        const z = now[i + 2] - at.z;
        const d2 = x * x + y * y + z * z;
        if (d2 >= r * r || d2 < 1e-8) continue;
        const push = r / Math.sqrt(d2);
        now[i] = at.x + x * push;
        now[i + 1] = at.y + y * push;
        now[i + 2] = at.z + z * push;
        for (let k = 0; k < 3; k++) was[i + k] += (now[i + k] - was[i + k]) * SOFT;
      }
    }
    for (let i = COLS * 3 + 1; i < now.length; i += 3) if (now[i] < FLOOR) now[i] = FLOOR;
  }

  /** Sews the pattern onto the points, with cloth that faces out and hair that stands off it. */
  private shape() {
    const { now, back, side, up } = this;
    const unit = (to: Float32Array, i: number, x: number, y: number, z: number) => {
      const n = Math.sqrt(x * x + y * y + z * z) || 1;
      to[i] = x / n;
      to[i + 1] = y / n;
      to[i + 2] = z / n;
    };
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const i = (r * COLS + c) * 3;
        const a = (Math.max(0, r - 1) * COLS + c) * 3;
        const b = (Math.min(ROWS - 1, r + 1) * COLS + c) * 3;
        const e = (r * COLS + Math.max(0, c - 1)) * 3;
        const f = (r * COLS + Math.min(COLS - 1, c + 1)) * 3;
        unit(back, i, now[b] - now[a], now[b + 1] - now[a + 1], now[b + 2] - now[a + 2]);
        unit(side, i, now[f] - now[e], now[f + 1] - now[e + 1], now[f + 2] - now[e + 2]);
        unit(up, i, back[i + 1] * side[i + 2] - back[i + 2] * side[i + 1], back[i + 2] * side[i] - back[i] * side[i + 2], back[i] * side[i + 1] - back[i + 1] * side[i]);
      }
    }
    const { position, normal } = this.geometry.attributes as Record<string, THREE.BufferAttribute>;
    const { point, out, hair } = this.pattern;
    const to = position.array as Float32Array;
    const facing = normal.array as Float32Array;
    for (let v = 0; v < point.length; v++) {
      const i = point[v] * 3;
      const fall = out[v * 3 + 2] * (point[v] % COLS < SPINE ? -1 : 1);
      const long = hair[v] ? 0.5 : 1;
      for (let k = 0; k < 3; k++) {
        to[v * 3 + k] = now[i + k] + up[i + k] * out[v * 3] + back[i + k] * out[v * 3 + 1] + side[i + k] * fall;
        facing[v * 3 + k] = up[i + k] * long;
      }
    }
    position.needsUpdate = normal.needsUpdate = true;
  }
}
