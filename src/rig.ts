import * as THREE from 'three/webgpu';
import type { Mood } from './personas';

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

/** Where a fist closes, measured from the wrist, which way its knuckles run from the first finger to the last, and which way the hand points. */
export interface Grip {
  at: THREE.Vector3;
  across: THREE.Vector3;
  along: THREE.Vector3;
}

/** A character in its resting pose: a detailed skin for near by, a simple one for crowds, and every joint. */
export interface Person {
  skin: THREE.BufferGeometry;
  far: THREE.BufferGeometry;
  joints: Record<Bone, THREE.Vector3>;
  grips: [Grip, Grip];
  prop: THREE.BufferGeometry | null;
  cloth: THREE.Material;
  crowd: THREE.Material;
}

/** Cloth colours seen on any street here. */
export const DYES = [0xe9e6df, 0x9fb4c8, 0x2f3b52, 0xb9b2a4, 0x6d7f6a, 0x8c3b36, 0xd9b9a8, 0x3c3f45, 0xc9c27f, 0x7e93a8, 0xc78fa0, 0x5b4a6a].map((hex) => new THREE.Color(hex));

/** Faces a skin can pull, in the order its model stores them. */
export const FACES = ['happy', 'scared', 'angry', 'blink'] as const;
/** How much of each a calm face shows: lids a little low against the light, relaxed brows and the hint of a smile. */
const CALM = [0.15, 0, 0.15, 0.2];

/** Where a palm or an ankle goes and which way the elbow or knee points; a firm hand lines its knuckles up with `across`. */
export class Reach {
  at = new THREE.Vector3();
  bend = new THREE.Vector3();
  across = new THREE.Vector3(1, 0, 0);
  /** Pulls the fingers toward a direction; its length is the strength of the pull. */
  lay = new THREE.Vector3();
  firm = 0;
  pitch = 0;
  yaw = 0;

  set(x: number, y: number, z: number, bx: number, by: number, bz: number, pitch = 0, yaw = 0) {
    this.at.set(x, y, z);
    this.bend.set(bx, by, bz);
    this.lay.set(0, 0, 0);
    this.pitch = pitch;
    this.yaw = yaw;
    return this;
  }

  /** Closes the hand round something that runs along a direction, first finger to last. */
  hold(x: number, y: number, z: number, firm = 1) {
    this.across.set(x, y, z);
    this.firm = firm;
    return this;
  }

  lerp(to: Reach, k: number) {
    this.at.lerp(to.at, k);
    this.bend.lerp(to.bend, k);
    this.across.lerp(to.across, k);
    this.lay.lerp(to.lay, k);
    this.firm += (to.firm - this.firm) * k;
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

/** How fast a face changes, per frame. */
const FEEL = 0.14;
const BLINK = 0.16;
/** How far the middle of a loosely curled hand stays above what it lies on. */
const CURL = 0.02;

/** A posable skeleton wearing a person's skin, with hands and feet placed by two-bone IK. */
export class Rig {
  group = new THREE.Group();
  readonly joints: Record<Bone, THREE.Vector3>;
  readonly prop: THREE.Mesh | null = null;
  readonly skin: THREE.SkinnedMesh;
  readonly legLength: number;
  readonly armLength: number;
  readonly ankle: number;
  readonly standing: number;
  /** Where a relaxed left palm hangs beside the body. */
  readonly hang: THREE.Vector3;
  readonly bones: Record<Bone, THREE.Bone>;
  private arms: Limb[];
  private legs: Limb[];
  private grips: { at: THREE.Vector3; rest: THREE.Quaternion }[];
  private feeling = [...CALM];
  private blink = Math.random() * 4;
  private offset: Record<'Spine' | 'Chest', THREE.Vector3>;
  private hipsQ = new THREE.Quaternion();
  private chestQ = new THREE.Quaternion();
  private chestP = new THREE.Vector3();
  private spineP = new THREE.Vector3();
  private e = new THREE.Euler(0, 0, 0, 'YXZ');
  private q = new THREE.Quaternion();
  private q1 = new THREE.Quaternion();
  private q2 = new THREE.Quaternion();
  private hand = new THREE.Quaternion();
  private held = new THREE.Quaternion();
  private a = new THREE.Vector3();
  private d = new THREE.Vector3();
  private out = new THREE.Vector3();
  private hinge = new THREE.Vector3();
  private mid = new THREE.Vector3();
  private end = new THREE.Vector3();
  private wrist = new THREE.Vector3();
  private w = new THREE.Vector3();

  constructor(person: Person) {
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
    this.skin = new THREE.SkinnedMesh(person.skin, person.cloth);
    this.skin.morphTargetInfluences ??= FACES.map(() => 0);
    this.skin.add(this.bones.Hips);
    this.skin.bind(new THREE.Skeleton(bones, inverses), new THREE.Matrix4());
    this.skin.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.7);
    this.skin.castShadow = true;
    this.skin.receiveShadow = true;
    this.group.add(this.skin);
    if (person.prop) {
      this.prop = new THREE.Mesh(person.prop, person.cloth);
      this.prop.castShadow = this.prop.receiveShadow = true;
      this.prop.position.copy(person.grips[0].at);
      this.bones.HandL.add(this.prop);
    }
    this.offset = { Spine: this.bones.Spine.position.clone(), Chest: this.bones.Chest.position.clone() };
    this.arms = ARMS.map((names) => this.limb(names));
    this.legs = LEGS.map((names) => this.limb(names));
    this.grips = person.grips.map(({ at, across, along }) => ({ at, rest: frame(across, this.w.crossVectors(across, along), new THREE.Quaternion()).invert() }));
    this.legLength = this.legs[0].upper + this.legs[0].lower;
    this.armLength = this.arms[0].upper + this.arms[0].lower;
    this.ankle = joints.FootL.y;
    this.standing = joints.Hips.y + this.legLength - joints.ThighL.distanceTo(joints.FootL);
    this.hang = new THREE.Vector3(0.095, -1, 0.1).setLength(this.armLength * 0.975 + person.grips[0].at.length()).add(joints.UpperArmL);
  }

  /** How far the cloth on top of a thigh lies from its bone, halfway to the knee. */
  private girth() {
    const { ThighL: hip, ShinL: knee } = this.joints;
    const p = this.skin.geometry.attributes.position;
    let far = 0;
    for (let i = 0; i < p.count; i++) {
      const k = (hip.y - p.getY(i)) / (hip.y - knee.y);
      if (Math.abs(k - 0.5) < 0.1 && Math.abs(p.getX(i) - THREE.MathUtils.lerp(hip.x, knee.x, k)) < 0.04) far = Math.max(far, p.getZ(i) - THREE.MathUtils.lerp(hip.z, knee.z, k));
    }
    return far;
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

  setMood(mood: Mood, much = 1) {
    FACES.forEach((face, i) => (this.feeling[i] = mood === 'neutral' ? CALM[i] : face === mood ? much : 0));
  }

  /** Eases the face toward its mood and blinks now and then, once the skin has faces to pull. */
  private feel() {
    if (!this.skin.geometry.morphAttributes.position) return;
    const pull = this.skin.morphTargetInfluences!;
    this.blink -= 1 / 60;
    if (this.blink < 0) this.blink = 1.6 + Math.random() * 3.6;
    pull.forEach((now, i) => {
      const lids = FACES[i] === 'blink';
      pull[i] += ((lids && this.blink < BLINK ? 1 : this.feeling[i]) - now) * (lids ? 0.55 : FEEL);
    });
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

  /** Where a hand lies on the thigh of a seated body whose feet and trunk are in place, fingers towards the knee. */
  onThigh(pose: Pose, i: number, { at, lay }: Reach) {
    const { userData } = this.skin.geometry;
    userData.girth ??= this.girth();
    this.solve(this.legs[i], pose.hips, this.hipsQ, pose.feet[i].at, pose.feet[i].bend);
    lay.copy(this.mid).normalize();
    at.set(0, 1, 0).addScaledVector(lay, -lay.y).setLength(userData.girth + CURL).addScaledVector(this.mid, 0.42).add(this.a);
    lay.multiplyScalar(3);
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
    this.arms.forEach((limb, i) => this.grasp(limb, i, pose.hands[i]));
    this.legs.forEach((limb, i) => {
      this.solve(limb, pose.hips, this.hipsQ, pose.feet[i].at, pose.feet[i].bend);
      limb.bones[2].quaternion.copy(this.q2).invert().multiply(this.q.setFromEuler(this.e.set(pose.feet[i].pitch, pose.feet[i].yaw, 0)));
    });
    this.feel();
  }

  /** Puts a palm where it should be: the wrist follows from how the hand turns, and the hand turns with the forearm as far as its hold allows. */
  private grasp(limb: Limb, i: number, reach: Reach) {
    const { at, rest } = this.grips[i];
    this.wrist.copy(reach.at);
    for (let k = 0; k < 3; k++) {
      this.solve(limb, this.chestP, this.chestQ, this.wrist, reach.bend);
      this.hand.copy(this.q2);
      if (reach.firm > 0.001) {
        this.w.copy(reach.across).normalize();
        this.end.normalize().add(reach.lay);
        this.end.addScaledVector(this.w, -this.end.dot(this.w));
        frame(this.w, this.a.crossVectors(this.w, this.end), this.held).multiply(rest);
        this.hand.slerp(this.held, Math.min(1, reach.firm));
      }
      this.wrist.copy(at).applyQuaternion(this.hand).negate().add(reach.at);
    }
    this.solve(limb, this.chestP, this.chestQ, this.wrist, reach.bend);
    const local = limb.bones[2].quaternion.copy(this.q2).invert().multiply(this.hand);
    if (reach.pitch || reach.yaw) local.multiply(this.q.setFromEuler(this.e.set(reach.pitch, reach.yaw, 0)));
    this.share(limb, local);
    if (i === 0 && this.prop) this.prop.quaternion.copy(this.hand).invert();
  }

  /** Lets the forearm take half of a hand's twist, as real wrists do. */
  private share(limb: Limb, local: THREE.Quaternion) {
    const along = this.w.copy(limb.bones[2].position).normalize();
    const twist = this.q.set(along.x, along.y, along.z, 0);
    const turn = local.x * along.x + local.y * along.y + local.z * along.z;
    const half = Math.atan(turn / local.w) * 0.5;
    const n = Math.sin(half);
    twist.set(along.x * n, along.y * n, along.z * n, Math.cos(half));
    limb.bones[1].quaternion.multiply(twist);
    local.premultiply(twist.invert());
  }

  private solve(limb: Limb, from: THREE.Vector3, parent: THREE.Quaternion, at: THREE.Vector3, bend: THREE.Vector3) {
    const { upper, lower } = limb;
    this.a.copy(limb.root).applyQuaternion(parent).add(from);
    this.d.subVectors(at, this.a);
    const dist = THREE.MathUtils.clamp(this.d.length(), Math.abs(upper - lower) + 0.02, (upper + lower) * 0.9985);
    this.d.normalize();
    this.out.copy(bend).addScaledVector(this.d, -bend.dot(this.d)).normalize();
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

/** Freezes a simple copy of a person in a pose for crowds that are drawn instanced. */
export function bake(person: Person, pose: Pose) {
  const rig = new Rig({ ...person, skin: person.far, prop: null });
  rig.apply(pose);
  rig.group.updateMatrixWorld(true);
  rig.skin.skeleton.update();
  const out = person.far.clone();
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
  out.deleteAttribute('skinIndex');
  out.deleteAttribute('skinWeight');
  return out;
}
