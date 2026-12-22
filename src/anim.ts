import * as THREE from 'three/webgpu';
import type { Assets } from './assets';
import { MOODS, PERSONAS, type Mood, type PersonaId } from './personas';

interface Rig {
  root: THREE.Object3D;
  arm: THREE.Object3D;
  armX: number;
  armZ: number;
  faces: THREE.Object3D[];
}

export function turn(obj: THREE.Object3D, target: number, k: number) {
  const d = target - obj.rotation.y;
  obj.rotation.y += Math.atan2(Math.sin(d), Math.cos(d)) * Math.min(1, k);
}

export class Figure {
  group = new THREE.Group();
  private rigs = new Map<PersonaId, Rig>();
  private rig!: Rig;
  private mood: Mood = 'neutral';

  constructor(assets: Assets) {
    for (const p of PERSONAS) {
      const root = assets.standing[p.id].clone();
      const arm = root.getObjectByName('ArmR')!;
      const faces = MOODS.map((m) => root.getObjectByName(`Face_${m}`)!);
      this.rigs.set(p.id, { root, arm, armX: arm.rotation.x, armZ: arm.rotation.z, faces });
      this.group.add(root);
    }
    this.show(PERSONAS[0].id);
  }

  show(id: PersonaId) {
    for (const [k, rig] of this.rigs) rig.root.visible = k === id;
    this.rig = this.rigs.get(id)!;
    this.setMood(this.mood, true);
  }

  setMood(mood: Mood, force = false) {
    if (mood === this.mood && !force) return;
    this.mood = mood;
    this.rig.faces.forEach((f, i) => (f.visible = MOODS[i] === mood));
  }

  /** Poses the visible figure: wave, walk and fidget blend from 0 to 1, hop raises the arm for balance. */
  pose(t: number, wave: number, walk: number, fidget: number, hop = 0) {
    const { root, arm, armX, armZ } = this.rig;
    const step = Math.sin(t * 11);
    const tap = fidget * Math.max(0, Math.sin(t * (6 + 8 * fidget)));
    const watch = fidget > 0.15 ? THREE.MathUtils.smoothstep(Math.sin(t * 0.9), 0.1, 0.5) * (1 - wave) * (1 - walk) : 0;
    root.position.y = walk * Math.abs(step) * 0.06 + tap * 0.03;
    root.rotation.z = walk * step * 0.06 + fidget * Math.sin(t * 1.3) * 0.05;
    root.rotation.y = fidget * Math.sin(t * 1.7) * 0.3 * (1 - wave);
    root.rotation.x = -hop * 0.25;
    arm.rotation.x = armX - walk * step * 0.7 - watch * 1.3 - hop * 0.6;
    arm.rotation.z = armZ + wave * (-2.5 + Math.sin(t * (9 + 5 * fidget)) * 0.35) + watch * 0.5 - hop * 0.9;
  }
}
