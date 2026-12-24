import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { sumUp } from '../tools/plays.mjs';
import worker from '../worker/index.js';

const db = new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../worker/migrations/0002_visits.sql', import.meta.url), 'utf8'));
let open = true;
const env = {
  VISITS: { limit: async () => ({ success: open }) },
  DB: { prepare: (sql) => ({ bind: (...args) => ({ run: async () => db.prepare(sql).run(...args) }) }) },
};
const ID = '3f2b8c1e-0000-4000-8000-00000000abcd';
const rows = () => db.prepare('SELECT * FROM visits').all().map((row) => ({ ...row }));
const send = async (sums, headers = {}) => {
  const request = new Request('https://honksaigon.fun/api/visit', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'same-origin', 'CF-Connecting-IP': '203.0.113.9', ...headers }, body: JSON.stringify(sums) });
  return (await worker.fetch(request, env)).status;
};

test('a visit keeps its highest sums and nothing that points at a person', async () => {
  assert.equal(await send({ id: ID, seen: 90, rode: 60, shifts: 0 }), 200);
  assert.equal(await send({ id: ID, seen: 300, rode: 240, shifts: 2 }), 200);
  assert.equal(await send({ id: ID, seen: 200, rode: 100, shifts: 1 }), 200);
  assert.deepEqual(rows(), [{ id: ID, day: new Date().toISOString().slice(0, 10), seen: 300, rode: 240, shifts: 2 }]);
});

test('sums that cannot be a visit are refused', async () => {
  const good = { id: ID, seen: 10, rode: 5, shifts: 0 };
  for (const bad of [{ id: 'me' }, { id: undefined }, { id: `${ID}x` }, { seen: -1 }, { seen: 1.5 }, { seen: '10' }, { seen: 90000 }, { rode: 11 }, { shifts: 1001 }]) {
    assert.equal(await send({ ...good, ...bad }), 400, JSON.stringify(bad));
  }
  assert.equal(await send(good, { 'Sec-Fetch-Site': 'cross-site' }), 403);
  open = false;
  assert.equal(await send(good), 429);
  assert.equal(rows().length, 1);
});

test('play time is summed up over the visits that rode', () => {
  const visits = [[30, 0, 0], [120, 60, 0], [400, 300, 2], [9000, 6000, 40]].map(([seen, rode, shifts]) => ({ seen, rode, shifts }));
  assert.deepEqual(sumUp(visits), { visits: 4, 'rode a shift': 3, 'riding, middle (min)': 5, 'riding, average (min)': 35.3, 'on the page, middle (min)': 6.7, 'shifts finished': 42 });
  assert.equal(sumUp([])['riding, average (min)'], 0);
});
