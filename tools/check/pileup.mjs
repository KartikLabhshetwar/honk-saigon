import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { testAssets } from './lib/assets.mjs';

const vite = await createServer({ logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
  const THREE = await vite.ssrLoadModule('three/webgpu');
  const { Traffic } = await vite.ssrLoadModule('/src/traffic.ts');
  const { Bike } = await vite.ssrLoadModule('/src/bike.ts');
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
  console.log(`pileup ok: speed ${bike.speed.toFixed(1)}, z ${bike.pos.z.toFixed(1)}, crashes ${crashes}`);
} finally {
  await vite.close();
}
