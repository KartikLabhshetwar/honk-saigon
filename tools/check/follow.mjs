import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { testAssets } from './lib/assets.mjs';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
const pen = new Proxy({}, { get: () => () => ({ addColorStop() {} }), set: () => true });
globalThis.document ??= { createElement: () => ({ getContext: () => pen }) };
const vite = await createServer({ logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
  const load = (name) => vite.ssrLoadModule(`/src/${name}.ts`);
  const THREE = await vite.ssrLoadModule('three/webgpu');
  const { CELL, LOT, ORIGIN, PLAN, ROAD, alleyOf, blockCenter, cellAt, covered, inCell, makeRng, nodePos, planOf } = await load('city');
  const { collideCity } = await load('block');
  const { bearing, nextStep, wayFor } = await load('nav');
  const { Bike } = await load('bike');
  const { Fares } = await load('fares');
  const assets = await testAssets(vite);
  const scene = { add() {} };
  const FPS = 30;
  const MINUTES = 40;
  const QUARTER = Math.PI / 2;
  const idle = { throttle: 0, steer: 0, brake: false };
  const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const clamp = (v, most) => Math.max(-most, Math.min(most, v));
  const middle = (v) => ORIGIN + Math.round((v - ORIGIN) / CELL) * CELL;
  const inHouse = (x, z) => covered(cellAt(x), cellAt(z), inCell(x), inCell(z));
  const sees = (p, q) => Array.from({ length: 40 }, (_, k) => k / 40).every((k) => !inHouse(p.x + (q.x - p.x) * k, p.z + (q.z - p.z) * k));

  /** How far to the left of where they want to be somebody rides: right of the middle of a street, in the middle of an alley, and anywhere in a park. */
  const aside = ({ x, z }, yaw) => {
    const to = (dx, dz) => -dx * Math.cos(yaw) + dz * Math.sin(yaw);
    if (Math.max(Math.abs(inCell(x)), Math.abs(inCell(z))) > LOT) return to(middle(x) - x, middle(z) - z) + 2.6;
    const [bi, bj] = [cellAt(x), cellAt(z)];
    const plan = planOf(bi, bj);
    const { x: cx, z: cz } = blockCenter(bi, bj);
    if (plan === PLAN.alleyX) return to(0, cz + alleyOf(bi, bj) - z);
    return plan === PLAN.alleyZ ? to(cx + alleyOf(bi, bj) - x, 0) : 0;
  };

  /** Somebody who knows nothing but the sign, takes a moment to react to it and is on the gas wherever it lets them. */
  function rider(react) {
    const chance = makeRng(3);
    let seen = [];
    let turning = null;
    let tries = 0;
    let stands = 0;
    let backs = 0;
    let round = 0;
    return ({ pos, yaw, speed, vel }, step, target) => {
      if (turning !== null && ((tries += 1 / FPS) > 2 || Math.abs(angle(turning - yaw)) < 0.12)) {
        turning = null;
        tries = 0;
        seen = [];
      }
      seen.push(step);
      const plan = seen[Math.max(0, seen.length - 1 - Math.round(react * FPS))];
      const ahead = Math.round(yaw / QUARTER) * QUARTER;
      const side = plan.move === 'left' ? 1 : -1;
      let want = 40;
      let goal = ahead;
      if (turning !== null) [want, goal] = [9, turning];
      else if (plan.move === 'left' || plan.move === 'right') {
        want = Math.sqrt(81 + 2 * 16 * Math.max(0, plan.far - 1));
        const inside = Math.max(Math.abs(pos.x - middle(pos.x)), Math.abs(pos.z - middle(pos.z))) < ROAD / 2 + (side > 0 ? 0 : 2);
        if (step.move === plan.move && (inside || (step.far === 0 && speed < 10))) turning = ahead + side * QUARTER;
      } else if (plan.move === 'around') [want, turning] = [5, ahead + Math.PI];
      else if (plan.move === 'here') {
        const far = Math.hypot(pos.x - target.x, pos.z - target.z);
        want = Math.max(far < 2 ? 0 : 2.5, Math.sqrt(2 * 9 * Math.max(0, far - 2)));
        goal = yaw + bearing(pos, yaw, target);
      }
      let steer = angle(goal - yaw);
      if (turning === null && plan.move !== 'here') steer -= clamp(aside(pos, ahead) * 0.09, 0.3);
      if (backs > 0) backs -= 1 / FPS;
      else if (round) {
        steer += Math.sign(round) * 0.7;
        round = Math.abs(round) > 1 / FPS ? round - Math.sign(round) / FPS : 0;
      }
      if (backs > 0) stands = 0;
      else stands = vel.length() < 0.6 && plan.move !== 'here' ? stands + 1 / FPS : 0;
      if (stands > 1) [stands, backs, round] = [0, 0.9 + chance() * 1.4, (chance() < 0.5 ? -1 : 1) * (0.4 + chance() * 0.8)];
      if (backs > 0) return { throttle: -1, brake: false, steer: clamp(-steer * 2.4, 1) };
      return { throttle: speed < want - 0.3 ? 1 : 0, brake: speed > want + 1.5, steer: clamp(steer * 2.4, 1) };
    };
  }

  const bike = new Bike(scene, assets);
  let carried = 0;
  let longest = 0;
  for (const react of [0.3, 0.6, 0.9]) {
    const fares = new Fares(scene, assets);
    bike.reset(nodePos(4, 4).add(new THREE.Vector3(-3, 0, 10)), 0);
    fares.reset(bike.pos, 1, makeRng(9));
    const hands = rider(react);
    const count = { pickup: 0, stop: 0, drop: 0, fail: 0 };
    let waits = 0;
    for (let k = 0; k < MINUTES * 60 * FPS; k++) {
      const target = fares.target();
      const step = nextStep(bike.pos, bike.yaw, wayFor(bike.pos, target, bike.yaw), target);
      if (step.move === 'here') assert.ok(sees(bike.pos, target), `the sign says stop only once the ring is in view (at ${bike.pos.x.toFixed(1)}, ${bike.pos.z.toFixed(1)} for ${target.x.toFixed(1)}, ${target.z.toFixed(1)})`);
      bike.update(1 / FPS, hands(bike, step, target), 9);
      const event = fares.update(1 / FPS, bike);
      waits = event ? 0 : waits + 1 / FPS;
      longest = Math.max(longest, waits);
      if (event) count[event]++;
    }
    assert.equal(count.fail, 0, `nobody walks off when the driver follows the sign (${react} s to react)`);
    assert.ok(count.drop > MINUTES * 1.6, `the sign leads to one customer after the other (${count.drop} in ${MINUTES} minutes, ${react} s to react)`);
    carried += count.drop;
  }
  assert.ok(longest < 45, `no way takes for ever (${longest.toFixed(0)} s)`);

  const some = makeRng(21);
  const within = (half) => (some() * 2 - 1) * half;
  let slowest = 0;
  let left = 0;
  for (const plan of [PLAN.alleyX, PLAN.alleyZ, PLAN.park, PLAN.square]) {
    for (let k = 0; k < 25; k++) {
      let place;
      do {
        const [bi, bj] = [within(30), within(30)].map(Math.round);
        place = planOf(bi, bj) === plan && blockCenter(bi, bj).add(new THREE.Vector3(within(LOT), 0, within(LOT)));
      } while (!place || inHouse(place.x, place.z) || collideCity(place, 0.8));
      const fares = new Fares(scene, assets);
      bike.reset(place, within(Math.PI));
      fares.reset(bike.pos, 1, some);
      const hands = rider(0.5);
      let t = 0;
      for (; t < 90; t += 1 / FPS) {
        const target = fares.target();
        bike.update(1 / FPS, hands(bike, nextStep(bike.pos, bike.yaw, wayFor(bike.pos, target, bike.yaw), target), target), 9);
        if (fares.update(1 / FPS, bike) === 'pickup') break;
      }
      assert.ok(t < 60, `the sign leads out of alleys, parks and squares to the customer (${t.toFixed(0)} s from ${place.x.toFixed(1)}, ${place.z.toFixed(1)}, plan ${plan})`);
      slowest = Math.max(slowest, t);
      left++;
    }
  }

  const visit = (out, along, speed, seconds) => {
    const fares = new Fares(scene, assets);
    fares.reset(nodePos(4, 4), 1);
    const { curb, facing } = fares.pickup;
    const yaw = facing - QUARTER;
    const place = curb.clone().add(new THREE.Vector3(Math.sin(facing) * out + Math.sin(yaw) * along, 0, Math.cos(facing) * out + Math.cos(yaw) * along));
    bike.reset(place, yaw);
    for (let t = 0; t < seconds; t += 1 / FPS) {
      if (speed) Object.assign(bike, { speed }).vel.copy(bike.forward()).multiplyScalar(speed);
      bike.update(1 / FPS, idle, 9);
      if (fares.update(1 / FPS, bike) === 'pickup') return fares.perfect ? 'perfect' : 'pickup';
    }
    return 'nothing';
  };
  assert.equal(visit(0, 0, 0, 0.1), 'perfect', 'standing in the middle of the ring is a perfect stop');
  assert.equal(visit(4, 0, 0, 0.1), 'pickup', 'standing anywhere in the ring is a stop');
  assert.equal(visit(6.4, 0, 0, 1), 'pickup', 'standing across the street is a stop too');
  assert.equal(visit(0, -9, 0, 1), 'pickup', 'and so is standing a few metres short of the ring');
  assert.equal(visit(0, -13, 0, 3), 'nothing', 'but not standing far away from it');
  assert.equal(visit(1, -9, 3, 8), 'perfect', 'a slow roll through the middle counts as a perfect stop');
  assert.equal(visit(1, -9, 5, 8), 'pickup', 'a faster roll through the ring still picks up');
  assert.equal(visit(1, -20, 9, 6), 'nothing', 'whoever rushes past picks nobody up');
  assert.equal(visit(6.4, -12, 3, 8), 'nothing', 'and nobody is picked up in passing on the other side');
  console.log(`follow ok: ${carried} customers brought home by the sign alone, the longest way took ${longest.toFixed(0)} s, ${left} starts in alleys, parks and squares took ${slowest.toFixed(0)} s at the most`);
} finally {
  await vite.close();
}
