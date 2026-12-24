import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { testAssets } from './lib/assets.mjs';

const vite = await createServer({ logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
  const THREE = await vite.ssrLoadModule('three/webgpu');
  const { Bike } = await vite.ssrLoadModule('/src/bike.ts');
  const { LOT, ROAD, blockCenter } = await vite.ssrLoadModule('/src/city.ts');
  const { blockOf, collideCity } = await vite.ssrLoadModule('/src/block.ts');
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
  /** A place in front of something, for somebody who rides that way. */
  const before = ({ x, z }, yaw, away) => new THREE.Vector3(x - Math.sin(yaw) * away, 0, z - Math.cos(yaw) * away);
  let met = 0;
  let longest = 0;
  for (const [i, j] of [[4, 4], [5, 4], [4, 5], [5, 7], [1, 4], [-3, 9]]) {
    const { solids, walls } = blockOf(i, j);
    for (const thing of [...solids, ...walls.filter((w) => w.low)]) {
      const r = thing.r ?? Math.hypot(thing.wide, thing.long);
      for (const yaw of [0, 1.3, 2.9, 4.4]) {
        const from = before(thing, yaw, r + 0.75);
        if (collideCity(from.clone(), 0.7)) continue;
        bike.reset(from, yaw);
        let t = 0;
        let stands = 0;
        let side = 1;
        for (; t < 9 && bike.pos.distanceTo(from) < 4.5; t += 1 / 60) {
          bike.update(1 / 60, gas(stands > 0.7 ? side : 0), 9);
          stands = bike.vel.length() < 0.8 ? stands + 1 / 60 : 0;
          if (stands > 1.7) [stands, side] = [0.7, -side];
        }
        met++;
        longest = Math.max(longest, t);
      }
    }
  }
  assert.ok(longest < 5, `whoever runs into a tree, a cart, a bench or a fountain gets on without reversing (${longest.toFixed(1)} s)`);

  let beds = 0;
  for (const [i, j] of [[4, 5], [1, 4], [0, 27]]) {
    for (const plant of blockOf(i, j).plants) {
      const across = plant.wide > plant.long ? 0 : Math.PI / 2;
      if ([1.6, 0.8, 0, -0.8, -1.6].some((away) => collideCity(before(plant, across, away), 0.8))) continue;
      const speeds = [plant, { x: 0, z: ROAD / 2 - 3 }].map((place, k) => {
        bike.reset(before(place, k ? 0 : across, 1.6), k ? 0 : across);
        bike.speed = 8;
        bike.vel.copy(bike.forward()).multiplyScalar(8);
        for (let t = 0; t < 0.4; t += 1 / 60) assert.ok(!bike.update(1 / 60, gas(), 9), 'nobody crashes in a hedge');
        return bike.speed;
      });
      assert.ok(speeds[0] < speeds[1] - 0.2 && speeds[0] > 7, `hedges and flower beds slow a bike down but do not stop it (${speeds.map((v) => v.toFixed(1)).join(' and ')} m/s)`);
      beds++;
    }
  }
  assert.ok(beds > 15, `parks are planted (${beds})`);
  console.log(`bumps ok: walls are slid along, ${met} runs into trees, carts and benches took ${longest.toFixed(1)} s at the most, ${beds} hedges and flower beds slow a bike down`);
} finally {
  await vite.close();
}
