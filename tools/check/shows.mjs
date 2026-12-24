import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { testAssets } from './lib/assets.mjs';

const vite = await createServer({ logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
  const THREE = await vite.ssrLoadModule('three/webgpu');
  const { Checkpoint } = await vite.ssrLoadModule('/src/checkpoint.ts');
  const { Flood, FLOOD_SPEED } = await vite.ssrLoadModule('/src/flood.ts');
  const { LionDance } = await vite.ssrLoadModule('/src/liondance.ts');
  const { COLS } = await vite.ssrLoadModule('/src/silk.ts');
  const assets = await testAssets(vite);
  const dt = 1 / 60;
  const rider = (x, z, vx, vz) => ({
    pos: new THREE.Vector3(x, 0, z),
    vel: new THREE.Vector3(vx, 0, vz),
    speed: Math.hypot(vx, vz),
    yaw: Math.atan2(vx, vz),
    shaken: 0,
    forward(out) {
      return out.copy(this.vel).normalize();
    },
    shake(by) {
      this.shaken = Math.max(this.shaken, by);
    },
  });
  const empty = { list: [] };
  const ride = (show, bike, seconds, traffic = empty, each = () => {}) => {
    for (let t = 0; t < seconds; t += dt) {
      bike.pos.addScaledVector(bike.vel, dt);
      show.update(dt, 1, bike, traffic);
      each();
    }
  };

  const stop = new Checkpoint(assets, false);
  const [post] = stop.posts;
  const lean = (thing) => new THREE.Vector3(0, 1, 0).applyQuaternion(thing.inner.quaternion).angleTo(new THREE.Vector3(0, 1, 0));
  stop.begin();
  const slow = rider(-2.2, -30, 0, 6);
  ride(stop, slow, 10);
  assert.ok(post.things.every((t) => lean(t) === 0) && slow.shaken === 0, 'whoever keeps to the open lane knocks nothing over');
  stop.begin();
  const wild = rider(-5.2, -30, 0, 14);
  ride(stop, wild, 9);
  for (const thing of post.things) {
    const { x, y, z } = thing.group.position;
    assert.ok([x, y, z].every(Number.isFinite) && y === 0, 'what was hit comes to rest on the road');
    assert.ok(lean(thing) > Math.PI / 2 && lean(thing) < 2.2, `what was hit lies flat (${lean(thing).toFixed(2)} rad)`);
    assert.ok(Math.abs(x) <= 5.76, 'nothing slides onto the pavement');
  }
  assert.ok(wild.shaken > 0.1, 'the rider feels it');
  stop.begin();
  assert.ok(post.things.every((t) => lean(t) === 0), 'the next checkpoint stands again');

  let closest = Infinity;
  for (const pace of [3, 8, 14, 19]) {
    for (let x = -6; x <= -4; x += 0.25) {
      for (const way of [1, -1]) {
        stop.begin();
        const bike = rider(x, -1.15 - way * 40, 0, way * pace);
        ride(stop, bike, 80 / pace, empty, () => (closest = Math.min(closest, bike.pos.distanceTo(post.officer.rig.group.position))));
      }
    }
  }
  assert.ok(closest > 0.75, `the officer is never run over (closest ${closest.toFixed(2)} m)`);
  ride(stop, rider(0, 200, 0, 0), 4);
  assert.ok(Math.hypot(post.officer.rig.group.position.x + 5.05, post.officer.rig.group.position.z + 1.15) < 0.05, 'the officer walks back to the post');

  stop.begin();
  const car = { p: new THREE.Vector3(-5, 0, -21), yaw: 0, lane: 5, speed: 11, spin: 0 };
  let beside = 0;
  ride(stop, rider(0, 200, 0, 0), 8, { list: [car] }, () => {
    car.p.z += car.speed * dt;
    if (car.p.z > -8 && car.p.z < 0) beside = Math.max(beside, -car.p.x);
  });
  assert.ok(beside > 0 && beside < 4.4 && car.speed <= 4, `traffic passes slowly beside the cones (${beside.toFixed(2)} m out, ${car.speed.toFixed(1)} m/s)`);

  const flood = new Flood(false);
  flood.begin();
  const wader = { p: new THREE.Vector3(-3, 0, -18), yaw: 0, lane: 3, speed: 12, spin: 0 };
  ride(flood, rider(0, 200, 0, 0), 3, { list: [wader] }, () => {
    wader.p.z += wader.speed * dt;
    wader.spin += wader.speed * dt;
  });
  assert.equal(wader.speed, FLOOD_SPEED, 'traffic slows down in the water');
  assert.ok(flood.wakes.some((w) => w.w > 0), 'and leaves a wake');

  for (const rate of [60, 20]) {
    const dance = new LionDance(assets, false);
    dance.begin();
    const bike = rider(2, 3, 0, 0);
    let far = 0;
    for (let i = 0; i < rate * 30; i++) {
      dance.update(1 / rate, 1, bike, empty);
      for (const { silk } of dance.lions) {
        for (let k = 0; k < silk.now.length; k += 3) {
          const [x, y, z] = silk.now.subarray(k, k + 3);
          assert.ok(y > 0 && y < 2.6 && Math.abs(z) < 2.6, `the silk hangs between the road and the raised head (${y})`);
          if ((k / 3) % COLS === (COLS - 1) / 2) far = Math.max(far, Math.abs(x));
        }
      }
    }
    assert.ok(far < 0.45, `the spine of the silk stays on the backs at ${rate} frames a second (${far.toFixed(2)} m off)`);
  }
  console.log(`shows ok: officer keeps ${closest.toFixed(2)} m from any bike, cones and signs fall flat, silk holds at 60 and 20 frames a second`);
} finally {
  await vite.close();
}
