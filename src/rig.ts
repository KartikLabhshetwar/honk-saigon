import * as THREE from 'three/webgpu';
import { MOODS, type Mood } from './personas';

export const BONES = [
  'Hips', 'Spine', 'Chest', 'Head', 'Tail',
  'UpperArmL', 'ForearmL', 'HandL', 'UpperArmR', 'ForearmR', 'HandR',
  'ThighL', 'ShinL', 'FootL', 'ThighR', 'ShinR', 'FootR',
] as const;
export type Bone = (typeof BONES)[number];

const PARENT: Record<Bone, Bone | null> = {
  Hips: null, Spine: 'Hips', Chest: 'Spine', Head: 'Chest', Tail: 'Head',
  UpperArmL: 'Chest', ForearmL: 'UpperArmL', HandL: 'ForearmL', UpperArmR: 'Chest', ForearmR: 'UpperArmR', HandR: 'ForearmR',
  ThighL: 'Hips', ShinL: 'ThighL', FootL: 'ShinL', ThighR: 'Hips', ShinR: 'ThighR', FootR: 'ShinR',
};
const ARMS: [Bone, Bone, Bone][] = [['UpperArmL', 'ForearmL', 'HandL'], ['UpperArmR', 'ForearmR', 'HandR']];
const LEGS: [Bone, Bone, Bone][] = [['ThighL', 'ShinL', 'FootL'], ['ThighR', 'ShinR', 'FootR']];

/** Left is index 0 and +x, right is index 1 and -x. */
export const SIDE = [1, -1] as const;

/** A character's skin in its standing rest pose, with every joint position. */
export interface Person {
  skin: THREE.BufferGeometry;
  joints: Record<Bone, THREE.Vector3>;
  faces: THREE.BufferGeometry[];
  prop: THREE.BufferGeometry | null;
}

export interface Paints {
  cloth: THREE.Material;
  face: THREE.Material;
  plain: THREE.Material;
}

/** Where the end of a limb goes and which way its middle joint points. */
export class Reach {
  at = new THREE.Vector3();
  bend = new THREE.Vector3();
  pitch = 0;
  yaw = 0;

  set(x: number, y: number, z: number, bx: number, by: number, bz: number, pitch = 0, yaw = 0) {
    this.at.set(x, y, z);
    this.bend.set(bx, by, bz);
    this.pitch = pitch;
    this.yaw = yaw;
    return this;
  }

  lerp(to: Reach, k: number) {
    this.at.lerp(to.at, k);
    this.bend.lerp(to.bend, k);
    this.pitch += (to.pitch - this.pitch) * k;
    this.yaw += (to.yaw - this.yaw) * k;
    return this;
  }
}

/** One whole-body pose in the figure's own space; turns are pitch, yaw and roll relative to the parent bone. */
export class Pose {
  hips = new THREE.Vector3();
  turn = { hips: new THREE.Vector3(), spine: new THREE.Vector3(), chest: new THREE.Vector3(), head: new THREE.Vector3(), tail: new THREE.Vector3() };
  hands = [new Reach(), new Reach()];
  feet = [new Reach(), new Reach()];

  lerp(to: Pose, k: number) {
    this.hips.lerp(to.hips, k);
    for (const key of Object.keys(this.turn) as (keyof Pose['turn'])[]) this.turn[key].lerp(to.turn[key], k);
    this.hands.forEach((h, i) => h.lerp(to.hands[i], k));
    this.feet.forEach((f, i) => f.lerp(to.feet[i], k));
    return this;
  }
}

interface Limb {
  bones: [THREE.Bone, THREE.Bone, THREE.Bone];
  root: THREE.Vector3;
  upper: number;
  lower: number;
  upperRest: THREE.Quaternion;
  lowerRest: THREE.Quaternion;
}

const X = new THREE.Vector3();
const Y = new THREE.Vector3();
const Z = new THREE.Vector3();
const basis = new THREE.Matrix4();

function frame(along: THREE.Vector3, hinge: THREE.Vector3, out: THREE.Quaternion) {
  X.copy(along).normalize();
  Y.copy(hinge);
  Z.crossVectors(X, Y).normalize();
  Y.crossVectors(Z, X);
  return out.setFromRotationMatrix(basis.makeBasis(X, Y, Z));
}

/** A posable skeleton wearing a person's skin, with hands and feet placed by two-bone IK. */
export class Rig {
  group = new THREE.Group();
  readonly joints: Record<Bone, THREE.Vector3>;
  readonly prop: THREE.Mesh | null = null;
  readonly skin: THREE.SkinnedMesh;
  readonly legLength: number;
  readonly ankle: number;
  readonly standing: number;
  readonly hang: THREE.Vector3;
  private bones: Record<Bone, THREE.Bone>;
  private faces: THREE.Mesh[] = [];
  private arms: Limb[];
  private legs: Limb[];
  private offset: Record<'Spine' | 'Chest', THREE.Vector3>;
  private hipsQ = new THREE.Quaternion();
  private chestQ = new THREE.Quaternion();
  private chestP = new THREE.Vector3();
  private spineP = new THREE.Vector3();
  private e = new THREE.Euler(0, 0, 0, 'YXZ');
  private q = new THREE.Quaternion();
  private q1 = new THREE.Quaternion();
  private q2 = new THREE.Quaternion();
  private a = new THREE.Vector3();
  private d = new THREE.Vector3();
  private out = new THREE.Vector3();
  private hinge = new THREE.Vector3();
  private mid = new THREE.Vector3();
  private end = new THREE.Vector3();

  constructor(person: Person, { cloth, face, plain }: Paints) {
    const { joints } = person;
    this.joints = joints;
    const bones = BONES.map((name) => Object.assign(new THREE.Bone(), { name }));
    this.bones = Object.fromEntries(BONES.map((name, i) => [name, bones[i]])) as Record<Bone, THREE.Bone>;
    for (const name of BONES) {
      const parent = PARENT[name];
      const bone = this.bones[name];
      bone.position.copy(joints[name]);
      if (parent) {
        bone.position.sub(joints[parent]);
        this.bones[parent].add(bone);
      }
    }
    const inverses = BONES.map((name) => new THREE.Matrix4().makeTranslation(joints[name].clone().negate()));
    this.skin = new THREE.SkinnedMesh(person.skin, cloth);
    this.skin.add(this.bones.Hips);
    this.skin.bind(new THREE.Skeleton(bones, inverses), new THREE.Matrix4());
    this.skin.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.7);
    this.skin.castShadow = true;
    this.skin.receiveShadow = true;
    this.group.add(this.skin);
    for (const g of person.faces) {
      const mesh = new THREE.Mesh(g, face);
      mesh.receiveShadow = true;
      this.faces.push(mesh);
      this.bones.Head.add(mesh);
    }
    if (person.prop) {
      this.prop = new THREE.Mesh(person.prop, plain);
      this.prop.castShadow = true;
      this.bones.HandL.add(this.prop);
    }
    this.offset = { Spine: this.bones.Spine.position.clone(), Chest: this.bones.Chest.position.clone() };
    this.arms = ARMS.map((names) => this.limb(names));
    this.legs = LEGS.map((names) => this.limb(names));
    this.legLength = this.legs[0].upper + this.legs[0].lower;
    this.ankle = joints.FootL.y;
    this.standing = joints.Hips.y + this.legLength - joints.ThighL.distanceTo(joints.FootL);
    this.hang = joints.HandL.clone().sub(joints.UpperArmL).setLength((this.arms[0].upper + this.arms[0].lower) * 0.985).add(joints.UpperArmL);
    this.setMood('neutral');
  }

  private limb(names: [Bone, Bone, Bone]): Limb {
    const [root, mid, end] = names.map((n) => this.joints[n]);
    const upper = mid.clone().sub(root);
    const lower = end.clone().sub(mid);
    const hinge = new THREE.Vector3().crossVectors(lower, upper).normalize();
    return {
      bones: names.map((n) => this.bones[n]) as Limb['bones'],
      root: this.bones[names[0]].position.clone(),
      upper: upper.length(),
      lower: lower.length(),
      upperRest: frame(upper, hinge, new THREE.Quaternion()).invert(),
      lowerRest: frame(lower, hinge, new THREE.Quaternion()).invert(),
    };
  }

  setMood(mood: Mood) {
    this.faces.forEach((f, i) => (f.visible = MOODS[i] === mood));
  }

  private euler(v: THREE.Vector3, out: THREE.Quaternion) {
    return out.setFromEuler(this.e.set(v.x, v.y, v.z));
  }

  /** Solves hips, spine and chest for a pose so that points on the chest can be used as targets. */
  trunk(pose: Pose) {
    this.euler(pose.turn.hips, this.hipsQ);
    this.spineP.copy(this.offset.Spine).applyQuaternion(this.hipsQ).add(pose.hips);
    this.chestQ.copy(this.hipsQ).multiply(this.euler(pose.turn.spine, this.q));
    this.chestP.copy(this.offset.Chest).applyQuaternion(this.chestQ).add(this.spineP);
    this.chestQ.multiply(this.euler(pose.turn.chest, this.q));
    return this;
  }

  /** Moves a rest-pose point that belongs to the chest to where the last solved trunk carries it. */
  onChest(x: number, y: number, z: number, out: THREE.Vector3) {
    return out.set(x, y, z).sub(this.joints.Chest).applyQuaternion(this.chestQ).add(this.chestP);
  }

  apply(pose: Pose) {
    const b = this.bones;
    this.trunk(pose);
    b.Hips.position.copy(pose.hips);
    b.Hips.quaternion.copy(this.hipsQ);
    this.euler(pose.turn.spine, b.Spine.quaternion);
    this.euler(pose.turn.chest, b.Chest.quaternion);
    this.euler(pose.turn.head, b.Head.quaternion);
    this.euler(pose.turn.tail, b.Tail.quaternion);
    this.arms.forEach((limb, i) => {
      this.solve(limb, this.chestP, this.chestQ, pose.hands[i]);
      limb.bones[2].quaternion.setFromEuler(this.e.set(pose.hands[i].pitch, pose.hands[i].yaw, 0));
    });
    this.legs.forEach((limb, i) => {
      this.solve(limb, pose.hips, this.hipsQ, pose.feet[i]);
      limb.bones[2].quaternion.copy(this.q2).invert().multiply(this.q.setFromEuler(this.e.set(pose.feet[i].pitch, pose.feet[i].yaw, 0)));
    });
  }

  private solve(limb: Limb, from: THREE.Vector3, parent: THREE.Quaternion, reach: Reach) {
    const { upper, lower } = limb;
    this.a.copy(limb.root).applyQuaternion(parent).add(from);
    this.d.subVectors(reach.at, this.a);
    const dist = THREE.MathUtils.clamp(this.d.length(), Math.abs(upper - lower) + 0.02, (upper + lower) * 0.9985);
    this.d.normalize();
    this.out.copy(reach.bend).addScaledVector(this.d, -reach.bend.dot(this.d)).normalize();
    this.hinge.crossVectors(this.d, this.out);
    const x = (upper * upper - lower * lower + dist * dist) / (2 * dist);
    const h = Math.sqrt(Math.max(0, upper * upper - x * x));
    this.mid.copy(this.d).multiplyScalar(x).addScaledVector(this.out, h);
    this.end.copy(this.d).multiplyScalar(dist).sub(this.mid);
    frame(this.mid, this.hinge, this.q1).multiply(limb.upperRest);
    frame(this.end, this.hinge, this.q2).multiply(limb.lowerRest);
    limb.bones[0].quaternion.copy(parent).invert().multiply(this.q1);
    limb.bones[1].quaternion.copy(this.q1).invert().multiply(this.q2);
  }
}

/** Brings an object on stage or takes it off, so that a hidden skeleton costs nothing. */
export function present(who: THREE.Object3D, stage: THREE.Object3D, on: boolean) {
  who.visible = on;
  if (on) stage.add(who);
  else who.removeFromParent();
}

/** Freezes a person in a pose as plain geometry for crowds that are drawn instanced. */
export function bake(person: Person, pose: Pose) {
  const plain = new THREE.Material();
  const rig = new Rig({ ...person, faces: [], prop: null }, { cloth: plain, face: plain, plain });
  rig.apply(pose);
  rig.group.updateMatrixWorld(true);
  rig.skin.skeleton.update();
  const out = person.skin.clone();
  const position = out.attributes.position;
  const normal = out.attributes.normal;
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    n.fromBufferAttribute(normal, i).add(p);
    rig.skin.applyBoneTransform(i, p);
    rig.skin.applyBoneTransform(i, n);
    n.sub(p).normalize();
    position.setXYZ(i, p.x, p.y, p.z);
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  for (const name of ['skinIndex', 'skinWeight', 'loose']) out.deleteAttribute(name);
  return out;
}
