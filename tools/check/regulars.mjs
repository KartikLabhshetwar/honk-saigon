import assert from 'node:assert/strict';
import { createServer } from 'vite';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const KEY = 'honk-saigon-regulars';

const vite = await createServer({ logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
  const { Regulars } = await vite.ssrLoadModule('/src/regulars.ts');
  const { PERSONAS, STAGE_RIDES } = await vite.ssrLoadModule('/src/personas.ts');

  for (const p of PERSONAS) {
    assert.equal(p.stages.length, STAGE_RIDES.length, `${p.id} has a name for every stage`);
    assert.ok(p.lines.stories.length >= 3, `${p.id} has a story arc`);
    for (const c of p.lines.stories) assert.ok(c.title && c.lines.length > 0, `${p.id} chapter ${c.title} has lines`);
  }
  const text = JSON.stringify(PERSONAS);
  assert.ok(!text.includes('\u2014'), 'no em-dashes in persona text');

  store.set(KEY, JSON.stringify({ student: { rides: 7, crashes: 2, lastCrashed: true, lastLate: false, bestTip: 9000 }, chef: { rides: 15 } }));
  let r = new Regulars();
  assert.equal(r.get('student').rides, 7, 'old save keeps rides');
  assert.equal(r.get('student').bestTip, 9000, 'old save keeps best tip');
  assert.equal(r.get('student').chapters, 0, 'old save migrates to zero chapters');
  assert.equal(r.get('aunty').rides, 0, 'missing regulars start blank');

  const stages = [0, 1, 2, 3, 6, 9, 10, 14, 15, 40].map((rides) => {
    r.get('aunty').rides = rides;
    return r.stage('aunty');
  });
  assert.deepEqual(stages, [0, 1, 1, 2, 3, 3, 4, 4, 5, 5], 'stage tiers follow STAGE_RIDES');
  r.get('aunty').rides = 0;
  assert.equal(r.nextAt('aunty'), 1);
  assert.equal(r.nextAt('chef'), null, 'top stage has no next tier');

  assert.ok(r.maxed('chef') && !r.maxed('student'));
  const fx = r.effects();
  assert.equal(fx.time, 1.1, 'maxed Chef Bao adds ride time');
  assert.equal(fx.tip, 1, 'non-maxed regulars give no perk');
  r.get('grandma').rides = 15;
  assert.equal(r.effects().crash, 0.5, 'maxed Grandma Tu halves crash penalty');

  const arc = PERSONAS.find((p) => p.id === 'student').lines.stories.length;
  assert.equal(r.nextChapter('student'), 0);
  r.tell('student', 0);
  assert.equal(r.nextChapter('student'), 1, 'telling a chapter unlocks the next');
  r.tell('student', 0);
  assert.equal(r.get('student').chapters, 1, 'retelling does not skip ahead');
  for (let i = 1; i < arc + 2; i++) r.tell('student', i);
  assert.equal(r.get('student').chapters, arc, 'chapters cap at the arc length');
  assert.equal(r.nextChapter('student'), null, 'finished arc has no next chapter');
  assert.equal(new Regulars().get('student').chapters, arc, 'chapter progress persists');

  r = new Regulars();
  const seq = (...v) => () => v.shift();
  assert.equal(r.caller('aunty', seq(0.9)), null, 'no call above the call chance');
  for (const p of PERSONAS) r.get(p.id).rides = 0;
  r.get('student').rides = 3;
  r.get('tourist').rides = 1;
  assert.equal(r.caller('aunty', seq(0.1, 0.99)), 'tourist', 'unfinished story beats finished ones');
  assert.equal(r.caller('tourist', seq(0.1, 0)), 'student', 'falls back to any known regular');
  r.get('student').rides = r.get('tourist').rides = 0;
  assert.equal(r.caller('aunty', seq(0.1, 0)), null, 'strangers never call');

  r.get('tourist').rides = 15;
  r.get('student').rides = 1;
  assert.equal(r.caller('tourist', seq(0.4, 0)), 'student', 'Priya fan club perk doubles the call chance');

  for (const { id } of PERSONAS) Object.assign(r.get(id), { rides: 0, lastCrashed: false, lastLate: false });
  const { memoryCrash, memoryLate, memorySmooth } = PERSONAS.find((p) => p.id === 'chef').lines;
  assert.deepEqual([r.memory('chef'), r.mood('chef')], ['', 'neutral'], 'strangers remember nothing');
  r.record('chef', false, 0, 0);
  assert.deepEqual([r.memory('chef'), r.mood('chef')], [memoryLate, 'angry'], 'whoever walked off is cross');
  r.record('chef', true, 2, 5000);
  assert.deepEqual([r.memory('chef'), r.mood('chef')], [memoryCrash, 'angry'], 'a crash is remembered');
  r.record('chef', true, 0, 5000);
  assert.deepEqual([r.memory('chef'), r.mood('chef'), r.closest()], [memorySmooth, 'happy', 'chef'], 'a clean ride makes up for it');

  console.log('regulars ok: stages, migration, perks, story progress, callers, memories');
} finally {
  await vite.close();
}
