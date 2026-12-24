import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { testAssets } from './lib/assets.mjs';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
globalThis.matchMedia ??= () => ({ matches: false });
const pen = new Proxy({}, { get: () => () => ({ addColorStop() {} }), set: () => true });
globalThis.document ??= { createElement: () => ({ getContext: () => pen }) };
const vite = await createServer({ logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
  const load = (name) => vite.ssrLoadModule(`/src/${name}.ts`);
  const THREE = await vite.ssrLoadModule('three/webgpu');
  const { CELL, GRID, ORIGIN, ROAD, makeRng, nodePos, randomSpot } = await load('city');
  const { bends, length, route } = await load('nav');
  const { rampOn } = await load('ramps');
  const { Gifts, ROW, rows } = await load('gifts');
  const { Bike } = await load('bike');
  const { Boost } = await load('boost');
  const { Fares } = await load('fares');
  const { Traffic } = await load('traffic');
  const { mood } = await load('look');
  const { LEVELS } = await load('levels');
  const assets = await testAssets(vite);
  const scene = { add() {} };
  const FPS = 30;
  const idle = { throttle: 0, steer: 0, brake: false };
  const rng = makeRng(77);
  const line = (v) => Math.abs((((v - ORIGIN) % CELL) + CELL * 1.5) % CELL - CELL / 2);

  const crossing = (yaw) => {
    const past = 14 + Math.sqrt(rng()) * 6;
    return nodePos(1 + Math.floor(rng() * (GRID - 1)), 1 + Math.floor(rng() * (GRID - 1))).add(new THREE.Vector3(Math.sin(yaw) * past - Math.cos(yaw) * 2.4, 0, Math.cos(yaw) * past + Math.sin(yaw) * 2.4));
  };
  const headings = [0, Math.PI / 2, Math.PI, -Math.PI / 2];

  let hung = 0;
  let arcs = 0;
  for (let i = 0; i < 600; i++) {
    const yaw = headings[i % 4];
    const from = crossing(yaw);
    const { curb } = randomSpot(rng);
    const way = route(from, curb, yaw);
    const total = length(way);
    for (const row of rows(way, rng)) {
      hung++;
      assert.equal(row.length, ROW);
      const over = row.some(({ y }) => y > 1.1);
      arcs += over;
      for (const { x, z, y } of row) {
        assert.ok(Math.min(line(x), line(z)) < ROAD / 2 - 1.5, `an envelope hangs over the road (${x.toFixed(1)}, ${z.toFixed(1)})`);
        assert.ok(y > 0.9 && y < 2.2, 'an envelope hangs where a rider can reach it');
        assert.ok(Math.hypot(x - curb.x, z - curb.z) > 6, 'no envelope lures the rider past the stop');
        for (const { at } of bends(way)) assert.ok(Math.hypot(x - at.x, z - at.z) > 6, 'no envelope hangs in a corner');
      }
      if (over) assert.ok(rampOn(row[0].x, row[0].z), 'the high rows belong to a ramp');
    }
    if (total > 90) assert.ok(rows(way, rng).length > 0, `a ride of ${total.toFixed(0)} m has envelopes`);
  }
  assert.ok(arcs > 40, `some rows hang over ramps (${arcs} of ${hung})`);

  const traffic = new Traffic(scene, Math.max(...LEVELS.map((l) => l.traffic)), 12, assets);
  const bike = new Bike(scene, assets);
  const fares = new Fares(scene, assets);
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 400);
  const heard = [];
  const sfx = new Proxy({}, { get: (_, name) => (...args) => void heard.push([name, ...args]) });
  const feats = {};
  const { Party } = await load('party');
  const party = new Party(scene, true);
  const stage = { bike, fares, traffic, boost: new Boost(), party, sfx, camera, run: { feat: (kind, n = 1) => (feats[kind] = (feats[kind] ?? 0) + n) }, clock: 60, goal: 100000, rand: rng };
  const level = (name) => LEVELS.find((l) => l.twist === name);
  const open = (rule, name, yaw = 0) => {
    const { traffic: scooters, cyclos } = level(name);
    const p = crossing(yaw);
    bike.reset(p, yaw);
    traffic.setDensity(scooters, cyclos, bike);
    rule.enter(stage);
    fares.reset(p, 1);
    fares.requested = false;
    rule.start(stage);
  };
  const tick = (rule, input = idle) => {
    bike.update(1 / FPS, input, 9);
    traffic.update(1 / FPS, bike);
    fares.update(1 / FPS, bike);
    rule.update(1 / FPS, stage);
    camera.position.set(bike.pos.x - Math.sin(bike.yaw) * 7, 3, bike.pos.z - Math.cos(bike.yaw) * 7);
    camera.lookAt(bike.pos.x + Math.sin(bike.yaw) * 6, 1, bike.pos.z + Math.cos(bike.yaw) * 6);
    camera.updateMatrixWorld();
    traffic.look(camera, 28);
    rule.look(1 / FPS, stage);
  };

  const { Rival } = await load('rival');
  const rival = new Rival(scene);
  const punctual = [];
  for (let r = 0; r < 24; r++) {
    open(rival, 'rival', headings[r % 4]);
    const wanted = fares.pickup;
    let took = 0;
    let due = 0;
    for (; fares.pickup === wanted && took < 90; took += 1 / FPS) {
      tick(rival);
      due ||= rival.due;
    }
    assert.ok(took < 90, 'Khoa finds the way to every customer');
    assert.match(fares.toast, /^Khoa took /);
    punctual.push(took / due);
    let left = 0;
    for (; rival.mode !== 'idle' && rival.mode !== 'race' && left < 60; left += 1 / FPS) {
      fares.requested = false;
      tick(rival);
    }
    assert.ok(left < 45, 'Khoa rides off with the customer and comes back for the next one');
    rival.leave(stage);
    assert.ok(!traffic.list.includes(traffic.guest), 'Khoa goes home with the level');
  }
  punctual.sort((a, b) => a - b);
  const usual = punctual[punctual.length >> 1];
  assert.ok(usual > 0.92 && usual < 1.12 && punctual[0] > 0.8, `Khoa arrives when he should (${punctual[0].toFixed(2)} to ${punctual.at(-1).toFixed(2)} of his time)`);
  open(rival, 'rival');
  tick(rival);
  const [before, won] = [fares.cash, feats.rival ?? 0];
  fares.phase = 'riding';
  rival.update(1 / FPS, stage);
  assert.ok(fares.cash === before + 4000 && feats.rival === won + 1, 'whoever is faster than Khoa earns the bounty once');
  rival.update(1 / FPS, stage);
  assert.equal(fares.cash, before + 4000);
  rival.leave(stage);

  const gifts = new Gifts(scene);
  do {
    open(gifts, 'envelopes');
    tick(gifts);
  } while (!gifts.gifts.length);
  const first = gifts.gifts.filter(({ row }) => row === 0);
  const purse = fares.cash;
  first.forEach((gift, k) => {
    bike.pos.set(gift.x, 0, gift.z);
    bike.flight.high = gift.y - 1;
    for (let again = 0; again < 3; again++) gifts.update(1 / FPS, stage);
    assert.equal(fares.cash - purse, (k + 1) * 1000 + (k === ROW - 1 ? 6000 : 0), 'every envelope pays once, and a full row pays extra');
  });
  assert.deepEqual([feats.envelope, feats.trail], [ROW, 1]);
  assert.ok(!gifts.dots.some(({ x, z }) => x === first[0].x && z === first[0].z), 'the map forgets what was collected');
  gifts.leave(stage);
  assert.equal(gifts.dots.length, 0);

  const { Fans } = await load('match');
  const fans = new Fans(scene, traffic.list.length);
  const clothes = new Map(traffic.all.map((v) => [v, v.dyes]));
  open(fans, 'fans');
  const red = fans.fans.map(({ v }) => v);
  assert.ok(red.length > 30 && red.length < traffic.list.length * 0.6, `many ride with a flag, but not all (${red.length} of ${traffic.list.length})`);
  let doubled = 0;
  let goals = 0;
  let showers = 0;
  for (let t = 0, was = 1; t < 160 || fares.bonus > 1; t += 1 / FPS) {
    tick(fans);
    party.update(1 / FPS, bike, sfx);
    if (fares.bonus > was) goals++;
    if (fares.bonus > 1) showers = Math.max(showers, party.confetti);
    else if (t > 1) assert.equal(party.confetti, 0, 'the streets are clean again when the party is over');
    was = fares.bonus;
    doubled += (fares.bonus === 2) / FPS;
  }
  assert.ok(goals >= 2 && goals <= 5 && Math.abs(doubled / goals - 15) < 0.5, `Vietnam scores a few times and every goal is a party (${goals} goals, ${doubled.toFixed(0)} s)`);
  const bangs = heard.filter(([name]) => name === 'firework').length / goals;
  assert.ok(showers > 0.9 && bangs > 12 && bangs < 42, `every goal brings confetti and fireworks (${showers.toFixed(2)}, ${bangs.toFixed(0)} bursts)`);
  for (const v of traffic.list) v.p.set(bike.pos.x + 60, 0, bike.pos.z);
  red.slice(0, 3).forEach((v, k) => v.p.set(bike.pos.x + 2 + k, 0, bike.pos.z + 3));
  for (const fan of fans.fans) fan.tired = 0;
  const wallet = fares.cash;
  fans.honk(stage);
  fans.honk(stage);
  assert.ok(fares.cash === wallet + 1500 && feats.fan === 3, 'fans pay for a horn, but not for hammering on it');
  fans.leave(stage);
  assert.equal(fares.bonus, 1);
  for (const v of red) assert.equal(v.dyes, clothes.get(v), 'the shirts go back into the wardrobe');

  const { Gusts } = await load('gusts');
  const gusts = new Gusts();
  open(gusts, 'gusts');
  const sides = new Set();
  let shoved = 0;
  let calm = 0;
  let bolts = 0;
  for (let t = 0; t < 120; t += 1 / FPS) {
    tick(gusts);
    const push = bike.push.length();
    if (push > 5) {
      shoved++;
      sides.add(gusts.note);
      assert.ok(Math.abs(bike.push.dot(bike.forward(new THREE.Vector3()))) < 0.01, 'a gust blows across the street');
    } else if (push < 0.5) calm++;
    bolts = Math.max(bolts, mood.bolt.value);
  }
  assert.ok(shoved > 10 * FPS && calm > 30 * FPS, `gusts come and go (${(shoved / FPS).toFixed(0)} s hard, ${(calm / FPS).toFixed(0)} s calm in two minutes)`);
  assert.ok(['Steer left!', 'Steer right!'].every((note) => sides.has(note)), 'they come from both sides');
  assert.ok(bolts > 0.5 && heard.some(([name]) => name === 'thunder'), 'there is lightning, and its thunder is heard');
  gusts.leave(stage);
  assert.ok(bike.push.length() === 0 && traffic.wind.length() === 0 && mood.bolt.value === 0, 'the storm ends with the level');

  const { Blackout } = await load('blackout');
  const blackout = new Blackout();
  open(blackout, 'blackout');
  assert.equal(mood.power.value, 0);
  for (let t = 0; t < 3; t += 1 / FPS) tick(blackout);
  assert.equal(mood.power.value, 0, 'the city stays dark while the goal is far');
  stage.boost.tank = 0;
  fares.cash = stage.goal;
  for (let t = 0; t < 3; t += 1 / FPS) tick(blackout);
  assert.ok(mood.power.value === 1 && feats.lights === 60 && stage.boost.tank === 1, 'the goal brings the lights back');
  open(blackout, 'blackout');
  assert.equal(mood.power.value, 0, 'the next try starts in the dark again');
  blackout.leave(stage);
  assert.equal(mood.power.value, 1);

  console.log(`rules ok: ${hung} rows of envelopes (${arcs} over ramps), Khoa takes ${punctual[0].toFixed(2)} to ${punctual.at(-1).toFixed(2)} of his time`);
} finally {
  await vite.close();
}
