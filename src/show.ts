import * as THREE from 'three/webgpu';
import type { Machine } from './assets';
import type { Bike } from './bike';
import { Rig, SIDE, type Person } from './rig';
import type { Traffic } from './traffic';

/** What a street event looks like. Its group stands where the event is, with +z along the street. */
export interface Show {
  readonly group: THREE.Group;
  /** Sets the scene before anyone sees it. */
  begin(): void;
  /** `here` goes from 0 to 1 while it comes and back to 0 while it goes. */
  update(dt: number, here: number, bike: Bike, traffic: Traffic): void;
}

export type Dyes = Partial<Record<'main' | 'trim' | 'pale', THREE.Color>>;

/** Lets everything in a group appear or dissolve. */
export function fade(group: THREE.Object3D, here: number) {
  if (group.userData.here === here) return;
  group.traverse((o) => (o.userData.here = here));
}

/** One part of the events' models in its own colours, ready to be placed. */
export function prop(kit: Machine, name: string, stuff: THREE.Material, dyes: Dyes = {}) {
  const mesh = new THREE.Mesh(kit[name].geometry, stuff);
  mesh.position.copy(kit[name].at);
  mesh.castShadow = mesh.receiveShadow = true;
  Object.assign(mesh.userData, dyes);
  return mesh;
}

/** Someone who takes part, with a simple skin where drawing is dear. */
export const cast = (who: Person, coarse: boolean) => new Rig(coarse ? { ...who, skin: who.far } : who);

const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

/** Puts a thing into a fist: what points up in the model sticks out on the thumb's side, what faces +z looks where the palm looks. */
export function grasp(rig: Rig, who: Person, i: number, thing: THREE.Mesh, faces = false) {
  const { at, across, along } = who.grips[i];
  const palm = new THREE.Vector3().crossVectors(across, along).multiplyScalar(SIDE[i]);
  thing.position.copy(at);
  if (faces) thing.position.addScaledVector(palm, 0.07);
  thing.quaternion.setFromUnitVectors(faces ? Z : Y, faces ? palm.normalize() : across.clone().negate().normalize());
  rig.bones[i ? 'HandR' : 'HandL'].add(thing);
}

const ON_TIME = 45;

/** Resolves once six frames in a row come on time, or after a second or two on a slow machine. */
export const steady = () =>
  new Promise<void>((done) => {
    let last = performance.now();
    let row = 0;
    let left = 60;
    const tick = () => {
      const now = performance.now();
      row = now - last < ON_TIME ? row + 1 : 0;
      last = now;
      if (row > 5 || --left < 0) done();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
