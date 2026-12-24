import assert from 'node:assert/strict';
import { createServer } from 'vite';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
const vite = await createServer({ logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
  const { LADDER, Pace, simplest } = await vite.ssrLoadModule('/src/quality.ts');
  const KEY = 'honk-saigon-quality';
  const DAY = 20000;
  const lens = (pace) => LADDER[pace.rung].lens;
  const at = (name) => LADDER.findIndex((rung) => rung.lens === name);
  const strong = { touch: false, chip: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M4 Pro, Unspecified Version)', software: false, cores: 12, memory: 8 };
  const machine = (signs) => ({ ...strong, ...signs });
  const fresh = (signs = {}, day = DAY) => {
    store.clear();
    return new Pace(machine(signs), day);
  };
  /** Runs the game for some seconds on a chip that takes `best` seconds for a frame of the best step, and counts how often the step changes. The screen shows a frame at its next beat. */
  const run = (pace, seconds, { best, screen = 1 / 60, work = 0.003 }) => {
    let moves = 0;
    let done = 0;
    for (let shown = 0; shown < seconds; ) {
      done = Math.max(done, shown - screen) + Math.max(best * LADDER[pace.rung].cost, work);
      const next = Math.max(shown + screen, Math.ceil(done / screen) * screen);
      moves += pace.tick(next - shown, work);
      shown = next;
    }
    return moves;
  };

  LADDER.slice(1).forEach((rung, i) => assert.ok(rung.cost < LADDER[i].cost, `step ${i + 1} is cheaper than the one above`));
  assert.deepEqual([...new Set(LADDER.map((rung) => rung.lens))], ['film', 'short', 'bare']);
  assert.equal(simplest('film'), LADDER[at('short') - 1]);

  for (const [signs, name] of [
    [{}, 'film'],
    [{ chip: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)' }, 'film'],
    [{ chip: 'ANGLE (AMD, AMD Radeon RX 6600 (0x000073FF) Direct3D11 vs_5_0 ps_5_0, D3D11)' }, 'film'],
    [{ chip: 'ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00003EA0) Direct3D11 vs_5_0 ps_5_0, D3D11)' }, 'short'],
    [{ chip: 'ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)' }, 'short'],
    [{ chip: 'Apple GPU', touch: true }, 'short'],
    [{ chip: 'Mali-G57', touch: true }, 'short'],
    [{ cores: 2 }, 'short'],
    [{ memory: 2 }, 'short'],
    [{ chip: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)', software: true }, 'bare'],
  ]) assert.equal(lens(fresh(signs)), name, `${signs.chip ?? JSON.stringify(signs)} starts with ${name}`);
  assert.equal(fresh({ software: true }).rung, LADDER.length - 1, 'a processor that draws starts at the last step');

  let pace = fresh();
  assert.equal(run(pace, 600, { best: 0.007, screen: 1 / 120 }), 0, 'a strong computer stays at the best step');
  assert.equal(store.size, 0, 'and has nothing to remember');

  pace = fresh();
  run(pace, 5, { best: 0.012, screen: 1 / 120 });
  assert.equal(pace.rung, 1, 'a fast screen that has to wait costs one step only');
  assert.equal(run(pace, 600, { best: 0.012, screen: 1 / 120 }), 0, 'which is enough');

  for (let i = 0; i < 40; i++) {
    pace.tick(0.12, 0.003);
    run(pace, 2, { best: 0.012, screen: 1 / 120 });
  }
  assert.equal(pace.rung, 1, 'a hitch now and then changes nothing');

  for (const best of [0.024, 0.03, 0.05, 0.08, 0.2, 0.6]) {
    pace = fresh();
    run(pace, 20, { best });
    const { rung } = pace;
    assert.ok(best * LADDER[rung].cost <= 1 / 50 || rung === LADDER.length - 1, `a chip that takes ${best * 1000} ms gets a step that it can carry`);
    let moves = 0;
    for (let ride = 0; ride < 8; ride++) {
      moves += pace.rise();
      moves += run(pace, 60, { best });
    }
    assert.ok(moves <= 2, `and stays there: ${moves} changes at ${best * 1000} ms`);
  }

  pace = fresh();
  run(pace, 3, { best: 0.05 });
  assert.equal(LADDER[pace.rung], simplest('film'), 'before the lens changes, its simplest step is tried');
  run(pace, 3, { best: 0.05 });
  assert.equal(lens(pace), 'short');

  pace = fresh();
  run(pace, 60, { best: 0.03 });
  const cool = pace.rung;
  run(pace, 60, { best: 0.06 });
  assert.ok(pace.rung > cool, 'a chip that gets hot later goes further down');

  for (const signs of [{}, { touch: true, chip: 'Apple GPU' }]) {
    pace = fresh(signs);
    const { rung } = pace;
    assert.equal(run(pace, 600, { best: 0.006, screen: 1 / 30 }), 2, 'a browser that saves the battery is noticed after one way down');
    assert.equal(pace.rung, rung, 'and the picture comes back');
    assert.equal(new Pace(machine(signs), DAY).rung, rung, 'also at the next visit');
  }

  pace = fresh();
  run(pace, 60, { best: 0.008, work: 0.045 });
  assert.equal(pace.rung, LADDER.length - 1, 'a slow processor needs a street with less to draw');

  pace = fresh();
  for (let i = 0; pace.judge(0.2 * LADDER[pace.rung].cost, 0.004); i++) assert.ok(i < 4, 'the start settles soon');
  assert.equal(lens(pace), 'bare', 'a hopeless chip gets the bare street before anyone sees it');
  pace = fresh();
  assert.equal(pace.judge(1 / 45, 0.004), false, 'a busy start does not cost a step');
  for (let i = 0; pace.judge(1 / 30, 0.004); i++) assert.ok(i < 3, 'nor does a browser that saves the battery go on for ever');
  assert.equal(pace.rung, 0);

  pace = fresh();
  run(pace, 20, { best: 0.05 });
  const { rung } = pace;
  const { roof } = JSON.parse(store.get(KEY));
  assert.equal(new Pace(strong, DAY + 1).rung, rung, 'the next visit starts where this one ended');
  pace = new Pace(strong, DAY + 1);
  for (let ride = 0; ride < 9; ride++) {
    run(pace, 60, { best: 0.004 });
    pace.rise();
  }
  assert.ok(pace.rung >= roof, 'what was too much is not tried again for a week');
  for (let visit = 0; visit < 9; visit++) {
    pace = new Pace(strong, DAY + 8 + visit);
    run(pace, 60, { best: 0.004 });
    pace.rise();
  }
  assert.equal(new Pace(strong, DAY + 20).rung, 0, 'after that a machine that got faster climbs back');
  store.set(KEY, JSON.stringify({ rung: 9, roof: 9, day: DAY, chip: 'SwiftShader' }));
  assert.equal(new Pace(strong, DAY).rung, 0, 'another chip starts anew');

  for (const junk of ['', '{', 'null', '7', '{}', JSON.stringify({ rung: 'x', roof: null, day: DAY, chip: strong.chip }), JSON.stringify({ rung: 99, roof: -4, day: DAY, chip: strong.chip })]) {
    store.set(KEY, junk);
    assert.ok(LADDER[new Pace(strong, DAY).rung], `the game starts with ${junk || 'nothing'} in the store`);
  }

  pace = fresh();
  pace.flee();
  assert.equal(lens(pace), 'short', 'a chip that gave up gets a simpler lens');
  assert.equal(lens(new Pace(strong, DAY + 1)), 'short');
  pace.flee();
  pace.flee();
  assert.equal(pace.rung, LADDER.length - 1);
  console.log('quality ok');
} finally {
  await vite.close();
}
