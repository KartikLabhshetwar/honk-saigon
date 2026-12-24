import * as THREE from 'three/webgpu';
import type { Bike, Controls } from './bike';
import { ORIGIN } from './city';
import type { Traffic } from './traffic';

const LANE = -1.9;
const PACE = 8.6;
const GAP = 8;
/** How many metres of street the ride takes. */
const LONG = 2000;

/** Rides up the main street by itself behind the start screen. */
export class Cruise implements Controls {
  readonly from = new THREE.Vector3(LANE, 0, ORIGIN + 16);
  throttle = 0;
  steer = 0;
  brake = false;
  private time = 0;

  /** Sets the controls for this moment and tells when it is time to start again. */
  drive(dt: number, bike: Bike, traffic: Traffic) {
    this.time += dt;
    let pace = PACE;
    for (const { p, speed } of traffic.list) {
      const gap = p.z - bike.pos.z;
      if (gap > 0 && gap < GAP && Math.abs(p.x - bike.pos.x) < 1.1) pace = Math.min(pace, Math.max(0, speed - 0.6));
    }
    const lane = LANE + Math.sin(this.time * 0.42) * 0.55;
    this.throttle = THREE.MathUtils.clamp(0.12 + (pace - bike.speed) * 0.25, -0.3, 0.8);
    this.steer = THREE.MathUtils.clamp((lane - bike.pos.x) * 0.3 - bike.yaw * 1.9, -0.6, 0.6);
    return bike.pos.z > this.from.z + LONG;
  }
}
