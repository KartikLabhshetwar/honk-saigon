import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const range = (n) => Array.from({ length: n }, (_, i) => i);

/** Reads the description at the front of a model file. */
export function model(name) {
  const file = gunzipSync(readFileSync(new URL(`../../../public/models/${name}.glb.gz`, import.meta.url)));
  return JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString());
}

/** Where every node of a model stands. */
function places(THREE, { nodes, scenes }) {
  const out = {};
  const walk = (i, from) => {
    const at = new THREE.Vector3(...(nodes[i].translation ?? [0, 0, 0])).add(from);
    out[nodes[i].name] = at;
    for (const c of nodes[i].children ?? []) walk(c, at);
  };
  for (const i of scenes[0].nodes) walk(i, new THREE.Vector3());
  return out;
}

/** Game assets with the real skeletons, grips and wheel places but one-triangle meshes, for checks that run without a browser. */
export async function testAssets(vite) {
  const THREE = await vite.ssrLoadModule('three/webgpu');
  const { PERSONAS } = await vite.ssrLoadModule('/src/personas.ts');
  const { Rig } = await vite.ssrLoadModule('/src/rig.ts');
  const shape = (extra = []) => {
    const g = new THREE.BufferGeometry();
    for (const [key, size, value] of [['position', 3, 0], ['normal', 3, 1], ['uv', 2, 0], ['look', 4, 0], ['tone', 4, 1], ...extra]) {
      g.setAttribute(key, new THREE.BufferAttribute(new Float32Array(3 * size).fill(value), size));
    }
    return g;
  };
  const skin = () => shape([['skinIndex', 4, 0], ['skinWeight', 4, 0.25]]);
  const plain = new THREE.Material();
  const machine = (name) => Object.fromEntries(Object.entries(places(THREE, model(name))).map(([part, at]) => [part, { geometry: shape(), at }]));
  const person = (name) => {
    const file = model(`people/${name}`);
    const joints = places(THREE, file);
    const grips = ['HandL', 'HandR'].map((hand) => {
      const [at, across, along] = file.scenes[0].extras.grips[hand].map((v) => new THREE.Vector3(...v));
      return { at: at.sub(joints[hand]), across, along };
    });
    return { skin: skin(), far: skin(), joints, grips, prop: joints.Prop ? shape() : null, cloth: plain, crowd: plain };
  };
  return {
    bike: machine('cub'),
    scooters: ['cub_far', 'scooter'].map(machine),
    cyclo: machine('cyclo'),
    metal: plain,
    fleet: new THREE.Material(),
    asleep: plain,
    parked: range(2).map(() => ({ near: shape(), far: shape() })),
    driver: person('driver'),
    cyclist: person('cyclist'),
    fare: person('fare'),
    riders: range(5).map((i) => person(`rider_${i}`)),
    pedestrians: range(6).map((i) => person(`ped_${i}`)),
    personas: Object.fromEntries(PERSONAS.map((p) => [p.id, person(p.id)])),
    events: { kit: machine('events'), stuff: plain, troupe: range(2).map((i) => person(`troupe_${i}`)), police: range(2).map((i) => person(`police_${i}`)) },
    rig: (who) => new Rig(who),
  };
}
