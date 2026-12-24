import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer } from 'vite';
import { model } from './lib/assets.mjs';

const vite = await createServer({ logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
  const { BONES, FACES } = await vite.ssrLoadModule('/src/rig.ts');
  const { PERSONAS } = await vite.ssrLoadModule('/src/personas.ts');
  const there = (path) => assert.ok(existsSync(new URL(`../../public/${path}`, import.meta.url)), `${path} exists`);
  const triangles = (file, name) => {
    const node = file.nodes.find((n) => n.name === name);
    return file.accessors[file.meshes[node.mesh].primitives[0].indices].count / 3;
  };

  const faces = ['driver', ...PERSONAS.map((p) => p.id)];
  const people = [...faces, 'cyclist', 'fare', ...[0, 1, 2, 3, 4].map((i) => `rider_${i}`), ...[0, 1, 2, 3, 4, 5].map((i) => `ped_${i}`), 'troupe_0', 'troupe_1', 'police_0', 'police_1'];
  for (const name of people) {
    const file = model(`people/${name}`);
    const { grips, moods } = file.scenes[0].extras;
    const names = file.nodes.map((n) => n.name);
    assert.deepEqual(names.slice(0, BONES.length), [...BONES], `${name} stores its bones in the order the rig reads them`);
    for (const part of ['Skin', 'Far']) assert.ok(names.includes(part), `${name} has ${part}`);
    for (const hand of ['HandL', 'HandR']) assert.ok(grips[hand].flat().length === 9 && grips[hand].flat().every(Number.isFinite), `${name} can hold on with ${hand}`);
    assert.equal(!!moods, faces.includes(name), `${name} ${faces.includes(name) ? 'can' : 'need not'} pull faces`);
    if (moods) assert.deepEqual(Object.keys(moods).sort(), [...FACES].sort(), `${name} knows every mood`);
    assert.ok(triangles(file, 'Far') < 1600, `${name} is cheap in a crowd (${triangles(file, 'Far')} triangles)`);
    there(`art/people/${name}.webp`);
    there(`art/people/${name}_n.webp`);
  }
  for (const name of faces) for (const mood of ['', '_happy', '_scared', '_angry']) there(`portraits/${name}${mood}.webp`);

  for (const [name, parts] of Object.entries({
    cub: ['Body', 'Fork', 'WheelF', 'WheelR'], cub_far: ['Body', 'Fork', 'WheelF', 'WheelR'], scooter: ['Body', 'Fork', 'WheelF', 'WheelR'],
    cyclo: ['Cyclo', 'Pedals', 'WheelL', 'WheelR', 'WheelB'], cub_low: ['Body'], scooter_low: ['Body'],
    events: ['Head', 'Lids', 'Jaw', 'EarL', 'EarR', 'Cart', 'Drum', 'Wheel', 'Stick', 'Cymbal', 'Flag', 'Cone', 'Fence', 'Red', 'Blue', 'Warning', 'Line', 'Baton', 'Silk', 'Cuff'],
  })) assert.deepEqual(model(name).nodes.map((n) => n.name), parts, `${name} comes in the parts the game turns`);

  const street = model('street').nodes.map((n) => n.name);
  const kinds = new Set(street.map((n) => n.replace(/_(near|far)(_leaf)?$/, '')));
  for (const kind of kinds) for (const level of ['near', 'far']) assert.ok(street.includes(`${kind}_${level}`) || street.includes(`${kind}_${level}_leaf`), `${kind} can be seen from ${level === 'near' ? 'close by' : 'far away'}`);
  console.log(`models ok: ${people.length} people, 6 vehicles, 20 things for street events, ${kinds.size} street pieces`);
} finally {
  await vite.close();
}
