import * as THREE from 'three/webgpu';
import { Fn, If, abs, attribute, cameraViewMatrix, dFdx, dFdy, exp2, float, floor, mix, normalGeometry, positionGeometry, positionWorld, smoothstep, step, vec2, vec3, vec4 } from 'three/tsl';
import { streetParts, type Assets } from './assets';
import { SHOPS, occasion } from './block';
import { KERB } from './city';
import { Crowd } from './crowd';
import type { Decor } from './levels';
import { boardMaterial, drenched, fallsMaterial, finer, lamplight, lay, mirrored, mood, onStreet, paint, placed, relief, ripples, rooted, solid, streetMaterial, surface, type Surface } from './look';
import { dice, nearest, soft } from './noise';
import { FIELDS, Scenery } from './scenery';

const CRACK = 0.012;
/** How many plates of cracked tar lie along a metre. */
const WEB = 0.55;
/** How many metres of road the photo of tarmac shows. */
const TAR = 2;
/** Where the upper floors of a house begin, and how high each of them is. */
const FLOORS = KERB + 4.1;
const FLOOR_H = 3.4;
/** From how close by a house is shown in full. */
const NEAR = { desk: 54, phone: 28 };

/** How much wheels have rubbed a point that lies this far from the middle of the road. */
const rubbed = (across: any, wander: any): any => smoothstep(0.7, -0.5, abs(abs(across).sub(3.1)).sub(1.5).add(wander.mul(0.8)));

/** A road that has been used for years: tyre lanes, tar over old cuts, cracks, oil, and dirt along the kerb. */
function asphalt(photo: Surface, dirt: Surface) {
  const m = drenched(solid());
  const p: any = positionWorld;
  const near = lay(photo, TAR, 1.6);
  const grain = near.tone.mul(0.62).add(lay(photo, 11.3).tone.mul(0.2)).add(lay(dirt, 17).tone.mul(0.18));
  const at: any = onStreet();
  const flat2 = vec3(p.x, 0, p.z);
  const broad: any = soft(flat2.mul(0.07));
  const mid: any = soft(flat2.mul(0.43));
  const fine: any = soft(flat2.mul(3.1));
  const worn = rubbed(at.x, mid);
  const lot: any = floor(at.y.div(12));
  const own = (k: number): any => dice(vec3(lot, at.z, k));
  const across: any = abs(at.x.sub(own(3.5).mul(8).sub(4))).sub(own(5.5).mul(1.3).add(0.3));
  const long: any = abs(at.y.sub(lot.mul(12)).sub(6)).sub(own(9.5).mul(4.2).add(0.7));
  const rim: any = across.max(long).add(fine.mul(0.03));
  const has = step(0.52, own(11.5));
  const cut = smoothstep(0.02, -0.02, rim).mul(has);
  const seam = smoothstep(0.07, 0.02, abs(rim)).mul(has);
  const bend: any = soft(flat2.mul(1.4).add(9));
  const jag: any = soft(flat2.mul(8.5));
  const crack: any = Fn(() => {
    const old: any = smoothstep(0.12, 0.4, broad.add(mid.mul(0.55)).add(bend.mul(0.3))).mul(cut.oneMinus()).toVar();
    const rough: any = near.tone.sub(1).mul(0.004).toVar();
    const spot: any = vec2(p.x.add(bend.mul(0.26)).add(fine.mul(0.16)).add(jag.mul(0.05)), p.z.add(mid.mul(0.5)).sub(fine.mul(0.12)).add(jag.mul(0.06))).mul(WEB).toVar();
    const [right, down]: any[] = [dFdx(p.xz), dFdy(p.xz)].map((step: any) => step.mul(exp2(finer).mul(WEB)).toVar());
    If(old.greaterThan(0), () => {
      const { first, second } = nearest(spot);
      const gap = second.length().sub(first.length()).add(rough).max(0);
      const steep = second.normalize().sub(first.normalize());
      const blur = abs(steep.dot(right)).add(abs(steep.dot(down))).mul(0.8).max(CRACK).toVar();
      old.mulAssign(smoothstep(blur, 0, gap).mul(float(CRACK).div(blur).pow(0.6)));
    });
    return old;
  })();
  const oil = smoothstep(0.35, 0.62, mid.add(fine.mul(0.25))).mul(worn).mul(0.35);
  const gutter = smoothstep(4.9, 5.9, abs(at.x).add(mid.mul(0.5))).mul(smoothstep(-0.5, 0.5, fine.add(mid)).mul(0.5).add(0.5));
  const base = mix(vec3(0.112, 0.107, 0.1), vec3(0.082, 0.079, 0.075), worn).mul(broad.mul(0.3).add(1)).mul(mid.mul(0.16).add(1));
  const mended = mix(base, mix(vec3(0.052, 0.051, 0.05), vec3(0.108, 0.103, 0.095), step(0.7, own(13.5))), cut.mul(0.85));
  const dusty = mix(mended, vec3(0.17, 0.142, 0.108), gutter.mul(0.55));
  const dark = seam.mul(0.5).max(crack.mul(0.72)).max(oil);
  const pool = smoothstep(-0.02, 0.2, broad.add(gutter.mul(0.3))).mul(mood.wet);
  m.colorNode = dusty.mul(grain.mul(0.85).add(0.15)).mul(dark.oneMinus()).mul(mix(float(1), float(0.34), mood.wet));
  m.normalNode = (mix as any)(near.normal, (cameraViewMatrix as any).transformDirection(vec3(ripples.x, 1, ripples.y).normalize()), pool.mul(0.94)).normalize();
  const shine = mirrored(mood.wet.add(pool.mul(0.9)).min(1), pool.oneMinus().max(ripples.z.mul(0.6)));
  m.emissiveNode = (m.colorNode as any).mul(lamplight).add(shine.light);
  m.aoNode = shine.open;
  m.roughnessNode = mix(mix(float(0.8).sub(worn.mul(0.12)).sub(seam.mul(0.14)).sub(oil.mul(0.4)), float(0.4), mood.wet), float(0.05), pool);
  return m;
}

/** Plates laid side by side, `size` metres to a photo, in the colour of their stone. */
function paving(photo: Surface, size: number, stone: any) {
  const m = drenched(solid());
  const { tone, normal } = lay(photo, size, 1.2);
  const p: any = positionWorld;
  const worn = soft(p.mul(vec3(0.35, 1, 0.35))).mul(0.14).add(0.95);
  m.colorNode = stone.mul(tone).mul(worn).mul(mix(float(1), float(0.55), mood.wet));
  m.normalNode = normal;
  const shine = mirrored(mood.wet.mul(0.7));
  m.emissiveNode = (m.colorNode as any).mul(lamplight).add(shine.light);
  m.aoNode = shine.open;
  m.roughnessNode = mix(float(0.85), float(0.32), mood.wet);
  return m;
}

function kerbs(photo: Surface) {
  const m = solid({ roughness: 0.9 });
  const p: any = positionWorld;
  const { tone, normal } = lay(photo, 1.6);
  const grime = smoothstep(0.2, 0.02, p.y).mul(0.5).add(soft(p.mul(1.7)).mul(0.25));
  m.colorNode = vec3(0.36, 0.345, 0.315).mul(tone).mul(grime.oneMinus()).mul(mix(float(1), float(0.55), mood.wet));
  m.normalNode = normal;
  m.emissiveNode = (m.colorNode as any).mul(lamplight);
  return m;
}

/** Road paint that lies in the grain of the road, grey with dirt and rubbed through where the wheels run, unless it is fresh. */
function roadPaint(photo: Surface, dirt: Surface, fresh = 0) {
  const m = drenched(solid());
  const p: any = positionWorld;
  const near = lay(photo, TAR, 1.6);
  const at: any = onStreet();
  const worn = rubbed(at.x, soft(p.mul(0.43)));
  const patches: any = soft(p.mul(1.1)).mul(0.34).add(soft(p.mul(5)).mul(0.2));
  const rubber: any = smoothstep(-0.1, 0.5, soft(vec3(at.x.mul(4.5), at.y.mul(0.3), at.z))).mul(worn.mul(0.3).add(0.14));
  const left = near.tone.mul(0.42).add(patches).sub(worn.mul(0.16)).add(fresh);
  const grey = lay(dirt, 5).tone.mul(0.45).add(0.55).min(1).mul(rubber.oneMinus());
  m.colorNode = vec4(vec3(0.47, 0.455, 0.415).mul(near.tone.mul(0.6).add(0.4)).mul(grey).mul(mix(float(1), float(0.55), mood.wet)).mul(1 + fresh), smoothstep(0.1, 0.26, left));
  m.alphaTest = 0.5;
  m.normalNode = near.normal;
  const shine = mirrored(mood.wet);
  m.emissiveNode = (m.colorNode as any).rgb.mul(lamplight).add(shine.light);
  m.aoNode = shine.open;
  m.roughnessNode = mix(float(0.75), float(0.3), mood.wet);
  return m;
}

/** Painted plaster on the street side and bare cement on the others, with mould where rain runs down from ledges and roofs. */
function walls(photo: Surface, dirt: Surface, allPainted = false) {
  const m = solid({ roughness: 0.92 });
  const p: any = positionWorld;
  const { tone, normal } = lay(photo, 3.4, 0.8);
  const stain = lay(dirt, 7).tone;
  const paint: any = attribute('dye', 'vec3');
  const drips: any = soft(p.mul(vec3(2.4, 0.16, 2.4))).mul(0.6).add(soft(p.mul(vec3(7, 0.4, 7))).mul(0.4));
  const faded: any = soft(p.mul(vec3(0.5, 0.3, 0.5)));
  const splash = smoothstep(1.3, 0.2, p.y.add(drips.mul(0.5))).mul(0.45);
  const front = allPainted ? float(1) : step(0.5, normalGeometry.z);
  const bare = smoothstep(0.42, 0.54, faded.add(drips.mul(0.35))).mul(0.75);
  const storey: any = p.y.sub(FLOORS).div(FLOOR_H);
  const under: any = storey.fract().oneMinus();
  const runs: any = soft(vec3(p.x.mul(4.7), floor(storey).mul(3.1), p.z.mul(4.7))).mul(0.65).add(soft(vec3(p.x.mul(12), floor(storey).mul(5.7), p.z.mul(12))).mul(0.35));
  const crest = allPainted ? smoothstep(0.1, 1.1, (positionGeometry as any).y.add(drips.mul(1.1))) : float(0);
  const mould = smoothstep(0, 0.5, runs.mul(1.3).sub(under.mul(0.75)).add(0.12)).mul(smoothstep(-0.4, 0.3, faded).mul(0.4).add(0.6)).max(crest).mul(0.64);
  const cement = vec3(0.36, 0.34, 0.31);
  const coat = mix(cement, paint.mul(faded.mul(0.14).add(0.95)), front.mul(bare.oneMinus()));
  const aged = coat.mul(drips.mul(0.3).add(0.92).min(1.02)).mul(tone.mul(0.45).add(0.55)).mul(stain.mul(0.55).add(0.45).min(1.08));
  m.colorNode = mix(mix(aged, vec3(0.075, 0.078, 0.064), mould), vec3(0.13, 0.115, 0.095), splash);
  m.normalNode = normal;
  m.emissiveNode = (m.colorNode as any).mul(lamplight);
  return m;
}

/** Cropped grass, lusher here and drier there. */
function lawn(photo: Surface) {
  const m = drenched(solid({ roughness: 0.95 }));
  const p: any = positionWorld;
  const { image, normal } = lay(photo, 1.9, 1.3);
  const blades = (mix(image, lay(photo, 5.3).image, 0.35) as any).rgb.pow(2.2);
  const dry = smoothstep(-0.1, 0.55, soft(p.mul(0.16)).add(soft(p.mul(0.9)).mul(0.35)));
  m.colorNode = blades.mul(mix(vec3(0.72, 0.92, 0.6), vec3(1.25, 1.05, 0.95), dry)).mul(mix(float(1), float(0.62), mood.wet));
  m.normalNode = normal;
  m.emissiveNode = (m.colorNode as any).mul(lamplight);
  return m;
}

/** Lays the streets of the endless city, and returns the switches the levels use. */
export async function buildCity(scene: THREE.Scene, assets: Assets, coarse: boolean) {
  const [parts, sheet, bump, pictures, tar, slab, wall, dirt, grass, plates] = await Promise.all([
    streetParts(), paint('street.webp'), relief('street_n.webp'), paint('signs.webp'), ...['asphalt', 'paving', 'plaster', 'stain', 'grass', 'plates'].map(surface),
  ] as const);
  sheet.flipY = false;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600).rotateX(-Math.PI / 2), rooted(asphalt(tar, dirt)));
  ground.receiveShadow = true;
  scene.add(ground);
  assets.parked.forEach(({ near, far }, i) => Object.assign(parts, { [`bike${i}_near`]: near, [`bike${i}_far`]: far }));
  const wire = streetMaterial(sheet, bump, 'wire');
  const scenery = new Scenery(scene, {
    parts,
    solid: streetMaterial(sheet, bump),
    leaf: streetMaterial(sheet, bump, 'leaf'),
    own: { bike0: assets.asleep, bike1: assets.asleep, cables: wire, drops: wire, falls: fallsMaterial(!coarse) },
    shade: (kind, level) => (level === 'near' ? ![...SHOPS, 'grass', 'falls'].includes(kind) : /^(tree|pole|cart|blind|canopy|tarp|bike|ramp|fountain|hedge|laundry)/.test(kind)),
    layers: {
      walks: { fields: FIELDS.plain, material: placed(paving(slab, 2.4, vec3(0.34, 0.27, 0.215))), shadow: false },
      kerb: { fields: FIELDS.plain, material: placed(kerbs(dirt)), shadow: true },
      lines: { fields: FIELDS.plain, material: placed(roadPaint(tar, dirt)), shadow: false },
      lawn: { fields: FIELDS.plain, material: placed(lawn(grass)), shadow: false },
      slabs: { fields: FIELDS.painted, material: placed(paving(plates, 3.6, attribute('dye', 'vec3'))), shadow: false },
      houses: { fields: FIELDS.painted, material: placed(walls(wall, dirt)), shadow: true },
      trim: { fields: FIELDS.painted, material: placed(walls(wall, dirt, true)), shadow: true },
      signs: { fields: FIELDS.board, material: placed(boardMaterial(pictures)), shadow: true },
    },
  }, coarse ? NEAR.phone : NEAR.desk, coarse);
  const crowd = new Crowd(scene, assets, coarse);
  return {
    crowd,
    paint: roadPaint(tar, dirt, 0.3),
    decorate: (decor?: Decor) => (scenery.decor = occasion.now = decor),
    look: (camera: THREE.PerspectiveCamera, reach: number) => {
      mood.reach.value = reach;
      ground.position.set(camera.position.x, 0, camera.position.z);
      scenery.update(camera, reach);
      crowd.look(camera);
    },
  };
}
