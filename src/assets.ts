import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { faceMaterial, paint } from './look';
import { vertexMat } from './mesh';
import { PERSONAS, type PersonaId } from './personas';

export interface Assets {
  bike: THREE.Object3D;
  driver: THREE.Object3D;
  seated: Record<PersonaId, THREE.Object3D>;
  pillionClips: { cheer: THREE.AnimationClip; hug: THREE.AnimationClip };
  standing: Record<PersonaId, THREE.Object3D>;
  scooter: THREE.BufferGeometry;
  parked: THREE.BufferGeometry;
  riders: THREE.BufferGeometry[];
  cyclo: THREE.BufferGeometry;
  pedestrians: THREE.BufferGeometry[];
}

const RIDERS = 3;
const PEDESTRIANS = 4;
const loader = new GLTFLoader();
const material = vertexMat();
const loadGltf = (name: string) => loader.loadAsync(`${import.meta.env.BASE_URL}models/${name}.glb`);
const load = (name: string) => loadGltf(name).then((gltf) => gltf.scene);
const CLIP_FPS = 24;
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

function flatten(root: THREE.Object3D, painted = false) {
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
    if (painted) g.setAttribute('uv', mesh.geometry.attributes.uv.clone());
    parts.push(g);
  });
  return mergeGeometries(parts);
}

function template(scene: THREE.Object3D, face: THREE.Material) {
  const out = new THREE.Group();
  for (const node of scene.children) {
    const painted = node.name.startsWith('Face_');
    const mesh = new THREE.Mesh(flatten(node, painted), painted ? face : material);
    mesh.name = node.name;
    mesh.position.copy(node.position);
    mesh.quaternion.copy(node.quaternion);
    mesh.castShadow = !painted;
    mesh.receiveShadow = true;
    out.add(mesh);
  }
  const head = out.getObjectByName('Head');
  if (head) for (const f of out.children.filter((o) => o.name.startsWith('Face_'))) head.attach(f);
  return out;
}

const byPersona = (list: THREE.Object3D[]) => Object.fromEntries(PERSONAS.map((p, i) => [p.id, list[i]])) as Record<PersonaId, THREE.Object3D>;

export async function loadAssets(): Promise<Assets> {
  const faces = await paint('faces.webp');
  faces.flipY = false;
  const face = faceMaterial(faces);
  const rig = (scene: THREE.Object3D) => template(scene, face);
  const [bike, driver, scooter, parked, cyclo, seated, standing, riders, pedestrians] = await Promise.all([
    load('cub').then(rig),
    load('driver').then(rig),
    load('scooter').then((s) => flatten(s)),
    load('parked').then((s) => flatten(s)),
    load('cyclo').then((s) => flatten(s)),
    Promise.all(PERSONAS.map((p) => loadGltf(`seated_${p.id}`))),
    Promise.all(PERSONAS.map((p) => load(`person_${p.id}`).then(rig))),
    Promise.all(range(RIDERS).map((i) => load(`rider_${i}`).then((s) => flatten(s)))),
    Promise.all(range(PEDESTRIANS).map((i) => load(`ped_${i}`).then((s) => flatten(s)))),
  ]);
  const keys = seated[0].animations[0];
  const pillionClips = { cheer: THREE.AnimationUtils.subclip(keys, 'Cheer', 0, 24, CLIP_FPS), hug: THREE.AnimationUtils.subclip(keys, 'Hug', 30, 54, CLIP_FPS) };
  return { bike, driver, scooter, parked, cyclo, riders, pedestrians, pillionClips, seated: byPersona(seated.map((g) => rig(g.scene))), standing: byPersona(standing) };
}
