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

/** The clock that all simulated sound runs on. */
const clock = { now: 0 };
/** A sound parameter that keeps its orders and follows them. */
class FakeParam {
  constructor(value) {
    this.orders = [{ to: value, at: 0 }];
  }
  get value() {
    const next = this.orders.findIndex(({ at }) => at > clock.now);
    const from = this.orders.at(next < 0 ? -1 : next - 1);
    const to = this.orders[next];
    return to?.ramp ? from.to + ((to.to - from.to) * (clock.now - from.at)) / (to.at - from.at) : from.to;
  }
  cancelScheduledValues() {
    this.orders = [{ to: this.value, at: 0 }];
  }
  setValueAtTime(to, at, ramp = false) {
    this.orders.push({ to, at, ramp });
  }
  setTargetAtTime(to, at) {
    this.setValueAtTime(to, at);
  }
  linearRampToValueAtTime(to, at) {
    this.setValueAtTime(to, at, true);
  }
}

/** A player for the music on a simulated clock: `run` lets seconds go by, `heard` tells what is playing, and `late` is how many seconds a file and a part take. */
async function jukebox(on = true) {
  const { Score, wind } = await vite.ssrLoadModule('/src/sound/score.ts');
  const { PIECES } = await vite.ssrLoadModule('/src/sound/pieces.ts');
  const packed = Object.fromEntries(Object.entries(PIECES).map(([theme, { file }]) => [theme, readFileSync(at(`public/audio/music/${file}`))]));
  const late = { file: 0, part: 0 };
  const asked = [];
  const played = [];
  clock.now = 0;
  const wait = async (seconds) => {
    for (const end = clock.now + seconds; clock.now < end; ) await new Promise(setImmediate);
  };
  const node = class {
    constructor(context, { gain = 1, buffer } = {}) {
      Object.assign(this, { context, gain: new FakeParam(gain), buffer });
    }
    connect(to) {
      return (this.to = to);
    }
    disconnect() {
      this.to = null;
    }
    start(at, from, length) {
      played.push(Object.assign(this, { at, from, end: at + Math.min(length, this.buffer.length - from) }));
    }
    stop() {
      this.end = Math.min(this.end, clock.now);
    }
  };
  Object.assign(globalThis, { GainNode: node, AudioBufferSourceNode: node });
  globalThis.fetch = async (url) => {
    const theme = Object.keys(PIECES).find((theme) => url.endsWith(PIECES[theme].file));
    asked.push(theme);
    await wait(late.file);
    return { ok: true, arrayBuffer: async () => new Uint8Array(packed[theme]).buffer };
  };
  const ctx = {
    sampleRate: 44100,
    get currentTime() {
      return clock.now;
    },
    async decodeAudioData(data) {
      await wait(late.part);
      const theme = Object.keys(packed).find((theme) => packed[theme].includes(new Uint8Array(data)));
      const tape = wind(new Uint8Array(packed[theme]).buffer);
      const begin = tape.starts.indexOf(packed[theme].indexOf(new Uint8Array(data)));
      return { theme, begin: ((begin - 1) * 1152) / tape.hz, length: (wind(data).starts.length * 1152) / tape.hz };
    },
  };
  const mix = { ctx, music: new node(ctx), muted: false, held: false, get now() { return clock.now; } };
  const score = new Score(mix, on);
  const heard = () =>
    played
      .filter(({ at, end }) => at <= clock.now && clock.now < end)
      .map(({ buffer, at, from, to }) => ({ theme: buffer.theme, vol: to.gain.value * to.to.gain.value, at: buffer.begin + from + clock.now - at }));
  const run = async (seconds, look = () => {}) => {
    for (const end = clock.now + seconds; clock.now < end; ) {
      clock.now += 1 / 60;
      score.tick();
      await new Promise(setImmediate);
      look(heard());
    }
  };
  return { score, mix, asked, late, heard, run, loop: (theme) => PIECES[theme].loop };
}

/** How loud the music is altogether. */
const sum = (now) => now.reduce((total, { vol }) => total + vol, 0);

test('every piece goes round and round, equally loud and in step to the sample', async () => {
  for (const theme of Object.keys((await vite.ssrLoadModule('/src/sound/pieces.ts')).PIECES)) {
    const { score, asked, heard, run, loop } = await jukebox();
    score.play(theme, 0.3);
    await run(6);
    const start = heard()[0].at - clock.now;
    let most = 0;
    await run(1.3 * loop(theme), (now) => {
      assert.ok(Math.abs(sum(now) - 1) < 1e-6, `${theme} is ${sum(now)} loud at ${clock.now} s`);
      for (const { at } of now) {
        const off = (at - start - clock.now) % loop(theme);
        assert.ok(Math.min(Math.abs(off), Math.abs(off + loop(theme))) < 3e-5, `${theme} is ${off} s out of step at ${clock.now} s`);
      }
      most = Math.max(most, now.length);
    });
    assert.equal(most, 2);
    assert.deepEqual(asked, [theme]);
  }
});

test('a piece plays on until the next one is there, and the zither changes its key with it', async () => {
  const { score, asked, late, heard, run } = await jukebox();
  score.play('golden', 0.3);
  await run(6);
  late.file = 5;
  score.play('morning', 0.2);
  await run(5);
  assert.deepEqual([...new Set(heard().map(({ theme }) => theme))], ['golden']);
  assert.equal(score.key, 3);
  let least = 1;
  await run(6, (now) => (least = Math.min(least, sum(now))));
  assert.ok(least > 0.95, `only ${least} loud during the change`);
  assert.deepEqual([...new Set(heard().map(({ theme }) => theme))], ['morning']);
  assert.equal(score.key, 5);
  assert.deepEqual(asked, ['golden', 'morning']);
});

test('no music is fetched while it is off, before it is wanted for a while, or during a pause, and it goes on where it stopped', async () => {
  const { score, mix, asked, heard, run } = await jukebox(false);
  score.play('night', 0.3);
  await run(3);
  score.on = true;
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
  const on = heard()[0].at - at;
  assert.ok(on > 1 && on < 2, `${on} s further`);
});

test('late parts and pauses leave gaps, but nothing of the music is lost or heard twice', async () => {
  const { score, mix, late, heard, run } = await jukebox();
  score.play('storm', 0.3);
  await run(6);
  let last = heard()[0].at;
  const look = ([now]) => {
    if (!now) return;
    assert.ok(Math.abs(now.at - last) < 0.07, `from ${last} to ${now.at} s`);
    last = now.at;
  };
  late.part = 6;
  await run(20, look);
  late.part = 1.5;
  for (let i = 0; i < 20; i++) {
    mix.held = i % 2 > 0;
    await run(mix.held ? 0.8 : 3.1, look);
  }
  assert.ok(last > 25 && last < 40, `at ${last} s`);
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
