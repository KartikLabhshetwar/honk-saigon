import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { testAssets } from './lib/assets.mjs';

const vite = await createServer({ logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
  const THREE = await vite.ssrLoadModule('three/webgpu');
  const mods = await vite.ssrLoadModule('/src/modifiers.ts');
  const ev = await vite.ssrLoadModule('/src/events.ts');
  const { FLOOD_SPEED } = await vite.ssrLoadModule('/src/flood.ts');
  const { Bike } = await vite.ssrLoadModule('/src/bike.ts');
  const { collideCity, nodePos, CELL, GRID } = await vite.ssrLoadModule('/src/city.ts');

  const { modifyTip, rollModifier, RUSH_TIP, FRAGILE_TIP } = mods;
  assert.equal(modifyTip(10000, null, 0), 10000, 'plain ride keeps the tip');
  assert.equal(modifyTip(10000, 'twoStop', 1), 10000, 'two stops keeps the tip formula');
  assert.equal(modifyTip(10000, 'rush', 0), 10000 * RUSH_TIP, 'rush doubles the tip');
  assert.equal(RUSH_TIP, 2, 'rush tip is double');
  assert.equal(modifyTip(10000, 'rush', 2), 20000, 'rush doubles the crash-cut tip too');
  assert.equal(modifyTip(10000, 'fragile', 0), 10000 * FRAGILE_TIP, 'clean fragile delivery pays a bonus');
  assert.ok(FRAGILE_TIP > 1, 'fragile bonus is a bonus');
  assert.equal(modifyTip(10000, 'fragile', 1), 0, 'one crash with fragile cargo loses the whole tip');
  assert.equal(modifyTip(0, 'rush', 0), 0, 'no time left means no tip even on a rush');
  assert.deepEqual([0, 0.12, 0.3, 0.34, 0.99].map((r) => rollModifier(r)), ['rush', 'fragile', 'twoStop', null, null], 'roll buckets');
  let rolled = 0;
  for (let i = 0; i < 30000; i++) if (rollModifier()) rolled++;
  assert.ok(Math.abs(rolled / 30000 - 1 / 3) < 0.02, `about 1 in 3 rides get a modifier (${(rolled / 30000).toFixed(3)})`);

  const assets = await testAssets(vite);
  const real = new Bike({ add() {} }, assets);
  const makeBike = () => Object.assign(Object.create(real), { pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, speed: 0, crashCooldown: 0, crashT: 0, shakeAmt: 0 });
  const dt = 1 / 60;

  const wet = makeBike();
  wet.speed = 19;
  wet.vel.set(0, 0, 19);
  for (let t = 0; t < 1; t += dt) ev.slowInFlood(wet, dt);
  assert.ok(wet.speed <= FLOOD_SPEED + 0.5, `flood slows the bike sharply (speed ${wet.speed.toFixed(2)})`);
  for (let t = 0; t < 3; t += dt) {
    wet.speed = Math.min(19, wet.speed + 11 * dt);
    ev.slowInFlood(wet, dt);
  }
  assert.ok(wet.speed > FLOOD_SPEED - 0.5, `throttle still moves the bike through a flood (speed ${wet.speed.toFixed(2)})`);

  const street = new ev.StreetEvents({ add() {} }, assets);
  street.reset('festival');
  assert.equal(street.kind, 'lion');
  const mid = nodePos(3, 3).add(nodePos(4, 3)).multiplyScalar(0.5);
  street.start(mid, new THREE.Vector3(1, 0, 0), 1);
  const fares = { cash: 0, say() {}, target: () => new THREE.Vector3(9999, 0, 9999) };
  const traffic = { list: [] };
  const free = ev.LION_RADIUS + 0.7;
  for (let k = 0; k < 4000; k++) {
    const b = makeBike();
    b.pos.set(mid.x + (Math.random() - 0.5) * CELL * 1.6, 0, mid.z + (Math.random() - 0.5) * 18);
    collideCity(b.pos, 0.7);
    street.pushOut(b);
    const before = b.pos.clone();
    collideCity(b.pos, 0.7);
    assert.ok(before.distanceTo(b.pos) < 1e-6, 'push-out never shoves the bike into a building');
  }

  const side = makeBike();
  side.pos.set(mid.x + CELL / 2 + 6, 0, mid.z + free + 1);
  side.yaw = -Math.PI / 2;
  let crashes = 0;
  for (let t = 0; t < 6; t += dt) {
    side.speed = 14;
    side.vel.set(-14, 0, 0);
    side.pos.addScaledVector(side.vel, dt);
    collideCity(side.pos, 0.7);
    if (street.update(dt, side, fares, traffic) === 'crash') crashes++;
  }
  assert.equal(crashes, 0, 'the side lane past the lion dance stays open');
  assert.ok(side.pos.x < mid.x - CELL / 2, `bike drives past the procession (x ${(side.pos.x - mid.x).toFixed(1)})`);

  street.start(mid, new THREE.Vector3(1, 0, 0), 1);
  const ram = makeBike();
  ram.pos.set(mid.x + 10, 0, mid.z);
  let rams = 0;
  for (let t = 0; t < 8; t += dt) {
    ram.speed = Math.min(19, ram.speed + 11 * dt);
    ram.vel.set(-ram.speed, 0, 0);
    ram.pos.addScaledVector(ram.vel, dt);
    ram.crashCooldown = Math.max(0, ram.crashCooldown - dt);
    collideCity(ram.pos, 0.7);
    if (street.update(dt, ram, fares, traffic) === 'crash') rams++;
  }
  assert.ok(rams <= 1, `ramming the lion dance head-on is one crash (${rams})`);
  assert.ok(ram.pos.x < street.tail.x, `a bike holding throttle head-on slides past the procession (x ${(ram.pos.x - street.tail.x).toFixed(1)} from tail)`);

  const edge = nodePos(GRID - 1, 3).add(nodePos(GRID, 3)).multiplyScalar(0.5);
  street.start(edge, new THREE.Vector3(1, 0, 0), 1);
  const parked = makeBike();
  parked.pos.copy(nodePos(GRID, 3)).add(new THREE.Vector3(-4, 0, 0));
  let wedged = 0;
  while (street.active) {
    street.update(dt, parked, fares, traffic);
    collideCity(parked.pos, 0.7);
    const probe = makeBike();
    probe.pos.copy(parked.pos);
    street.pushOut(probe);
    wedged = Math.max(wedged, probe.pos.distanceTo(parked.pos));
  }
  assert.ok(wedged < 0.3, `a bike parked in the path at the map edge is never wedged (overlap ${wedged.toFixed(2)} m)`);

  const cop = new ev.StreetEvents({ add() {} }, assets);
  cop.reset('night');
  cop.start(mid, new THREE.Vector3(1, 0, 0), 1);
  const drive = (speed) => {
    const b = makeBike();
    const f = { cash: 50000, say() {}, target: fares.target };
    let fined = 0;
    b.pos.set(mid.x + 15, 0, mid.z + 2);
    for (let t = 0; t < 30 / speed; t += dt) {
      b.speed = speed;
      b.vel.set(-speed, 0, 0);
      b.pos.addScaledVector(b.vel, dt);
      if (cop.update(dt, b, f, traffic) === 'fine') fined++;
    }
    return { fined, cash: f.cash };
  };
  assert.deepEqual(drive(5), { fined: 0, cash: 50000 }, 'passing the checkpoint slowly is free');
  assert.deepEqual(drive(16), { fined: 1, cash: 50000 - ev.FINE }, 'speeding through costs one fine');
  console.log(`variety ok: modifiers ${(rolled / 30000).toFixed(3)} of rides, flood crawl ${wet.speed.toFixed(1)} m/s, lion side pass clean, checkpoint fine ${ev.FINE}`);
} finally {
  await vite.close();
}
