import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { testAssets } from './lib/assets.mjs';

const still = { matches: false };
globalThis.matchMedia = () => still;

const vite = await createServer({ logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
  const THREE = await vite.ssrLoadModule('three/webgpu');
  const { GRID, blockCenter, collideCity, makeRng, occasion, standing } = await vite.ssrLoadModule('/src/city.ts');
  const { dress } = await vite.ssrLoadModule('/src/street.ts');
  const { Crowd } = await vite.ssrLoadModule('/src/crowd.ts');
  const { Traffic } = await vite.ssrLoadModule('/src/traffic.ts');
  const { Bike } = await vite.ssrLoadModule('/src/bike.ts');
  const { Studio } = await vite.ssrLoadModule('/src/studio.ts');
  const { PERSONAS } = await vite.ssrLoadModule('/src/personas.ts');
  Math.random = makeRng(3);
  const assets = await testAssets(vite);
  const scene = { add: () => {} };
  const dt = 1 / 30;
  const SHAPES = { desktop: 1600 / 900, 'sideways phone': 844 / 390, tablet: 1024 / 768, 'upright phone': 390 / 844, 'small phone': 320 / 640 };
  const HEIGHTS = [1.5, 1.82];
  const off = ({ n, t }, a, b) => {
    const [dn, dt] = [b.n - a.n, b.t - a.t];
    const k = Math.min(1, Math.max(0, ((n - a.n) * dn + (t - a.t) * dt) / (dn * dn + dt * dt)));
    return Math.hypot(n - a.n - dn * k, t - a.t - dt * k);
  };

  let pictures = 0;
  let nearest = Infinity;
  for (const phone of [false, true]) {
    const crowd = new Crowd(scene, dress([], makeRng(7), makeRng(24), phone), assets, phone);
    const bike = new Bike(scene, assets);
    const traffic = new Traffic(scene, 60, 8, assets, phone);
    const studio = new Studio(scene, assets, crowd);
    [...studio.sitters.values()].forEach((s, i) => (s.top = HEIGHTS[i % 2]));
    for (const decor of [undefined, 'lanterns', 'blossom', 'pennants']) {
      occasion.now = decor;
      for (const sitting of ['people', 'bike']) {
        studio.open(sitting, bike, () => 'happy');
        const { yard } = studio;
        const [bi, bj] = Array.from({ length: GRID * GRID }, (_, i) => [Math.floor(i / GRID), i % GRID])
          .find(([i, j]) => blockCenter(i, j).distanceTo(new THREE.Vector3(yard.x, 0, yard.z)) < 24);
        const c = blockCenter(bi, bj);
        const seen = `${sitting}, ${decor ?? 'plain'}, ${phone ? 'phone' : 'desktop'} streets`;
        for (const { id } of sitting === 'people' ? PERSONAS : [PERSONAS[0]]) {
          still.matches = true;
          studio.meet(id);
          for (const [shape, aspect] of Object.entries(SHAPES)) {
            const camera = new THREE.PerspectiveCamera(50, aspect, 0.1, 400);
            studio.shoot(camera, 0);
            camera.updateMatrixWorld(true);
            const { at, top } = studio.sitters.get(id);
            const subject = sitting === 'people' ? at : bike.pos;
            const place = (p) => ({ n: p.x - c.x, t: p.z - c.z });
            for (const o of standing(bi, bj, 1, 0)) assert.ok(off(o, place(camera.position), place(subject)) > o.r, `nothing stands in the picture (${seen}, ${id}, ${shape})`);
            const free = camera.position.clone();
            collideCity(free, 0.3);
            assert.ok(free.distanceTo(camera.position) < 1e-6, `the camera stands in the open (${seen}, ${shape})`);
            const face = subject.clone().setY((sitting === 'people' ? at.y + top : 1.9) - 0.12).project(camera);
            assert.ok(Math.abs(face.y) < 0.92 && (aspect > 1 ? face.x > 0.1 && face.x < 0.9 : face.y > 0.2 && Math.abs(face.x) < 0.4), `the face is in the free part of the picture (${seen}, ${id}, ${shape}: ${face.x.toFixed(2)}, ${face.y.toFixed(2)})`);
            pictures++;
          }
        }
        still.matches = false;
        const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 400);
        studio.shoot(camera, dt);
        traffic.setDensity(60, 8, bike);
        const was = new THREE.Vector3();
        let leap = 0;
        for (let i = 0; i < 30 * 20; i++) {
          if (i % 90 === 0) studio.meet(PERSONAS[(i / 90) * 5 % 6].id);
          was.copy(camera.position);
          studio.update(dt, camera, bike, traffic);
          studio.shoot(camera, dt);
          traffic.update(dt, bike);
          crowd.update(dt, camera.position, bike);
          leap = Math.max(leap, was.distanceTo(camera.position));
          for (const { on } of crowd.looks.flatMap((l) => l.actors)) if (on) assert.ok(Math.abs(on.pos.x - yard.x) > yard.wide || Math.abs(on.pos.z - yard.z) > yard.long - 0.1, `passers-by stay out of the picture (${seen})`);
          for (const { p } of traffic.list) if (i > 90) nearest = Math.min(nearest, p.distanceTo(camera.position));
        }
        assert.ok(leap < 1.2, `the camera glides from one to the next (${leap.toFixed(2)} m in a frame)`);
        studio.close();
        assert.ok(studio.on === null && crowd.yard === null, 'the pavement belongs to everybody again');
      }
    }
  }
  occasion.now = undefined;
  assert.ok(nearest > 1.4, `riders keep away from the camera (${nearest.toFixed(2)} m)`);
  console.log(`studio ok: nothing in the way of ${pictures} pictures, riders pass ${nearest.toFixed(1)} m from the camera`);
} finally {
  await vite.close();
}
