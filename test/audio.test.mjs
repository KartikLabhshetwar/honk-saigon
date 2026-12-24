import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';
import { fresh } from '../src/sound/fresh.ts';

const at = (path) => new URL(`../${path}`, import.meta.url);
const read = (path) => readFileSync(at(path), 'utf8');
const files = (...dirs) => dirs.flatMap((dir) => readdirSync(at(`public/audio/${dir}/`)).map((file) => `${dir}/${file}`)).sort();
const bank = read('src/sound/bank.ts');
const takes = JSON.parse(read('src/sound/takes.json'));
const folders = ['sfx', 'street', 'voice'];
const stem = (file) => file.slice(file.indexOf('/') + 1, -'.mp3'.length);
let vite;
let pieces;

before(async () => {
  vite = await createServer({ logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  pieces = Object.values((await vite.ssrLoadModule('/src/sound/pieces.ts')).PIECES);
});
after(() => vite.close());

/** How long an MP3 plays without the silence of the codec, from the counts its encoder left in the first frame. */
function seconds(file) {
  const data = readFileSync(at(`public/audio/${file}`));
  const tag = Math.max(data.indexOf('Info'), data.indexOf('Xing'));
  const spare = data.readUIntBE(tag + 141, 3);
  const rate = [44100, 48000, 32000][(data[data.lastIndexOf(0xff, tag) + 2] >> 2) & 3];
  return (data.readUInt32BE(tag + 8) * 1152 - (spare >> 12) - (spare & 0xfff)) / rate;
}

test('the game plays exactly the sound files it ships', () => {
  assert.deepEqual([...bank.matchAll(/'((?:sfx|street|voice)\/[\w-]+\.mp3)'/g)].map((m) => m[1]).sort(), files(...folders));
  assert.deepEqual(pieces.map(({ file }) => `music/${file}`).sort(), files('music'));
});

test('every piece of music goes on a little after its loop and is small enough to fetch during a ride', () => {
  for (const { file, loop } of pieces) {
    const more = seconds(`music/${file}`) - loop;
    assert.ok(more > 0.33 && more < 3, `${file} goes on for ${more} s`);
    assert.ok(statSync(at(`public/audio/music/${file}`)).size < 2.4e6, file);
  }
});

test('every loop goes round exactly where its file says', () => {
  const loops = [...bank.matchAll(/\['((?:sfx|street)\/[\w-]+\.mp3)', ([\d.]+)\]/g)].map(([, file, length]) => [file, Number(length) + 0.2]);
  assert.ok(loops.length > 20);
  for (const [file, length] of loops) assert.ok(Math.abs(seconds(file) - length) < 1e-3, `${file} has ${seconds(file)} s instead of ${length} s`);
});

test('every passenger has at least three takes for each mood', () => {
  const cast = files('voice').map(stem);
  assert.equal(cast.length, 6);
  for (const id of cast)
    for (const mood of ['happy', 'scared', 'angry', 'neutral']) assert.ok(takes[id][mood].length >= 3, `${id} ${mood}`);
});

test('no take runs into another one or over the end of its file', () => {
  for (const file of files('street', 'voice').filter((file) => takes[stem(file)])) {
    const slots = Object.values(takes[stem(file)]).flat().sort(([a], [b]) => a - b);
    slots.push([seconds(file), 0]);
    slots.reduce(([at, length], next) => (assert.ok(length > 0.2 && at + length <= next[0], `${file} at ${at} s`), next));
  }
});

test('nobody says the same thing twice in a row', () => {
  const items = ['a', 'b', 'c'];
  const said = Array.from({ length: 300 }, () => fresh(items));
  assert.ok(said.every((item, i) => item !== said[i - 1]));
  assert.deepEqual([...new Set(said)].sort(), items);
});

/** Audio nodes that only remember what they were told. */
const param = (value = 0) => ({ value, setTargetAtTime(goal) { this.value = goal; } });
class FakeNode {
  constructor(_, { gain = 1, frequency = 350, pan = 0 } = {}) {
    Object.assign(this, { gain: param(gain), frequency: param(frequency), pan: param(pan), playbackRate: param(1), to: null });
  }
  connect(to) {
    this.to = to;
    return to;
  }
}

/** Walks a listener who looks along -z past some places, and tells for every call and crowd when it was heard, from where and how loud it was at its loudest. */
async function walk(voices, places, seconds, pace) {
  Object.assign(globalThis, { GainNode: FakeNode, BiquadFilterNode: FakeNode, StereoPannerNode: FakeNode });
  const { Voices } = await vite.ssrLoadModule('/src/sound/voices.ts');
  const heard = [];
  const source = (kind) => {
    const src = Object.assign(new FakeNode(), { loopStart: 0, loopEnd: 14, start: (at, from, length = Infinity) => heard.push(Object.assign(src, { kind, at, from, end: at + length, peak: 0 })), stop: (at) => (src.end = Math.min(src.end, at)) });
    return src;
  };
  const mix = { now: 0, ctx: {}, world: new FakeNode(), send: () => new FakeNode(), bank: { load() {}, source } };
  const street = new Voices(mix, voices);
  let most = 0;
  for (; mix.now < seconds; mix.now += 1 / 60) {
    street.hear({ matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1.5, 100 - pace * mix.now, 1] } }, places(mix.now));
    const live = heard.filter(({ at, end }) => at <= mix.now && mix.now < end);
    most = Math.max(most, live.length);
    for (const src of live) if (src.to.to.gain.value > src.peak) Object.assign(src, { peak: src.to.to.gain.value, side: src.to.to.to.pan.value, z: 100 - pace * mix.now });
  }
  return { heard, most };
}

test('people beside the road are heard from where they are, a few at a time', async () => {
  const kinds = ['seller', 'market', 'cafe', 'kids', 'radio', 'caller', 'fans', 'generator'];
  const street = Array.from({ length: 24 }, (_, i) => ({ kind: kinds[i % 8], p: { x: i % 2 ? 7 : -7, y: 1.5, z: 100 - i * 13 } }));
  const { heard, most } = await walk(3, () => street.map(({ kind, p }) => ({ kind, p: { ...p } })), 24, 12);
  assert.equal(most, 3);
  assert.ok(new Set(heard.map(({ kind }) => kind)).size >= 6, 'nearly every kind gets a word in');
  for (const { side, peak, kind, z } of heard.filter(({ peak }) => peak > 0.5)) {
    const { p } = street.filter((place) => place.kind === kind).sort((a, b) => Math.abs(a.p.z - z) - Math.abs(b.p.z - z))[0];
    assert.ok(Math.sign(side) === Math.sign(p.x) && Math.abs(p.z - z) < 14, `${kind} of ${peak} at ${z} m on side ${side}`);
  }
  assert.equal((await walk(2, () => street, 24, 12)).most, 2, 'phones hear two');
});

test('a seller repeats the same call with growing pauses, and falls silent when the list no longer has them', async () => {
  const seller = { kind: 'seller', p: { x: 6, y: 1.5, z: 92 } };
  const { heard } = await walk(3, (now) => (now < 40 ? [seller] : []), 60, 0);
  const pauses = heard.slice(1).map(({ at }, i) => at - heard[i].end);
  assert.ok(heard.length > 2 && new Set(heard.map(({ from }) => from)).size === 1);
  assert.ok(pauses.every((pause) => pause > 1.2) && pauses.at(-1) > pauses[0], `${pauses}`);
  assert.ok(heard.every(({ at, end }) => at < 40 && end < 40.6));
});

test('the stand-in for the city gives the same people back in the same street', async () => {
  const { placesAround, CROWDS } = await vite.ssrLoadModule('/src/sound/places.ts');
  const once = placesAround({ x: 3, y: 0, z: 5 }, 'noon');
  assert.equal(placesAround({ x: 4, y: 0, z: 6 }, 'noon'), once);
  assert.ok(once.length > 10 && once.every(({ kind }) => CROWDS.noon.includes(kind)));
  placesAround({ x: 200, y: 0, z: 5 }, 'noon');
  assert.deepEqual(placesAround({ x: 3, y: 0, z: 5 }, 'noon'), once);
});

/** Browser players and sound parameters that run on one clock. `late` is how long a player takes to start. */
const clock = { now: 0 };
class FakeParam {
  constructor(value) {
    Object.assign(this, { from: value, to: value, start: 0, end: 0 });
  }
  get value() {
    return clock.now >= this.end ? this.to : this.from + ((this.to - this.from) * (clock.now - this.start)) / (this.end - this.start);
  }
  cancelScheduledValues() {}
  setValueAtTime(value) {
    Object.assign(this, { from: value, to: value, end: 0 });
  }
  setTargetAtTime(value) {
    this.setValueAtTime(value);
  }
  linearRampToValueAtTime(to, end) {
    Object.assign(this, { from: this.value, to, start: clock.now, end });
  }
}
class FakePlayer {
  static all = [];
  static late = 0.03;
  paused = true;
  base = 0;
  since = 0;
  pace = 1;
  constructor() {
    FakePlayer.all.push(this);
  }
  load() {}
  set src(file) {
    Object.assign(this, { file, paused: true, base: 0, duration: file.length });
  }
  get currentTime() {
    return this.paused ? this.base : Math.min(this.duration, this.base + Math.max(0, clock.now - this.since) * this.pace);
  }
  set currentTime(value) {
    this.base = value;
  }
  get ended() {
    return this.duration > 0 && this.currentTime >= this.duration;
  }
  set playbackRate(pace) {
    if (!this.paused) Object.assign(this, { base: this.currentTime, since: Math.max(clock.now, this.since) });
    this.pace = pace;
  }
  async play() {
    Object.assign(this, { paused: false, since: clock.now + FakePlayer.late });
  }
  pause() {
    this.base = this.currentTime;
    this.paused = true;
  }
}

/** A player for the music on a simulated clock: `run` lets seconds go by, `heard` tells what comes out of it. */
async function jukebox(on = true) {
  const node = class {
    constructor(_, { gain = 1, mediaElement } = {}) {
      Object.assign(this, { gain: new FakeParam(gain), el: mediaElement });
    }
    connect(to) {
      if (this.el) this.el.fader = to;
      return to;
    }
  };
  const asked = [];
  Object.assign(clock, { now: 0 });
  FakePlayer.all = [];
  const listen = { addEventListener() {} };
  const fetched = { wait: 0 };
  Object.assign(globalThis, { Audio: FakePlayer, GainNode: node, MediaElementAudioSourceNode: node, window: listen, document: listen });
  URL.createObjectURL = (file) => file;
  const { Score } = await vite.ssrLoadModule('/src/sound/score.ts');
  const { PIECES } = await vite.ssrLoadModule('/src/sound/pieces.ts');
  globalThis.fetch = async (url) => {
    const [theme, { loop }] = Object.entries(PIECES).find(([, { file }]) => url.endsWith(file));
    const there = clock.now + fetched.wait;
    asked.push(theme);
    while (clock.now < there) await new Promise(setImmediate);
    return { ok: true, blob: async () => ({ theme, loop, length: loop + 0.35 }) };
  };
  const mix = { get now() { return clock.now; }, ctx: {}, music: new node(), muted: false, held: false };
  const score = new Score(mix, on);
  const heard = () => FakePlayer.all.filter((el) => !el.paused && !el.ended && el.currentTime > 0 && el.fader.gain.value > 0).map((el) => ({ theme: el.file.theme, vol: el.fader.gain.value, at: el.currentTime, loop: el.file.loop }));
  const run = async (seconds, look = () => {}) => {
    for (const end = clock.now + seconds; clock.now < end; ) {
      clock.now += 1 / 60;
      score.tick();
      await new Promise(setImmediate);
      look(heard());
    }
  };
  return { score, mix, asked, fetched, heard, run };
}

test('the music goes round without a hole and stays in step', async () => {
  const { score, asked, heard, run } = await jukebox();
  score.play('storm', 0.3);
  await run(6);
  const [{ at: first, loop }] = heard();
  const begin = clock.now;
  let rounds = 0;
  let before = first;
  await run(2.2 * loop, (now) => {
    assert.ok(Math.abs(now.reduce((sum, { vol }) => sum + vol, 0) - 1) < 0.02, `loudness at ${clock.now} s`);
    const { at } = now.sort((a, b) => b.vol - a.vol)[0];
    const off = (((at - first - (clock.now - begin)) % loop) + 1.5 * loop) % loop - loop / 2;
    assert.ok(Math.abs(off) < 0.012, `${off} s out of step at ${clock.now} s`);
    if (at < before) rounds++;
    before = at;
  });
  assert.equal(rounds, 2);
  assert.deepEqual(asked, ['storm']);
});

test('a piece plays on until the next one is there, and the zither changes its key with it', async () => {
  const { score, asked, fetched, heard, run } = await jukebox();
  score.play('golden', 0.3);
  await run(6);
  fetched.wait = 5;
  score.play('morning', 0.2);
  await run(5);
  assert.deepEqual(heard().map(({ theme, vol }) => [theme, vol]), [['golden', 1]]);
  assert.equal(score.key, 3);
  let least = 1;
  await run(6, (now) => (least = Math.min(least, now.reduce((sum, { vol }) => sum + vol, 0))));
  assert.ok(least > 0.98);
  assert.deepEqual(heard().map(({ theme, vol }) => [theme, vol]), [['morning', 1]]);
  assert.equal(score.key, 5);
  assert.deepEqual(asked, ['golden', 'morning']);
});

test('no music is fetched while it is off, before it is wanted for a while, or during a pause, and it goes on where it stopped', async () => {
  const { score, mix, asked, heard, run } = await jukebox(false);
  score.play('night', 0.3);
  await run(3);
  Object.assign(score, { on: true });
  mix.muted = true;
  await run(3);
  assert.deepEqual(asked, []);
  mix.muted = false;
  score.play('busy', 0.3);
  await run(0.5);
  score.play('rain', 0.3);
  await run(8);
  assert.deepEqual(asked, ['rain']);
  const [{ at }] = heard();
  mix.held = true;
  await run(5);
  assert.deepEqual(heard(), []);
  mix.held = false;
  await run(1);
  assert.ok(heard()[0].at - at > 1 && heard()[0].at - at < 2.2);
});

test('every piece of music is credited in the words of its artist', async () => {
  const page = (await vite.ssrLoadModule('/src/ui/credits.ts')).credits();
  for (const { file, credit, source } of pieces) {
    const row = read('CREDITS.md').split('\n').find((line) => line.includes(`\`public/audio/music/${file}\``));
    assert.ok(row?.includes(credit) && row.includes(source), `${file} in CREDITS.md`);
    assert.ok(page.includes(credit) && page.includes(source), `${file} on the Credits page`);
  }
});

test('every sound file is credited', () => {
  assert.deepEqual([...new Set([...read('CREDITS.md').matchAll(/`public\/audio\/((?:sfx|street|voice)\/[\w-]+\.mp3)`/g)].map((m) => m[1]))].sort(), files(...folders));
});
