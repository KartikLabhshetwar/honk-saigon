import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { model } from './lib/assets.mjs';

const place = (path) => new URL(`../../public/${path}`, import.meta.url);
const weigh = (paths) => paths.reduce((sum, path) => sum + statSync(place(path)).size, 0) / 1e6;
const names = (folder) => readdirSync(place(folder)).filter((f) => f.endsWith('.webp')).map((f) => `${folder.replace('art/', '')}/${f}`);

/** Reads how wide and high a WebP picture is. */
function size(path) {
  const file = readFileSync(place(path));
  const kind = file.toString('latin1', 12, 16);
  if (kind === 'VP8X') return [file.readUIntLE(24, 3) + 1, file.readUIntLE(27, 3) + 1];
  if (kind === 'VP8 ') return [file.readUInt16LE(26) & 0x3fff, file.readUInt16LE(28) & 0x3fff];
  const bits = file.readUInt32LE(21);
  return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1];
}

const simple = model('first');
const { street, bike, people } = simple.scenes[0].extras;
const room = (file, name) => {
  const { attributes, indices } = file.meshes[file.nodes.find((n) => n.name === name).mesh].primitives[0];
  return [attributes.POSITION, indices].map((i) => file.accessors[i].count);
};

const full = model('street');
for (const { name } of full.nodes) {
  if (name.includes('_near')) assert.deepEqual(street.near[name], room(full, name), `there is room for ${name}`);
  else assert.deepEqual(room(simple, name), room(full, name), `${name} is the one from the street`);
}
const cub = model('cub');
for (const { name } of cub.nodes) assert.deepEqual(bike[name], room(cub, name), `there is room for the bike's ${name}`);
for (const [who, { grips, skin }] of Object.entries(people)) {
  const file = model(`people/${who}`);
  assert.deepEqual(skin, room(file, 'Skin'), `there is room for the skin of ${who}`);
  assert.deepEqual(grips, file.scenes[0].extras.grips, `${who} holds on in the same places`);
}

const pictures = [...['street', 'street_n', 'signs', 'events', 'events_n', 'machines'].map((n) => `${n}.webp`), ...['art/people', 'art/surface', 'art/sky'].flatMap(names)];
for (const path of pictures) assert.deepEqual(size(`art/small/${path}`), size(`art/${path}`).map((n) => Math.ceil(n / 2)), `the small ${path} is half as wide and high`);
const stills = Array.from({ length: 11 }, (_, i) => [`art/still/${i}.webp`, `art/still/${i}_tall.webp`]).flat();
assert.ok(Math.max(...stills.map((path) => weigh([path]))) < 0.08, 'every still is there and small');
const films = ['art/still/0.mp4', 'art/still/0_tall.mp4'];
assert.ok(Math.max(...films.map((path) => weigh([path]))) < 0.4, 'both films are there and small');

const models = ['first', 'cub_far', 'cub_low', 'scooter', 'scooter_low', 'cyclo', 'events', 'people/driver'].map((n) => `models/${n}.glb.gz`);
const skies = names('art/small/sky').map((path) => `art/${path}`);
const start = weigh([...models, ...pictures.filter((path) => !path.startsWith('sky')).map((path) => `art/small/${path}`), ...skies.slice(0, 1), ...stills.slice(0, 1), films[0]]);
assert.ok(start < 4.6, `the first ride needs ${start.toFixed(2)} MB of models and pictures`);
console.log(`first ok: ${Object.keys(street.near).length} street shapes, ${Object.keys(people).length} people and ${pictures.length} pictures match, ${start.toFixed(2)} MB before the first ride`);
