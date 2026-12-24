import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
  const { alongRoute, bearing, bends, length: metres, nextStep, remaining, route, walk } = await vite.ssrLoadModule('/src/nav.ts');
  const { hidden } = await vite.ssrLoadModule('/src/scenery.ts');
  const { CELL, LOT, ORIGIN, PLAN, ROAD, TOWN, blockCenter, cellAt, isOpen, makeRng, nodePos, planOf } = await vite.ssrLoadModule('/src/city.ts');
  const { blockOf, collideCity, forget, isBuilt, isOut, occasion, randomSpot } = await vite.ssrLoadModule('/src/block.ts');
  const rng = makeRng(11);
  const FAR = 60;
  const some = () => Math.floor((rng() * 2 - 1) * FAR);
  const near = (a, b) => Math.abs(a - b) < 1e-6;
  const onLine = (v) => near((v - ORIGIN) / CELL, Math.round((v - ORIGIN) / CELL));
  const onRoad = () => {
    const along = ORIGIN + (some() + rng()) * CELL;
    const across = ORIGIN + some() * CELL + (rng() - 0.5) * (ROAD - 2);
    return rng() < 0.5 ? { x: across, z: along } : { x: along, z: across };
  };

  let longest = 0;
  for (let i = 0; i < 4000; i++) {
    const from = onRoad();
    const to = randomSpot(rng, from).curb;
    const yaw = rng() * Math.PI * 2;
    const way = route(from, to, yaw);
    let length = 0;
    for (let k = 1; k < way.length; k++) {
      const [a, b] = [way[k - 1], way[k]];
      assert.ok((near(a.x, b.x) && onLine(a.x)) || (near(a.z, b.z) && onLine(a.z)), 'the route keeps to the streets');
      length += walk(a, b);
    }
    assert.ok(walk(way[0], from) <= ROAD && walk(way.at(-1), to) <= ROAD, 'the route starts at the bike and ends at the kerb');
    assert.ok(length <= walk(from, to) + CELL + ROAD, `the route takes no detour (${length.toFixed(0)} m for ${walk(from, to).toFixed(0)} m)`);
    longest = Math.max(longest, length);
    assert.ok(bends(way).length <= 3, 'no route needs more than three corners');
    const step = nextStep(from, yaw, way, to);
    assert.ok(step.far >= 0 && Number.isFinite(step.turn), 'every step has a distance');
    if (step.move !== 'here') assert.ok(step.street, 'every step names a street');
  }

  const here = { x: 0, z: 0 };
  assert.ok(near(bearing(here, 0, { x: 0, z: 9 }), 0), 'straight on is no turn');
  assert.ok(near(bearing(here, 0, { x: 9, z: 0 }), Math.PI / 2), 'left is positive');
  assert.ok(near(bearing(here, Math.PI / 2, { x: 0, z: 9 }), -Math.PI / 2), 'right is negative');
  assert.ok(Math.abs(bearing(here, 31, { x: -4, z: -7 })) <= Math.PI, 'never more than half a turn');

  const at = (x, z) => ({ x, z });
  const go = (from, yaw, to) => nextStep(from, yaw, route(from, to, yaw), to);
  const north = 0;
  const south = Math.PI;

  const straight = go(at(-2.4, 10), north, at(3.6, 150));
  assert.equal(straight.move, 'straight', 'a goal up the same street needs no turn');
  assert.equal(straight.street, 'Đồng Khởi');

  const early = go(at(-2.4, 10), north, at(60, 99.6));
  assert.equal(early.move, 'straight', 'a turn stays hidden while another crossing lies before it');
  const soon = go(at(-2.4, 60), north, at(60, 99.6));
  assert.equal(soon.move, 'left', '+x lies to the left of somebody who rides towards +z');
  assert.equal(soon.street, 'Ngô Đức Kế');
  assert.ok(Math.abs(soon.far - 30) < 0.01, 'the distance ends where the crossing begins');
  assert.equal(go(at(-2.4, 60), north, at(-60, 99.6)).move, 'right');
  assert.equal(go(at(2.4, 60), south, at(60, 99.6)).move, 'around', 'the way back starts with a turn round');
  assert.equal(go(at(1, 96), 0.2, at(60, 99.6)).move, 'left', 'inside the crossing the turn is due now');
  assert.equal(go(at(1, 96), 0.2, at(60, 99.6)).far, 0);

  const across = [-7, -5, 0, 5, 9].map((x) => go(at(48 + x, 2.3), Math.PI / 2, at(99, -20)).move);
  assert.deepEqual(across, ['straight', 'straight', 'straight', 'straight', 'left'], 'the way straight over a crossing stays the same on it');

  for (let i = 0; i < 400; i++) {
    const from = onRoad();
    const to = randomSpot(rng, from).curb;
    const way = route(from, to);
    const left = [];
    for (let far = 0; far < metres(way); far++) {
      const { x, z, yaw } = alongRoute(way, far);
      const place = { x: x - Math.cos(yaw) * 2.4, z: z + Math.sin(yaw) * 2.4 };
      left.push(remaining(place, route(place, to, yaw)));
    }
    const slack = bends(way).length ? 6 : 0.01;
    for (let k = 12; k < left.length; k++) assert.ok(Math.abs(left[k - 12] - left[k] - 12) < slack, `the metres on the sign go down as they are ridden (${left[k - 12].toFixed(1)} to ${left[k].toFixed(1)} in 12 m)`);
  }

  const close = go(at(-2.4, 60), north, at(3.6, 70));
  assert.equal(close.move, 'here');
  assert.ok(close.turn > 0 && close.turn < Math.PI / 2, 'near the goal the arrow points straight at it');

  const [a, b, c] = [nodePos(2, 2), nodePos(2, 5), nodePos(3, 3)];
  assert.ok(!hidden(a.x, a.z, b.x, b.z), 'the whole length of a street is in view');
  assert.ok(hidden(a.x, a.z, c.x, c.z), 'a block of houses hides the far corner');
  for (let i = 0; i < 2000; i++) {
    const street = ORIGIN + some() * CELL;
    const [p, q] = [0, 1].map(() => ({ x: street + (rng() - 0.5) * ROAD, z: ORIGIN + rng() * 8 * CELL }));
    assert.ok(!hidden(p.x, p.z, q.x, q.z), 'nothing in the same street is hidden');
  }

  const out = {};
  for (let i = 0; i < 400; i++) {
    const { clusters, sides } = blockOf(some(), some());
    for (const { decor } of clusters) out[decor] = (out[decor] ?? 0) + 1;
    for (const { things } of sides) {
      const festive = things.filter((o) => o.decor);
      for (const o of festive) assert.ok(things.every((k) => k === o || (k.decor && k.decor !== o.decor) || Math.hypot(k.n - o.n, k.t - o.t) > Math.min(k.r, o.r)), 'festive things find a place of their own');
    }
  }
  assert.ok(out.lanterns > 1000 && out.blossom > 5000 && out.pennants > 2000, `the festive levels are dressed (${JSON.stringify(out)})`);

  for (let i = 0; i < 8000; i++) {
    occasion.now = [undefined, 'lanterns', 'blossom', 'pennants'][i % 4];
    const about = onRoad();
    const { pos, curb, facing } = randomSpot(rng, about);
    assert.ok(Math.max(Math.abs(curb.x - about.x), Math.abs(curb.z - about.z)) < CELL * 5, 'customers wait in the neighbourhood');
    const on = blockOf(cellAt(pos.x), cellAt(pos.z)).sides.find(({ nx, nz }) => near(Math.atan2(nx, nz), facing));
    const place = (p) => [(p.x - on.center.x) * on.nx + (p.z - on.center.z) * on.nz, (p.z - on.center.z) * on.nx - (p.x - on.center.x) * on.nz];
    const [[n, t], [far]] = [place(pos), place(curb)];
    for (const o of on.things.filter(isOut)) assert.ok(Math.hypot(o.n - Math.min(far, Math.max(n, o.n)), o.t - t) > o.r + 0.3, `customers wait on free ground and have a free way to the road (${occasion.now}, ${JSON.stringify(o)}, ${t.toFixed(1)})`);
  }

  const town = Array.from({ length: TOWN * TOWN }, (_, k) => [Math.floor(k / TOWN), k % TOWN]);
  const passages = town.filter(([i, j]) => planOf(i, j) !== PLAN.houses);
  const greens = passages.filter(([i, j]) => isOpen(i, j));
  assert.ok(greens.length > 450 && passages.length > 2300, `the city has parks, squares and alleys (${greens.length} open, ${passages.length} in all)`);
  for (const [i, j] of greens) for (const [di, dj] of [[1, 0], [0, 1], [1, 1], [1, -1]]) assert.ok(!isOpen(i + di, j + dj), 'open ground never lies side by side');
  assert.equal(planOf(4, 5), PLAN.park, 'a park comes into view right after the start');
  assert.equal(planOf(3, 5), PLAN.alleyX, 'and an alley opens on the other side of the street');

  const STEP = 0.25;
  const SIZE = LOT / STEP;
  /** How much of the ground inside a block is free for a bike, and how much of that a bike gets to from one place of it. */
  const ride = (i, j) => {
    const middle = blockCenter(i, j);
    const p = middle.clone();
    const wide = SIZE * 2 + 1;
    const free = new Uint8Array(wide * wide).map((_, k) => !collideCity(p.set(middle.x + (Math.floor(k / wide) - SIZE) * STEP, 0, middle.z + ((k % wide) - SIZE) * STEP), 0.7));
    const queue = [free.indexOf(1)];
    const open = free.reduce((sum, v) => sum + v, 0);
    free[queue[0]] = 0;
    for (const k of queue) {
      const row = k % wide;
      for (const next of [k - wide, k + wide, row > 0 ? k - 1 : -1, row < wide - 1 ? k + 1 : -1]) {
        if (!free[next]) continue;
        free[next] = 0;
        queue.push(next);
      }
    }
    return { open, reached: queue.length };
  };
  for (const [i, j] of passages.filter((_, k) => k % 8 === 0)) {
    const { open, reached } = ride(i, j);
    assert.ok(open > 1000 && reached >= open - 1, `every alley, park and square can be ridden from end to end (plan ${planOf(i, j)} at ${i}, ${j}: ${reached} of ${open})`);
  }

  const all = ({ boxes, clusters, walls, solids }) => JSON.stringify([Object.values(boxes).map((b) => [...b]), clusters, walls, solids]);
  const stands = all(blockOf(-7, 31));
  forget({ x: 1e6, z: 0 }, 1);
  assert.ok(!isBuilt(-7, 31), 'the city forgets what is far behind');
  assert.equal(all(blockOf(-7, 31)), stands, 'and builds it again just as it was');
  console.log(`streets ok: 4000 routes up to ${longest.toFixed(0)} m keep to the roads, 8000 customers wait on free ground, ${greens.length} parks and squares and ${passages.length - greens.length} alleys lead through the blocks`);
} finally {
  await vite.close();
}
