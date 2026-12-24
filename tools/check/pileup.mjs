import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { testAssets } from './lib/assets.mjs';

globalThis.window ??= { addEventListener() {} };
const vite = await createServer({ logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
  const THREE = await vite.ssrLoadModule('three/webgpu');
  const { Traffic } = await vite.ssrLoadModule('/src/traffic.ts');
  const { Bike, Input } = await vite.ssrLoadModule('/src/bike.ts');
  const assets = await testAssets(vite);
  const traffic = new Traffic({ add() {} }, 4, 0, assets);
  const bike = new Bike({ add() {} }, assets);
  bike.speed = 14;
  bike.vel.set(0, 0, 14);
  const ring = [[0, 1], [0, -1], [1, 0.3], [-1, -0.3]];
  traffic.list.forEach((v, k) => {
    v.p.set(ring[k][0], 0, ring[k][1]);
    v.yaw = 0;
    v.speed = 0;
  });
  const dt = 1 / 60;
  let crashes = 0;
  for (let t = 0; t < 1.5; t += dt) {
    bike.speed = Math.min(19, bike.speed + 11 * dt);
    bike.vel.set(0, 0, bike.speed);
    bike.pos.addScaledVector(bike.vel, dt);
    bike.crashCooldown = Math.max(0, bike.crashCooldown - dt);
    traffic.update(dt, bike);
    if (traffic.collide(bike).crashed) crashes++;
  }
  assert.equal(crashes, 1, 'a pile-up counts as one crash');
  assert.ok(bike.speed > 10, `bike regains speed after a pile-up (speed ${bike.speed.toFixed(2)})`);
  assert.ok(bike.pos.z > 8, `bike drives out of the pile-up (z ${bike.pos.z.toFixed(2)})`);
  const [late] = traffic.list;
  traffic.list.length = 1;
  const standing = new Bike({ add() {} }, assets);
  standing.reset(new THREE.Vector3(-late.lane, 0, 10), 0);
  Object.assign(late, { dir: 1, ti: 4, tj: 5, yaw: 0, nudge: 0, ghost: 0, stuck: 0, speed: 11, base: 11 }).p.set(-late.lane, 0, -20);
  let gap = Infinity;
  for (let t = 0; t < 4; t += dt) {
    traffic.update(dt, standing);
    gap = Math.min(gap, standing.pos.z - late.p.z);
  }
  assert.ok(gap > 6 && gap < 11, `whoever comes up behind a standing bike stops behind the camera (${gap.toFixed(1)} m)`);

  const back = (waits) => {
    const input = new Input();
    const rider = new Bike({ add() {} }, assets);
    rider.pos.set(0, 0, 60);
    rider.speed = 12;
    rider.waits = waits;
    input.touch.brake = true;
    let stood = 0;
    for (let t = 0; t < 3; t += dt) {
      input.settle(dt, rider);
      rider.update(dt, input, 9);
      if (rider.speed === 0) stood += dt;
    }
    return [stood, rider.speed];
  };
  const [stood, speed] = back(false);
  assert.ok(stood > 0.5 && stood < 0.7 && speed < -2, `a held brake button reverses after a moment (${stood.toFixed(2)} s, ${speed.toFixed(1)} m/s)`);
  assert.equal(back(true)[1], 0, 'nobody backs away from a customer who is climbing on');

  console.log(`pileup ok: speed ${bike.speed.toFixed(1)}, z ${bike.pos.z.toFixed(1)}, crashes ${crashes}, followers stop ${gap.toFixed(1)} m behind`);
} finally {
  await vite.close();
}
