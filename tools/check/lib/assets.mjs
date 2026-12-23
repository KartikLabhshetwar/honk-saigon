import { readFileSync } from 'node:fs';

const range = (n) => Array.from({ length: n }, (_, i) => i);

/** Reads every joint position out of a character's GLB. */
function joints(THREE, name) {
  const file = readFileSync(new URL(`../../../public/models/${name}.glb`, import.meta.url));
  const { nodes, scenes } = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString());
  const out = {};
  const walk = (i, from) => {
    const at = new THREE.Vector3(...(nodes[i].translation ?? [0, 0, 0])).add(from);
    out[nodes[i].name] = at;
    for (const c of nodes[i].children ?? []) walk(c, at);
  };
  for (const i of scenes[0].nodes) walk(i, new THREE.Vector3());
  return out;
}

/** Game assets with the real skeletons and one-triangle meshes, for checks that run without a browser. */
export async function testAssets(vite) {
  const THREE = await vite.ssrLoadModule('three/webgpu');
  const { Rig } = await vite.ssrLoadModule('/src/rig.ts');
  const { PERSONAS } = await vite.ssrLoadModule('/src/personas.ts');
  const shape = () => {
    const g = new THREE.BufferGeometry();
    for (const [key, size, value] of [['position', 3, 0], ['normal', 3, 1], ['color', 3, 1], ['skinIndex', 4, 0], ['skinWeight', 4, 0.25]]) {
      g.setAttribute(key, new THREE.BufferAttribute(new Float32Array(3 * size).fill(value), size));
    }
    return g;
  };
  const spinner = () => ({ geometry: shape(), at: new THREE.Vector3(0, 0.3, 0) });
  const person = (name) => ({ skin: shape(), joints: joints(THREE, name), faces: [], prop: null });
  const plain = new THREE.Material();
  const bike = new THREE.Group();
  const part = (name) => Object.assign(new THREE.Mesh(shape(), plain), { name });
  const fork = part('Fork');
  fork.position.set(0, 0.98, 0.48);
  bike.add(part('Body'), fork, part('WheelR'));
  fork.add(part('WheelF'));
  return {
    bike,
    scooter: shape(),
    parked: shape(),
    cyclo: { body: shape(), pedals: spinner(), wheels: range(3).map(spinner) },
    driver: person('driver'),
    cyclist: person('cyclist'),
    fare: person('fare'),
    riders: range(3).map((i) => person(`rider_${i}`)),
    pedestrians: range(4).map((i) => person(`ped_${i}`)),
    personas: Object.fromEntries(PERSONAS.map((p) => [p.id, person(`person_${p.id}`)])),
    rig: (who) => new Rig(who, { cloth: plain, face: plain, plain }),
  };
}
