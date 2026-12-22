import * as THREE from 'three/webgpu';
import './style.css';
import { buildCity, nodePos } from './city';
import { Bike, Input } from './bike';
import { Traffic } from './traffic';
import { Fares } from './fares';
import { Hud } from './hud';
import { Sfx } from './audio';
import { loadAssets } from './assets';

const SHIFT = 180;
const BEST_KEY = 'honk-saigon-best';

const root = document.querySelector<HTMLElement>('#app')!;
const renderer = new THREE.WebGPURenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
root.appendChild(renderer.domElement);

const SKY = 0xf0b98d;
const scene = new THREE.Scene();
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 50, 210);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 400);
const hemi = new THREE.HemisphereLight(0xfff0d8, 0x5a5560, 1.7);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffd6a0, 2.4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 260 });
scene.add(sun, sun.target);

const assets = await loadAssets();
buildCity(scene, assets);
const input = new Input();
const bike = new Bike(scene, assets);
const traffic = new Traffic(scene, 72, 8, assets);
const fares = new Fares(scene, assets);
const hud = new Hud(root);
const sfx = new Sfx();

const DROPS = 700;
const drops = Array.from({ length: DROPS }, () => new THREE.Vector3((Math.random() - 0.5) * 70, Math.random() * 26, (Math.random() - 0.5) * 70));
const rain = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 1.2, 0.03), new THREE.MeshBasicMaterial({ color: 0xc8dcf0, transparent: true, opacity: 0.5 }), DROPS);
rain.frustumCulled = false;
rain.visible = false;
scene.add(rain);
const DRY = new THREE.Color(SKY);
const WET = new THREE.Color(0x5d6976);
const fog = scene.fog as THREE.Fog;
const sky = scene.background as THREE.Color;
const dropMatrix = new THREE.Matrix4();
let wet = 0;
let raining = false;

function weather(dt: number) {
  const elapsed = SHIFT - clock;
  const want = state === 'play' && elapsed > 65 && elapsed < 125;
  if (want !== raining) {
    raining = want;
    sfx.setRain(raining);
    if (state === 'play') fares.say(raining ? 'Mưa rồi! Rain: the road is slick' : 'Rain is clearing up', 2.4);
  }
  wet += ((raining ? 1 : 0) - wet) * Math.min(1, dt * 0.7);
  sky.lerpColors(DRY, WET, wet);
  fog.color.copy(sky);
  fog.near = 50 - 25 * wet;
  fog.far = 210 - 90 * wet;
  hemi.intensity = 1.7 - 0.7 * wet;
  sun.intensity = 2.4 * (1 - 0.7 * wet);
  rain.visible = wet > 0.05;
  if (!rain.visible) return;
  drops.forEach((d, i) => {
    d.y -= 30 * dt;
    if (d.y < 0) d.y += 26;
    dropMatrix.makeTranslation(camera.position.x + d.x, d.y, camera.position.z + d.z);
    rain.setMatrixAt(i, dropMatrix);
  });
  rain.instanceMatrix.needsUpdate = true;
}

const SPAWN = nodePos(4, 4).add(new THREE.Vector3(-3, 0, 10));
let state: 'title' | 'play' | 'over' = 'title';
let clock = SHIFT;
let best = Number(localStorage.getItem(BEST_KEY) ?? 0);
let orbit = 0;
const rel = new THREE.Vector3();

bike.reset(SPAWN, 0);
hud.showTitle(best);

function start() {
  bike.reset(SPAWN, 0);
  bike.updateCamera(camera, 0, true);
  fares.reset(bike.pos);
  clock = SHIFT;
  state = 'play';
  sfx.start();
  document.body.classList.add('playing');
  hud.play();
}

function end() {
  state = 'over';
  sfx.setEngine(0, false);
  document.body.classList.remove('playing');
  const record = fares.cash > best;
  best = Math.max(best, fares.cash);
  localStorage.setItem(BEST_KEY, String(best));
  hud.showOver(fares.cash, fares.rides, best, record);
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'Enter' && state !== 'play') start();
});
hud.overlay.addEventListener('pointerdown', () => state !== 'play' && start());
hud.touchPad.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
  const key = b.dataset.t as keyof Input['touch'] | 'honk';
  const set = (on: boolean) => (key === 'honk' ? on && (input.honkQueued = true) : (input.touch[key] = on));
  b.addEventListener('pointerdown', (e) => (e.preventDefault(), set(true)));
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, () => set(false));
});

function hudState() {
  const target = fares.target();
  rel.subVectors(target, bike.pos);
  const f = bike.forward(new THREE.Vector3());
  const ahead = rel.x * f.x + rel.z * f.z;
  const right = -rel.x * f.z + rel.z * f.x;
  const riding = fares.phase === 'riding';
  return {
    cash: fares.cash,
    clock,
    goal: riding ? `Take ${fares.name} to ${fares.place}` : `${fares.name} is waving for a ride`,
    arrow: Math.atan2(right, ahead),
    dist: rel.length(),
    fare: riding ? Math.round(fares.meter / 500) * 500 : null,
    rideFrac: riding ? fares.rideLeft / fares.rideLimit : 0,
    ride: riding ? `${Math.ceil(fares.rideLeft)}s left · stop in the green zone` : 'Stop at the orange ring to pick up',
    combo: fares.combo,
    toast: fares.toastTime > 0 ? fares.toast : '',
  };
}

const timer = new THREE.Timer();
renderer.setAnimationLoop((time) => {
  timer.update(time);
  const dt = Math.min(timer.getDelta(), 0.05);

  if (state === 'play') {
    let crashed = bike.update(dt, input, 9 - 6.5 * wet);
    traffic.update(dt, bike);
    crashed = traffic.collide(bike) || crashed;
    if (crashed) {
      fares.onCrash();
      hud.crash();
      sfx.crash();
    }
    if (input.takeHonk()) {
      traffic.honk(bike);
      sfx.honk();
    }
    const ev = fares.update(dt, bike);
    if (ev === 'pickup' || ev === 'drop') sfx.chime(true);
    if (ev === 'fail') sfx.chime(false);
    sfx.setEngine(bike.speed, true);
    clock -= dt;
    bike.updateCamera(camera, dt);
    hud.update(hudState());
    const t = fares.target();
    hud.minimap(bike.pos.x, bike.pos.z, bike.yaw, t.x, t.z, fares.phase === 'riding');
    if (clock <= 0) end();
  } else {
    traffic.update(dt, bike);
    input.takeHonk();
    if (state === 'title') {
      orbit += dt * 0.06;
      camera.position.set(bike.pos.x + Math.sin(orbit) * 70, 38, bike.pos.z + Math.cos(orbit) * 70);
      camera.lookAt(bike.pos.x, 0, bike.pos.z);
    } else bike.updateCamera(camera, dt);
  }

  weather(dt);
  sun.target.position.copy(bike.pos);
  sun.position.set(bike.pos.x + 45, 110, bike.pos.z + 30);
  renderer.render(scene, camera);
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

if (import.meta.env.DEV) Object.assign(window, { game: { bike, traffic, fares, camera, renderer, setClock: (s: number) => (clock = s), get wet() { return wet; }, get state() { return state; } } });
