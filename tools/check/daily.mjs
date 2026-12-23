import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
  const THREE = await vite.ssrLoadModule('three/webgpu');
  const { Fares } = await vite.ssrLoadModule('/src/fares.ts');
  const { PERSONAS, MOODS } = await vite.ssrLoadModule('/src/personas.ts');
  const { dailyRng, dailyLevel, dayNumber } = await vite.ssrLoadModule('/src/daily.ts');

  const figure = () => {
    const root = new THREE.Group();
    const arm = new THREE.Group();
    arm.name = 'ArmR';
    const head = new THREE.Group();
    head.name = 'Head';
    root.add(arm, head, ...MOODS.map((m) => Object.assign(new THREE.Group(), { name: `Face_${m}` })));
    return root;
  };
  const assets = { standing: Object.fromEntries(PERSONAS.map((p) => [p.id, figure()])) };
  const bike = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), speed: 0, yaw: 0, seatPos: (o) => o.copy(bike.pos), setPassenger() {}, setMood() {}, react() {} };
  const jitter = (v, amount) => bike.pos.copy(v).add(new THREE.Vector3((Math.random() - 0.5) * amount, 0, (Math.random() - 0.5) * amount));
  const key = (v) => `${v.x.toFixed(3)},${v.z.toFixed(3)}`;

  function shift(rand, rides) {
    const fares = new Fares({ add() {} }, assets);
    fares.persona = PERSONAS[Math.floor(Math.random() * PERSONAS.length)];
    fares.reset(new THREE.Vector3(-3, 0, 10), 1, rand);
    const log = [];
    for (let k = 0; k < rides; k++) {
      log.push(`${fares.persona.id}@${key(fares.pickup.curb)}`);
      jitter(fares.pickup.curb, 4);
      assert.equal(fares.update(0.016, bike), 'pickup');
      log.push(`${fares.place}@${key(fares.dest.curb)}${fares.modifier ? ` ${fares.modifier}` : ''}`);
      jitter(fares.target(), 4);
      let ev = null;
      for (let t = 0; t < 40 && ev !== 'drop'; t++) {
        ev = fares.update(0.2, bike);
        if (ev === 'stop') jitter(fares.target(), 4);
      }
      assert.equal(ev, 'drop');
    }
    return log;
  }

  const day = dayNumber(Date.UTC(2027, 4, 1, 13));
  const a = shift(dailyRng(day), 6);
  const b = shift(dailyRng(day), 6);
  assert.deepEqual(a, b, 'same daily seed gives the same customers, pickups and drop-offs');
  assert.notDeepEqual(shift(dailyRng(day + 1), 6), a, 'the next day gives a different shift');
  assert.notDeepEqual(shift(undefined, 6), shift(undefined, 6), 'normal levels stay random');
  assert.deepEqual(dailyLevel(day), dailyLevel(day), 'daily level settings are fixed for the day');
  assert.equal(dayNumber(Date.UTC(2026, 11, 22, 23, 59)), 1);
  assert.equal(dayNumber(Date.UTC(2026, 11, 23, 0, 1)), 2);
  console.log(`daily ok: day ${day}, ${dailyLevel(day).name}, first ${a[0]}`);
} finally {
  await vite.close();
}
