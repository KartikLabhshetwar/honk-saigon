import * as THREE from 'three/webgpu';
import { GRID, LIMIT, nodePos } from './city';
import { bx, cyl, model, sph, vertexMat } from './mesh';
import type { Bike } from './bike';

const DIRS: [number, number][] = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const BODY_COLORS = [0xd8433b, 0x1d5fa8, 0xf2f2f2, 0x222428, 0xe6a82e, 0x2a9d58, 0xcc5a8a, 0x8fd3e8, 0x9a1f2a];

interface Vehicle {
  p: THREE.Vector3;
  yaw: number;
  speed: number;
  base: number;
  dir: number;
  ti: number;
  tj: number;
  lane: number;
  nudge: number;
  cyclo: boolean;
  slot: number;
  stuck: number;
  ghost: number;
  nearCd: number;
}

const wheel = (z: number, r = 0.28) => cyl(r, 0.1, 0x1b1b1b, 0, r, z, 0, Math.PI / 2);

export class Traffic {
  list: Vehicle[] = [];
  private all: Vehicle[] = [];
  private fwd = new THREE.Vector3();
  private scooterBody: THREE.InstancedMesh;
  private scooterRider: THREE.InstancedMesh;
  private cycloMesh: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  private wp = new THREE.Vector3();
  private tmp = new THREE.Vector3();

  constructor(scene: THREE.Scene, scooters: number, cyclos: number) {
    const mat = vertexMat();
    this.scooterBody = new THREE.InstancedMesh(
      model([wheel(0.58), wheel(-0.58), bx(0.46, 0.62, 0.18, 0xffffff, 0, 0.72, 0.42), bx(0.2, 0.2, 0.9, 0xffffff, 0, 0.5, 0), bx(0.42, 0.34, 0.68, 0xffffff, 0, 0.72, -0.34), bx(0.36, 0.1, 0.74, 0x333333, 0, 0.93, -0.3), bx(0.8, 0.06, 0.06, 0xcccccc, 0, 1.12, 0.48)]),
      mat,
      scooters,
    );
    this.scooterRider = new THREE.InstancedMesh(
      model([bx(0.4, 0.2, 0.5, 0x2d3140, 0, 1.03, -0.08), bx(0.46, 0.6, 0.28, 0x6b7a8f, 0, 1.38, -0.22, -0.15), bx(0.1, 0.1, 0.6, 0x6b7a8f, 0.26, 1.34, 0.12, 0.35), bx(0.1, 0.1, 0.6, 0x6b7a8f, -0.26, 1.34, 0.12, 0.35), sph(0.16, 0xc98f62, 0, 1.82, -0.16), sph(0.19, 0xe8e8e8, 0, 1.88, -0.18)]),
      mat,
      scooters,
    );
    this.cycloMesh = new THREE.InstancedMesh(
      model([
        wheel(-0.9, 0.34),
        cyl(0.3, 0.08, 0x1b1b1b, 0.55, 0.3, 0.55, 0, Math.PI / 2),
        cyl(0.3, 0.08, 0x1b1b1b, -0.55, 0.3, 0.55, 0, Math.PI / 2),
        bx(1.0, 0.12, 0.8, 0x1f4f7a, 0, 0.55, 0.55),
        bx(1.0, 0.6, 0.12, 0x1f4f7a, 0, 0.9, 0.18),
        bx(1.02, 0.1, 0.9, 0xb8302a, 0, 1.55, 0.5, 0.15),
        bx(0.1, 0.1, 1.4, 0x9aa0a6, 0, 0.75, -0.35),
        bx(0.38, 0.55, 0.26, 0xd9d2c0, 0, 1.0, 0.5),
        sph(0.15, 0xc98f62, 0, 1.4, 0.5),
        bx(0.4, 0.6, 0.26, 0x4c6b3c, 0, 1.55, -0.85),
        sph(0.15, 0xc98f62, 0, 2.0, -0.85),
        cyl(0.4, 0.22, 0xe9d8a1, 0, 2.2, -0.85, 0, 0, 0.02),
      ]),
      mat,
      Math.max(1, cyclos),
    );
    const c = new THREE.Color();
    for (let i = 0; i < scooters; i++) this.scooterBody.setColorAt(i, c.setHex(BODY_COLORS[i % BODY_COLORS.length]));
    for (const m of [this.scooterBody, this.scooterRider, this.cycloMesh]) {
      m.castShadow = true;
      m.frustumCulled = false;
      scene.add(m);
    }
    for (let i = 0; i < scooters + cyclos; i++) {
      const cyclo = i >= scooters;
      this.all.push(this.spawn({ cyclo, slot: cyclo ? i - scooters : i, stuck: 0, ghost: 0, nearCd: 0 } as Vehicle));
    }
    this.list = this.all;
  }

  setDensity(scooters: number, cyclos: number, bike: Bike) {
    this.list = this.all.filter((v) => v.slot < (v.cyclo ? cyclos : scooters));
    this.scooterBody.count = this.scooterRider.count = Math.min(scooters, this.scooterBody.instanceMatrix.count);
    this.cycloMesh.count = Math.min(cyclos, this.cycloMesh.instanceMatrix.count);
    bike.forward(this.fwd);
    for (const v of this.list) this.spawn(v, bike.pos, this.fwd, 12);
    this.draw();
  }

  private spawn(v: Vehicle, near?: THREE.Vector3, fwd?: THREE.Vector3, minDist = 60) {
    let i = 0;
    let j = 0;
    for (let tries = 0; tries < 40; tries++) {
      i = Math.floor(Math.random() * (GRID + 1));
      j = Math.floor(Math.random() * (GRID + 1));
      if (!near || !fwd) break;
      const n = nodePos(i, j, this.tmp).sub(near);
      const d = n.length();
      const ahead = n.x * fwd.x + n.z * fwd.z;
      if (d > minDist && d < 130 && (minDist < 60 || ahead < 0 || d > 100)) break;
    }
    v.stuck = 0;
    v.ghost = 0;
    const options = DIRS.map((_, k) => k).filter((k) => this.valid(i, j, k));
    v.dir = options[Math.floor(Math.random() * options.length)];
    v.ti = i + DIRS[v.dir][0];
    v.tj = j + DIRS[v.dir][1];
    v.lane = v.cyclo ? 4.6 : 1.4 + Math.random() * 3.6;
    v.base = v.cyclo ? 3.5 + Math.random() : 7 + Math.random() * 5;
    v.speed = v.base;
    v.nudge = 0;
    v.yaw = Math.atan2(DIRS[v.dir][0], DIRS[v.dir][1]);
    const t = 0.15 + Math.random() * 0.7;
    v.p = nodePos(i, j).lerp(nodePos(v.ti, v.tj, this.wp), t);
    v.p.x += -DIRS[v.dir][1] * v.lane;
    v.p.z += DIRS[v.dir][0] * v.lane;
    return v;
  }

  private valid(i: number, j: number, k: number) {
    const ni = i + DIRS[k][0];
    const nj = j + DIRS[k][1];
    return ni >= 0 && nj >= 0 && ni <= GRID && nj <= GRID;
  }

  private waypoint(v: Vehicle) {
    const [dx, dz] = DIRS[v.dir];
    const off = Math.min(LIMIT, v.lane + v.nudge);
    return nodePos(v.ti, v.tj, this.wp).add(this.tmp.set(-dz * off, 0, dx * off));
  }

  update(dt: number, bike: Bike) {
    bike.forward(this.fwd);
    for (const v of this.list) {
      if (v.p.distanceTo(bike.pos) > 150) this.spawn(v, bike.pos, this.fwd);
      let wp = this.waypoint(v);
      if (Math.hypot(wp.x - v.p.x, wp.z - v.p.z) < 2.2) {
        const options = DIRS.map((_, k) => k).filter((k) => k !== (v.dir + 2) % 4 && this.valid(v.ti, v.tj, k));
        const straight = options.includes(v.dir) && Math.random() < 0.5;
        v.dir = straight ? v.dir : options.length ? options[Math.floor(Math.random() * options.length)] : (v.dir + 2) % 4;
        v.ti += DIRS[v.dir][0];
        v.tj += DIRS[v.dir][1];
        wp = this.waypoint(v);
      }
      let diff = Math.atan2(wp.x - v.p.x, wp.z - v.p.z) - v.yaw;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      v.yaw += THREE.MathUtils.clamp(diff, -3 * dt, 3 * dt);

      const fx = Math.sin(v.yaw);
      const fz = Math.cos(v.yaw);
      let target = v.base * (Math.abs(diff) > 0.5 ? 0.55 : 1) + v.nudge * 1.5;
      const blocked = (x: number, z: number, reach: number, width: number) => {
        const ox = x - v.p.x;
        const oz = z - v.p.z;
        const ahead = ox * fx + oz * fz;
        return ahead > 0 && ahead < reach && Math.abs(ox * fz - oz * fx) < width;
      };
      if (v.ghost <= 0) {
        if (blocked(bike.pos.x, bike.pos.z, 6, 1.6)) target = 0;
        for (const o of this.list) {
          if (o === v) continue;
          const same = Math.cos(o.yaw - v.yaw) > 0.5;
          if (blocked(o.p.x, o.p.z, same ? 3.5 : 1.8, 1.1)) target = Math.min(target, same ? o.speed * 0.8 : 0.5);
        }
      }
      v.speed += THREE.MathUtils.clamp(target - v.speed, -14 * dt, 5 * dt);
      v.p.x += fx * v.speed * dt;
      v.p.z += fz * v.speed * dt;
      v.nudge = Math.max(0, v.nudge - dt * 0.5);
      v.ghost = Math.max(0, v.ghost - dt);
      v.nearCd = Math.max(0, v.nearCd - dt);
      v.stuck = v.speed < 0.6 ? v.stuck + dt : 0;
      if (v.stuck > 2.5) {
        v.stuck = 0;
        v.ghost = 1.6;
        v.nudge = 2.6;
      }
    }
    this.draw();
  }

  honk(bike: Bike) {
    const f = bike.forward(new THREE.Vector3());
    let n = 0;
    for (const v of this.list) {
      const ox = v.p.x - bike.pos.x;
      const oz = v.p.z - bike.pos.z;
      if (Math.hypot(ox, oz) < 18 && ox * f.x + oz * f.z > -2) {
        v.nudge = 2.6;
        n++;
      }
    }
    return n;
  }

  collide(bike: Bike) {
    let crashed = false;
    let near = 0;
    for (const v of this.list) {
      const ox = bike.pos.x - v.p.x;
      const oz = bike.pos.z - v.p.z;
      const d = Math.hypot(ox, oz);
      const min = v.cyclo ? 1.6 : 1.2;
      if (d < min && d > 0.001) {
        bike.pos.x = v.p.x + (ox / d) * min;
        bike.pos.z = v.p.z + (oz / d) * min;
        if (bike.hit(0.35)) crashed = true;
        v.speed = 0;
        v.nearCd = 3;
      } else if (d < min + 1.2 && Math.abs(bike.speed) > 9 && v.nearCd === 0 && bike.crashCooldown === 0) {
        v.nearCd = 3;
        near++;
      }
    }
    return { crashed, near };
  }

  private draw() {
    const d = this.dummy;
    for (const v of this.list) {
      d.position.copy(v.p);
      d.rotation.set(0, v.yaw, 0);
      d.updateMatrix();
      if (v.cyclo) this.cycloMesh.setMatrixAt(v.slot, d.matrix);
      else {
        this.scooterBody.setMatrixAt(v.slot, d.matrix);
        this.scooterRider.setMatrixAt(v.slot, d.matrix);
      }
    }
    for (const m of [this.scooterBody, this.scooterRider, this.cycloMesh]) m.instanceMatrix.needsUpdate = true;
  }
}
