import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { testAssets } from './lib/assets.mjs';

const vite = await createServer({ logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
  const THREE = await vite.ssrLoadModule('three/webgpu');
  const { Effects } = await vite.ssrLoadModule('/src/effects.ts');
  const { Bike } = await vite.ssrLoadModule('/src/bike.ts');

  let mesh;
  const effects = new Effects({ add: (o) => (mesh = o) });
  const bike = new Bike({ add() {} }, await testAssets(vite));
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 2, -9);
  const dt = 1 / 60;
  const idle = { throttle: 0, steer: 0, brake: false };
  const go = { ...idle, throttle: 1 };
  const look = (k) => Array.from({ length: mesh.count }, (_, i) => mesh.geometry.attributes.look.getComponent(i, k));
  const run = (input, seconds, wet) => {
    const seen = { most: 0, water: 0, dust: 0 };
    for (let t = 0; t < seconds; t += dt) {
      bike.update(dt, input, 9);
      effects.ride(bike, wet, dt);
      effects.update(dt, camera);
      const water = look(2).filter((v) => v === 1).length;
      seen.most = Math.max(seen.most, mesh.count);
      seen.water = Math.max(seen.water, water);
      seen.dust = Math.max(seen.dust, mesh.count - water);
    }
    return seen;
  };
  const start = () => {
    run({ ...idle, brake: true }, 3, 0);
    bike.reset(new THREE.Vector3(-3, 0, 10), 0);
  };

  start();
  assert.equal(run(idle, 1, 0).most, 0, 'a standing bike throws nothing up');
  const dry = run(go, 1, 0);
  assert.ok(dry.dust > 2 && dry.water === 0, `pulling away on a dry road throws dust and no water (${dry.dust}, ${dry.water})`);
  start();
  assert.equal(mesh.count, 0, 'dust settles');
  const wet = run(go, 1.5, 1);
  assert.ok(wet.water > 4 && wet.dust === 0, `a wet road throws water and no dust (${wet.water}, ${wet.dust})`);
  assert.ok(look(3).every((v) => v >= 0 && v <= 1), 'nothing is more than solid');

  for (let i = 0; i < 40; i++) effects.crash(bike);
  effects.update(dt, camera);
  assert.equal(mesh.count, 72, 'the pool never grows');
  assert.ok(mesh.instanceMatrix.array.every(Number.isFinite), 'every puff stays finite');
  console.log(`effects ok: ${dry.dust} puffs of dust on a dry start, ${wet.water} of water on a wet one, pool ${mesh.count}`);
} finally {
  await vite.close();
}
