import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clothMaterial, eventMaterial, machineMaterial, paint, relief } from './look';
import { PERSONAS, type PersonaId } from './personas';
import { BONES, FACES, type Person } from './rig';

/** One part of a vehicle and the point it turns about. */
export interface Piece {
  geometry: THREE.BufferGeometry;
  at: THREE.Vector3;
}

/** A vehicle as separate parts: the body and whatever turns on it. */
export type Machine = Record<string, Piece>;

export interface Assets {
  bike: Machine;
  scooters: Machine[];
  cyclo: Machine;
  metal: THREE.Material;
  fleet: THREE.Material;
  /** Parked bikes, seen from close and from far away. */
  parked: { near: THREE.BufferGeometry; far: THREE.BufferGeometry }[];
  asleep: THREE.Material;
  driver: Person;
  personas: Record<PersonaId, Person>;
  riders: Person[];
  pedestrians: Person[];
  cyclist: Person;
  fare: Person;
  /** What only street events need: their models by name, and the people of the lion dance and the checkpoint. */
  events: { kit: Machine; stuff: THREE.Material; troupe: Person[]; police: Person[] };
}

/** Lacquer seen on motorbikes here. */
export const COATS = [0x17191d, 0xd8d5cc, 0x7d1518, 0x16284a, 0x4d5157, 0x8f959b, 0x1d3a31, 0x4a2019, 0x23262b, 0xb09a6c, 0x5f1f2c, 0x27465e].map((hex) => new THREE.Color(hex));

const RIDERS = 5;
const PEDESTRIANS = 6;
const files = new THREE.FileLoader().setResponseType('arraybuffer');
const loader = new GLTFLoader();
const GZIP = 0x1f;
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** Joins parts of a vehicle into one geometry, each where it belongs. */
export const joined = (pieces: Piece[]) => mergeGeometries(pieces.map(({ geometry, at }) => geometry.clone().translate(at.x, at.y, at.z)));

/** Reads a model, which is squeezed with gzip unless the server has already opened it. */
async function model(name: string) {
  const file = (await files.loadAsync(`${import.meta.env.BASE_URL}models/${name}.glb.gz`)) as ArrayBuffer;
  const squeezed = new Uint8Array(file, 0, 1)[0] === GZIP;
  return loader.parseAsync(squeezed ? await new Response(new Blob([file]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : file, '');
}

export async function machine(name: string): Promise<Machine> {
  const { scene } = await model(name);
  const extras = scene.userData as Extras;
  return Object.fromEntries((scene.children as THREE.Mesh[]).map((node) => [node.name, { geometry: unpack(node.geometry, extras), at: node.position.clone() }]));
}

/** Everything that stands along the street, by name and distance: `bakery_near`, `pots_near_leaf` and so on. */
export async function streetParts(): Promise<Record<string, THREE.BufferGeometry>> {
  const { scene } = await model('street');
  return Object.fromEntries((scene.children as THREE.Mesh[]).map((node) => [node.name, unpack(node.geometry, scene.userData as Extras, true)]));
}

interface Extras {
  low: number[];
  size: number[];
  grips: Record<'HandL' | 'HandR', number[][]>;
  reach?: number;
  moods?: Record<(typeof FACES)[number], [number, number]>;
}

/** Turns a model's whole-number vertices back into metres. */
function unpack(source: THREE.BufferGeometry, { low, size }: Extras, small = false) {
  const out = new THREE.BufferGeometry();
  out.setIndex(source.index);
  const { position, normal, uv, _look, color, skinIndex, skinWeight } = source.attributes;
  const read = (from: THREE.BufferAttribute, wide: number, change = (v: number, _axis: number) => v) => {
    const data = new Float32Array(from.count * wide);
    for (let i = 0; i < from.count; i++) for (let k = 0; k < wide; k++) data[i * wide + k] = change(from.getComponent(i, k), k);
    return new THREE.BufferAttribute(data, wide);
  };
  out.setAttribute('position', read(position as THREE.BufferAttribute, 3, (v, k) => ((v * 32767 + 32768) / 65535) * size[k] + low[k]));
  out.setAttribute('normal', read(normal as THREE.BufferAttribute, 3));
  if (small) {
    for (const [name, data] of Object.entries({ uv, look: _look, tone: color })) out.setAttribute(name, data);
    return out;
  }
  out.setAttribute('uv', read(uv as THREE.BufferAttribute, 2));
  out.setAttribute('look', read(_look as THREE.BufferAttribute, 4));
  if (color) out.setAttribute('tone', read(color as THREE.BufferAttribute, 4));
  if (skinIndex) {
    const ids = new Uint16Array(skinIndex.count * 4);
    for (let i = 0; i < ids.length; i++) ids[i] = skinIndex.getComponent(i >> 2, i & 3);
    out.setAttribute('skinIndex', new THREE.BufferAttribute(ids, 4));
    out.setAttribute('skinWeight', read(skinWeight as THREE.BufferAttribute, 4));
  }
  return out;
}

/** Reads a character and its photographs. */
export async function person(name: string): Promise<Person> {
  const [gltf, map, bump] = await Promise.all([model(`people/${name}`), paint(`people/${name}.webp`), relief(`people/${name}_n.webp`)]);
  const { scene, parser } = gltf;
  const extras = scene.userData as Extras;
  scene.updateWorldMatrix(true, true);
  const joints = Object.fromEntries(BONES.map((b) => [b, scene.getObjectByName(b)!.getWorldPosition(new THREE.Vector3())])) as Person['joints'];
  const piece = (part: string) => {
    const found = scene.getObjectByName(part) as THREE.Mesh | undefined;
    return found ? unpack(found.geometry, extras) : null;
  };
  const skin = piece('Skin')!;
  if (extras.moods) {
    const count = skin.attributes.position.count;
    const morphs = await Promise.all(FACES.map((face) => Promise.all(extras.moods![face].map((i) => parser.getDependency('accessor', i) as Promise<THREE.BufferAttribute>))));
    const spread = (from: THREE.BufferAttribute, scale: number) => {
      const data = new Float32Array(count * 3);
      for (let i = 0; i < from.count; i++) for (let k = 0; k < 3; k++) data[i * 3 + k] = from.getComponent(i, k) * scale;
      return new THREE.BufferAttribute(data, 3);
    };
    skin.morphTargetsRelative = true;
    skin.morphAttributes.position = morphs.map(([move]) => spread(move, extras.reach!));
    skin.morphAttributes.normal = morphs.map(([, turn]) => spread(turn, 2));
  }
  const grips = (['HandL', 'HandR'] as const).map((hand) => {
    const [at, across, along] = extras.grips[hand].map((v) => new THREE.Vector3(...v));
    return { at: at.sub(joints[hand]), across, along };
  }) as Person['grips'];
  const prop = piece('Prop');
  return { skin, far: piece('Far')!, joints, grips, prop, cloth: clothMaterial(map, bump), crowd: clothMaterial(map, bump, true) };
}

export async function loadAssets(): Promise<Assets> {
  const people = (names: string[]) => Promise.all(names.map(person));
  const [bike, cub, cubLow, scooter, scooterLow, cyclo, sheet, [driver, cyclist, fare], riders, pedestrians, regulars, kit, fair, fairBump, troupe, police] = await Promise.all([
    machine('cub'),
    machine('cub_far'),
    machine('cub_low'),
    machine('scooter'),
    machine('scooter_low'),
    machine('cyclo'),
    paint('machines.webp'),
    people(['driver', 'cyclist', 'fare']),
    people(range(RIDERS).map((i) => `rider_${i}`)),
    people(range(PEDESTRIANS).map((i) => `ped_${i}`)),
    people(PERSONAS.map((p) => p.id)),
    machine('events'),
    paint('events.webp'),
    relief('events_n.webp'),
    people(['troupe_0', 'troupe_1']),
    people(['police_0', 'police_1']),
  ]);
  sheet.flipY = fair.flipY = false;
  const personas = Object.fromEntries(PERSONAS.map((p, i) => [p.id, regulars[i]])) as Assets['personas'];
  const parked = [[cub, cubLow], [scooter, scooterLow]].map(([near, far]) => ({ near: joined(Object.values(near)), far: joined(Object.values(far)) }));
  return { bike, scooters: [cub, scooter], parked, cyclo, metal: machineMaterial(sheet, 'one'), fleet: machineMaterial(sheet, 'many'), asleep: machineMaterial(sheet, 'parked'), driver, cyclist, fare, riders, pedestrians, personas, events: { kit, stuff: eventMaterial(fair, fairBump), troupe, police } };
}
