import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
  const { ahead, bearing, route, walk } = await vite.ssrLoadModule('/src/nav.ts');
  const { hidden } = await vite.ssrLoadModule('/src/scenery.ts');
  const { CELL, GRID, ORIGIN, ROAD, makeRng, nodePos, randomSpot } = await vite.ssrLoadModule('/src/city.ts');
  const rng = makeRng(11);
  const near = (a, b) => Math.abs(a - b) < 1e-6;
  const onLine = (v) => near((v - ORIGIN) / CELL, Math.round((v - ORIGIN) / CELL));
  const onRoad = () => {
    const along = ORIGIN + rng() * GRID * CELL;
    const across = ORIGIN + Math.floor(rng() * (GRID + 1)) * CELL + (rng() - 0.5) * (ROAD - 2);
    return rng() < 0.5 ? { x: across, z: along } : { x: along, z: across };
  };

  let longest = 0;
  for (let i = 0; i < 4000; i++) {
    const from = onRoad();
    const to = randomSpot(rng).curb;
    const way = route(from, to);
    let length = 0;
    for (let k = 1; k < way.length; k++) {
      const [a, b] = [way[k - 1], way[k]];
      assert.ok((near(a.x, b.x) && onLine(a.x)) || (near(a.z, b.z) && onLine(a.z)), 'the route keeps to the streets');
      length += walk(a, b);
    }
    assert.ok(walk(way[0], from) <= ROAD && walk(way.at(-1), to) <= ROAD, 'the route starts at the bike and ends at the kerb');
    assert.ok(length <= walk(from, to) + CELL + ROAD, `the route takes no detour (${length.toFixed(0)} m for ${walk(from, to).toFixed(0)} m)`);
    longest = Math.max(longest, length);
    const part = length * rng();
    let before = 0;
    const mark = ahead(way, part);
    for (let k = 1; k < way.length && before < part; k++) before += Math.min(walk(way[k - 1], way[k]), part - before);
    assert.ok(onLine(mark.x) || onLine(mark.z), 'the arrow points at a spot on the route');
    assert.ok(near(before, part), 'the spot lies as far along as asked');
    assert.deepEqual(ahead(way, 1e6), way.at(-1), 'looking past the end finds the end');
  }

  const here = { x: 0, z: 0 };
  assert.ok(near(bearing(here, 0, { x: 0, z: 9 }), 0), 'straight on is no turn');
  assert.ok(near(bearing(here, 0, { x: 9, z: 0 }), Math.PI / 2), 'left is positive');
  assert.ok(near(bearing(here, Math.PI / 2, { x: 0, z: 9 }), -Math.PI / 2), 'right is negative');
  assert.ok(Math.abs(bearing(here, 31, { x: -4, z: -7 })) <= Math.PI, 'never more than half a turn');

  const [a, b, c] = [nodePos(2, 2), nodePos(2, 5), nodePos(3, 3)];
  assert.ok(!hidden(a.x, a.z, b.x, b.z), 'the whole length of a street is in view');
  assert.ok(hidden(a.x, a.z, c.x, c.z), 'a block of houses hides the far corner');
  for (let i = 0; i < 2000; i++) {
    const street = ORIGIN + Math.floor(rng() * (GRID + 1)) * CELL;
    const [p, q] = [0, 1].map(() => ({ x: street + (rng() - 0.5) * ROAD, z: ORIGIN + rng() * GRID * CELL }));
    assert.ok(!hidden(p.x, p.z, q.x, q.z), 'nothing in the same street is hidden');
  }
  console.log(`streets ok: 4000 routes up to ${longest.toFixed(0)} m keep to the roads`);
} finally {
  await vite.close();
}
