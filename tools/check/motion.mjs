import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { testAssets } from './lib/assets.mjs';

const range = (n) => Array.from({ length: n }, (_, i) => i);

const vite = await createServer({ logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
  const THREE = await vite.ssrLoadModule('three/webgpu');
  const { Seated, Spring, Upright, CUB_SEAT, PILLION_SEAT } = await vite.ssrLoadModule('/src/motion.ts');
  const { Traffic } = await vite.ssrLoadModule('/src/traffic.ts');
  const { Crowd } = await vite.ssrLoadModule('/src/crowd.ts');
  const { Sight } = await vite.ssrLoadModule('/src/scenery.ts');
  const { Bike } = await vite.ssrLoadModule('/src/bike.ts');
  const { Fares } = await vite.ssrLoadModule('/src/fares.ts');
  const { HALF_BLOCK, LOT, blockCenter, makeRng } = await vite.ssrLoadModule('/src/city.ts');
  Math.random = makeRng(3);
  const assets = await testAssets(vite);
  const copies = [];
  const scene = { add: (...things) => copies.push(...things.filter((o) => o.isInstancedMesh)) };
  const dt = 1 / 60;
  const bone = (rig, name) => rig.skin.getObjectByName(name).getWorldPosition(new THREE.Vector3());
  const fist = (who, rig, k) => rig.skin.getObjectByName(['HandL', 'HandR'][k]).localToWorld(who.grips[k].at.clone());
  const finite = (rig, what) => rig.skin.traverse((o) => assert.ok(o.matrixWorld.elements.every(Number.isFinite), `${what} stays finite`));

  for (const [hz, damp] of [[5, 0.17], [0.75, 0.75], [2.3, 0.34]]) {
    const s = new Spring(hz, damp);
    let top = 0;
    for (let i = 0; i < 400; i++) top = Math.max(top, Math.abs(s.to(1, 0.05)));
    assert.ok(top < 2 && Math.abs(s.x - 1) < 0.01, `a ${hz} Hz spring settles even at 20 frames a second`);
  }

  const driver = assets.rig(assets.driver);
  const seated = new Seated(driver, CUB_SEAT);
  seated.settle();
  const drive = { speed: 0, pace: 0, steer: 0, bank: 0, surge: 0, planted: 0 };
  let slip = 0;
  let thrown = 0;
  for (let i = 0; i < 60 * 40; i++) {
    const t = i * dt;
    Object.assign(drive, { pace: 0.5 + 0.5 * Math.sin(t * 0.4), steer: Math.sin(t * 1.3), bank: 0.5 * Math.sin(t * 1.3), surge: 18 * Math.sin(t * 2.1) - 6 });
    if (i % 400 === 399) seated.hit(1, i % 800 === 399 ? 1 : -1);
    seated.update(dt, drive);
    driver.group.updateMatrixWorld(true);
    CUB_SEAT.grips.forEach((grip, k) => (slip = Math.max(slip, fist(assets.driver, driver, k).distanceTo(grip))));
    thrown = Math.max(thrown, seated.pose.turn.hips.x + seated.pose.turn.spine.x + seated.pose.turn.chest.x);
    finite(driver, 'driver');
  }
  assert.ok(slip < 0.03, `hands stay on the bars through turns, braking and crashes (${slip.toFixed(3)} m)`);
  assert.ok(thrown > 0.7, `a crash throws the driver forward (${thrown.toFixed(2)} rad)`);

  let slide = 0;
  let stride = 0;
  for (const who of [assets.driver, ...assets.pedestrians, ...Object.values(assets.personas)]) {
    const rig = assets.rig(who);
    const body = new Upright(rig);
    body.settle();
    for (let i = 0; i < 120; i++) body.update(dt);
    rig.group.updateMatrixWorld(true);
    const [hip, knee, ankle] = ['ThighL', 'ShinL', 'FootL'].map((b) => bone(rig, b));
    const bend = Math.PI - hip.sub(knee).angleTo(ankle.sub(knee));
    assert.ok(bend < 0.75, `people stand up straight, not in a squat (knee bent ${bend.toFixed(2)} rad)`);
    for (const speed of [1.3, 3.2, 6.4, 12]) {
      body.settle(speed);
      let last = null;
      for (let i = 0; i < 240; i++) {
        body.update(dt);
        rig.group.position.z += speed * dt;
        rig.group.updateMatrixWorld(true);
        finite(rig, 'walker');
        const [low, high] = ['FootL', 'FootR'].map((b) => bone(rig, b)).sort((a, b) => a.y - b.y);
        stride = Math.max(stride, Math.abs(low.z - high.z) / rig.legLength);
        if (speed > 7) continue;
        const flat = low.y < rig.ankle + 0.003;
        if (flat && last && low.distanceTo(last) < 0.2 && i > 60) slide = Math.max(slide, low.distanceTo(last) / dt / speed);
        last = flat ? low : null;
      }
    }
  }
  assert.ok(slide < 0.2, `a planted foot stays where it lands (moves at ${(slide * 100).toFixed(0)}% of walking speed)`);
  assert.ok(stride < 1.6, `even the fastest runner never does the splits (feet ${stride.toFixed(2)} leg lengths apart)`);

  const bike = new Bike(scene, assets);
  const spawn = new THREE.Vector3(-3, 0, 10);
  bike.reset(spawn, 0);
  copies.length = 0;
  const traffic = new Traffic(scene, 60, 8, assets);
  const herds = copies.slice();
  traffic.setDensity(60, 8, bike);
  const camera = new THREE.PerspectiveCamera(62, 1.6, 0.1, 460);
  const sight = new Sight();
  const m = new THREE.Matrix4();
  /** Every copy that is drawn now: its mesh, its number and where it stands. */
  const onStreet = () => herds.flatMap((mesh) => range(mesh.count).flatMap((n) => {
    mesh.getMatrixAt(n, m);
    return m.elements[5] === 0 ? [] : [{ mesh, n, at: new THREE.Vector3().setFromMatrixPosition(m) }];
  }));
  const isRider = ({ mesh }) => mesh.material !== assets.fleet;
  let before = [];
  let most = 0;
  let drawn = 0;
  for (let i = 0; i < 60 * 20; i++) {
    bike.pos.z = 10 + Math.sin(i * 0.01) * 60;
    traffic.update(dt, bike);
    if (i % 240 === 0) traffic.setDensity(i % 480 ? 24 : 60, i % 480 ? 3 : 8, bike, true);
    camera.position.set(bike.pos.x, 2.6, bike.pos.z - 5);
    camera.rotation.set(0, Math.PI + Math.sin(i * 0.02), 0);
    camera.updateMatrixWorld();
    traffic.look(camera, 45);
    sight.aim(camera);
    const crews = traffic.list.filter((v) => v.crew);
    most = Math.max(most, crews.length);
    assert.equal(new Set(crews.map((v) => v.crew)).size, crews.length, 'no crew rides two vehicles');
    const now = onStreet();
    assert.ok(now.every(({ at }) => traffic.list.some((v) => at.distanceTo(v.p) < 1.5)), 'nothing is left behind on the street');
    for (const v of traffic.list) {
      const seen = sight.to(v.p.x, v.p.z) < Infinity;
      if (v.crew) assert.ok(v.crew.on === v && v.crew.group.visible === seen && v.crew.group.position.distanceTo(v.p) < 1e-6, 'a crew sits on its own vehicle');
      const here = now.filter(({ at }) => at.distanceTo(v.p) < 1e-4);
      for (const copy of here) copy.of = v;
      assert.equal(here.filter((copy) => !isRider(copy)).length, seen ? 1 : 0, 'a vehicle in view is drawn exactly once, and one out of view not at all');
      assert.equal(here.filter(isRider).length, seen && !v.crew ? (v.cyclo ? 2 : 1) : 0, 'every vehicle in view shows its riders exactly once');
      drawn += seen;
    }
    for (const { mesh, n, of } of now) {
      const was = of && before.find((copy) => copy.mesh === mesh && copy.of === of);
      assert.ok(!was || was.n === n, 'a copy keeps its number while it is in view');
    }
    before = now;
  }
  assert.ok(drawn > 3000, `traffic comes into view (${drawn} times)`);
  assert.ok(most > 4, `traffic near the player is animated (${most} crews)`);

  const sides = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([nx, nz]) => ({ center: blockCenter(4, 4), nx, nz, things: [{ n: LOT + 1.3, t: 3, r: 1.05 }, { n: HALF_BLOCK - 0.7, t: -6, r: 0.3 }], next: [] }));
  for (const s of sides) s.next = [[-s.nz, s.nx], [s.nz, -s.nx]].map(([x, z]) => sides.find((o) => o.nx === x && o.nz === z));
  const passers = Array.from({ length: 24 }, (_, i) => ({ on: sides[i % 4], n: LOT + 0.6 + (i % 5) * 0.45, t: (i % 7) * 4 - 12, look: i, yaw: 0, walks: true }));
  const crowd = new Crowd(scene, assets, false);
  const { gather } = crowd;
  crowd.gather = () => {};
  const people = passers.map((p) => crowd.walker(p));
  crowd.looks.forEach((look, k) => (look.people = people.filter((p) => p.look % crowd.looks.length === k)));
  const starts = people.map((p) => p.pos.clone());
  bike.pos.copy(blockCenter(4, 4)).add(new THREE.Vector3(26, 0, 0));
  for (let i = 0; i < 60 * 60; i++) {
    crowd.update(dt, blockCenter(4, 4), bike);
    for (const p of people) {
      const out = Math.max(Math.abs(p.pos.x - p.on.center.x), Math.abs(p.pos.z - p.on.center.z));
      assert.ok(out > LOT + 0.3 && out < HALF_BLOCK, `walkers stay on the pavement (${out.toFixed(2)})`);
      for (const o of p.on.things) assert.ok(i < 240 || Math.hypot(o.n - p.n, o.t - p.t) > o.r - 0.12, 'walkers go round carts and trees');
    }
  }
  for (let i = 0; i < 60 * 12; i++) {
    const chased = people[Math.floor(i / 30) % people.length];
    bike.pos.copy(chased.pos).add(new THREE.Vector3(0.6 * Math.sin(i), 0, 0.6 * Math.cos(i)));
    bike.speed = 8;
    crowd.update(dt, blockCenter(4, 4), bike);
    const out = Math.max(Math.abs(chased.pos.x - chased.on.center.x), Math.abs(chased.pos.z - chased.on.center.z));
    assert.ok(out > LOT + 0.3 && out < HALF_BLOCK, `people dodge the bike without leaving the pavement (${out.toFixed(2)})`);
  }
  assert.ok(people.filter((p, i) => p.pos.distanceTo(starts[i]) > 1).length > 18, 'walkers get somewhere');

  for (const simple of [false, true]) {
    const town = new Crowd(scene, assets, simple);
    town.gather = gather;
    const eye = new THREE.Vector3(0, 2, 0);
    let [least, busiest] = [Infinity, 0];
    for (let i = 0; i < 400; i++) {
      eye.z += 5;
      bike.pos.copy(eye).setY(0);
      town.update(0.31, eye, bike);
      camera.position.copy(eye);
      camera.rotation.set(0, Math.PI, 0);
      camera.updateMatrixWorld();
      town.look(camera);
      const all = town.looks.flatMap((l) => l.people);
      least = Math.min(least, all.filter(({ pos }) => pos.distanceTo(eye) < 80).length);
      busiest = Math.max(busiest, ...town.looks.map(({ far }) => far.held.size));
      assert.ok(all.every(({ pos }) => pos.distanceTo(eye) < 330) && all.length < 700, 'nobody is remembered for ever');
      for (const { far, people: those } of town.looks) for (const p of far.held.keys()) assert.ok(those.includes(p), 'nobody is left behind on the street');
    }
    assert.ok(least > (simple ? 12 : 30), `people wherever one rides (${least})`);
    assert.ok(busiest < 60, `there is room for everybody in view (${busiest})`);
  }

  const fares = new Fares(scene, assets);
  bike.reset(spawn, 0);
  fares.reset(bike.pos, 1);
  bike.pos.copy(fares.pickup.curb);
  assert.equal(fares.update(dt, bike), 'pickup');
  let steps = 0;
  let jump = 0;
  const at = fares.customer.position.clone();
  while (fares.customer.visible && steps++ < 600) {
    bike.idle(dt, 'wait');
    fares.update(dt, bike);
    jump = Math.max(jump, fares.customer.position.distanceTo(at));
    at.copy(fares.customer.position);
  }
  assert.ok(steps * dt > 0.8 && steps * dt < 3.5, `boarding takes a natural moment (${(steps * dt).toFixed(2)} s)`);
  assert.ok(jump < 0.7, `the customer never teleports onto the bike (largest step ${jump.toFixed(2)} m)`);
  assert.ok(bike.rider, 'the customer ends up on the seat');
  const gas = { throttle: 1, steer: 0, brake: false };
  fares.reset(spawn, 1);
  bike.reset(fares.pickup.curb.clone(), fares.pickup.facing + Math.PI / 2);
  assert.equal(fares.update(dt, bike), 'pickup');
  let waited = 0;
  for (; fares.holding && waited < 400; waited++) {
    bike.update(dt, gas, 9);
    fares.update(dt, bike);
    assert.ok(bike.speed < 2.2, `the driver waits for a customer even with the gas held (${bike.speed.toFixed(1)} m/s)`);
  }
  assert.ok(waited * dt > 0.6 && waited * dt < 2.5, `the wait is short (${(waited * dt).toFixed(2)} s)`);
  for (let i = 0; i < 60; i++) {
    bike.update(dt, gas, 9);
    fares.update(dt, bike);
  }
  assert.ok(bike.rider && bike.speed > 8, 'then the bike pulls away with the customer on it');
  bike.reset(spawn, 0);
  bike.setPassenger(fares.persona.id);
  bike.pos.copy(fares.target().clone());
  let event = null;
  for (let i = 0; i < 600 && event !== 'drop'; i++) {
    event = fares.update(dt, bike);
    if (event === 'stop') bike.pos.copy(fares.target());
  }
  assert.equal(event, 'drop');
  assert.ok(fares.leaver.group.visible && !bike.rider, 'the customer climbs off');
  while (fares.holding) {
    bike.update(dt, gas, 9);
    fares.update(dt, bike);
    assert.ok(fares.leaver.group.position.distanceTo(bike.pos) < 1, 'nobody climbs off a bike that has already left');
  }
  for (steps = 0; fares.leaver.group.visible && steps < 900; steps++) fares.update(dt, bike);
  assert.ok(steps * dt > 3 && steps * dt < 9.1, `the customer walks off into a shop (${(steps * dt).toFixed(1)} s)`);

  const pillion = new Seated(assets.rig(assets.personas.grandma), PILLION_SEAT);
  pillion.settle();
  pillion.hold = 1;
  for (let i = 0; i < 120; i++) pillion.update(dt, drive, null, seated);
  const gap = Math.max(...pillion.pose.hands.map((h) => h.at.distanceTo(seated.pose.hips)));
  assert.ok(gap < 0.4, `a scared pillion holds the driver's waist (${gap.toFixed(2)} m away)`);

  console.log(`motion ok: grip slip ${(slip * 1000).toFixed(1)} mm, foot slide ${(slide * 100).toFixed(0)}%, ${most} animated crews, walk-off ${(steps * dt).toFixed(1)} s`);
} finally {
  await vite.close();
}
