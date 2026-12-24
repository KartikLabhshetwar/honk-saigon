import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { testAssets } from './lib/assets.mjs';

const vite = await createServer({ logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
  const THREE = await vite.ssrLoadModule('three/webgpu');
  const { Bike } = await vite.ssrLoadModule('/src/bike.ts');
  const { Boost } = await vite.ssrLoadModule('/src/boost.ts');
  const { Traffic } = await vite.ssrLoadModule('/src/traffic.ts');
  const { RAMP, deckAt, rampOf, rampOn } = await vite.ssrLoadModule('/src/ramps.ts');
  const { CELL, ROAD, groundHeight, inCell, nodePos } = await vite.ssrLoadModule('/src/city.ts');
  const assets = await testAssets(vite);
  const scene = { add() {} };
  const idle = { throttle: 0, steer: 0, brake: false };

  const near = Array.from({ length: 16 }, (_, i) => i - 4);
  const stretches = near.flatMap((i) => near.flatMap((j) => [rampOf(true, i, j), rampOf(false, i, j)]));
  const RAMPS = stretches.filter(Boolean);
  const share = RAMPS.length / stretches.length;
  assert.ok(share > 0.12 && share < 0.3, `a ramp on some streets, not on all (${share.toFixed(2)})`);
  for (const { x, z, north } of RAMPS) {
    const along = inCell(north ? z : x);
    assert.ok(Math.abs(along) + RAMP.run + RAMP.top / 2 < CELL / 2 - ROAD, 'ramps keep clear of the crossings');
    assert.equal(groundHeight(x, z), 0, 'ramps stand on the road');
    assert.equal(rampOn(x, z).x, x);
  }
  const ahead = nodePos(4, 5).z;
  assert.ok(RAMPS.some((r) => r.north && r.x === nodePos(4, 4).x && r.z > ahead && r.z < ahead + CELL), 'every shift starts with a ramp two blocks ahead');

  const { x, z } = RAMPS.find((r) => r.north);
  const fly = (speed, fps, aside = 0, early = 0) => {
    const bike = new Bike(scene, assets);
    bike.reset(new THREE.Vector3(x + aside, 0, z - 12 - early), 0);
    bike.speed = speed;
    bike.vel.set(0, 0, speed);
    let top = 0;
    let from = 0;
    const touches = [];
    for (let t = 0; t < 4 && bike.pos.z < z + 60; t += 1 / fps) {
      bike.speed = speed;
      bike.update(1 / fps, idle, 9);
      top = Math.max(top, bike.flight.high);
      if (bike.touch) touches.push(bike.touch);
      if (bike.touch === 'launch') from = bike.pos.z;
      if (bike.touch === 'land') return { air: bike.flight.flown, far: bike.pos.z - from, top, touches };
    }
    return { air: 0, far: 0, top, touches };
  };
  for (const speed of [8, 14, 19, 27]) {
    const [slow, fast] = [fly(speed, 30), fly(speed, 120)];
    assert.ok(Math.abs(slow.air - fast.air) < 0.09, `a jump is the same on slow and fast screens (${speed} m/s: ${slow.air.toFixed(2)} s, ${fast.air.toFixed(2)} s)`);
    assert.deepEqual(fast.touches, ['launch', 'land']);
  }
  for (const speed of [8, 14, 19, 27]) {
    for (const fps of [24, 60, 120]) {
      const missed = Array.from({ length: 24 }, (_, i) => fly(speed, fps, 0, (i / 24) * (speed / fps))).filter(({ air }) => air < 0.25).length;
      assert.equal(missed, 0, `a ramp always throws the bike, wherever a frame happens to fall (${speed} m/s, ${fps} frames a second)`);
    }
  }
  const [low, high] = [fly(14, 60), fly(27, 60)];
  assert.ok(high.air > low.air + 0.2 && high.top > 1.7 && high.top < 2.4, `faster means higher and longer (${low.top.toFixed(2)} m, ${high.top.toFixed(2)} m)`);
  assert.ok(high.far < CELL * 0.75, `even a boosted jump ends within the next crossing (${high.far.toFixed(1)} m)`);
  assert.equal(fly(2.5, 60).air, 0, 'nobody takes off at walking pace');
  assert.deepEqual(fly(14, 60, RAMP.wide / 2 + 0.4).touches, [], 'riding past a ramp does nothing');

  const side = new Bike(scene, assets);
  side.reset(new THREE.Vector3(x + 3, 0, z), -Math.PI / 2);
  let bumps = 0;
  for (let t = 0; t < 1.5; t += 1 / 60) {
    side.speed = 5;
    side.update(1 / 60, idle, 9);
    if (side.touch === 'bump') bumps++;
  }
  assert.ok(bumps > 0 && side.flight.high === 0 && side.pos.x > x, 'the side of a ramp is a wall');

  const traffic = new Traffic(scene, 1, 0, assets);
  const [v] = traffic.list;
  const over = new Bike(scene, assets);
  let passed = 0;
  let crashed = false;
  over.reset(new THREE.Vector3(x, 0, z - 12), 0);
  for (let t = 0; t < 2; t += 1 / 60) {
    v.p.set(x + 0.4, 0, z + 10);
    over.speed = 19;
    over.update(1 / 60, idle, 9);
    const hit = traffic.collide(over);
    passed += hit.over;
    crashed ||= hit.crashed;
  }
  assert.ok(passed === 1 && !crashed, `a jump clears a scooter behind the ramp and counts it once (${passed})`);

  const boost = new Boost();
  assert.ok(boost.start() && !boost.start(), 'a full tank is good for one burst');
  let burst = 0;
  for (; boost.on; burst += 1 / 60) boost.update(1 / 60);
  assert.ok(Math.abs(burst - 2.8) < 0.05 && !boost.start(), 'an empty tank does nothing');
  for (let i = 0; i < 5; i++) boost.add('near');
  assert.ok(boost.ready, 'five near misses fill the tank');
  const racer = new Bike(scene, assets);
  racer.boosting = true;
  let quick = 0;
  for (; racer.speed < 26 && quick < 5; quick += 1 / 60) racer.update(1 / 60, idle, 9);
  assert.ok(quick < 1.6, `a boost pulls hard without the gas (${quick.toFixed(2)} s to 94 km/h)`);
  racer.boosting = false;
  let last = racer.speed;
  for (let t = 0; t < 1; t += 1 / 60) {
    racer.update(1 / 60, { ...idle, throttle: 1 }, 9);
    assert.ok(last - racer.speed < 0.3, 'the end of a boost is not a wall');
    last = racer.speed;
  }
  const flat = { high: 0, slope: 0, beside: null };
  assert.equal(deckAt(x, z, flat).high, RAMP.high);
  console.log(`jump ok: ${RAMPS.length} ramps, ${low.air.toFixed(2)} s and ${low.far.toFixed(1)} m at 50 km/h, ${high.air.toFixed(2)} s and ${high.far.toFixed(1)} m boosted`);
} finally {
  await vite.close();
}
