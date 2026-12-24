import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bring, open } from './bring';
import { RANK, later } from './later';
import { clothMaterial, eventMaterial, machineMaterial, paint, relief } from './look';
import { PERSONAS, type PersonaId } from './personas';
import { quality } from './quality';
import { BONES, FACES, type Bone, type Person } from './rig';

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
const loader = new GLTFLoader();
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** Joins parts of a vehicle into one geometry, each where it belongs. */
export const joined = (pieces: Piece[]) => mergeGeometries(pieces.map(({ geometry, at }) => geometry.clone().translate(at.x, at.y, at.z)));

const model = async (name: string, waits = false) => loader.parseAsync(await open(await bring(`models/${name}.glb.gz`, waits)), '');

/** How the whole numbers of a model turn back into metres. */
interface Scale {
  low: number[];
  size: number[];
}

/** How many points and corners a shape has. */
type Room = [points: number, corners: number];

/** Every shape as it looks from afar, with the room that the fine ones need. */
interface First {
  street: Scale & { near: Record<string, Room> };
  bike: Record<string, Room>;
  people: Record<string, Scale & { grips: Record<'HandL' | 'HandR', number[][]>; joints: Record<Bone, number[]>; skin: Room }>;
}

let simple: ReturnType<typeof model> | undefined;
const first = () => (simple ??= model('first'));

/** Loads finer shapes once there is time, where the ladder asks for them. */
const refine = (rank: number, job: Parameters<typeof later>[1]) => later(rank, async () => (quality.detailed ? job() : []));

/** A simple shape with room for the fine one that takes its place later. Without a simple one there is nothing to see until then. */
function roomy(from: THREE.BufferGeometry, room: Room, empty = false) {
  const [points, corners] = quality.detailed ? room : [1, 3];
  const widen = ({ array, itemSize, normalized }: THREE.BufferAttribute, count: number) => {
    const wide = new (array.constructor as Uint8ArrayConstructor)(Math.max(count * itemSize, empty ? 0 : array.length));
    if (!empty) wide.set(array);
    return new THREE.BufferAttribute(wide, itemSize, normalized);
  };
  const out = new THREE.BufferGeometry();
  out.setIndex(widen(from.index!, corners));
  for (const [name, data] of Object.entries(from.attributes)) out.setAttribute(name, widen(data as THREE.BufferAttribute, points));
  return out;
}

/** Puts a fine shape into the room that was kept for it. */
function fill(to: THREE.BufferGeometry, from: THREE.BufferGeometry) {
  const pairs = [[to.index!, from.index!], ...Object.keys(from.attributes).map((name) => [to.attributes[name], from.attributes[name]])] as THREE.BufferAttribute[][];
  for (const [room, data] of pairs) {
    room.array.fill(0).set(data.array);
    room.needsUpdate = true;
  }
  to.userData = {};
}

export async function machine(name: string, waits = false): Promise<Machine> {
  const { scene } = await model(name, waits);
  const extras = scene.userData as Extras;
  return Object.fromEntries((scene.children as THREE.Mesh[]).map((node) => [node.name, { geometry: unpack(node.geometry, extras), at: node.position.clone() }]));
}

/** The bike one rides: the one from the traffic, until the detailed one takes its place. */
function ownBike(simple: Machine, rooms: First['bike']): Machine {
  const own = Object.fromEntries(Object.entries(simple).map(([part, { geometry, at }]) => [part, { geometry: roomy(geometry, rooms[part]), at }]));
  refine(RANK.driver, async () => {
    const fine = await machine('cub', true);
    return Object.keys(own).map((part) => () => fill(own[part].geometry, fine[part].geometry));
  });
  return own;
}

/** Turns a shape into another one, with the faces it can pull. */
function become(to: THREE.BufferGeometry, from: THREE.BufferGeometry) {
  to.setIndex(from.index);
  for (const [name, data] of Object.entries(from.attributes)) to.setAttribute(name, data);
  to.morphAttributes = from.morphAttributes;
  to.morphTargetsRelative = from.morphTargetsRelative;
  to.userData = {};
  return to;
}

/** Everything that stands along the street, by name and distance: `bakery_near`, `pots_near_leaf` and so on. */
export async function streetParts(): Promise<Record<string, THREE.BufferGeometry>> {
  const { scene } = await first();
  const { street } = scene.userData as First;
  const parts = Object.fromEntries((scene.children as THREE.Mesh[]).filter(({ name }) => name.includes('_far')).map((node) => [node.name, unpack(node.geometry, street, true)]));
  const any = Object.values(parts)[0];
  for (const [name, room] of Object.entries(street.near)) {
    const far = parts[name.replace('_near', '_far')];
    parts[name] = roomy(far ?? any, room, !far);
  }
  refine(RANK.street, async () => {
    const fine = (await model('street', true)).scene;
    return Object.keys(street.near).map((name) => () => fill(parts[name], unpack((fine.getObjectByName(name) as THREE.Mesh).geometry, fine.userData as Scale, true)));
  });
  return parts;
}

interface Extras extends Scale {
  reach?: number;
  moods?: Record<(typeof FACES)[number], [number, number]>;
}

/** Turns a model's whole-number vertices back into metres. */
function unpack(source: THREE.BufferGeometry, { low, size }: Scale, small = false) {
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

/** Reads the detailed skin of a character, with the faces it can pull. */
async function fineSkin(name: string, waits = false) {
  const { scene, parser } = await model(`people/${name}`, waits);
  const extras = scene.userData as Extras;
  const skin = unpack((scene.getObjectByName('Skin') as THREE.Mesh).geometry, extras);
  if (!extras.moods) return skin;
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
  return skin;
}

/** Reads a character and its photographs, with the simple shape as skin until the detailed one is there. */
export async function person(name: string): Promise<Person> {
  const lead = name === 'driver';
  const regular = PERSONAS.some((p) => p.id === name);
  const [{ scene }, map, bump, fine] = await Promise.all([first(), paint(`people/${name}.webp`), relief(`people/${name}_n.webp`), lead ? fineSkin(name) : null]);
  const extras = (scene.userData as First).people[name];
  const piece = (part: string) => {
    const found = scene.getObjectByName(`${name}_${part}`) as THREE.Mesh | undefined;
    return found ? unpack(found.geometry, extras) : null;
  };
  const joints = Object.fromEntries(BONES.map((b) => [b, new THREE.Vector3(...extras.joints[b])])) as Person['joints'];
  const grips = (['HandL', 'HandR'] as const).map((hand) => {
    const [at, across, along] = extras.grips[hand].map((v) => new THREE.Vector3(...v));
    return { at: at.sub(joints[hand]), across, along };
  }) as Person['grips'];
  const far = piece('Far')!;
  const skin = fine ?? (regular ? become(new THREE.BufferGeometry(), far) : roomy(far, extras.skin));
  if (!lead) refine(regular ? RANK.regulars : RANK.people, async () => {
    const ready = await fineSkin(name, true);
    return [Object.assign(() => void (regular ? become : fill)(skin, ready), { unseen: regular })];
  });
  return { skin, far, joints, grips, prop: piece('Prop'), cloth: clothMaterial(map, bump), crowd: clothMaterial(map, bump, true) };
}

export async function loadAssets(): Promise<Assets> {
  const people = (names: string[]) => Promise.all(names.map(person));
  const [{ scene }, cub, cubLow, scooter, scooterLow, cyclo, sheet, [driver, cyclist, fare], riders, pedestrians, regulars, kit, fair, fairBump, troupe, police] = await Promise.all([
    first(),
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
  const personas = Object.fromEntries(PERSONAS.map((p, i) => [p.id, regulars[i]])) as Assets['personas'];
  const parked = [[cub, cubLow], [scooter, scooterLow]].map(([near, far]) => ({ near: joined(Object.values(near)), far: joined(Object.values(far)) }));
  return { bike: ownBike(cub, (scene.userData as First).bike), scooters: [cub, scooter], parked, cyclo, metal: machineMaterial(sheet, 'one'), fleet: machineMaterial(sheet, 'many'), asleep: machineMaterial(sheet, 'parked'), driver, cyclist, fare, riders, pedestrians, personas, events: { kit, stuff: eventMaterial(fair, fairBump), troupe, police } };
}
