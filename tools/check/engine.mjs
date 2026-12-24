import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
  const { Gearbox } = await vite.ssrLoadModule('/src/sound/engine.ts');
  const DT = 1 / 60;
  const box = new Gearbox();
  let speed = 0;
  const ride = (seconds, gas, brake = 0) =>
    Array.from({ length: Math.round(seconds / DT) }, () => {
      speed = Math.min(19, Math.max(0, speed + (gas * 11 - brake * 22 - speed * (gas ? 0.15 : 0.6)) * DT));
      box.update(DT, speed, gas);
      return { revs: box.revs, load: box.load, gear: box.gear };
    });
  const shifts = (log) => log.filter(({ gear }, i) => i > 0 && gear !== log[i - 1].gear).length;
  const highest = (log) => Math.max(...log.map(({ revs }) => revs));

  const idle = ride(2, 0).at(-1);
  assert.ok(Math.abs(idle.revs - 11.5) < 0.2 && idle.load < 0.01, 'a standing engine idles without load');

  box.update(0.1, 0, 1);
  assert.ok(box.revs > 28, 'a twist of the grip at the lights is answered at once');
  ride(2, 0);

  const pull = ride(3, 1);
  assert.equal(shifts(pull), 2, 'full gas goes through the three gears once');
  assert.ok(highest(pull) < 56, `revs stay in the range of the recordings: ${highest(pull)}`);
  const drops = pull.flatMap(({ gear }, i) => (i > 0 && gear !== pull[i - 1].gear ? [pull[i - 1].revs / Math.min(...pull.slice(i, i + 12).map(({ revs }) => revs))] : []));
  assert.ok(drops.every((drop) => drop > 1.4), `every shift up is heard as a drop of half an octave: ${drops}`);

  const top = ride(2, 1).at(-1);
  assert.ok(top.load > 0.4 && top.load < 0.8, `at top speed the engine settles down: ${top.load}`);

  const coast = ride(0.25, 0).at(-1);
  assert.ok(coast.load < 0.08, 'letting go is heard at once');
  assert.equal(shifts(ride(1.2, 0, 1)), 2, 'braking to a stop goes down through the gears once');
  assert.ok(ride(1.5, 0).at(-1).revs < 12, 'and ends at idle');

  for (const pace of [4.9, 7.4, 7.8, 12.4]) {
    speed = pace;
    const log = Array.from({ length: 600 }, (_, i) => {
      box.update(DT, pace + 0.35 * Math.sin(i / 20), i % 40 < 20 ? 1 : 0);
      return { gear: box.gear };
    });
    assert.ok(shifts(log) <= 2, `no hunting between gears at ${pace} m/s: ${shifts(log)}`);
  }

  for (const pace of [14, 27.5]) {
    const half = (flying) => {
      box.flying = flying;
      return highest(Array.from({ length: 30 }, () => (box.update(DT, pace, 1), { revs: box.revs })));
    };
    half(false);
    assert.ok(half(false) * 1.08 < half(true), `the wheel spins up in the air at ${pace} m/s`);
  }
  console.log('engine ok');
} finally {
  await vite.close();
}
