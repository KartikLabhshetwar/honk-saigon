import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const at = (path) => new URL(`../${path}`, import.meta.url);
const read = (path) => readFileSync(at(path), 'utf8');
const files = (...dirs) => dirs.flatMap((dir) => readdirSync(at(`public/audio/${dir}/`)).map((file) => `${dir}/${file}`)).sort();
const bank = read('src/sound/bank.ts');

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

test('every track has its music', () => {
  const [, tracks] = read('src/levels.ts').match(/export type Track = ([^;]+);/);
  assert.deepEqual([...tracks.matchAll(/'(\w+)'/g)].map((m) => `music/${m[1]}.mp3`).sort(), files('music'));
});

test('every loop goes round exactly where its file says', () => {
  const loops = [...bank.matchAll(/\['(sfx\/[\w-]+\.mp3)', ([\d.]+)\]/g)].map(([, file, length]) => [file, Number(length) + 0.2]);
  const music = [...bank.match(/const MUSIC[^{]+\{([^}]+)\}/)[1].matchAll(/(\w+): ([\d.]+)/g)].map(([, track, length]) => [`music/${track}.mp3`, Number(length)]);
  assert.equal(music.length, files('music').length);
  for (const [file, length] of [...loops, ...music]) assert.ok(Math.abs(seconds(file) - length) < 1e-3, `${file} has ${seconds(file)} s instead of ${length} s`);
});

test('every sound file is credited', () => {
  assert.deepEqual([...new Set([...read('CREDITS.md').matchAll(/`public\/audio\/((?:sfx|voice|music)\/[\w-]+\.mp3)`/g)].map((m) => m[1]))].sort(), files('sfx', 'voice', 'music'));
});
