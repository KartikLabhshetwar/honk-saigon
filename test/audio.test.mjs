import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const files = (...dirs) => dirs.flatMap((dir) => readdirSync(new URL(`../public/audio/${dir}/`, import.meta.url)).map((file) => `${dir}/${file}`)).sort();

test('the game plays exactly the sound files it ships', () => {
  assert.deepEqual([...read('src/audio.ts').matchAll(/'((?:sfx|voice)\/[\w-]+\.mp3)'/g)].map((m) => m[1]).sort(), files('sfx', 'voice'));
});

test('the menu and every level have a music track', () => {
  const tracks = new Set(['menu', ...[...read('src/levels.ts').matchAll(/track: '(\w+)'/g)].map((m) => m[1])]);
  assert.deepEqual([...tracks].map((track) => `music/${track}.mp3`).sort(), files('music'));
});

test('every sound file is credited', () => {
  assert.deepEqual([...read('CREDITS.md').matchAll(/`public\/audio\/((?:sfx|voice|music)\/[\w-]+\.mp3)`/g)].map((m) => m[1]).sort(), files('sfx', 'voice', 'music'));
});
