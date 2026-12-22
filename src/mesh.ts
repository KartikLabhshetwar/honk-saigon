import * as THREE from 'three/webgpu';

const unitBox = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
const up = new THREE.Vector3(0, 1, 0);

export class Boxes {
  private mats: THREE.Matrix4[] = [];
  private cols: THREE.Color[] = [];
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private s = new THREE.Vector3();
  private p = new THREE.Vector3();
  private d = new THREE.Vector3();

  add(x: number, y: number, z: number, sx: number, sy: number, sz: number, color: THREE.ColorRepresentation, rotY = 0) {
    this.q.setFromEuler(this.e.set(0, rotY, 0));
    this.push(this.p.set(x, y, z), this.s.set(sx, sy, sz), color);
  }

  segment(a: THREE.Vector3, b: THREE.Vector3, thickness: number, color: THREE.ColorRepresentation) {
    this.d.subVectors(b, a);
    const len = this.d.length();
    this.q.setFromUnitVectors(up, this.d.normalize());
    this.push(a, this.s.set(thickness, len, thickness), color);
  }

  private push(p: THREE.Vector3, s: THREE.Vector3, color: THREE.ColorRepresentation) {
    this.mats.push(new THREE.Matrix4().compose(p, this.q, s));
    this.cols.push(new THREE.Color(color));
  }

  build(scene: THREE.Scene, shadow = false, material: THREE.Material = new THREE.MeshStandardMaterial({ roughness: 0.85 }), geometry: THREE.BufferGeometry = unitBox) {
    const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, this.mats.length));
    this.mats.forEach((m, i) => {
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, this.cols[i]);
    });
    mesh.count = this.mats.length;
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }
}

export interface Part {
  g: THREE.BufferGeometry;
  c: THREE.ColorRepresentation;
  x: number;
  y: number;
  z: number;
  rx?: number;
  ry?: number;
  rz?: number;
}

export const bx = (w: number, h: number, d: number, c: THREE.ColorRepresentation, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): Part =>
  ({ g: new THREE.BoxGeometry(w, h, d), c, x, y, z, rx, ry, rz });

export const cyl = (r: number, h: number, c: THREE.ColorRepresentation, x: number, y: number, z: number, rx = 0, rz = 0, r2 = r): Part =>
  ({ g: new THREE.CylinderGeometry(r2, r, h, 14), c, x, y, z, rx, rz });

export const sph = (r: number, c: THREE.ColorRepresentation, x: number, y: number, z: number): Part =>
  ({ g: new THREE.SphereGeometry(r, 12, 9), c, x, y, z });

export const cone = (r: number, h: number, c: THREE.ColorRepresentation, x: number, y: number, z: number): Part =>
  ({ g: new THREE.ConeGeometry(r, h, 14), c, x, y, z });

export function model(parts: Part[]) {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const m = new THREE.Matrix4();
  const e = new THREE.Euler();
  const c = new THREE.Color();
  for (const p of parts) {
    const g = p.g.toNonIndexed();
    g.applyMatrix4(m.makeRotationFromEuler(e.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0)).setPosition(p.x, p.y, p.z));
    c.set(p.c);
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}

export const vertexMat = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });

export function pedestrian(shirt: THREE.ColorRepresentation, hat: boolean) {
  return model([
    bx(0.14, 0.8, 0.16, 0x2b2b38, -0.1, 0.4, 0),
    bx(0.14, 0.8, 0.16, 0x2b2b38, 0.1, 0.4, 0),
    bx(0.42, 0.6, 0.24, shirt, 0, 1.1, 0),
    sph(0.15, 0xc98f62, 0, 1.55, 0),
    hat ? cone(0.42, 0.28, 0xe9d8a1, 0, 1.78, 0) : sph(0.155, 0x1d1a18, 0, 1.6, -0.02),
  ]);
}
