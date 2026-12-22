import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { vertexMat } from './mesh';
import { PERSONAS, type PersonaId } from './personas';

export interface Assets {
  bike: THREE.Object3D;
  driver: THREE.Object3D;
  seated: Record<PersonaId, THREE.Object3D>;
  pillionClips: { cheer: THREE.AnimationClip; hug: THREE.AnimationClip };
  standing: Record<PersonaId, THREE.Object3D>;
  scooter: THREE.BufferGeometry;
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

function flatten(root: THREE.Object3D) {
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
    parts.push(g);
  });
  return mergeGeometries(parts);
}

function template(scene: THREE.Object3D) {
  const out = new THREE.Group();
  for (const node of scene.children) {
    const mesh = new THREE.Mesh(flatten(node), material);
    mesh.name = node.name;
    mesh.position.copy(node.position);
    mesh.quaternion.copy(node.quaternion);
    mesh.castShadow = true;
    out.add(mesh);
  }
  return out;
}

const byPersona = (list: THREE.Object3D[]) => Object.fromEntries(PERSONAS.map((p, i) => [p.id, list[i]])) as Record<PersonaId, THREE.Object3D>;

export async function loadAssets(): Promise<Assets> {
  const [bike, driver, scooter, cyclo, seated, standing, riders, pedestrians] = await Promise.all([
    load('cub').then(template),
    load('driver').then(template),
    load('scooter').then(flatten),
    load('cyclo').then(flatten),
    Promise.all(PERSONAS.map((p) => loadGltf(`seated_${p.id}`))),
    Promise.all(PERSONAS.map((p) => load(`person_${p.id}`).then(template))),
    Promise.all(range(RIDERS).map((i) => load(`rider_${i}`).then(flatten))),
    Promise.all(range(PEDESTRIANS).map((i) => load(`ped_${i}`).then(flatten))),
  ]);
  const keys = seated[0].animations[0];
  const pillionClips = { cheer: THREE.AnimationUtils.subclip(keys, 'Cheer', 0, 24, CLIP_FPS), hug: THREE.AnimationUtils.subclip(keys, 'Hug', 30, 54, CLIP_FPS) };
  return { bike, driver, scooter, cyclo, riders, pedestrians, pillionClips, seated: byPersona(seated.map((g) => template(g.scene))), standing: byPersona(standing) };
}
