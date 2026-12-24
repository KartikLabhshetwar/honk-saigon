import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const files = (...dirs) => dirs.flatMap((dir) => readdirSync(new URL(`../public/audio/${dir}/`, import.meta.url)).map((file) => `${dir}/${file}`)).sort();

test('the game plays exactly the sound files it ships', () => {
  assert.deepEqual([...read('src/audio.ts').matchAll(/'((?:sfx|voice)\/[\w-]+\.mp3)'/g)].map((m) => m[1]).sort(), files('sfx', 'voice'));
});

test('every track has its music', () => {
  const [, tracks] = read('src/levels.ts').match(/export type Track = ([^;]+);/);
  assert.deepEqual([...tracks.matchAll(/'(\w+)'/g)].map((m) => `music/${m[1]}.mp3`).sort(), files('music'));
});

test('every sound file is credited', () => {
  assert.deepEqual([...read('CREDITS.md').matchAll(/`public\/audio\/((?:sfx|voice|music)\/[\w-]+\.mp3)`/g)].map((m) => m[1]).sort(), files('sfx', 'voice', 'music'));
});
