import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
  const { timeBonus, nightRamp, nightUnlocked, NIGHT_RAMP, LEVELS } = await vite.ssrLoadModule('/src/levels.ts');
  assert.equal(timeBonus(0), 0, 'late ride adds nothing');
  assert.equal(timeBonus(0.24), 0, 'nearly late ride adds nothing');
  assert.equal(timeBonus(0.25), 5, 'on-time ride adds 5s');
  assert.equal(timeBonus(0.5), 10, 'half the timer left adds 10s');
  assert.equal(timeBonus(1), 15, 'bonus caps at 15s');
  assert.equal(timeBonus(0.5, 2), 20, 'endless doubles the bonus');
  for (let f = 0.25; f < 1; f += 0.05) assert.ok(timeBonus(f + 0.05) >= timeBonus(f), 'earlier is never worth less');
  const start = nightRamp(0);
  const end = nightRamp(NIGHT_RAMP * 3);
  assert.deepEqual(nightRamp(NIGHT_RAMP), end, 'ramp holds after it peaks');
  assert.ok(end.traffic > start.traffic && end.patience < start.patience, 'night shift gets harder');
  assert.ok(end.traffic <= Math.max(...LEVELS.map((l) => l.traffic)), 'ramp stays inside the traffic pool');
  assert.ok(end.cyclos <= Math.max(...LEVELS.map((l) => l.cyclos)), 'ramp stays inside the cyclo pool');
  assert.equal(nightUnlocked({ unlocked: 4, stars: [3, 3, 3, 3, 0], best: [] }), false, 'locked until the last level is cleared');
  assert.equal(nightUnlocked({ unlocked: 4, stars: [1, 1, 1, 1, 1], best: [] }), true, 'unlocked after clearing the last level');
  console.log('timebonus ok');
} finally {
  await vite.close();
}
