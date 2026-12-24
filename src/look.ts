import * as THREE from 'three/webgpu';
import {
  Break, Fn, If, Loop, abs, asin, atan, attribute, cameraFar, cameraPosition, cameraViewMatrix, cameraWorldMatrix, convertToTexture, cos, dFdx, dFdy, deltaTime, diffuseColor, exp, exp2, float, floor, fog, frameId, frontFacing, hash, instanceIndex, int, interleavedGradientNoise, ivec2, lightPosition, lightTargetPosition, log2, mix, mod, mrt, normalLocal, normalWorld, overrideNodes, perspectiveDepthToViewZ,
  max, normalGeometry, normalMap, normalView, normalViewGeometry, normalWorldGeometry, output, pass, positionGeometry, positionLocal, positionPrevious, positionView, positionViewDirection, positionWorld, reference, reflect, renderGroup, renderOutput, rotate, screenCoordinate, screenSize, screenUV, select, sin, smoothstep, step, texture, textureSize, time, uint, uniform, uv, varying, vec2, vec3, vec4, velocity, viewZToPerspectiveDepth, vogelDiskSample,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { taau } from 'three/addons/tsl/display/TAAUNode.js';
import { bring } from './bring';
import { CELL, LIGHTS, LOT, ORIGIN, PLAN, TOWN, alleyOf, planOf } from './city';
import { RANK, later } from './later';
import type { Level } from './levels';
import { dice, soft } from './noise';
import { quality, type Rung } from './quality';

/** Whether the player asked for a calm picture, without flashes. */
export const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

export const mood = {
  wet: uniform(0),
  rain: uniform(0),
  night: uniform(0),
  festival: uniform(0),
  density: uniform(0.006),
  sunDir: uniform(new THREE.Vector3(0.2, 0.3, 1).normalize()),
  sunLight: uniform(new THREE.Color()),
  /** What the colour of the sun does to dust in the air: all around, and right in front of the sun. */
  dust: uniform(new THREE.Color()),
  blaze: uniform(new THREE.Color()),
  /** Lamps of the police that light the street around them, and the colour they flash in just now. */
  beacons: [uniform(new THREE.Vector3()), uniform(new THREE.Vector3())],
  flash: uniform(new THREE.Color(0, 0, 0)),
  /** The wind in m/s along x and z, and how far it has carried what flies in it: both now and a frame ago. */
  wind: uniform(new THREE.Vector4()),
  drift: uniform(new THREE.Vector4()),
  /** How bright lightning is just now, and how much power the city has for its lamps. */
  bolt: uniform(0),
  power: uniform(1),
  /** How many metres of the city are drawn. */
  reach: uniform(300),
};

/** From which share of that distance on it melts away, and where it is gone. */
const RIM = [0.68, 0.95];

/** What flies in the wind starts anew after so many metres. Every box that it flies through fits into them a whole number of times. */
const FETCH = 660;

/** Sets the wind, and carries on what flies in it. */
export function blow({ x, y }: THREE.Vector2, dt: number) {
  const [wind, drift] = [mood.wind.value, mood.drift.value];
  wind.set(x, y, wind.x, wind.y);
  drift.set((drift.x + x * dt) % FETCH, (drift.y + y * dt) % FETCH, drift.x, drift.y);
}

/** How many times photos are halved less often than the points drawn anew ask for. The frames laid over each other bring that detail back. */
export const finer: any = uniform(0);

const photo = (map: THREE.Texture, at?: any): any => texture(map, at).bias(finer);

/** Whether this is a browser from 2023 or later. Older ones get colours or edges wrong when they read a picture away from the main thread. */
export const NEW = 'popover' in (globalThis.HTMLElement?.prototype ?? {});
let told: (webgpu: boolean) => void;
const webgpu = new Promise<boolean>((r) => (told = r));

/** Reads a picture, away from the main thread where that works. WebGL cannot turn such a picture over, so it has to come upside down. */
async function read(path: string, flipY: boolean, waits = false) {
  const file = await bring(`art/${path}.webp`, waits);
  const turned = !(await webgpu);
  if (NEW || !turned) return createImageBitmap(file, { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: turned && flipY ? 'flipY' : 'from-image' });
  const picture = new Image();
  picture.src = URL.createObjectURL(file);
  await picture.decode();
  URL.revokeObjectURL(picture.src);
  return picture;
}

/** Puts a picture on a texture, and lets go of it once the graphics chip has its own copy. */
function wear(t: THREE.Texture, picture: ImageBitmap | HTMLImageElement) {
  if (t.version) t.dispose();
  t.image = picture;
  t.needsUpdate = true;
  t.onUpdate = () => {
    t.image = { width: picture.width, height: picture.height };
    if ('close' in picture) picture.close();
  };
}

/** From how many points a picture holds up a frame on WebGL. */
const BIG = 2e6;

/** Brings a picture from public/art for a texture: half as sharp to begin with, and in full once there is time. */
async function dress(t: THREE.Texture, path: string, rank: number, worn?: () => void) {
  wear(t, await read(`small/${path}`, t.flipY));
  const quick = await webgpu;
  if (NEW || quick) later(rank, async () => {
    if (!quality.sharp) return [];
    const full = await read(path, t.flipY, true);
    const put = () => {
      wear(t, full);
      worn?.();
    };
    return [Object.assign(put, { unseen: !quick && full.width * full.height > BIG })];
  });
  return t;
}

/** The pictures that were given out before they had arrived. */
const awaited: Promise<unknown>[] = [];
export const pictures = () => Promise.all(awaited);

/** Pictures that models wear are laid out from the top, all others from the bottom. */
const WORN = /^(people|machines|events|street)/;

/** Gives out a picture from public/art at once: what wears it can be built and compiled while it is on its way. */
function picture(path: string, rank: number) {
  const t = new THREE.Texture();
  t.flipY = !WORN.test(path);
  awaited.push(dress(t, path, rank));
  return t;
}

const rankOf = (path: string) => (/^people\/driver/.test(path) ? RANK.driver : /^people\//.test(path) ? RANK.people : RANK.sheets);
const nameOf = (path: string) => path.replace('.webp', '');

/** Loads a colour texture from public/art. */
export async function paint(path: string) {
  const t = picture(nameOf(path), rankOf(path));
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Loads a normal map from public/art. */
export async function relief(path: string) {
  const t = picture(nameOf(path), rankOf(path));
  t.anisotropy = 4;
  return t;
}

export interface Surface {
  grey: THREE.Texture;
  bump: THREE.Texture;
}

/** Loads a photographed surface: grey detail around one half, and its normal map. */
export async function surface(name: string): Promise<Surface> {
  const [grey, bump] = [name, `${name}_n`].map((n) => picture(`surface/${n}`, RANK.sheets));
  for (const t of [grey, bump]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
  }
  return { grey, bump };
}

const facing = (n: any, onY: any, onX: any, onZ: any) => select(abs(n.y).greaterThan(0.6), onY, select(abs(n.x).greaterThan(abs(n.z)), onX, onZ));

/** Lays a photographed surface over the world, `size` metres to a tile. */
export function lay({ grey, bump }: Surface, size: number, depth = 1) {
  const n: any = normalWorldGeometry;
  const p: any = positionWorld;
  const at: any = facing(n, p.xz, p.zy, p.xy).div(size);
  const across = facing(n, vec3(1, 0, 0), vec3(0, 0, 1), vec3(1, 0, 0));
  const up = facing(n, vec3(0, 0, 1), vec3(0, 1, 0), vec3(0, 1, 0));
  const tilt: any = photo(bump, at).xy.mul(2).sub(1).mul(depth);
  const bent = n.add(across.mul(tilt.x)).add(up.mul(tilt.y)).normalize();
  const image = photo(grey, at);
  return { image, tone: image.r.mul(2), normal: (cameraViewMatrix as any).transformDirection(bent) };
}

/** Metres from the middle of the nearest street (x) and metres along it (y), with a number of its own for every street (z). */
export function onStreet() {
  const q: any = (positionWorld as any).xz.sub(ORIGIN);
  const half = CELL / 2;
  const off: any = (mod as any)(q.add(half), CELL).sub(half);
  const id: any = floor(q.add(half).div(CELL));
  const along = abs(off.x).lessThan(abs(off.y));
  return select(along, vec3(off.x, q.y, id.x), vec3(off.y, q.x, id.y.add(57))) as any;
}

/** Where lamps hang over a street that runs along z: metres across from its middle and along from the middle of the block. */
const LAMPPOSTS = [[-4.3, -17.3], [-4.3, 0], [4.3, 17.3], [-4.3, 30.7], [4.3, -30.7]];
const LAMP_Y = 8;
const SODIUM = new THREE.Vector3(1, 0.64, 0.3);
/** The silk lanterns of the festival hang in rows along every street: how high, how far apart, and the colour they glow in. */
const LANTERN_Y = 6.9;
const LANTERN_GAP = 1.62;
const SILK = new THREE.Vector3(1, 0.32, 0.12);
/** How bright the lamps of the police are. */
const BEACON = 1.8;
/** The lamps of parks and alleys are weaker than those of the streets, but light everything around them. */
const GLIMMER = new THREE.Vector3(1, 0.7, 0.4).multiplyScalar(1.9);
/** The plan of the city for the shaders: what fills a block, and on which side of its middle an alley runs. */
const plans = new THREE.DataTexture(new Uint8Array(TOWN * TOWN * 2), TOWN, TOWN, THREE.RGFormat);
for (let k = 0; k < TOWN * TOWN; k++) {
  const at = [k % TOWN, Math.floor(k / TOWN)] as const;
  plans.image.data!.set([planOf(...at) * 32, alleyOf(...at) > 0 ? 255 : 0], k * 2);
}
plans.wrapS = plans.wrapT = THREE.RepeatWrapping;
plans.needsUpdate = true;

/** Light that street lamps, lanterns and open shops throw at night, as the glow of a white surface at this point. */
export const lamplight = Fn(() => {
  const light: any = vec3(0).toVar();
  If(mood.night.greaterThan(0.01), () => {
    const p: any = positionWorld;
    const n: any = normalWorld;
    const q: any = p.xz.sub(ORIGIN);
    const half = CELL / 2;
    const off: any = (mod as any)(q.add(half), CELL).sub(half).toVar();
    const at: any = (mod as any)(q, CELL).sub(half).toVar();
    const shine = (to: any) => {
      const far: any = to.length();
      const way: any = to.div(far);
      return way.dot(n).mul(0.85).add(0.15).max(0).mul(way.y.max(0).pow(1.8)).mul(LAMP_Y * LAMP_Y).div(far.mul(far));
    };
    const fade: any = smoothstep(15, 10.5, abs(off)).toVar();
    If(fade.x.greaterThan(0), () => {
      for (const [across, along] of LAMPPOSTS) light.addAssign(shine(vec3(off.x.negate().add(across), p.y.negate().add(LAMP_Y), at.y.negate().add(along))).mul(fade.x));
    });
    If(fade.y.greaterThan(0), () => {
      for (const [across, along] of LAMPPOSTS) light.addAssign(shine(vec3(at.x.negate().sub(along), p.y.negate().add(LAMP_Y), off.y.negate().add(across))).mul(fade.y));
    });
    light.assign(light.mul(SODIUM).mul(0.95).mul(mood.power));
    If(mood.festival.greaterThan(0.01), () => {
      const hang = (across: any, out: any, ahead: any) => {
        for (const row of [-3.4, 0, 3.4]) {
          const to: any = vec2(across.negate().add(row), p.y.negate().add(LANTERN_Y));
          const far: any = to.length().max(0.7);
          light.addAssign((vec3(SILK) as any).mul(to.dot(vec2(out, n.y)).max(0).mul(2).div(far).add(abs(ahead)).div(far)).mul(0.32));
        }
      };
      If(abs(off.x).lessThan(13), () => hang(off.x, n.x, n.z));
      If(abs(off.y).lessThan(13), () => hang(off.y, n.z, n.x));
    });
    If(mood.flash.r.add(mood.flash.b).greaterThan(0.01), () => {
      for (const lamp of mood.beacons) {
        const to: any = (lamp as any).sub(p);
        const far: any = to.length();
        light.addAssign((mood.flash as any).mul(to.dot(n).div(far).mul(0.8).add(0.2).max(0)).mul(BEACON).div(far.mul(far).add(0.5)));
      }
    });
    const wide = abs(at.x).greaterThan(abs(at.y));
    const out: any = max(abs(at.x), abs(at.y)).sub(LOT);
    const block: any = floor(q.div(CELL));
    const side: any = select(wide, at.x.sign(), at.y.sign().mul(2));
    const seed: any = vec3(select(wide, at.y, at.x).mul(0.27), block.x.mul(3.7).add(side), block.y.mul(5.1).add(side));
    const plan: any = (texture(plans, block.add(0.5).div(TOWN)) as any).level(0).toVar();
    const kind: any = plan.r.mul(255 / 32).toVar();
    const open = smoothstep(-0.35, 0.35, soft(seed)).mul(step(kind, float(PLAN.park - 0.5)));
    const tint = mix(vec3(1, 0.6, 0.28), vec3(1, 0.86, 0.68), smoothstep(-0.4, 0.4, soft(seed.add(19))));
    const wall = select(wide, vec3(at.x.sign().negate(), 0, 0), vec3(0, 0, at.y.sign().negate())) as any;
    const spill: any = exp(out.max(0).mul(-0.36)).mul(step(-0.4, out)).mul(smoothstep(6, 1.5, p.y)).mul(wall.dot(n).mul(0.55).add(n.y.mul(0.2)).add(0.42).max(0));
    light.addAssign((tint as any).mul(open).mul(spill).mul(mix(float(0.24), float(0.9), mood.power)));
    If(kind.greaterThan(0.5).and(out.lessThan(2)), () => {
      const { park, alley } = LIGHTS;
      const aside: any = plan.g.mul(2).sub(1).mul(Math.abs(alleyOf(0, 0)));
      const ends: any = at.sign().mul(alley.off);
      const lane: any = select(kind.lessThan(PLAN.alleyX + 0.5), vec3(ends.x, alley.y, aside), vec3(aside, alley.y, ends.y));
      const lamp: any = select(kind.lessThan(PLAN.park - 0.5), lane, vec3(at.x.sign().mul(park.off), park.y, at.y.sign().mul(park.off)));
      const to: any = lamp.sub(vec3(at.x, p.y, at.y)).toVar();
      light.addAssign((vec3(GLIMMER) as any).mul(to.normalize().dot(n).mul(0.8).add(0.2).max(0)).mul(9).div(to.dot(to).add(9)).mul(mood.power));
    });
    light.mulAssign(mood.night);
  });
  return light;
})();

/** The frame before this one, made smaller, and how many metres away everything in it was. */
const [past, away]: any[] = [texture(new THREE.Texture()), texture(new THREE.Texture())];
/** In how many steps a mirrored ray is followed over the picture, and how many points of what it meets are blended. */
const STRIDES = 12;
const TOUCHES = 3;

/** What a mirrored ray meets, looked up in the frame before this one: its light and how much of the sky it hides. A rough road smears it upwards and downwards, and there each point also borrows from the one beside it. Where the ray ends behind something in front, what it could see last stands in. */
function met(ray: any, smear: any): any {
  const size: any = ivec2(away.size());
  const deep = (at: any): any => away.load((ivec2(at.mul(vec2(size))) as any).clamp(ivec2(0), size.sub(1))).r;
  const spread: any = restless.toVar();
  const [here, aim]: any[] = [vec4(positionWorld, 1), vec4(ray, 0)].map((v) => (seenBefore as any).mul(v).toVar());
  const place = (clip: any): any => clip.xy.div(clip.w).mul(vec2(0.5, -0.5)).add(0.5);
  const start: any = place(here).toVar();
  const way: any = place(aim).sub(start).add(vec2(0.00001, 0.000013)).toVar();
  const leave: any = step(vec2(0), way).sub(start).div(way);
  const end: any = leave.x.min(leave.y).min(1).toVar();
  const reach = (k: any): any => here.w.div(k.oneMinus().max(0.0001));
  const before: any = float(0).toVar();
  const hit: any = end.toVar();
  const veil: any = float(0).toVar();
  const clear: any = float(0).toVar();
  Loop(STRIDES, ({ i }: any) => {
    const next: any = float(i).add(spread).div(STRIDES).mul(end).toVar();
    const far: any = reach(next).toVar();
    const there: any = deep(start.add(way.mul(next))).toVar();
    If(far.greaterThan(there), () => {
      If(far.sub(there).lessThan(far.sub(reach(before)).add(0.6)), () => {
        hit.assign(next);
        for (let n = 0; n < 4; n++) {
          const middle: any = before.add(hit).mul(0.5).toVar();
          If(reach(middle).greaterThan(deep(start.add(way.mul(middle)))), () => {
            hit.assign(middle);
          }).Else(() => {
            before.assign(middle);
          });
        }
        Break();
      });
      If(veil.greaterThan(0).and(there.greaterThan(veil.add(0.5))).and(there.greaterThan(here.w)), () => {
        hit.assign(next);
        Break();
      });
      veil.assign(there);
    }).Else(() => {
      veil.assign(0);
      clear.assign(next);
    });
    before.assign(next);
  });
  const middle: any = start.add(way.mul(hit)).toVar();
  const lift: any = hit.div(aim.w.max(0.2)).toVar();
  const sum: any = vec4(0).toVar();
  const count: any = float(0).toVar();
  const most: any = smear.mul(-4.5).add(6);
  for (let n = 0; n < TOUCHES; n++) {
    const t: any = spread.add(n).div(TOUCHES / 2).sub(1);
    const at: any = middle.add(vec2(0, t.mul(select(t.greaterThan(0), smear.mul(0.13).min(ray.y.mul(0.87)), smear.mul(0.13))).mul(lift))).clamp(0.001, 0.999).toVar();
    const there: any = deep(at).toVar();
    const fits = step(here.w.mul(0.98), there);
    sum.addAssign(vec4(past.sample(at).level(0).rgb.min(most), 1).mul(fits).mul(step(there, (cameraFar as any).mul(0.98))));
    count.addAssign(fits);
  }
  sum.addAssign(vec4(past.sample(start.add(way.mul(clear))).level(0).rgb.min(most), 1).mul(step(count, 0.5)));
  const seen: any = sum.div(count.max(1)).mul(step(0.02, aim.w)).toVar();
  const beside = float(0.5).sub(floor(screenCoordinate.x).mod(2));
  return seen.add((dFdx(seen) as any).mul(beside).mul(smear));
}

/** The lamps, lanterns and beacons that a mirrored ray passes, as long smears of light. */
function streaks(ray: any, smear: any): any {
  const p: any = positionWorld;
  const q: any = p.xz.sub(ORIGIN);
  const half = CELL / 2;
  const off: any = (mod as any)(q.add(half), CELL).sub(half).toVar();
  const light: any = vec3(0).toVar();
  const level: any = ray.xz.length().max(0.001);
  const heading: any = ray.xz.div(level).toVar();
  const steep: any = ray.y.max(0.002).div(level).toVar();
  const streak = (to: any, high: any, tint: any): any => {
    const near: any = to.length();
    return tint.mul(smoothstep(0.9988, 0.99998, heading.dot(to.div(near)))).mul(exp(abs(steep.sub(high.div(near))).mul(-5).sub(near.mul(0.02)))).mul(2.2);
  };
  If(mood.flash.r.add(mood.flash.b).greaterThan(0.01), () => {
    for (const lamp of mood.beacons) light.addAssign(streak((lamp as any).xz.sub(p.xz), (lamp as any).y.sub(p.y), (mood.flash as any).mul(4)));
  });
  const flight: any = float(LAMP_Y).div(steep.max(0.04));
  const row = (from: any, ahead: any, first: number, to: (along: any) => any) => {
    const over: any = from.add(ahead.mul(flight)).sub(first + half).div(CELL).toVar();
    for (const k of [0, 1]) {
      const post: any = floor(over).add(k);
      light.addAssign(streak(to(post.mul(CELL).add(first + half).sub(from)), float(LAMP_Y), vec3(1, 0.68, 0.36)).mul(smoothstep(1, 0.5, abs(over.sub(post)))).mul(mood.power));
    }
  };
  If(abs(off.x).lessThan(11), () => {
    for (const [across, along] of LAMPPOSTS.slice(0, 3)) row(q.y, heading.y, along, (far) => vec2(off.x.negate().add(across), far));
  });
  If(abs(off.y).lessThan(11), () => {
    for (const [across, along] of LAMPPOSTS.slice(0, 3)) row(q.x, heading.x, -along, (far) => vec2(far, off.y.negate().add(across)));
  });
  If(mood.festival.greaterThan(0.01), () => {
    const flown: any = ray.xz.mul(p.y.negate().add(LANTERN_Y).div(ray.y.max(0.02))).toVar();
    const over: any = off.add(flown);
    const there: any = (mod as any)(q.add(flown), CELL).sub(half);
    const blur = smoothstep(8, 70, p.distance(cameraPosition)).max(smear.mul(0.85));
    const cover: any = float(0.11).div(ray.y.max(0.02)).add(0.14).min(1);
    const rows = (across: any, along: any) => {
      const silk = smoothstep(0.32, 0.05, abs(across.div(LANTERN_GAP).add(0.5).fract().sub(0.5)));
      light.addAssign((vec3(SILK) as any).mul(mix(silk, float(0.3), blur)).mul(cover).mul(smoothstep(smear.mul(2).add(5.8), smear.mul(-2.4).add(5.2), abs(across))).mul(smoothstep(smear.mul(3).add(20), smear.mul(-7).add(17), abs(along))).mul(exp(flown.length().mul(-0.012))).mul(3));
    };
    If(abs(off.x).lessThan(11), () => {
      rows(over.x, there.y);
    });
    If(abs(off.y).lessThan(11), () => {
      rows(over.y, there.x);
    });
  });
  return light.mul(mood.night).mul(smear.mul(-0.6).add(1));
}

/** What wet ground mirrors, houses, people and lamps, and how much of the sky they hide. Still water shows it all sharply where `rough` is 0, and a wet road smears it where that is 1. In a plain picture there is only a sheen of the sky. */
const mirror = (rough: any) => Fn((builder: any) => {
  const light: any = vec4(0).toVar();
  If(mood.wet.greaterThan(0.01), () => {
    const look: any = positionWorld.sub(cameraPosition).normalize().toVar();
    if (builder.context.plain) {
      light.assign(vec4(skyLight(vec3(look.x, 0.4, look.z).normalize(), 6).mul(look.y.add(1).pow(4)).mul(0.22), 0));
      return;
    }
    const smear: any = float(rough).toVar();
    const bounced = (n: any): any => {
      const ray: any = reflect(look, n);
      return vec3(ray.x, ray.y.max(0.02), ray.z).normalize().toVar();
    };
    const ray = bounced(normalWorld);
    const seen: any = met(bounced((mix as any)(normalWorld, vec3(0, 1, 0), smear.mul(0.75)).normalize()), smear);
    const bend: any = float(1).sub(look.negate().dot(normalWorld).max(0)).pow(4).mul(0.7).add(0.03);
    light.assign(vec4(seen.rgb.add(streaks(ray, smear)).mul(bend), seen.a));
  });
  return light;
})().toVar();

/** Light from the houses in wet ground that shines by `amount`, and how open that ground is to the sky it mirrors. */
export function mirrored(amount: any, rough: any = float(1)) {
  const seen: any = mirror(rough);
  return { light: seen.rgb.mul(amount), open: seen.a.mul(amount).mul(0.85).oneMinus() };
}

/** Marks a material that mirrors: what hides the sky from the mirror does not darken the ground under the water. */
export function drenched<M extends THREE.NodeMaterial>(m: M) {
  m.setupLightingModel = () => {
    const light: any = new THREE.PhysicalLightingModel();
    const { indirectDiffuse } = light;
    light.indirectDiffuse = (builder: any) => {
      const { ambientOcclusion } = builder.context;
      builder.context.ambientOcclusion = float(1);
      indirectDiffuse.call(light, builder);
      builder.context.ambientOcclusion = ambientOcclusion;
    };
    return light;
  };
  return m;
}

/** What a window mirrors by day: the houses across the street, lit where the low sun clears the roofs behind you, and the sky above them. */
const glazing = (glass: any) => Fn((builder: any) => {
  if (builder.context.plain) return vec3(0);
  const light: any = vec3(0).toVar();
  If(glass, () => {
    const p: any = positionWorld;
    const n: any = normalWorldGeometry;
    const pane: any = floor(p.mul(1.7));
    const warp: any = vec3(dice(pane), dice(pane.add(40)), dice(pane.add(80))).sub(0.5).mul(0.035);
    const look: any = p.sub(cameraPosition).normalize();
    const ray: any = reflect(look, n.add(warp).normalize()).toVar();
    const across = CELL - LOT * 2;
    const reach: any = float(across).div(ray.dot(n).max(0.03)).toVar();
    const hit: any = p.add(ray.mul(reach)).toVar();
    const far: any = select(abs(n.x).greaterThan(0.5), hit.z, hit.x).div(4.37);
    const lot: any = vec3(floor(far), floor(hit.xz.dot(n.xz).div(8)), n.x.add(n.z.mul(2)));
    const own: any = dice(lot);
    const holes = step(4.4, hit.y).mul(smoothstep(0.48, 0.3, abs(far.fract().sub(0.5)))).mul(-0.55).add(1);
    const facing: any = n.negate().dot(mood.sunDir).max(0.001);
    const sunlit = smoothstep(-1.5, 1.5, hit.y.sub(11).add(mood.sunDir.y.mul(across).div(facing)));
    const wall = mix(vec3(0.5, 0.42, 0.3), vec3(0.34, 0.42, 0.4), own).mul(holes);
    const houses = wall.mul(skyLight(vec3(0, 1, 0), 7).mul(0.6).add(mood.sunLight.mul(facing).mul(sunlit).div(Math.PI)));
    const covered = smoothstep(0.25, -0.25, hit.y.sub(own.mul(9)).sub(8)).mul(smoothstep(160, 60, reach));
    const bend: any = float(1).sub(look.negate().dot(n).max(0)).pow(5).mul(0.9).add(0.09);
    light.assign(mix(skyLight(ray, 2).mul(skyView.seen), houses.mul(mood.night.oneMinus()), covered).mul(bend));
  });
  return light;
})();

/** How many metres of level ground lie between this point of the picture and the next. */
export const coarseness = (): any => {
  const at: any = positionWorld.xz;
  return (dFdx(at) as any).length().max((dFdy(at) as any).length());
};

/** Rings that rain drops draw on wet ground: a slope to add to its normal, and how many of them are too fine to be seen from here. */
export const ripples = Fn((builder: any) => {
  if (builder.context.plain) return vec3(0);
  const slope: any = vec2(0).toVar();
  const lost: any = float(0).toVar();
  If(mood.rain.greaterThan(0.05), () => {
    lost.assign(smoothstep(0.012, 0.035, coarseness()));
    for (const [size, pace] of [[2.6, 1.5], [3.7, 1.9]]) {
      const q: any = (positionWorld as any).xz.mul(size).add(size * 7);
      const cell: any = floor(q);
      const beat: any = (time as any).mul(pace).add(dice(vec3(cell, 3)));
      const turn = floor(beat);
      const middle = vec2(dice(vec3(cell, turn.mul(2.3))), dice(vec3(cell, turn.mul(3.1).add(50)))).mul(0.5).add(0.25);
      const away: any = q.sub(cell).sub(middle);
      const wide: any = away.length();
      const ring: any = wide.sub(beat.fract().mul(0.42));
      slope.addAssign(away.div(wide.max(0.01)).mul(sin(ring.mul(60)).mul(smoothstep(0.09, 0, abs(ring))).mul(beat.fract().oneMinus())));
    }
  });
  return vec3(slope.mul(lost.oneMinus()).mul(0.2), lost).mul(mood.rain);
})();

/** Plain lit material for everything without a photographed surface. */
export const solid = ({ side = THREE.FrontSide, roughness = 0.82 }: { side?: THREE.Side; roughness?: number } = {}) =>
  new THREE.MeshStandardNodeMaterial({ side, roughness });

const WHITE = new THREE.Color(1, 1, 1);
const GOLDEN = 0.618034;
const seenNow = uniform(new THREE.Matrix4()).setGroup(renderGroup);
const seenBefore = uniform(new THREE.Matrix4()).setGroup(renderGroup);

/** Marks the material of things that never move: how far they shift in the picture follows from the camera alone, which spares every corner of theirs two positions. */
export function rooted<M extends THREE.NodeMaterial>(m: M) {
  const at: any = vec4(positionWorld, 1);
  const [now, before]: any[] = [seenNow.mul(at), seenBefore.mul(at)];
  m.mrtNode = mrt({ velocity: vec4(now.xy.div(now.w).sub(before.xy.div(before.w)), 0, 1) });
  return m;
}

/** Noise from pixel to pixel that also turns from frame to frame, so that frames laid over each other smooth it out. */
const restless: any = interleavedGradientNoise(screenCoordinate.xy).add(float(frameId.mod(uint(64))).mul(GOLDEN)).fract();

/** The pictures of bends call up the way out of the top edge, while these textures are read from the top down. */
const embossed = (picture: any) => normalMap(picture, vec2(1, -1));

/** A value that each mesh may carry in its userData. */
const own = (key: string, rest: unknown): any => (uniform(rest as any) as any).onObjectUpdate(({ object }: any) => object?.userData[key] ?? rest);

/** Lets a mesh dissolve: `here` in its userData goes from 0, gone, to 1, solid. Whatever comes right up to the camera dissolves by itself. */
const present = () => restless.lessThan(own('here', 1).mul(smoothstep(0.8, 1.5, (positionView as any).length())));

/** Skin and cloth fold over themselves in the crook of an arm: whatever is seen from behind there but still points at the camera is lit as the outside. */
function creased(way: any) {
  const out: any = normalViewGeometry;
  return select((frontFacing as any).not().and(out.dot(positionViewDirection).greaterThan(0)), reflect(way, out), way);
}

/** Nothing else on a person is as smooth as an eye. A real one curves more tightly than its model, so it glints less. */
const EYE = 0.14;
const GLINT = 0.3;

/** Skin, cloth and hair of one person: `look` holds roughness, metal, how much of the `dye` in the mesh's userData a point takes, and how freely it flaps with `wind`. */
export function clothMaterial(map: THREE.Texture, bump: THREE.Texture, crowd = false) {
  const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, alphaTest: 0.5 });
  const look: any = attribute('look', 'vec4');
  const dye: any = crowd ? attribute('dye', 'vec3') : own('dye', WHITE);
  const image = photo(map);
  m.colorNode = vec4(image.rgb.mul(mix(vec3(1), dye, look.z)), image.a);
  m.normalNode = creased(embossed(photo(bump)));
  m.roughnessNode = look.x;
  m.metalnessNode = look.y;
  m.emissiveNode = (m.colorNode as any).rgb.mul(lamplight);
  m.specularIntensityNode = mix(float(GLINT), float(1), step(EYE, look.x));
  if (crowd) return m;
  m.maskNode = present();
  const rest: any = positionGeometry;
  const wind = own('wind', 0);
  const ripple = (t: any) => sin(rest.y.mul(27).add(t.mul(21)).add(rest.x.mul(9))).mul(0.45).add(sin(rest.y.mul(15).sub(t.mul(13)).add(rest.x.mul(-16))).mul(0.55));
  const blown = (t: any) => (normalLocal as any).mul(look.w.mul(wind).mul(ripple(t).mul(0.013).add(0.02)));
  m.positionNode = Fn((builder: any) => {
    if (builder.needsPreviousData()) positionPrevious.addAssign(blown((time as any).sub(deltaTime)));
    return (positionLocal as any).add(blown(time));
  })();
  return m;
}

/** Stands a copy where its `place` and `size` say. Only the camera and the wind count as motion, so copies can change places in the buffer. */
const stand = (wind: (at: any, t: any, air: any) => any = (at) => at) =>
  Fn((builder: any) => {
    const place: any = attribute('place', 'vec4');
    const size: any = attribute('size', 'vec3');
    const c: any = cos(place.w);
    const s: any = sin(place.w);
    const turned = (v: any) => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));
    normalLocal.assign(turned((normalLocal as any).div(size)).normalize());
    const at: any = turned((positionLocal as any).mul(size)).add(place.xyz).toVar();
    if (builder.needsPreviousData()) positionPrevious.assign(wind(at, (time as any).sub(deltaTime), (mood.wind as any).zw));
    return wind(at, time, (mood.wind as any).xy);
  })();

/** Draws a material on copies that stand where their `place` and `size` say. */
export function placed<M extends THREE.NodeMaterial>(m: M) {
  m.positionNode = stand();
  return rooted(m);
}

/** The vehicles' picture sheet. The player's number plate is the first of eight in a column, and everyone else takes the upper line of one of the others and the lower line of another. */
function plated(map: THREE.Texture, seed: any) {
  const at: any = uv();
  const lines: any = varying((floor((vec2(hash(seed), hash(seed.add(97))) as any).mul(7)) as any).add(1).div(8));
  const plate = step(0.49, at.x).mul(step(at.y, 0.126));
  return texture(map, at.add(vec2(0, mix(lines.x, lines.y, step(0.0625, at.y)).mul(plate)))).grad(dFdx(at).mul(exp2(finer)), dFdy(at).mul(exp2(finer)));
}

/** The lamps' light on a thing. Polished metal mirrors its surroundings instead of scattering light. */
const lit = (rough: any, metal: any): any => (lamplight as any).mul(metal.mul(rough.clamp(0, 1).oneMinus().pow(2)).oneMinus());

/** Lacquer, chrome, rubber and glass of vehicles: `tone` holds colour and how open a point is to the sky, `look` roughness, metal, how much of the `dye` it takes and how much it shines. */
export function machineMaterial(map: THREE.Texture, use: 'one' | 'many' | 'parked') {
  const m = new THREE.MeshStandardNodeMaterial();
  if (use === 'parked') placed(m);
  const look: any = attribute('look', 'vec4');
  const tone: any = attribute('tone', 'vec4');
  const dye: any = use === 'one' ? own('dye', WHITE) : attribute('dye', 'vec3');
  const at: any = positionGeometry;
  const low: any = smoothstep(0.62, 0.02, positionWorld.y);
  const speck: any = soft(at.mul(23)).mul(0.5).add(soft(at.mul(7)).mul(0.5));
  const dust = low.mul(speck.mul(0.5).add(0.42)).clamp(0, 1).mul(0.62);
  const lot: any = attribute('place', 'vec4');
  const image: any = use === 'one' ? photo(map) : plated(map, use === 'many' ? float(instanceIndex).add(dye.x.mul(4096)) : lot.x.mul(7).add(lot.z.mul(13)).abs());
  const paint: any = tone.rgb.mul(image.rgb).mul(mix(vec3(1), dye, look.z));
  const film = dust.mul(look.y.mul(0.5).oneMinus());
  m.colorNode = mix(paint, vec3(0.17, 0.135, 0.1), film).mul(tone.w.mul(0.45).add(0.55));
  m.roughnessNode = look.x.add(speck.mul(0.07)).add(dust.mul(0.55)).clamp(0.03, 1);
  m.metalnessNode = look.y.mul(film.oneMinus());
  m.aoNode = tone.w;
  const lamp = mix(own('brake', 0).mul(4).add(mood.night.mul(1.4)).add(0.16), mood.night.mul(7).add(0.05), step(0.8, look.w));
  const bulb = (normalView as any).dot(positionViewDirection).max(0).pow(3).mul(1.1).add(0.35);
  m.emissiveNode = tone.rgb.mul(look.w).mul(use === 'parked' ? float(0) : lamp.mul(bulb)).add((m.colorNode as any).mul(lit(look.x, look.y)));
  return m;
}

/** Branches swing slowly in the wind and leaves shake on them. The stronger it blows, the wilder they do and the further they lean with it. */
function breeze(at: any, t: any, air: any) {
  const loose: any = (attribute('look', 'vec4') as any).z;
  const force: any = air.length();
  const beat: any = t.mul(1.1).add(at.x.mul(0.21)).add(at.z.mul(0.17));
  const swing: any = sin(beat).mul(0.6).add(sin(beat.mul(2.3).add(1)).mul(0.4)).mul(force.mul(0.018).add(0.045));
  const shake: any = sin(t.mul(7).add(at.x.mul(5)).add(at.y.mul(7))).mul(force.mul(0.0095));
  const lean: any = vec3(air.x, force.mul(-0.15), air.y).mul(0.05);
  return at.add(lean.add(vec3(swing.add(shake), shake.mul(0.7), swing.mul(0.6).sub(shake))).mul(loose));
}

/** A hanging wire is never thinner than about a pixel, so far ones stay whole lines. */
const taut = (at: any) => at.add((normalLocal as any).mul(at.distance(cameraPosition).mul(0.0005)));

/** How bright shop lamps look by day and by night, and how strong a lamp may be to leave a glimmer when the power is out. */
const LAMPS = [0.75, 4.6];
const CANDLES = 1.3;

/** How many times a picture is halved before it is drawn here: far leaves need more cover, or they thin out to nothing. */
function shrunk(map: THREE.Texture) {
  const at: any = uv().mul(vec2(textureSize(texture(map)) as any));
  const [across, down]: any[] = [dFdx(at), dFdy(at)];
  return log2(across.dot(across).max(down.dot(down)).max(1)).mul(0.5).add(finer).max(0);
}

/** How far a flat face is turned towards the camera: 0 is edge-on. */
function faced() {
  const p: any = positionView;
  return (dFdx(p) as any).cross(dFdy(p)).normalize().dot(p.normalize()).abs();
}

/** Everything built along the street. `tone` holds colour and how open a point is to the sky, both as square roots; `look` holds roughness, metal, how much of the `dye` it takes and how much it shines. A negative `lamp` burns only at night. Leaves have no metal: there it marks the picture of a whole twig, whose leaves go out of sight one by one as it turns edge-on. */
export function streetMaterial(map: THREE.Texture, bump: THREE.Texture, use: 'solid' | 'leaf' | 'wire' = 'solid') {
  const leaf = use === 'leaf';
  const m = leaf ? new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, alphaTest: 0.5 }) : new THREE.MeshStandardNodeMaterial();
  const root: any = attribute('tone', 'vec4');
  const tone = root.mul(root);
  const look: any = attribute('look', 'vec4');
  const dye: any = attribute('dye', 'vec3');
  const colour: any = attribute('lamp', 'vec3');
  const lamp = abs(colour).mul(mix(step(0, colour.x).mul(LAMPS[0]), float(LAMPS[1]), mood.night)).mul(mix(step(abs(colour.x), float(CANDLES)).mul(0.03), float(1), mood.power));
  const image: any = leaf ? texture(map).bias(finer.sub(0.7)) : photo(map);
  const shape = photo(bump);
  const p: any = positionWorld;
  const speck: any = soft(p.mul(9)).mul(0.5).add(soft(p.mul(2.3)).mul(0.5));
  m.positionNode = leaf ? stand(breeze) : use === 'wire' ? stand(taut) : stand();
  if (use === 'wire') m.castShadowPositionNode = stand();
  const paint = tone.rgb.mul(image.rgb).mul(leaf ? vec3(0.86, 0.78, 0.74) : mix(vec3(1), dye, look.z)).mul(speck.mul(leaf ? 1 : look.y.mul(0.8).oneMinus()).mul(0.16).add(0.97));
  const tilt = shape.xy.mul(2).sub(1);
  const seen = leaf ? mix(float(1), smoothstep(0.25, 0.6, faced().add(tilt.x.add(tilt.y).mul(0.3))), look.y) : null;
  m.colorNode = leaf ? vec4(paint, image.a.mul(shrunk(map).mul(0.1).add(1)).mul(seen)) : paint;
  const frond = vec3(tilt.x, tilt.y.mul(0.6), tilt.x.sub(tilt.y).mul(0.7)).mul(1.7);
  m.normalNode = leaf ? (cameraViewMatrix as any).transformDirection(normalWorldGeometry.add(frond)).normalize() : embossed(vec3(shape.xy, tilt.dot(tilt).oneMinus().max(0).sqrt().mul(0.5).add(0.5)));
  const brushed: any = soft(p.mul(vec3(160, 5, 160))).mul(0.05).mul(look.y);
  m.roughnessNode = leaf ? float(0.82) : shape.z.mul(look.x).add(speck.mul(0.06)).add(brushed).clamp(0.04, 1);
  m.metalnessNode = leaf ? float(0) : look.y;
  m.aoNode = tone.w;
  if (m instanceof THREE.MeshPhysicalNodeMaterial) {
    m.specularIntensityNode = mix(float(1), float(0.15), look.y);
    m.receivedShadowNode = Fn(([shadow]: any) => shadow.mul(0.5)) as any;
    const through = (positionWorld as any).sub(cameraPosition).normalize().dot(mood.sunDir).max(0).pow(2).mul(0.5).add(0.12);
    m.emissiveNode = paint.mul(vec3(1, 1, 0.45)).mul(mood.sunLight).mul(through.mul(tone.w).mul(0.16)).add(paint.mul(lamplight).mul(tone.w.mul(4)));
    return m;
  }
  const bright = tone.rgb.mul(image.rgb).mul(look.w.mul(look.w)).mul(lamp).add(paint.mul(lit(shape.z.mul(look.x), look.y)).mul(tone.w));
  m.emissiveNode = use === 'wire' ? bright : bright.add(glazing(shape.z.lessThan(0.1).and(look.w.greaterThan(0.4))));
  return rooted(m);
}

const [RED, GREEN, BLUE] = [0xff0000, 0x00ff00, 0x0000ff].map((hex) => new THREE.Color(hex));

/** What a parade or the police bring along. The picture holds shares of three colours, which a mesh may change as `main`, `trim` and `pale`; `tone` holds colour and how open a point is to the sky, `look` roughness, metal, how freely a point swings (1 is a flag that flies along -z from its pole) and how much it shines. Hair has short normals and is lit alike on both faces. Cloth that is worked out anew for every frame also says where it was `before`. */
export function eventMaterial(map: THREE.Texture, bump: THREE.Texture) {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, alphaTest: 0.5 });
  const look: any = attribute('look', 'vec4');
  const tone: any = attribute('tone', 'vec4');
  const image = photo(map);
  const shape = photo(bump);
  const hair: any = (normalGeometry as any).length().lessThan(0.75);
  const paint: any = tone.rgb.mul(own('main', RED).mul(image.r).add(own('trim', GREEN).mul(image.g)).add(own('pale', BLUE).mul(image.b))).mul(select(hair, float(1.5), select(frontFacing.or(look.z.greaterThan(0.9)), float(1), float(0.4)))).min(0.7);
  const tilt = shape.xy.mul(2).sub(1);
  const p: any = positionGeometry;
  const swing = (t: any) => vec3(sin(t.mul(9).add(p.x.mul(31)).add(p.y.mul(17))), sin(t.mul(11).add(p.z.mul(29))).mul(0.6), cos(t.mul(8).add(p.y.mul(23)).add(p.x.mul(19)))).mul(look.z.mul(0.008));
  const along = p.z.negate();
  const roll = (t: any) => along.mul(6.5).sub(t.mul(7.5)).add(p.y.mul(1.6));
  const flutter = (t: any): any => sin(roll(t)).mul(along).mul(0.13).add(sin(roll(t).mul(2.3).add(1)).mul(along).mul(0.03));
  const moved = (at: any, t: any) => at.add(select(look.z.greaterThan(0.9), vec3(flutter(t), 0, 0), swing(t)));
  m.maskNode = present();
  m.positionNode = Fn((builder: any) => {
    const bent: any = cos(roll(time)).mul(along).mul(0.13 * 6.5).add(sin(roll(time)).mul(0.13));
    normalLocal.assign(select(look.z.greaterThan(0.9), vec3(1, 0, bent).normalize().mul((normalLocal as any).x.sign()), normalLocal));
    if (builder.needsPreviousData()) positionPrevious.assign(moved(builder.hasGeometryAttribute('before') ? attribute('before', 'vec3') : positionLocal, (time as any).sub(deltaTime)));
    return moved(positionLocal, time);
  })();
  m.colorNode = vec4(paint, image.a.mul(shrunk(map).mul(0.1).add(1)));
  m.normalNode = select(hair, (cameraViewMatrix as any).transformDirection(normalWorldGeometry), embossed(vec3(shape.xy, tilt.dot(tilt).oneMinus().max(0).sqrt().mul(0.5).add(0.5))));
  m.roughnessNode = shape.z.mul(look.x).clamp(0.04, 1);
  m.metalnessNode = look.y.mul(image.g);
  m.aoNode = tone.w;
  m.emissiveNode = paint.mul(lit(shape.z.mul(look.x), look.y.mul(image.g)).mul(tone.w).add(look.w.mul(mood.night.mul(6).add(0.12))));
  return m;
}

/** A signboard: both big faces show one picture of the sheet, and the box lights up at night. */
export function boardMaterial(map: THREE.Texture) {
  const m = solid();
  const cell: any = attribute('cell', 'vec4');
  const face: any = step(0.5, abs(normalGeometry.z));
  const image = photo(map, cell.xy.add(uv().mul(cell.zw)));
  const p: any = positionWorld;
  const grime: any = soft(p.mul(vec3(3, 0.6, 3))).mul(0.5).add(soft(p.mul(1.1)).mul(0.5));
  m.colorNode = mix(vec3(0.16, 0.165, 0.17), image.rgb.mul(grime.mul(0.22).add(0.86)), face);
  m.roughnessNode = mix(float(0.5), grime.mul(0.2).add(0.42), face);
  m.emissiveNode = image.rgb.mul(face).mul(attribute('glow', 'float')).mul(mood.night).mul(mood.power).mul(1.35).add((m.colorNode as any).mul(lamplight));
  return m;
}

/** The water of a fountain: level in its bowls, and torn into streams where it falls. Frames laid over each other make those look clear. */
export function fallsMaterial(layered: boolean) {
  const m = placed(solid({ side: THREE.DoubleSide }));
  const p: any = positionGeometry;
  const level: any = step(0.9, (normalGeometry as any).y);
  const way: any = p.xz.normalize();
  const run = (size: number, pace: number): any => soft(vec3(way.x.mul(size), p.y.mul(1.3).add((time as any).mul(pace)), way.y.mul(size)));
  const torn: any = run(8, 2.3).mul(0.55).add(run(21, 3.6).mul(0.65)).add(0.42);
  const wave = (turn: number): any => soft(vec3(p.x.mul(5), (time as any).mul(1.3).add(turn), p.z.mul(5))).mul(0.16);
  const still = (cameraViewMatrix as any).transformDirection(vec3(wave(0), 1, wave(40)).normalize());
  m.maskNode = level.greaterThan(0.5).or((layered ? restless.mul(0.8).add(0.1) : float(0.45)).lessThan(torn));
  m.colorNode = mix(vec3(0.62, 0.68, 0.7), vec3(0.02, 0.042, 0.04), level);
  m.normalNode = select(level.greaterThan(0.5), still, normalView);
  m.roughnessNode = mix(float(0.3), float(0.06), level);
  m.emissiveNode = (m.colorNode as any).mul(lamplight);
  return m;
}

/** Unlit translucent material for markers, water and weather. */
export function glow(color: number, opacity = 1, extra: Partial<THREE.MeshBasicNodeMaterialParameters> = {}) {
  const m = new THREE.MeshBasicNodeMaterial({ color, transparent: true, opacity, depthWrite: false, fog: false, ...extra });
  m.mrtNode = mrt({ velocity: vec4(0) });
  return m;
}

/** Marks something see-through that is gone a moment later, like a drop of rain: as far as it covers the picture, the frames before count for nothing. */
function fleeting(m: THREE.MeshBasicNodeMaterial) {
  m.blending = THREE.CustomBlending;
  m.blendSrcAlpha = THREE.ZeroFactor;
  m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  m.mrtNode = mrt({ velocity: vec4(0, 0, 0, m.opacityNode as any) });
}

/** How the skies in public/art/sky are stored: see tools/art/skies.py. */
const SKY_TOP = 24;
const SKY_TALL = 0.56;
const SKY_WIDE = 4096;
const skyPicture = texture(new THREE.DataTexture(new Uint8Array([90, 90, 90, 255]), 1, 1));
const skyView = { turn: uniform(0), lift: uniform(1), light: uniform(1), rain: uniform(new THREE.Color()), seen: uniform(1), halved: uniform(0) };
/** How much of the sky's light reaches the lens by day and by night, as through a graduated filter, so that clouds keep their shape above a shaded street. */
const FILTER = [0.8, 0.55];
/** The paint of an average house front. */
const FRONT = new THREE.Vector3(0.5, 0.47, 0.38);
skyPicture.value.needsUpdate = true;

/** How many times brighter lightning makes the sky. */
const BOLT = 2.2;

/** The light that comes from one direction of the photographed sky; `blur` picks a softer copy. */
function skyLight(dir: any, blur: number) {
  const height: any = asin(dir.y.clamp(-1, 1));
  const at = vec2(atan(dir.x, dir.z).div(Math.PI * 2).add(skyView.turn), float(0.5).sub(height.mul(mix(skyView.lift, float(1), smoothstep(0, 0.9, height))).div(Math.PI)).div(SKY_TALL).clamp(0.002, 0.995));
  const stored: any = (skyPicture as any).sample(at).level(float(blur).sub(skyView.halved).max(0)).rgb;
  const squeezed = stored.mul(stored).div(1 + 1 / SKY_TOP);
  const light = squeezed.div(squeezed.x.max(squeezed.y).max(squeezed.z).oneMinus()).mul(skyView.light);
  return (mix(light, skyView.rain.mul(light.dot(vec3(0.3, 0.5, 0.2)).mul(0.5).add(skyView.light.mul(0.16))), mood.rain.mul(0.9)) as any).mul(mood.bolt.mul(BOLT).add(1));
}

/** The colour of lit air along a direction: the sky just above the horizon there, greyed by dust and warmer toward the sun. */
export function air(dir: any) {
  const day: any = mood.night.oneMinus();
  const toward: any = dir.dot(mood.sunDir).max(0);
  const sky: any = skyLight(vec3(dir.x, 0.05, dir.z).normalize(), 5).mul(skyView.seen);
  const dusty = mix(sky, vec3(sky.dot(vec3(0.3, 0.5, 0.2))).mul(mood.dust), day.mul(0.55));
  return dusty.mul(mix(mix(vec3(0.92, 0.97, 1.05), vec3(1), day), mood.blaze, toward.pow(3).mul(day)));
}

/** Stands two rows of far towers in the haze at the foot of the sky, with some windows lit at night. */
const skyline = (dir: any, sky: any): any => Fn((builder: any) => {
  if (builder.context.plain) return sky;
  const around: any = atan(dir.x, dir.z).div(Math.PI * 2).add(0.5);
  const misty: any = exp(mood.density.mul(-900)).oneMinus();
  const rows = [
    { count: 150, low: 0.026, high: 0.088, clear: 0.2, seed: 3 },
    { count: 210, low: 0.012, high: 0.046, clear: 0.42, seed: 1071 },
  ];
  return rows.reduce((behind: any, { count, low, high, clear, seed }) => {
    const at: any = around.mul(count);
    const own: any = floor(at).add(seed);
    const off: any = at.fract();
    const tall: any = mix(float(low), float(high), hash(own).pow(2.6));
    const wide: any = mix(float(0.28), float(0.5), hash(own.add(500)));
    const cover = smoothstep(tall.add(0.0007), tall.sub(0.0007), dir.y).mul(smoothstep(wide.add(0.018), wide.sub(0.018), off.sub(0.5).abs()));
    const pane = hash(own.mul(97).add(floor(off.mul(10)).mul(13)).add(floor(dir.y.max(0).mul(270)).mul(7)));
    const lamp = vec3(1, 0.66, 0.34).mul(step(0.84, pane)).mul(mood.night).mul(mood.power).mul(clear * 0.5);
    return mix(behind, air(dir).mul(mix(float(1 - clear), float(1), misty.mul(0.6))).add(lamp), cover);
  }, sky);
})();

/** Air that thickens with distance and lies low over the street. Where the city ends to be drawn, nothing is left of it. */
export function haze() {
  const ray: any = (positionWorld as any).sub(cameraPosition);
  const thick: any = exp(ray.length().mul(mood.density).negate()).oneMinus();
  const rim = smoothstep(RIM[0], RIM[1], ray.xz.length().div(mood.reach));
  return fog(air(ray.normalize()), thick.mul(exp((positionWorld.y as any).max(0).mul(-0.01))).min(0.97).max(rim));
}

/** The skies that were asked for last, the newest one at the end, and how many of them stay in memory. */
const skies = new Map<string, Promise<THREE.Texture>>();
const KEPT = 3;

/** Loads the photograph of a sky, unless it is still there. */
export function skyPhoto(name: string) {
  let sky = skies.get(name);
  if (!sky) {
    const t = new THREE.Texture();
    t.flipY = false;
    t.wrapS = THREE.RepeatWrapping;
    sky = dress(t, `sky/${name}`, RANK.skies, focus);
    sky.catch(() => skies.delete(name));
  }
  skies.delete(name);
  skies.set(name, sky);
  return sky;
}

/** Lets go of the skies that nobody has looked at for a while. */
function fold() {
  for (const [name, sky] of [...skies].slice(0, -KEPT)) {
    skies.delete(name);
    void sky.then((t) => t.dispose());
  }
}

/** Fits how softly the sky is drawn to how sharp its photograph is. */
function focus() {
  skyView.halved.value = Math.log2(SKY_WIDE / (skyPicture.value.image as ImageBitmap).width);
}

/** A photographed sky around the city, and the light it casts on everything below. */
export class Sky {
  private dome: THREE.Mesh;
  private room = new THREE.Scene();
  private calm = uniform(SKY_TOP);
  private fronts = uniform(0);
  private town = uniform(0);
  private seen = FILTER[0];
  private baker: THREE.PMREMGenerator;
  private baked: THREE.CubeRenderTarget | null = null;
  private bakedWet = 0;
  private scene: THREE.Scene;
  private renderer: THREE.WebGPURenderer;
  /** Whether there is any light yet. */
  lit = false;
  private shown = '';

  constructor(scene: THREE.Scene, renderer: THREE.WebGPURenderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.baker = new THREE.PMREMGenerator(renderer);
    const dir: any = positionLocal.normalize();
    const flat: any = vec3(dir.x, 0, dir.z).normalize();
    const sunny: any = flat.dot(mood.sunDir).negate().max(0);
    const front: any = (mood.sunLight as any).mul(sunny).mul(this.fronts).div(Math.PI).add(skyLight(vec3(0, 0.8, 0).sub(flat).normalize(), 7).mul(0.7)).mul(FRONT);
    const above = mix(skyline(dir, skyLight(dir, 0).min(this.calm).mul(skyView.seen)), front, smoothstep(0.62, 0.38, dir.y).mul(this.town));
    const ground = mood.sunLight.mul(mood.sunDir.y.max(0)).mul(0.055).add(skyLight(vec3(dir.x, 0.4, dir.z).normalize(), 7).mul(0.2));
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
    m.colorNode = mix(ground, above, smoothstep(-0.04, 0.004, dir.y));
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(420, 48, 32), m);
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    scene.add(this.dome);
  }

  /** Loads and sets the sky for a level, then bakes the light it casts. One that does not load leaves the last one up. */
  async set(level: Level, wet = 0) {
    this.shown = level.sky.picture;
    const picture = await skyPhoto(level.sky.picture).catch(() => skyPicture.value);
    if (this.shown !== level.sky.picture) return;
    const [turn, height] = level.sunAt.map(THREE.MathUtils.degToRad);
    mood.sunDir.value.set(Math.sin(turn) * Math.cos(height), Math.sin(height), Math.cos(turn) * Math.cos(height));
    const { r, g, b } = mood.sunLight.value.setHex(level.sun);
    mood.dust.value.setRGB((r / g) ** 0.4, 1, (b / g) ** 0.4);
    mood.blaze.value.setRGB(1, (g / r) ** 0.6, (b / r) ** 0.6);
    mood.sunLight.value.multiplyScalar(level.sunIntensity);
    mood.density.value = level.haze;
    skyPicture.value = picture;
    fold();
    focus();
    skyView.turn.value = level.sky.sun[0] / 360 - level.sunAt[0] / 360;
    skyView.lift.value = level.sky.sun[1] / level.sunAt[1];
    skyView.light.value = level.sky.light;
    skyView.rain.value.setHex(level.wetSky);
    mood.wet.value = Math.max(wet, level.damp);
    this.fronts.value = level.fronts;
    this.seen = FILTER[+level.night];
    this.bake(wet);
  }

  private bake(wet: number) {
    this.bakedWet = mood.rain.value = wet;
    this.lit = true;
    if (drawsPlainly(this.renderer)) return;
    this.calm.value = 5;
    skyView.seen.value = 1;
    this.town.value = Math.sign(this.fronts.value);
    this.room.add(this.dome);
    this.dome.position.set(0, 0, 0);
    this.baked = this.baker.fromScene(this.room, 0.02, 1, 900, { renderTarget: this.baked });
    this.scene.add(this.dome);
    this.calm.value = SKY_TOP;
    skyView.seen.value = this.seen;
    this.town.value = 0;
    this.scene.environment = this.baked.texture;
  }

  /** Bakes the light once more, because what is not ready to be drawn yet is missing from it. */
  again() {
    this.bake(this.bakedWet);
  }

  /** Thickens the air in the rain and follows a change of weather with new light. */
  weather(level: Level, wet: number) {
    mood.wet.value = Math.max(wet, level.damp);
    mood.rain.value = wet;
    mood.density.value = level.haze * (1 + wet * 0.9);
    if (this.lit && Math.abs(wet - this.bakedWet) > 0.6) this.bake(Math.round(wet));
  }

  follow(p: THREE.Vector3) {
    this.dome.position.set(p.x, 0, p.z);
  }
}

/** What flies through the air: dry leaves, blossom, leaves that the storm tears off, or confetti. Each has two colours, a share of all the pieces, a way to catch the lamps, a breadth and a length, and how many metres the cloud of them measures. */
const FLYING = {
  leaves: { tints: [0xc8622a, 0xd9a441], share: 0.09, shine: 1, scale: [1, 1], room: 44 },
  blossom: { tints: [0xf0b62a, 0xf09cb2], share: 0.45, shine: 1, scale: [1.3, 1.1], room: 44 },
  torn: { tints: [0x3f5a1e, 0x7d7a2c], share: 0.21, shine: 1, scale: [1, 1], room: 44 },
  confetti: { tints: [0xf0201c, 0xffd21e], share: 1, shine: 5, scale: [2.5, 1.25], room: 25 },
};
export type Litter = keyof typeof FLYING;

/** Leaves and petals that drift past the camera and catch the light. */
export class Petals {
  private mesh: THREE.InstancedMesh;
  private tints = FLYING.leaves.tints.map((hex) => uniform(new THREE.Color(hex)));
  private shine = uniform(1);
  private scale = uniform(new THREE.Vector2(1, 1));
  private room = uniform(FLYING.leaves.room);
  /** The share of them that flies. */
  private fill = uniform(1);

  constructor(scene: THREE.Scene, count: number) {
    const shape = new THREE.Shape();
    shape.moveTo(0, -0.05);
    shape.quadraticCurveTo(0.032, 0, 0, 0.055);
    shape.quadraticCurveTo(-0.032, 0, 0, -0.05);
    const m = solid({ side: THREE.DoubleSide });
    const i = float(instanceIndex);
    const seed: any = vec3(hash(i), hash(i.add(711)), hash(i.add(1931)));
    const box: any = vec3(1, 0.34, 1).mul(this.room);
    const half: any = vec3(0.5, 0, 0.5).mul(this.room);
    const ahead: any = (cameraWorldMatrix as any).mul(vec4(0, 0, -1, 0)).xyz;
    const middle: any = vec3(cameraPosition.x, 0, cameraPosition.z).add(vec3(ahead.x, 0, ahead.z).mul(this.room).mul(0.36));
    const size: any = seed.z.mul(0.7).add(0.7).mul(smoothstep(0, 0.03, (this.fill as any).sub(i.mul(0.97 / count))));
    const blown = (t: any, carried: any) => {
      const sway: any = sin(t.mul(0.9).add(seed.x.mul(6.283)));
      const drift: any = vec3(carried.x.add(sway.mul(0.9)), t.mul(seed.z.mul(0.6).add(0.55)).negate(), carried.y.add(sway.mul(0.6)));
      const from: any = (mod as any)(seed.mul(box).add(drift).sub(middle).add(half), box).sub(half);
      const at = from.add(middle);
      const rim: any = max(from.x.abs(), from.z.abs()).div(this.room);
      const seen = smoothstep(1.6, 4.5, at.sub(cameraPosition).length()).mul(smoothstep(0.5, 0.44, rim));
      const spin = vec3(t.mul(seed.x.mul(2).add(1)), t.mul(seed.y.mul(2.4)), seed.z.mul(6.283)) as any;
      return (rotate as any)((positionGeometry as any).mul(vec3(this.scale, 1)).mul(size).mul(seen), spin).add(at);
    };
    m.positionNode = Fn((builder: any) => {
      if (builder.needsPreviousData()) positionPrevious.assign(blown((time as any).sub(deltaTime), (mood.drift as any).zw));
      return blown(time, (mood.drift as any).xy);
    })();
    m.colorNode = mix(this.tints[0], this.tints[1], step(0.6, seed.y));
    m.emissiveNode = (m.colorNode as any).mul(lamplight).mul(this.shine);
    this.mesh = new THREE.InstancedMesh(new THREE.ShapeGeometry(shape, 3), m, count);
    this.mesh.frustumCulled = false;
    const identity = new THREE.Matrix4();
    for (let k = 0; k < count; k++) this.mesh.setMatrixAt(k, identity);
    scene.add(this.mesh);
  }

  /** Chooses what flies, and how much of it. Rain beats dry leaves and petals to the ground. */
  set(what: Litter, fill: number, wet: number) {
    const { tints, share, shine, scale, room } = FLYING[what];
    this.tints.forEach((tint, i) => tint.value.setHex(tints[i]));
    this.shine.value = shine;
    this.scale.value.set(scale[0], scale[1]);
    this.room.value = room;
    this.fill.value = share * fill * (what === 'leaves' || what === 'blossom' ? Math.max(0, 1 - wet * 2.5) : 1);
    this.mesh.visible = this.fill.value > 0;
  }
}

/** Falling rain: thin streaks around the camera, and where drops hit the ground either a ring that spreads over it or a few flecks that jump up. */
export class Rain {
  private meshes: THREE.InstancedMesh[];
  private rush = uniform(new THREE.Vector3());
  private last = new THREE.Vector3();

  constructor(scene: THREE.Scene, count: number) {
    const i = float(instanceIndex);
    const t: any = time;
    const cam: any = vec3(cameraPosition.x, 0, cameraPosition.z);
    const wrap = (at: any, box: number) => (mod as any)(at.sub(cam.xz).add(box / 2), box).sub(box / 2).add(cam.xz);
    const light = (at: any) => air(at.sub(cameraPosition).normalize()).mul(1.5).add(vec3(0.07, 0.075, 0.085));

    const streak = glow(0xffffff, 1, { side: THREE.DoubleSide });
    const seed: any = vec3(hash(i), hash(i.add(3701)), hash(i.add(9133)));
    const speed: any = seed.z.mul(2.5).add(8.5);
    const ground: any = wrap(seed.xy.mul(30).add((mood.drift as any).xy), 30);
    const drop: any = vec3(ground.x, (mod as any)(hash(i.add(577)).mul(14).sub(speed.mul(t)), 14), ground.y).toVar();
    const fall: any = vec3((mood.wind as any).x, speed.negate(), (mood.wind as any).y).sub(this.rush);
    const side: any = fall.normalize().cross(drop.sub(cameraPosition).normalize()).normalize();
    const away: any = drop.sub(cameraPosition).length();
    streak.positionNode = drop.add(fall.mul((positionGeometry as any).y.mul(0.034))).add(side.mul((positionGeometry as any).x.mul(away.mul(0.0036).add(0.005))));
    const edge = (uv().x as any).mul(2).sub(1).abs().oneMinus().mul(sin((uv().y as any).mul(Math.PI)));
    streak.colorNode = light(positionWorld);
    streak.opacityNode = edge.mul(smoothstep(0.7, 3.2, away)).mul(smoothstep(15, 9, away)).mul(mood.rain).mul(0.5);

    const splash = glow(0xffffff, 1, { side: THREE.DoubleSide });
    const beat: any = t.mul(hash(i.add(41)).mul(1.5).add(3)).add(hash(i.add(97)));
    const age: any = beat.fract();
    const turn: any = floor(beat);
    const spot: any = wrap(vec2(hash(i.add(turn.mul(131))), hash(i.add(turn.mul(173)).add(7))).mul(22), 22);
    const off: any = (mod as any)(spot.sub(ORIGIN), CELL).sub(CELL / 2);
    const floorAt: any = select(max(abs(off.x), abs(off.y)).lessThan(LOT + 3), float(0.23), float(0.012));
    const toEye: any = cameraPosition.sub(vec3(spot.x, floorAt, spot.y));
    const right: any = vec3(toEye.z, 0, toEye.x.negate()).normalize();
    const ring: any = (mod as any)(i, 2).lessThan(1);
    const corner: any = positionGeometry;
    const wide: any = select(ring, age.sqrt().mul(0.15).add(0.02), float(0.12));
    splash.positionNode = vec3(spot.x, floorAt, spot.y).add(select(ring, vec3(corner.x, 0, corner.y), right.mul(corner.x).add(vec3(0, corner.y.add(0.5), 0))).mul(wide));
    const at: any = uv().sub(0.5);
    const wave = smoothstep(0.009, 0.001, abs(at.length().sub(0.46)).mul(wide)).mul(age.oneMinus()).mul(0.32);
    const flecks = [0, 1, 2, 3].map((k) => {
      const [out, up]: any[] = [hash(i.add(turn.mul(211)).add(k * 37)).sub(0.5), hash(i.add(turn.mul(157)).add(k * 59 + 11))];
      return smoothstep(0.055, 0.02, at.sub(vec2(out.mul(age).mul(0.9), up.mul(0.7).add(0.5).mul(age).sub(age.mul(age).mul(0.9)).sub(0.45))).length());
    }).reduce((a: any, b: any) => a.max(b));
    splash.colorNode = light(positionWorld);
    splash.opacityNode = select(ring, wave, (flecks as any).mul(age.oneMinus()).mul(0.9)).mul(mood.rain);

    for (const m of [streak, splash]) fleeting(m);

    const quad = new THREE.PlaneGeometry(1, 1);
    const still = new THREE.Matrix4();
    this.meshes = ([[streak, count], [splash, count / 2]] as const).map(([material, n]) => {
      const mesh = new THREE.InstancedMesh(quad, material, n);
      for (let k = 0; k < n; k++) mesh.setMatrixAt(k, still);
      mesh.frustumCulled = false;
      scene.add(mesh);
      return mesh;
    });
  }

  update(camera: THREE.Camera, dt: number) {
    if (dt > 0) this.rush.value.lerp(this.last.subVectors(camera.position, this.last).divideScalar(dt).clampLength(0, 25), 0.3);
    this.last.copy(camera.position);
    for (const m of this.meshes) m.visible = mood.rain.value > 0.04;
  }
}

const LENS = 0.009;
const SHUTTER = 0.4;
const LONGEST = 0.05;
const JUMP = 0.12;
/** Nothing moves this many metres in one frame, so what did has only just appeared there. */
const LEAP = 3;
/** How far apart the taps at a soft shadow edge are, as a share of the shadow picture. */
const SOFT = 0.0008;

/** Gives a light a soft shadow edge without the dots that a standing noise leaves in it. A `simple` lens does not blend frames, so there nine weighted taps make a tent over five points of the shadow picture. */
export function soften(shadow: THREE.LightShadow, simple: boolean) {
  const { x: size } = shadow.mapSize;
  shadow.filterNode = Fn(({ depthTexture, shadowCoord }: any) => {
    const lit = (at: any): any => (texture(depthTexture, at) as any).compare(shadowCoord.z);
    if (!simple) {
      const tap = (i: number) => lit(shadowCoord.xy.add((vogelDiskSample as any)(int(i), int(5), restless.mul(Math.PI * 2)).mul(SOFT)));
      return tap(0).add(tap(1), tap(2), tap(3), tap(4)).div(5);
    }
    const at: any = shadowCoord.xy.mul(size).add(0.5).toVar();
    const base: any = floor(at).toVar();
    const s: any = at.sub(base).toVar();
    const share: any[] = [s.mul(-3).add(4).toVar(), vec2(7), s.mul(3).add(1).toVar()];
    const reach: any[] = [s.mul(-2).add(3).div(share[0]).sub(2.5).toVar(), s.add(3).div(7).sub(0.5).toVar(), s.div(share[2]).add(1.5).toVar()];
    const sum: any = float(0).toVar();
    for (const i of [0, 1, 2]) for (const j of [0, 1, 2]) sum.addAssign(share[i].x.mul(share[j].y).mul(lit(base.add(vec2(reach[i].x, reach[j].y)).div(size))));
    return sum.div(144);
  }) as any;
}

/** How far each point of the picture is from the camera, in metres. */
const metres = (depth: any, { near, far }: THREE.PerspectiveCamera) => (at: any): any => float(near * far).div(float(far).sub(depth.sample(at).r.mul(far - near)));

/** Evens out the grain of the contact shading, but not over the edge of something nearer or farther. */
function calmed(shade: any, away: (at: any) => any) {
  return Fn(() => {
    const here = away(screenUV).toVar();
    const sum: any = vec2(0).toVar();
    for (const x of [-1, 0, 1]) {
      for (const y of [-1, 0, 1]) {
        const at: any = screenUV.add(vec2(x * 3.4, y * 3.4).div(screenSize));
        const near = exp(away(at).sub(here).abs().div(here.mul(0.03).add(0.04)).negate());
        sum.addAssign(vec2(shade.sample(at).r.mul(near), near));
      }
    }
    return sum.x.div(sum.y);
  })();
}

/** Reads between the points of a picture without softening it, by a curve through the four nearest points each way. */
function keenly(image: any, at: any): any {
  const size: any = vec2(image.size()).toVar();
  const spot: any = at.mul(size).toVar();
  const middle: any = floor(spot.sub(0.5)).add(0.5).toVar();
  const f: any = spot.sub(middle).toVar();
  const before = f.mul(f.mul(f.mul(-0.5).add(1)).sub(0.5)).toVar();
  const second = f.mul(f.mul(f.mul(-1.5).add(2)).add(0.5)).toVar();
  const after = f.mul(f).mul(f.mul(0.5).sub(0.5)).toVar();
  const both = before.add(after).oneMinus().toVar();
  const near = middle.add(second.div(both)).div(size).toVar();
  const low = middle.sub(1).div(size).toVar();
  const high = middle.add(2).div(size).toVar();
  const taps: [any, any, any][] = [[near.x, near.y, both.x.mul(both.y)], [near.x, low.y, both.x.mul(before.y)], [low.x, near.y, before.x.mul(both.y)], [high.x, near.y, after.x.mul(both.y)], [near.x, high.y, both.x.mul(after.y)]];
  const sum = taps.map(([x, y, w]) => image.sample(vec2(x, y)).mul(w)).reduce((a, b) => a.add(b));
  return sum.div(taps.map((t) => t[2]).reduce((a, b) => a.add(b))).max(0);
}

/** Brings back the fine detail that smoothing over time takes away, as far as the points next to it leave room for more contrast. */
function crisp(image: any): any {
  const packed = (x: number, y: number): any => {
    const c = image.sample(screenUV.add(vec2(x, y).div(screenSize))).rgb.max(0);
    return c.div(c.add(1)).sqrt().toVar();
  };
  const here = packed(0, 0);
  const around = [packed(0, -1), packed(-1, 0), packed(1, 0), packed(0, 1)];
  const low = around.reduce((a, b) => a.min(b)).min(here).toVar();
  const high = around.reduce((a, b) => a.max(b)).max(here).toVar();
  const room = low.div(high.mul(4).max(0.0001)).min(high.oneMinus().div(low.oneMinus().mul(4))).toVar();
  const sum = around.reduce((a, b) => a.add(b)).toVar();
  const alone = sum.mul(0.25).sub(here).abs().div(high.sub(low).max(0.0001)).g;
  const lobe = room.x.min(room.y).min(room.z).clamp(0, 0.1875).mul(alone.mul(0.5).sub(1)).toVar();
  const c = sum.mul(lobe).add(here).div(lobe.mul(4).add(1)).clamp(0, high.max(0.7)).toVar();
  return c.mul(c).div(c.mul(c).oneMinus());
}

/** Brightness and two tints of a colour, and the colour that belongs to them. */
const tinted = (c: any): any => vec3(c.dot(vec3(0.25, 0.5, 0.25)), c.r.sub(c.b).mul(0.5), c.dot(vec3(-0.25, 0.5, -0.25)));
const plain = (t: any): any => vec3(t.x.add(t.y).sub(t.z), t.x.add(t.z), t.x.sub(t.y).sub(t.z));

/** Rebuilds the full picture out of the frames before it from a street that is drawn with fewer points. The past is read keenly, or everything that moves would grow softer from frame to frame, but it keeps to the colours that are there now. `moved` also says how much nearer a thing has come by itself, or whoever rides along with the camera would pass for someone who has just come into sight. */
function rebuilt(image: any, depth: any, moved: any, camera: THREE.Camera): any {
  const steady: any = taau(image, depth, moved, camera);
  const old = steady._historyTextureNode;
  const track = steady._reprojection;
  const { getHistoryUV, getPreviousDepth } = track;
  let spot: any;
  track.getHistoryUV = (at: any, texel: any) => getHistoryUV.call(track, at, (spot = texel));
  track.getPreviousDepth = (at: any, lens: any) => {
    const [near, far] = [lens.x, lens.y];
    const z: any = perspectiveDepthToViewZ(getPreviousDepth.call(track, at, lens), near, far);
    return viewZToPerspectiveDepth(z.add(moved.load(spot).z), near, far);
  };
  steady._historyTextureNode = {
    size: () => old.size(),
    sample: (at: any) => {
      const size: any = ivec2(image.size());
      const here: any = ivec2((uv() as any).mul(vec2(size)).sub(steady._jitterOffset.add(0.5)).round());
      const around = [-1, 0, 1].flatMap((x) => [-1, 0, 1].map((y) => tinted(image.load(here.add(ivec2(x, y)).clamp(ivec2(0), size.sub(1))).rgb).toVar()));
      const [low, high] = [around.reduce((a, b) => a.min(b)), around.reduce((a, b) => a.max(b))];
      const now: any = (uv() as any).sub(steady._jitterOffset.div(vec2(size)));
      return vec4((mix as any)(image.sample(now).rgb, plain(tinted(keenly(old, at).rgb).clamp(low, high)), moved.sample(now).w), 1);
    },
    set value(picture: THREE.Texture) {
      old.value = picture;
    },
  };
  steady.currentFrameWeight = 0.06;
  return steady.getTextureNode();
}

/** Softens what the lens is not focused on. Sharp things in front do not bleed into the soft street behind them. */
function throughLens(image: any, away: (at: any) => any, focus: any, open: any) {
  const taps = 44;
  const soft = (d: any): any => d.sub(focus).abs().sub(0.9).max(0).div(d).min(1).mul(open);
  return Fn(() => {
    const sum: any = vec4(crisp(image), 1).toVar();
    If(open.greaterThan(0.01), () => {
      const here = away(screenUV).toVar();
      const mine = soft(here).toVar();
      const pixel = float(1).div(screenSize.y.mul(LENS));
      Loop({ start: int(0), end: int(taps), type: 'int', condition: '<' }, ({ i }: any) => {
        const r = float(i).add(0.5).div(taps).sqrt().toVar();
        const turn = float(i).mul(2.39996);
        const at: any = screenUV.add(vec2(cos(turn).mul(screenSize.y).div(screenSize.x), sin(turn)).mul(r.mul(LENS)));
        const d = away(at).toVar();
        const theirs = soft(d);
        const weight = smoothstep(r.sub(pixel), r.add(pixel), select(d.greaterThan(here), theirs.min(mine), theirs));
        sum.addAssign(vec4(image.sample(at).rgb.mul(weight), weight));
      });
    });
    return vec4(sum.rgb.div(sum.a), 1);
  })();
}

/** What follows from where a point stands in the world is worked out for every pixel, because handing it on from every corner of every triangle takes longer. */
const SPARED = overrideNodes(
  (
    [
      [positionView, (cameraViewMatrix as any).mul(vec4(positionWorld, 1)).xyz],
      [positionViewDirection, (cameraViewMatrix as any).mul(vec4((cameraPosition as any).sub(positionWorld), 0)).xyz.normalize()],
      [normalWorldGeometry, (normalViewGeometry as any).transformNormalByInverseViewMatrix(cameraViewMatrix).normalize()],
    ] as [any, any][]
  ).map(([given, worked]) => [given, (builder: any) => (builder.shaderStage === 'fragment' ? worked : given)]),
) as any;

/** Where several samples make up a point, a triangle can touch it without covering its middle. What the corners hand on is then read inside the triangle: past its edge the values run out of all bounds, and far lamps and thin things flash. */
function inside(renderer: THREE.WebGPURenderer) {
  const { backend }: any = renderer;
  const make = backend.createNodeBuilder;
  backend.createNodeBuilder = (...given: unknown[]) => {
    const builder = make.apply(backend, given);
    const hand = builder.getVaryingFromNode;
    builder.getVaryingFromNode = (node: any, name?: any, type = node.getNodeType(builder), way?: any, where?: any) =>
      hand.call(builder, node, name, type, ...(way || /^[iu]/.test(type) ? [way, where] : [THREE.InterpolationSamplingType.PERSPECTIVE, THREE.InterpolationSamplingMode.CENTROID]));
    return builder;
  };
}

/** Has every pipeline made in the background, several at a time: what is not ready yet is left out of the picture instead of holding it up. On WebGL 2 one that nobody needs any more is thrown away only once it is done, or three.js would ask for it for ever. Returns how many are still being made. */
export function patient(renderer: THREE.WebGPURenderer) {
  const { backend, _pipelines }: any = renderer;
  told(backend.isWebGPUBackend === true);
  const { createRenderPipeline, destroyPipeline } = backend;
  backend.createRenderPipeline = (what: unknown, jobs: Promise<unknown>[] | null) => createRenderPipeline.call(backend, what, jobs ?? []);
  backend.destroyPipeline = (made: unknown) => {
    const { programGPU, pipeline } = backend.get(made);
    if (programGPU && !pipeline) requestAnimationFrame(() => backend.destroyPipeline(made));
    else destroyPipeline.call(backend, made);
  };
  return () => [..._pipelines.caches.values()].map((p) => backend.get(p)).filter((made) => !made.pipeline && !made.error).length;
}

/** Resolves once whatever draws has done all that it was given so far. */
export async function idle(renderer: THREE.WebGPURenderer) {
  const { backend }: any = renderer;
  if (backend.isWebGPUBackend) return backend.device.queue.onSubmittedWorkDone();
  const { gl } = backend;
  const end = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  while (gl.getSyncParameter(end, gl.SYNC_STATUS) === gl.UNSIGNALED) await new Promise(requestAnimationFrame);
  gl.deleteSync(end);
}

/** How far the lens follows a street that gets darker or brighter, from 0 to 1, and how bright a street in the sun is, as a power of two. */
const EAGER = 0.45;
const IN_SUN = -2.4;

/** Develops light into the colours of a screen the way film does: with more colour and contrast, and with shade that is never quite black. */
function developed(light: any): any {
  const { rgb }: any = renderOutput(vec4(light, 1), THREE.ACESFilmicToneMapping, THREE.SRGBColorSpace);
  const rich: any = mix(vec3(rgb.dot(vec3(0.3, 0.59, 0.11))), rgb, 1.12);
  return mix(vec3(0.012, 0.014, 0.022), vec3(1, 0.985, 0.955), mix(rich, rich.mul(rich).mul(rich.mul(-2).add(3)), 0.4));
}

/** How bright a plain picture comes out. Nobody meters that one, so the light of the street is guessed: a little from the lamps, some from the sky and most from the sun, even where that is so low that only walls catch it. */
const steadyLight = uniform(1);
const guessed = ({ sky, sunAt, sunIntensity }: Level) => 0.026 + 0.036 * sky.light + 0.062 * sunIntensity * Math.max(0.2, Math.sin(THREE.MathUtils.degToRad(sunAt[1])));

/** What makes every material a plain one. The lamps light the whole street alike there. */
const PLAIN = {
  plain: true,
  ...(overrideNodes([[lamplight, (vec3(SODIUM) as any).mul(mood.power).add((vec3(SILK) as any).mul(mood.festival)).mul(smoothstep(13, 1, positionWorld.y)).mul((normalWorldGeometry.y as any).max(0).mul(0.45).add(0.17)).mul(mood.night)]]) as any).value,
};

/** Whether everything is drawn plainly: straight to the screen, lit at its corners, without shadows and mirrors. */
const drawsPlainly = (renderer: THREE.WebGPURenderer): boolean => (renderer as any).contextNode.value.plain === true;

/** The light where nothing stands in the way: from the sky, from the ground and from the sun. */
const openLight = Fn(() => {
  const n: any = normalWorldGeometry;
  const sky: any = skyLight(vec3(0, 0.7, 0.7), 8);
  const ground = sky.mul(0.3).add(mood.sunLight.mul(mood.sunDir.y.max(0)).mul(0.08));
  return mix(ground, sky, (n.y as any).mul(0.5).add(0.5)).add(mood.sunLight.mul(n.dot(mood.sunDir).max(0)).div(Math.PI));
});
const atCorners: any = varying(openLight());

/** What a headlight throws on this point at night. */
const thrown = (lamp: THREE.SpotLight): any => Fn(() => {
  const light: any = float(0).toVar();
  If(mood.night.greaterThan(0), () => {
    const from: any = lightPosition(lamp);
    const to: any = from.sub(positionWorld).toVar();
    const far: any = to.length().toVar();
    const cone = smoothstep(Math.cos(lamp.angle), 1, to.div(far).dot(from.sub(lightTargetPosition(lamp)).normalize()));
    light.assign(cone.mul(to.div(far).dot(normalWorldGeometry).max(0)).mul(smoothstep(reference('distance', 'float', lamp) as any, 0, far)).mul(reference('intensity', 'float', lamp) as any).div(far.pow(lamp.decay).mul(Math.PI)));
  });
  return vec3(lamp.color.r, lamp.color.g, lamp.color.b).mul(light);
})();

/** Teaches every material the plain way. */
function teach() {
  const every: any = THREE.NodeMaterial.prototype;
  const { setupOutput } = every;
  every.setupOutput = function (builder: any, out: any) {
    const seen: any = setupOutput.call(this, builder, out);
    return builder.context.plain ? vec4(developed(seen.rgb.mul(steadyLight)), seen.a) : seen;
  };
  for (const { prototype } of [THREE.MeshStandardNodeMaterial, THREE.MeshPhysicalNodeMaterial] as any[]) {
    const { setupVariants, setupLighting } = prototype;
    prototype.setupVariants = function (builder: any) {
      if (!builder.context.plain) setupVariants.call(this, builder);
    };
    prototype.setupLighting = function (builder: any) {
      if (!builder.context.plain) return setupLighting.call(this, builder);
      const lamp = builder.lightsNode?.getLights().find((light: any) => light.isSpotLight);
      const open = (this.flatShading ? openLight() : atCorners).mul(this.aoNode ? this.aoNode.mul(0.6).add(0.4) : 1);
      return diffuseColor.rgb.mul(lamp ? open.add(thrown(lamp)) : open).add(this.emissiveNode ?? 0);
    };
  }
}
teach();

/** Final image, as if filmed: contact shadow, a lens that can focus, gets used to the light and takes blue out of the shade, motion blur, glow around bright light, film curve, grain and a soft vignette. The short lens does without the first and the glow, and the bare one without all of it. */
export class Finish {
  readonly lens: Rung['lens'];
  private glare = uniform(0.2);
  private glareFrom = uniform(3);
  private exposure = uniform(1);
  private grain = uniform(0.028);
  /** How fast the lens follows the light of the street. */
  private haste = uniform(1);
  private sunny = uniform(0);
  private shutter = uniform(SHUTTER);
  private focus = uniform(4);
  private open = uniform(0);
  private sight = new THREE.Vector3();
  private camera: THREE.Camera;
  private shoot: () => void;
  /** Whatever holds memory of the graphics chip. */
  private parts: { dispose(): void }[] = [];
  /** Draws the street anew with only this share of the picture's points across, from 0.5 to 1. The rest comes from the frames before. */
  draw: (share: number) => void = () => {};

  constructor(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.Camera, lens: Rung['lens']) {
    this.lens = lens;
    this.camera = camera;
    finer.value = 0;
    const { contextNode }: any = renderer;
    contextNode.value = lens === 'bare' ? PLAIN : {};
    contextNode.needsUpdate = true;
    if (lens === 'bare') {
      renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
      this.shoot = () => renderer.render(scene, camera);
      return;
    }
    const simple = lens === 'short';
    const part = <T extends { dispose(): void }>(made: T) => {
      this.parts.push(made);
      return made;
    };
    if (simple) inside(renderer);
    const scenePass = part(pass(scene, camera, { samples: simple ? 4 : 0 }));
    scenePass.contextNode = SPARED;
    const stride: any = positionWorld.sub((velocity as any).previousModelWorldMatrix.mul(positionPrevious).xyz);
    const nearer = (cameraViewMatrix as any).mul(vec4(stride, 0)).z;
    scenePass.setMRT(mrt({ output, velocity: vec4((vec3(velocity, nearer) as any).mul(step(stride.length(), LEAP)), 1) }).setBlendMode('velocity', new THREE.BlendMode(THREE.MaterialBlending)));
    const moved: any = scenePass.getTextureNode('velocity');
    let image: any = scenePass.getTextureNode('output');
    let whole = image;
    if (!simple) {
      const depth = scenePass.getTextureNode('depth');
      const contact = part(ao(depth, null as any, camera));
      contact.radius.value = 0.9;
      contact.thickness.value = 1.2;
      contact.samples.value = 12;
      contact.useTemporalFiltering = true;
      const away = metres(depth, camera as THREE.PerspectiveCamera);
      const open = calmed(contact.getTextureNode(), away);
      const shaded: any = part(convertToTexture(vec4(image.rgb.mul(mix(float(1), open, smoothstep(2.4, 0.7, image.r))), 1) as any) as any);
      whole = rebuilt(shaded, depth, moved, camera);
      part(whole.passNode);
      image = part(convertToTexture(throughLens(whole, away, this.focus, this.open)) as any);
      this.draw = (share) => {
        for (const each of [scenePass, shaded]) each.setResolutionScale(share);
        contact.resolutionScale = share / 2;
        finer.value = Math.log2(share);
      };
    }
    const last: any = texture(whole.value);
    const size = new THREE.Vector2();
    const copies = ([
      [past, THREE.RGBAFormat, 1, vec4(last.rgb, 1)],
      [away, THREE.RedFormat, simple ? 0 : 1, vec4(metres(texture(scenePass.getTexture('depth')), camera as THREE.PerspectiveCamera)(screenUV))],
    ] as const).map(([node, format, halved, what]) => {
      const target = part(new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, format, depthBuffer: false }));
      const quad = new THREE.QuadMesh(part(new THREE.NodeMaterial()));
      (quad.material as THREE.NodeMaterial).fragmentNode = what as any;
      node.value = target.texture;
      return { target, quad, halved };
    });
    /** How bright the street is, as a power of two on one single point. */
    const light = part(new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));
    const metering = part(new THREE.NodeMaterial());
    metering.transparent = true;
    metering.fragmentNode = Fn(() => {
      const sum: any = vec2(0).toVar();
      Loop({ start: int(0), end: int(64), type: 'int', condition: '<' }, ({ i }: any) => {
        const at: any = vec2(0.7549, 0.5698).mul(float(i).add(hash(frameId).mul(64))).fract();
        const grey: any = last.sample(at).rgb.dot(vec3(0.2126, 0.7152, 0.0722)).clamp(0.001, 60);
        const counts = smoothstep(0.25, 0.55, at.y).mul(0.7).add(0.3);
        sum.addAssign(vec2(log2(grey), 1).mul(counts));
      });
      return vec4(sum.x.div(sum.y).clamp(-6, -1), 0, 0, this.haste);
    })() as any;
    const metered = new THREE.QuadMesh(metering);
    const taps = simple ? 5 : 8;
    const smear = (from: any, reach: number): any => Fn(() => {
      const mine: any = moved.sample(screenUV).xy.mul(vec2(0.5, -0.5)).mul(this.shutter).toVar();
      const speed: any = mine.length().toVar();
      mine.mulAssign(float(LONGEST).div(speed.max(LONGEST)).mul(step(speed, JUMP)).mul(reach));
      const sum: any = vec4(0).toVar();
      Loop({ start: int(0), end: int(taps), type: 'int', condition: '<' }, ({ i }: any) => {
        const at: any = screenUV.add(mine.mul(float(i).add(0.5).div(taps).sub(0.5)));
        const theirs = moved.sample(at).xy.mul(vec2(0.5, -0.5)).mul(this.shutter).length();
        const weight = theirs.add(0.0004).div(speed.add(0.0004)).clamp(0.02, 1);
        sum.addAssign(vec4(from.sample(at).rgb.mul(weight), weight));
      });
      return vec4(sum.rgb.div(sum.a), 1);
    })();
    const filmed = smear(part(convertToTexture(smear(image, 1)) as any), 1 / taps);
    let color: any = filmed.rgb;
    if (!simple) color = color.add(part(bloom(image, this.glare as any, 0.75, this.glareFrom as any)).rgb);
    const opened: any = exp2((texture(light.texture, vec2(0.5) as any) as any).r.mul(-EAGER)).toVar();
    const balance = vec3(0.2, 0, -0.3).mul(opened.div(2 ** (-IN_SUN * EAGER)).sub(1).clamp(0, 0.7)).mul(this.sunny).add(1);
    let graded: any = developed(color.mul(balance).mul(opened).mul(this.exposure));
    const r = (screenUV as any).sub(0.5).mul(vec2(screenSize.x.div(screenSize.y), 1)).length();
    graded = graded.mul(smoothstep(1.35, 0.4, r).mul(0.2).add(0.8));
    if (!simple) graded = (fxaa(part(convertToTexture(vec4(graded, 1) as any) as any)) as any).rgb;
    const speck = hash(floor(screenCoordinate.x).add(floor(screenCoordinate.y).mul(4099)).add(floor(time.mul(24)).mod(89).mul(977))).sub(0.5);
    graded = graded.add(speck.mul(this.grain));
    const pipeline = part(new THREE.RenderPipeline(renderer));
    pipeline.outputColorTransform = false;
    pipeline.outputNode = vec4(graded, 1);
    this.shoot = () => {
      pipeline.render();
      renderer.getDrawingBufferSize(size);
      last.value = whole.value;
      renderer.autoClear = false;
      renderer.setRenderTarget(light);
      metered.render(renderer);
      renderer.autoClear = true;
      if (mood.wet.value > 0.01) for (const { target, quad, halved } of copies) {
        target.setSize(size.x >> halved, size.y >> halved);
        renderer.setRenderTarget(target);
        quad.render(renderer);
      }
      renderer.setRenderTarget(null);
    };
  }

  set(level: Level) {
    this.glare.value = level.night ? 0.4 : 0.06;
    this.glareFrom.value = level.night ? 1 : 3;
    this.exposure.value = level.exposure;
    this.sunny.value = Math.sign(level.fronts);
    steadyLight.value = level.exposure * guessed(level) ** -EAGER;
  }

  /** Focuses the lens on a place; the street behind it is soft at 1 and sharp at 0. */
  aim(camera: THREE.Camera, at: THREE.Vector3, soft: number) {
    camera.getWorldDirection(this.sight);
    this.focus.value = this.sight.dot(at) - this.sight.dot(camera.position);
    this.open.value = soft;
  }

  /** Draws one frame. While the screen is `dark` anyway the lens gets used to the light at once. */
  render(dt: number, dark = false) {
    this.haste.value = dark ? 1 : 1 - Math.exp(dt * -2.2);
    this.camera.updateMatrixWorld();
    seenBefore.value.copy(seenNow.value);
    seenNow.value.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    this.shutter.value = dt > 0 ? SHUTTER * Math.min(2, 1 / 60 / dt) : 0;
    this.shoot();
  }

  dispose() {
    for (const part of this.parts) part.dispose();
  }
}
