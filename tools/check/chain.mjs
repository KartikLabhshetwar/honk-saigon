import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
  const { Chain, CHAIN_WINDOW, CHAIN_MAX, NEAR_MISS_CASH } = await vite.ssrLoadModule('/src/chain.ts');
  const c = new Chain();
  assert.equal(c.hit(1), false);
  assert.equal(c.hit(1), false);
  assert.equal(c.hit(1), true, 'third near miss reaches the combo step');
  assert.equal(c.hit(1), false, 'combo step fires once per chain');
  assert.equal(c.pot, NEAR_MISS_CASH * (1 + 2 + 3 + 4));
  assert.equal(c.tick(CHAIN_WINDOW - 0.1), 0, 'window still open');
  c.hit(3);
  assert.equal(c.step, CHAIN_MAX, 'chain is capped');
  assert.equal(c.pot, NEAR_MISS_CASH * (10 + 5 + 5 + 5));
  assert.equal(c.tick(CHAIN_WINDOW - 0.1), 0, 'a hit refills the window');
  assert.equal(c.tick(0.2), NEAR_MISS_CASH * 25, 'lapse cashes out the pot');
  assert.equal(c.step + c.pot + c.left, 0, 'lapse resets the chain');
  assert.equal(c.tick(1), 0, 'idle chain pays nothing');
  assert.equal(c.hit(2), false);
  assert.equal(c.end(), NEAR_MISS_CASH * 3, 'end returns the pot');
  assert.equal(c.tick(CHAIN_WINDOW), 0, 'an ended chain never cashes out');
  assert.equal(c.hit(3), true, 'two near misses in one frame count as two steps');
  console.log('chain ok');
} finally {
  await vite.close();
}
