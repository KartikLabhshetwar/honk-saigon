import * as THREE from 'three/webgpu';
import {
  abs, atan, attribute, cameraPosition, float, floor, fract, hash, instanceIndex, mix, mod, mrt, normalGeometry, normalLocal, normalView, normalWorldGeometry, output, pass,
  positionGeometry, positionLocal, positionView, positionWorld, rotate, screenSize, screenUV, select, sin, smoothstep, step, texture, time, uniform, uv, vec2, vec3, vec4,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import type { Level } from './levels';

export const INK = 0x2a1430;
const BRUSH = 256;

export const mood = {
  wet: uniform(0),
  night: uniform(0),
  horizon: uniform(new THREE.Color(0xffd9a0)),
};

function brushData() {
  const f = new Float32Array(BRUSH * BRUSH).fill(0.5);
  for (let n = 0; n < 2600; n++) {
    const x0 = Math.random() * BRUSH;
    const y0 = Math.random() * BRUSH;
    const len = 12 + Math.random() * 90;
    const thick = 1 + Math.random() * 3;
    const tone = (Math.random() - 0.5) * 0.22;
    const slope = (Math.random() - 0.5) * 0.12;
    for (let s = 0; s < len; s++) {
      const fade = Math.sin((s / len) * Math.PI);
      for (let t = 0; t < thick; t++) {
        const i = (Math.floor(y0 + t + s * slope + BRUSH) % BRUSH) * BRUSH + (Math.floor(x0 + s) % BRUSH);
        f[i] += tone * fade;
      }
    }
  }
  const out = new Uint8Array(BRUSH * BRUSH * 4);
  f.forEach((v, i) => out.set([Math.max(0, Math.min(255, v * 255 + (Math.random() - 0.5) * 26)), 0, 0, 255], i * 4));
  return out;
}

let brushTexture: THREE.DataTexture | undefined;
function brush() {
  if (brushTexture) return brushTexture;
  brushTexture = new THREE.DataTexture(brushData(), BRUSH, BRUSH);
  brushTexture.wrapS = brushTexture.wrapT = THREE.RepeatWrapping;
  brushTexture.minFilter = THREE.LinearMipmapLinearFilter;
  brushTexture.magFilter = THREE.LinearFilter;
  brushTexture.generateMipmaps = true;
  brushTexture.needsUpdate = true;
  return brushTexture;
}

let rampTexture: THREE.DataTexture | undefined;
function ramp() {
  if (rampTexture) return rampTexture;
  const steps = [0, 0, 0, 0, 0.5, 1, 1, 1];
  rampTexture = new THREE.DataTexture(new Uint8Array(steps.flatMap((v) => [v * 255, v * 255, v * 255, 255])), steps.length, 1);
  rampTexture.needsUpdate = true;
  return rampTexture;
}

const facing = (p: any, n: any) => select(abs(n.y).greaterThan(0.6), p.xz, select(abs(n.x).greaterThan(abs(n.z)), p.zy, p.xy));

/** Dry-brush brightness around 1, projected in world space or, for things that move, in object space. */
export const strokes = (moving = false, scale = 0.16, amount = 0.34) => {
  const at: any = moving ? facing(positionGeometry, normalGeometry).mul(scale * 5) : facing(positionWorld, normalWorldGeometry).mul(scale);
  return texture(brush(), at).r.sub(0.5).mul(amount).add(1);
};

export interface ToonOptions {
  moving?: boolean;
  vertexColors?: boolean;
  side?: THREE.Side;
}

/** Hard-banded painted material shared by everything in the world. */
export function toon({ moving = false, vertexColors = false, side = THREE.FrontSide }: ToonOptions = {}) {
  const m = new THREE.MeshToonNodeMaterial({ gradientMap: ramp(), vertexColors, side });
  m.colorNode = vec3(strokes(moving));
  return m;
}

/** Toon paint for skinned people whose shirt flaps with the `wind` in the mesh's userData. */
export function clothMaterial() {
  const m = toon({ vertexColors: true, moving: true });
  const wind: any = uniform(0).onObjectUpdate(({ object }: any) => object?.userData.wind ?? 0);
  const rest: any = positionGeometry;
  const ripple = sin(rest.y.mul(27).add(time.mul(21)).add(rest.x.mul(9))).mul(0.45).add(sin(rest.y.mul(15).sub(time.mul(13)).add(rest.x.mul(-16))).mul(0.55));
  const loose: any = attribute('loose', 'float');
  m.positionNode = (positionLocal as any).add((normalLocal as any).mul(loose.mul(wind).mul(ripple.mul(0.013).add(0.02))));
  return m;
}

/** Painted expressions laid over the model's own skin colour. */
export function faceMaterial(map: THREE.Texture) {
  const m = toon({ vertexColors: true, moving: true });
  const drawn: any = texture(map);
  m.vertexColors = false;
  m.colorNode = mix(attribute('color', 'vec3') as any, drawn.rgb, drawn.a).mul(strokes(true));
  return m;
}

/** Keeps a see-through material from drawing over the ink buffer. */
export function noInk<T extends THREE.NodeMaterial>(m: T) {
  m.mrtNode = mrt({ ink: vec4(0) });
  return m;
}

/** Makes an always-on-top material hide the ink behind it and wear its own outline. */
export function ownInk<T extends THREE.NodeMaterial>(m: T) {
  m.mrtNode = mrt({ ink: vec4(0, 0, 0, 1) });
  return m;
}

/** Unlit translucent material for markers, water and weather. */
export const glow = (color: number, opacity = 1, extra: Partial<THREE.MeshBasicNodeMaterialParameters> = {}) =>
  noInk(new THREE.MeshBasicNodeMaterial({ color, transparent: true, opacity, depthWrite: false, fog: false, ...extra }));

const atlasLoader = new THREE.TextureLoader();

/** Loads a painted colour texture. */
export async function paint(path: string) {
  const t = await atlasLoader.loadAsync(`${import.meta.env.BASE_URL}art/${path}`);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Atlas lookup driven by the per-instance `cell` attribute (u, v, width, height). */
export const cellColor = (map: THREE.Texture) => {
  const cell: any = attribute('cell', 'vec4');
  return texture(map, cell.xy.add(uv().mul(cell.zw)));
};

const CLOUDS = 11;

/** Painted sky dome with banded colour, a sun or moon, stars, clouds and the far city. */
export class Sky {
  private group = new THREE.Group();
  private ring = new THREE.Group();
  private zenith = uniform(new THREE.Color());
  private disc = uniform(new THREE.Color());
  private cloudTint = uniform(new THREE.Color());
  private sunDir = uniform(new THREE.Vector3(0.5, 0.35, 0.6).normalize());

  constructor(scene: THREE.Scene, clouds: THREE.Texture[], skyline: THREE.Texture) {
    const dir: any = positionLocal.normalize();
    const wobble = texture(brush(), vec2(atan(dir.x, dir.z).mul(1.3), dir.y.mul(1.1))).r.sub(0.5).mul(0.16);
    const h = smoothstep(-0.02, 0.62, dir.y.add(wobble.mul(0.35)));
    const banded = mix(h, floor(h.mul(7)).div(6.2), 0.55).clamp(0, 1);
    const base = mix(mood.horizon, this.zenith, banded);
    const near = dir.dot(this.sunDir);
    const disc = smoothstep(0.9935, 0.9942, near);
    const halo = smoothstep(0.93, 1, near.add(wobble.mul(0.05))).mul(0.4);
    const grid: any = dir.mul(340);
    const star = step(0.9988, hash(floor(grid.x).add(floor(grid.y).mul(311)).add(floor(grid.z).mul(1741)) as any)).mul(mood.night).mul(smoothstep(0.12, 0.4, dir.y));
    const dome = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
    dome.colorNode = mix(base, this.disc, disc.add(halo).clamp(0, 1)).add(star.mul(0.8));
    dome.mrtNode = mrt({ ink: vec4(0, 0, 0, 0.0028) });
    const domeMesh = new THREE.Mesh(new THREE.SphereGeometry(360, 32, 20), dome);
    domeMesh.renderOrder = -10;
    this.group.add(domeMesh);

    for (let i = 0; i < CLOUDS; i++) {
      const map = clouds[i % clouds.length];
      const image = map.image as { width: number; height: number };
      const m = noInk(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }));
      const c: any = texture(map);
      m.colorNode = vec4(c.rgb.mul(this.cloudTint), c.a);
      const w = 70 + ((i * 37) % 60);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, (w * image.height) / image.width), m);
      const a = (i / CLOUDS) * Math.PI * 2 + (i % 3) * 0.22;
      mesh.position.set(Math.sin(a) * 330, 78 + ((i * 53) % 90), Math.cos(a) * 330);
      mesh.lookAt(0, 40, 0);
      mesh.renderOrder = -9;
      this.ring.add(mesh);
    }
    const far = noInk(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }));
    const s: any = texture(skyline);
    far.colorNode = vec4(mix(s.rgb.mul(mix(float(1), float(0.35), mood.night)), mood.horizon, 0.62), s.a.mul(smoothstep(0.16, 0.42, uv().y)));
    for (let i = 0; i < 4; i++) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(190, 156), far);
      const a = (i / 4) * Math.PI * 2 + 0.12;
      mesh.position.set(Math.sin(a) * 300, 52, Math.cos(a) * 300);
      mesh.lookAt(0, 52, 0);
      mesh.renderOrder = -8;
      this.group.add(mesh);
    }
    this.group.add(this.ring);
    scene.add(this.group);
  }

  /** Blends the sky between the level's dry and wet palettes. */
  tint(level: Level, wet: number, scratch = new THREE.Color()) {
    this.zenith.value.setHex(level.zenith).lerp(scratch.setHex(level.wetSky), wet * 0.8);
    this.disc.value.setHex(level.night ? 0xfff0c4 : 0xfff3cf).lerp(mood.horizon.value, wet);
    this.cloudTint.value.setHex(level.night ? 0x6a5a9a : 0xffffff).lerp(scratch.setHex(level.night ? 0x2f3350 : 0x8a97a3), wet);
  }

  follow(p: THREE.Vector3, dt: number) {
    this.group.position.set(p.x, 0, p.z);
    this.ring.rotation.y += dt * 0.004;
  }
}

/** Flame-tree and apricot petals that drift around the camera. */
export class Petals {
  private mesh: THREE.InstancedMesh;
  private a = uniform(new THREE.Color(0xf0502a));
  private b = uniform(new THREE.Color(0xffa43a));

  constructor(scene: THREE.Scene, count: number) {
    const shape = new THREE.Shape();
    shape.moveTo(0, -0.09);
    shape.quadraticCurveTo(0.075, 0, 0, 0.1);
    shape.quadraticCurveTo(-0.075, 0, 0, -0.09);
    const m = noInk(new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }));
    const i = float(instanceIndex);
    const t: any = time;
    const seed: any = vec3(hash(i), hash(i.add(711)), hash(i.add(1931)));
    const box = vec3(44, 15, 44);
    const sway: any = sin(t.mul(0.9).add(seed.x.mul(6.283)));
    const drift: any = vec3(t.mul(1.5).add(sway.mul(0.9)), t.mul(seed.y.mul(0.6).add(0.55)).negate(), t.mul(0.7).add(sway.mul(0.6)));
    const cam = vec3(cameraPosition.x, 0, cameraPosition.z);
    const half = vec3(22, 0, 22);
    const p = (mod as any)(seed.mul(box).add(drift).sub(cam).add(half), box).sub(half).add(cam);
    const spin = vec3(t.mul(seed.x.mul(2).add(1)), t.mul(seed.y.mul(2.4)), seed.z.mul(6.283)) as any;
    m.positionNode = (rotate as any)(positionLocal.mul(seed.z.mul(0.7).add(0.7)).mul(smoothstep(1.6, 4.5, p.sub(cameraPosition).length())), spin).add(p);
    m.colorNode = mix(this.a, this.b, step(0.6, seed.y)).mul(mix(float(1), float(0.5), mood.night));
    this.mesh = new THREE.InstancedMesh(new THREE.ShapeGeometry(shape, 3), m, count);
    this.mesh.frustumCulled = false;
    const identity = new THREE.Matrix4();
    for (let k = 0; k < count; k++) this.mesh.setMatrixAt(k, identity);
    scene.add(this.mesh);
  }

  set(level: Level, wet: number) {
    this.mesh.visible = wet < 0.4;
    this.a.value.setHex(level.track === 'festival' ? 0xffc93a : 0xf0502a);
    this.b.value.setHex(level.track === 'festival' ? 0xffe58a : 0xffa43a);
  }
}

/** Final image: ink outlines from depth and normals, manga speed lines, night bloom, paper grain and vignette. */
export class Finish {
  readonly speed = uniform(0);
  private bloomPower = uniform(0);
  private pipeline: THREE.RenderPipeline;

  constructor(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.Camera, coarse: boolean) {
    const scenePass = pass(scene, camera);
    const targets = mrt({ output, ink: vec4(normalView, float(1).div(positionView.z.negate().max(0.05))) });
    targets.setBlendMode('ink', new THREE.BlendMode(THREE.MaterialBlending));
    scenePass.setMRT(targets);
    const image: any = scenePass.getTextureNode('output');
    const ink: any = scenePass.getTextureNode('ink');

    const width = coarse ? 0.9 : 1.15;
    const px: any = vec2(width).div(screenSize).mul(screenSize.y.div(900).max(1));
    const at = (x: number, y: number) => ink.sample(screenUV.add(px.mul(vec2(x, y))));
    const c = ink.sample(screenUV);
    const n1 = at(1, 0);
    const n2 = at(-1, 0);
    const n3 = at(0, 1);
    const n4 = at(0, -1);
    const invZ = c.w.max(0.001);
    const bend = abs(n1.w.add(n2.w).sub(c.w.mul(2))).add(abs(n3.w.add(n4.w).sub(c.w.mul(2)))).div(invZ);
    const crease = n1.xyz.sub(n2.xyz).length().add(n3.xyz.sub(n4.xyz).length());
    const dist = float(1).div(invZ);
    const reach = smoothstep(130, 18, dist);
    const edge = smoothstep(0.045, 0.13, bend).max(smoothstep(0.7, 1.15, crease).mul(0.75)).mul(reach);
    const inkColor = mix(new THREE.Color(INK), mood.horizon.mul(0.35), smoothstep(30, 130, dist));
    let color: any = mix(image.rgb, inkColor, edge.mul(0.86));

    if (!coarse) color = color.add(bloom(image, this.bloomPower as any, 0.55, 0.62).rgb);

    const centred: any = screenUV.sub(0.5).mul(vec2(screenSize.x.div(screenSize.y), 1));
    const r = centred.length();
    const cell = atan(centred.y, centred.x).mul(17).add(hash(floor(time.mul(14))).mul(40));
    const spike = smoothstep(0.62, 1.15, r).mul(hash(floor(cell).add(floor(time.mul(14)).mul(7))).sub(0.45).max(0));
    const line = step(abs(fract(cell).sub(0.5)).mul(2), spike.mul(this.speed));
    color = mix(color, vec3(1, 0.95, 0.83), line.mul(0.42).mul(this.speed));

    const paper = texture(brush(), screenUV.mul(screenSize).div(BRUSH * 1.4)).r.sub(0.5).mul(0.13);
    const boil = hash(floor(screenUV.x.mul(screenSize.x)).add(floor(screenUV.y.mul(screenSize.y)).mul(4099)).add(floor(time.mul(12)).mul(977))).sub(0.5).mul(0.09);
    color = color.mul(paper.add(boil).add(1));
    color = mix(color, color.mul(vec3(0.52, 0.4, 0.62)), smoothstep(0.62, 1.15, r).mul(0.6));

    this.pipeline = new THREE.RenderPipeline(renderer);
    this.pipeline.outputNode = vec4(color, 1);
  }

  set(level: Level) {
    this.bloomPower.value = level.night ? 0.42 : 0.06;
  }

  render() {
    this.pipeline.render();
  }
}
