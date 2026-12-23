import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clothMaterial, faceMaterial, paint } from './look';
import { vertexMat } from './mesh';
import { MOODS, PERSONAS, type PersonaId } from './personas';
import { BONES, Rig, type Bone, type Person } from './rig';

/** A vehicle piece that turns about its own axle. */
export interface Spinner {
  geometry: THREE.BufferGeometry;
  at: THREE.Vector3;
}

export interface Assets {
  bike: THREE.Object3D;
  scooter: THREE.BufferGeometry;
  parked: THREE.BufferGeometry;
  cyclo: { body: THREE.BufferGeometry; pedals: Spinner; wheels: Spinner[] };
  driver: Person;
  personas: Record<PersonaId, Person>;
  riders: Person[];
  pedestrians: Person[];
  cyclist: Person;
  fare: Person;
  rig: (person: Person) => Rig;
}

const RIDERS = 3;
const PEDESTRIANS = 4;
const TRUNK: Bone[] = ['Hips', 'Spine', 'Chest'];
const loader = new GLTFLoader();
const material = vertexMat();
const load = (name: string) => loader.loadAsync(`${import.meta.env.BASE_URL}models/${name}.glb`).then((gltf) => gltf.scene);
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** Merges everything under root into one vertex-coloured geometry, keeping the named attributes. */
function flatten(root: THREE.Object3D, keep: string[] = []) {
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert();
  const parts: THREE.BufferGeometry[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const g = new THREE.BufferGeometry();
    g.setIndex(mesh.geometry.index);
    g.setAttribute('position', mesh.geometry.attributes.position.clone());
    g.setAttribute('normal', mesh.geometry.attributes.normal.clone());
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld));
    const c = (mesh.material as THREE.MeshStandardMaterial).color;
    const colors = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) colors.set([c.r, c.g, c.b], i);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    for (const name of keep) g.setAttribute(name, mesh.geometry.attributes[name].clone());
    parts.push(g);
  });
  return mergeGeometries(parts);
}

function vehicle(scene: THREE.Object3D) {
  const out = new THREE.Group();
  for (const node of scene.children) {
    const mesh = new THREE.Mesh(flatten(node), material);
    mesh.name = node.name;
    mesh.position.copy(node.position);
    mesh.castShadow = mesh.receiveShadow = true;
    out.add(mesh);
  }
  out.getObjectByName('Fork')!.attach(out.getObjectByName('WheelF')!);
  return out;
}

/** Marks how freely each vertex flaps in the wind: the back and hem of the shirt, not the limbs. */
function loosen(skin: THREE.BufferGeometry, joints: Person['joints']) {
  const { position, normal, skinIndex, skinWeight } = skin.attributes;
  const trunk = new Set(TRUNK.map((b) => BONES.indexOf(b)));
  const loose = new Float32Array(position.count);
  const hem = joints.Hips.y - 0.1;
  const collar = joints.UpperArmL.y;
  for (let i = 0; i < loose.length; i++) {
    let held = 0;
    for (let k = 0; k < 4; k++) if (trunk.has(skinIndex.getComponent(i, k))) held += skinWeight.getComponent(i, k);
    const y = position.getY(i);
    if (held < 0.99 || y < hem || y > collar) continue;
    const back = THREE.MathUtils.smoothstep(0.55 - normal.getZ(i), 0, 1);
    loose[i] = back * Math.sin(Math.PI * Math.min(1, ((collar - y) / (collar - hem)) * 0.72));
  }
  skin.setAttribute('loose', new THREE.BufferAttribute(loose, 1));
  return skin;
}

function person(scene: THREE.Object3D): Person {
  scene.updateWorldMatrix(true, true);
  const joints = Object.fromEntries(BONES.map((b) => [b, scene.getObjectByName(b)!.getWorldPosition(new THREE.Vector3())])) as Person['joints'];
  const node = scene.getObjectByName('Skin')!;
  const skinned: THREE.SkinnedMesh[] = [];
  node.traverse((o) => (o as THREE.SkinnedMesh).isSkinnedMesh && skinned.push(o as THREE.SkinnedMesh));
  const order = skinned[0].skeleton.bones.map((b) => BONES.indexOf(b.name as Bone));
  const skin = flatten(node, ['skinIndex', 'skinWeight']);
  const index = skin.attributes.skinIndex;
  for (let i = 0; i < index.array.length; i++) index.array[i] = order[index.array[i]];
  const piece = (name: string, keep?: string[]) => {
    const found = scene.getObjectByName(name);
    return found ? flatten(found, keep) : null;
  };
  return { skin: loosen(skin, joints), joints, faces: MOODS.map((m) => piece(`Face_${m}`, ['uv'])).filter((g) => g !== null), prop: piece('Prop') };
}

function cyclo(scene: THREE.Object3D): Assets['cyclo'] {
  const spinner = (name: string) => {
    const node = scene.getObjectByName(name)!;
    return { geometry: flatten(node), at: node.position.clone() };
  };
  return { body: flatten(scene.getObjectByName('Cyclo')!), pedals: spinner('Pedals'), wheels: ['WheelL', 'WheelR', 'WheelB'].map(spinner) };
}

export async function loadAssets(): Promise<Assets> {
  const faces = await paint('faces.webp');
  faces.flipY = false;
  const paints = { cloth: clothMaterial(), face: faceMaterial(faces), plain: material };
  const people = (names: string[]) => Promise.all(names.map((n) => load(n).then(person)));
  const [bike, scooter, parked, trike, [driver, cyclist, fare], riders, pedestrians, regulars] = await Promise.all([
    load('cub').then(vehicle),
    load('scooter').then((s) => flatten(s)),
    load('parked').then((s) => flatten(s)),
    load('cyclo').then(cyclo),
    people(['driver', 'cyclist', 'fare']),
    people(range(RIDERS).map((i) => `rider_${i}`)),
    people(range(PEDESTRIANS).map((i) => `ped_${i}`)),
    people(PERSONAS.map((p) => `person_${p.id}`)),
  ]);
  const personas = Object.fromEntries(PERSONAS.map((p, i) => [p.id, regulars[i]])) as Assets['personas'];
  return { bike, scooter, parked, cyclo: trike, driver, cyclist, fare, riders, pedestrians, personas, rig: (who) => new Rig(who, paints) };
}
