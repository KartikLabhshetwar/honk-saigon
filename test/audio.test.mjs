import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fresh } from '../src/sound/fresh.ts';

const at = (path) => new URL(`../${path}`, import.meta.url);
const read = (path) => readFileSync(at(path), 'utf8');
const files = (...dirs) => dirs.flatMap((dir) => readdirSync(at(`public/audio/${dir}/`)).map((file) => `${dir}/${file}`)).sort();
const bank = read('src/sound/bank.ts');
const takes = JSON.parse(read('src/sound/takes.json'));

/** How long an MP3 plays without the silence of the codec, from the counts its encoder left in the first frame. */
function seconds(file) {
  const data = readFileSync(at(`public/audio/${file}`));
  const tag = data.indexOf('Info');
  const spare = data.readUIntBE(tag + 141, 3);
  return (data.readUInt32BE(tag + 8) * 1152 - (spare >> 12) - (spare & 0xfff)) / 44100;
}

test('the game plays exactly the sound files it ships', () => {
  assert.deepEqual([...bank.matchAll(/'((?:sfx|voice)\/[\w-]+\.mp3)'/g)].map((m) => m[1]).sort(), files('sfx', 'voice'));
});

test('every loop goes round exactly where its file says', () => {
  const loops = [...bank.matchAll(/\['(sfx\/[\w-]+\.mp3)', ([\d.]+)\]/g)].map(([, file, length]) => [file, Number(length) + 0.2]);
  assert.ok(loops.length > 20);
  for (const [file, length] of loops) assert.ok(Math.abs(seconds(file) - length) < 1e-3, `${file} has ${seconds(file)} s instead of ${length} s`);
});

test('every passenger has at least three takes for each mood', () => {
  const cast = files('voice').map((file) => file.slice('voice/'.length, -'.mp3'.length));
  assert.equal(cast.length, 6);
  for (const id of cast)
    for (const mood of ['happy', 'scared', 'angry', 'neutral']) assert.ok(takes[id][mood].length >= 3, `${id} ${mood}`);
});

test('no take runs into another one or over the end of its file', () => {
  for (const file of files('voice')) {
    const slots = Object.values(takes[file.slice(file.indexOf('/') + 1, -'.mp3'.length)]).flat().sort(([a], [b]) => a - b);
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

test('every sound file is credited', () => {
  assert.deepEqual([...new Set([...read('CREDITS.md').matchAll(/`public\/audio\/((?:sfx|voice)\/[\w-]+\.mp3)`/g)].map((m) => m[1]))].sort(), files('sfx', 'voice'));
});
