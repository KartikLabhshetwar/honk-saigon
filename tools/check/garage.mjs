import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
  const { parseGarage, bank, buyUpgrade, choosePaint, nextPrice, perks, UPGRADES, PAINTS } = await vite.ssrLoadModule('/src/garage.ts');
  const g = parseGarage(null);
  assert.deepEqual(g, { savings: 0, tiers: { tires: 0, horn: 0, engine: 0, seat: 0 }, paints: ['teal'], paint: 'teal' });
  assert.deepEqual(parseGarage('not json'), g, 'bad JSON falls back to a fresh garage');

  assert.equal(bank(g, 70400.6), 70400, 'banks whole dong');
  assert.equal(bank(g, -5), 0, 'never banks a negative');
  assert.equal(buyUpgrade(g, 'horn'), false, 'cannot buy without enough savings');
  assert.equal(g.savings, 70400);
  bank(g, 60000);
  assert.equal(buyUpgrade(g, 'horn'), true, 'first upgrade is affordable after two shifts');
  assert.equal(g.tiers.horn, 1);
  assert.equal(g.savings, 130400 - 80000);

  g.savings = 10_000_000;
  for (let i = 0; i < 3; i++) buyUpgrade(g, 'horn');
  assert.equal(g.tiers.horn, 3, 'tiers cap at 3');
  assert.equal(nextPrice(g, 'horn'), null);
  assert.equal(g.savings, 10_000_000 - 200000 - 450000, 'maxed upgrade charges nothing');

  assert.equal(choosePaint(g, 'nope'), false);
  const before = g.savings;
  assert.equal(choosePaint(g, 'red'), true);
  assert.equal(g.savings, before - 150000);
  assert.equal(choosePaint(g, 'teal'), true);
  assert.equal(choosePaint(g, 'red'), true);
  assert.equal(g.savings, before - 150000, 'owned paint re-equips for free');
  assert.equal(g.paint, 'red');

  const round = parseGarage(JSON.stringify(g));
  assert.deepEqual(round, g, 'round-trips through JSON');
  const hacked = parseGarage(JSON.stringify({ savings: -9, tiers: { horn: 99, engine: 'x' }, paints: ['gold', 'fake'], paint: 'fake' }));
  assert.deepEqual(hacked, { savings: 0, tiers: { tires: 0, horn: 3, engine: 0, seat: 0 }, paints: ['teal', 'gold'], paint: 'teal' }, 'sanitises saved data');

  const base = perks(parseGarage(null));
  const max = perks({ ...g, tiers: { tires: 3, horn: 3, engine: 3, seat: 3 } });
  assert.deepEqual(base, { wetLoss: 1, honkRadius: 18, accel: 1, topSpeed: 1, patience: 1 }, 'no upgrades means stock bike');
  assert.ok(max.topSpeed <= 1.1 && max.accel <= 1.15 && max.patience <= 1.15, 'upgrades stay small sidegrades');

  const full = UPGRADES.reduce((a, u) => a + u.prices.reduce((x, y) => x + y, 0), 0) + PAINTS.reduce((a, p) => a + p.price, 0);
  console.log(`garage ok: cheapest ${Math.min(...UPGRADES.map((u) => u.prices[0]))} VND, full garage ${full} VND`);
} finally {
  await vite.close();
}
