import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { testAssets } from './lib/assets.mjs';

const vite = await createServer({ logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
  const THREE = await vite.ssrLoadModule('three/webgpu');
  const { Bike } = await vite.ssrLoadModule('/src/bike.ts');
  const { LOT, blockCenter } = await vite.ssrLoadModule('/src/city.ts');
  const { blockOf } = await vite.ssrLoadModule('/src/block.ts');
  const assets = await testAssets(vite);
  const bike = new Bike({ add() {} }, assets);
  const middle = blockCenter(4, 4);
  const cell = blockOf(4, 4);
  const trees = [...cell.solids];
  cell.solids.length = 0;
  const gas = (steer = 0) => ({ throttle: 1, steer, brake: false });

  /** Rides up to the wall of a block that faces +x, at an angle to it. */
  const meet = (speed, angle, fps, seconds, steer = 0) => {
    bike.reset(middle.clone().add(new THREE.Vector3(LOT + 1.2, 0, -10)), -angle);
    bike.speed = speed;
    bike.vel.copy(bike.forward()).multiplyScalar(speed);
    let crashes = 0;
    let slowest = Infinity;
    for (let t = 0; t < seconds; t += 1 / fps) {
      if (bike.update(1 / fps, gas(t < 1 ? steer : 0), 9)) crashes++;
      slowest = Math.min(slowest, bike.speed);
      assert.ok(bike.pos.x - middle.x >= LOT + 0.7 - 1e-6, 'nobody rides through a wall');
    }
    return { crashes, slowest, far: bike.pos.z - middle.z + 10 };
  };

  for (const fps of [30, 60, 120]) {
    const along = meet(12, 0.25, fps, 1);
    assert.equal(along.crashes, 0, 'brushing along a wall is no crash');
    assert.ok(along.slowest > 9 && along.far > 10, `and hardly slows the bike down (${along.slowest.toFixed(1)} m/s, ${along.far.toFixed(1)} m, ${fps} frames a second)`);
    assert.equal(meet(14, 1.2, fps, 1).crashes, 1, 'riding into a wall is one crash');
    for (const side of [-1, 1]) {
      const { crashes, far } = meet(3, Math.PI / 2, fps, 2, side);
      assert.equal(crashes, 0, 'nobody crashes at walking pace');
      assert.ok(far * side > 5, `whoever stands before a wall and turns the bars gets away without reversing (${(far * side).toFixed(1)} m, ${fps} frames a second)`);
    }
  }

  cell.solids.push(...trees);
  let met = 0;
  let longest = 0;
  for (const [i, j] of [[4, 4], [5, 4], [4, 5], [6, 6], [-3, 9]]) {
    for (const { x, z, r } of blockOf(i, j).solids) {
      for (const yaw of [0, 1.3, 2.9, 4.4]) {
        bike.reset(new THREE.Vector3(x, 0, z).addScaledVector({ x: Math.sin(yaw), y: 0, z: Math.cos(yaw) }, -(r + 0.75)), yaw);
        const from = bike.pos.clone();
        let t = 0;
        let stands = 0;
        for (; t < 9 && bike.pos.distanceTo(from) < 7; t += 1 / 60) {
          bike.update(1 / 60, gas(stands > 0.7 ? 1 : 0), 9);
          stands = bike.vel.length() < 0.8 ? stands + 1 / 60 : 0;
        }
        met++;
        longest = Math.max(longest, t);
      }
    }
  }
  assert.ok(longest < 6, `whoever runs into a tree or a cart gets on without reversing (${longest.toFixed(1)} s)`);
  console.log(`bumps ok: walls are slid along, ${met} runs into trees and carts took ${longest.toFixed(1)} s at the most`);
} finally {
  await vite.close();
}
