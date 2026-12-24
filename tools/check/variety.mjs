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
  const { nodePos, CELL, cellAt, covered, inCell } = await vite.ssrLoadModule('/src/city.ts');
  const { collideCity } = await vite.ssrLoadModule('/src/block.ts');

  const { tipFactor, rollModifier, THRILLS } = mods;
  const deeds = (crashes = 0, thrills = 0, honks = 0) => ({ crashes, thrills, honks });
  assert.equal(tipFactor(null, deeds()), 1, 'plain ride keeps the tip');
  assert.equal(tipFactor('twoStop', deeds(1)), 1, 'two stops keeps the tip formula');
  assert.equal(tipFactor('rush', deeds(2)), 2, 'rush doubles the tip, also after a crash');
  assert.ok(tipFactor('fragile', deeds()) > 1, 'clean fragile delivery pays a bonus');
  assert.equal(tipFactor('fragile', deeds(1)), 0, 'one crash with fragile cargo loses the whole tip');
  assert.deepEqual([THRILLS - 1, THRILLS, THRILLS + 4].map((n) => tipFactor('thrill', deeds(0, n))), [1, 2, 2], 'a thrill seeker pays double once they had enough');
  assert.ok(tipFactor('quiet', deeds()) > 1, 'a quiet ride pays a bonus');
  assert.equal(tipFactor('quiet', deeds(0, 0, 1)), 1, 'one honk loses the bonus of a quiet ride, not the tip');
  assert.deepEqual([0, 0.1, 0.17, 0.25, 0.33, 0.4, 0.99].map((r) => rollModifier(r)), ['rush', 'fragile', 'twoStop', 'thrill', 'quiet', null, null], 'roll buckets');
  let rolled = 0;
  for (let i = 0; i < 30000; i++) if (rollModifier()) rolled++;
  assert.ok(Math.abs(rolled / 30000 - 0.4) < 0.02, `about 2 in 5 rides get a modifier (${(rolled / 30000).toFixed(3)})`);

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
    const before = b.pos.clone();
    street.pushOut(b);
    const { x, z } = b.pos;
    assert.ok(before.equals(b.pos) || !covered(cellAt(x), cellAt(z), inCell(x), inCell(z), -0.69), 'push-out never shoves the bike into a building');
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

  const edge = nodePos(7, 3).add(nodePos(8, 3)).multiplyScalar(0.5);
  street.start(edge, new THREE.Vector3(1, 0, 0), 1);
  const parked = makeBike();
  parked.pos.copy(nodePos(8, 3)).add(new THREE.Vector3(-4, 0, 0));
  let wedged = 0;
  while (street.active) {
    street.update(dt, parked, fares, traffic);
    collideCity(parked.pos, 0.7);
    const probe = makeBike();
    probe.pos.copy(parked.pos);
    street.pushOut(probe);
    wedged = Math.max(wedged, probe.pos.distanceTo(parked.pos));
  }
  assert.ok(wedged < 0.3, `a bike parked in its path is never wedged (overlap ${wedged.toFixed(2)} m)`);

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
