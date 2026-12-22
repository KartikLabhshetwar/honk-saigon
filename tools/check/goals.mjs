import assert from 'node:assert/strict';
import { createServer } from 'vite';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
const vite = await createServer({ logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
  const { Run, loadGoals, nextStar, isDone, doneCount } = await vite.ssrLoadModule('/src/goals.ts');

  assert.deepEqual(nextStar(62000, 70000), { stars: 1, short: 8000, frac: 62000 / 70000 });
  assert.deepEqual(nextStar(97000, 70000), { stars: 2, short: 8000, frac: 27000 / 35000 });
  assert.equal(nextStar(140000, 70000), null);

  const goals = loadGoals();
  assert.deepEqual(goals, { done: [], ghost: [] });
  const a = new Run(goals, 1);
  assert.equal(a.pace(3, 5000), null, 'no ghost before a first run');
  a.nearMiss(3, false);
  a.nearMiss(4, true);
  a.pickup();
  a.nearMiss(1, true);
  assert.deepEqual(a.completed(), [], '4 near misses in one ride is not 5');
  a.nearMiss(4, true);
  assert.deepEqual(a.completed().map((c) => c.text), ['5 near misses in one ride']);
  assert.deepEqual(a.completed(), [], 'a challenge is announced once');
  a.drop('chef', 1, 1);
  a.drop('aunty', 0, 3);
  assert.deepEqual(a.completed().map((c) => c.text), ['Reach a x3 combo'], 'Chef Bao crashed, so it does not count');
  for (const [t, cash] of [[0, 0], [0.5, 0], [1.2, 12000], [2.1, 20000], [3.4, 20000]]) a.sample(t, cash);
  assert.deepEqual(a.curve, [0, 24, 40, 40]);
  a.finish(30000, true);
  assert.deepEqual(goals.ghost[1], [0, 24, 40, 40, 60]);
  assert.equal(doneCount(goals, 1), 2);

  const saved = loadGoals();
  assert.ok(isDone(saved, 1, 0) && !isDone(saved, 1, 1) && isDone(saved, 1, 2), 'completions survive a reload');
  const b = new Run(saved, 1);
  assert.equal(b.pace(1.5, 15000), 3000);
  assert.equal(b.pace(2.5, 15000), -5000);
  assert.equal(b.pace(99, 31000), 1000, 'past the ghost end compares with its final cash');
  b.drop('chef', 0, 1);
  b.finish(25000, true);
  assert.ok(b.isNew(1) && !b.isNew(0), 'only the fresh challenge is marked new');
  assert.deepEqual(saved.ghost[1], [0, 24, 40, 40, 60], 'a worse run keeps the best ghost');

  const m = new Run(saved, 2);
  m.crash();
  m.finish(130000, true);
  assert.ok(!isDone(saved, 2, 0) && isDone(saved, 2, 2), 'a crash fails the no-crash clear, not the no-walk-off clear');
  console.log('goals ok');
} finally {
  await vite.close();
}
