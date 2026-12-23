import * as THREE from 'three/webgpu';
import './style.css';
import { CELL, nodePos } from './city';
import { buildCity } from './street';
import { Finish, Petals, Sky, glow, mood, paint } from './look';
import { Bike, Input } from './bike';
import { Traffic } from './traffic';
import { Fares, vnd } from './fares';
import { Hud } from './hud';
import { Sfx } from './audio';
import { LEVELS, NIGHT_INDEX, NIGHT_SHIFT, loadNightBest, loadProgress, nightRamp, saveNightBest, saveProgress, starsFor, timeBonus } from './levels';
import { loadAssets } from './assets';
import { NavArrow } from './nav';
import { Chain } from './chain';
import { Run, loadGoals } from './goals';
import { dailyLevel, dailyRng, dayNumber, finishDaily, loadDaily, shareText, startDaily } from './daily';
import { bank, buyUpgrade, choosePaint, loadGarage, paintColor, perks, saveGarage, type UpgradeId } from './garage';
import type { PersonaId } from './personas';
import { StreetEvents } from './events';
import { Net } from './net';
import { Cover } from './ui/cover';
import { Shutter } from './ui/shutter';

type State = 'menu' | 'intro' | 'countdown' | 'play' | 'pause' | 'result';

const coarse = matchMedia('(pointer: coarse)').matches;
if (coarse) document.body.classList.add('touch');
window.addEventListener('touchstart', () => document.body.classList.add('touch'), { once: true, passive: true });

const boot = document.querySelector<HTMLElement>('#boot')!;
const loading = (p: number) => boot.style.setProperty('--p', String(p));
THREE.DefaultLoadingManager.onProgress = (_url, loaded, total) => loading((loaded / Math.max(total, 40)) * 0.8);

const root = document.querySelector<HTMLElement>('#app')!;
root.replaceChildren();
const renderer = new THREE.WebGPURenderer({ antialias: !coarse });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, coarse ? 1.5 : 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
root.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const sky = mood.horizon.value;
sky.setHex(LEVELS[0].sky);
const fog = new THREE.Fog(sky.getHex(), 50, 210);
scene.fog = fog;

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 460);
const hemi = new THREE.HemisphereLight(0xfff0d8, 0x8a6f86, 1.7);
const sun = new THREE.DirectionalLight(0xffd6a0, 2.4);
sun.castShadow = true;
sun.shadow.normalBias = 0.07;
sun.shadow.bias = -0.0004;
sun.shadow.mapSize.setScalar(coarse ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 260 });
scene.add(hemi, sun, sun.target);

const cover = new Cover(root, (id) => {
  sfx.start();
  if (id === 'tuan') sfx.honk();
  else sfx.bark(id as PersonaId, 'happy');
});
const painted = Promise.all(['cloud_0.webp', 'cloud_1.webp', 'cloud_2.webp', 'cover/skyline.webp'].map(paint));
const [assets] = await Promise.all([loadAssets(), renderer.init()]);
loading(0.85);
const city = await buildCity(scene, assets, coarse);
loading(0.92);
const [skyline, ...clouds] = (await painted).reverse();
const heavens = new Sky(scene, clouds, skyline);
const petals = new Petals(scene, coarse ? 90 : 220);
const view = new Finish(renderer, scene, camera, coarse);
const input = new Input();
const bike = new Bike(scene, assets);
const traffic = new Traffic(scene, Math.max(...LEVELS.map((l) => l.traffic)), Math.max(...LEVELS.map((l) => l.cyclos)), assets, coarse);
const fares = new Fares(scene, assets);
const chain = new Chain();
const sfx = new Sfx();
const hud = new Hud(root, onAction, (name) => cover.show(name === 'menu'));
const shutter = new Shutter(root, () => sfx.shutter());
const net = new Net();
const account = net.refresh();
const navArrow = new NavArrow(scene);
const events = new StreetEvents(scene);
const COUNTDOWN = 3;
const LEGEND_KEY = 'honk-saigon-seen-controls';
let legendT = 0;
let firstRide = false;
try {
  firstRide = localStorage.getItem(LEGEND_KEY) !== '1';
} catch {
  firstRide = true;
}

const DROPS = coarse ? 400 : 700;
const drops = Array.from({ length: DROPS }, () => new THREE.Vector3((Math.random() - 0.5) * 70, Math.random() * 26, (Math.random() - 0.5) * 70));
const rain = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 1.2, 0.03), glow(0xe6f2ff, 0.5), DROPS);
rain.frustumCulled = false;
rain.visible = false;
scene.add(rain);
const dry = new THREE.Color();
const wetSky = new THREE.Color();
const dropMatrix = new THREE.Matrix4();
const rel = new THREE.Vector3();
const SPAWN = nodePos(4, 4).add(new THREE.Vector3(-3, 0, 10));

let state: State = 'menu';
let resumeTo: State = 'play';
let levelIndex = 0;
let level = LEVELS[0];
let clock = level.time;
let elapsed = 0;
let countT = 0;
let countShown = '';
let goT = 0;
let wet = 0;
let raining = false;
let orbit = 0;
let won = false;
let boardShown = '';
let progress = loadProgress();
const goals = loadGoals();
let run = new Run(goals, 0);
const garage = loadGarage();
let perk = perks(garage);
let lastMood = 'neutral' as typeof fares.mood;
let endless = false;
let nightBest = loadNightBest();
let rampTraffic = 0;
let daily: { day: number; scored: boolean } | null = null;

function applyLevel(i: number) {
  endless = !daily && i === NIGHT_INDEX;
  levelIndex = endless ? i : THREE.MathUtils.clamp(i, 0, LEVELS.length - 1);
  level = daily ? dailyLevel(daily.day) : endless ? NIGHT_SHIFT : LEVELS[levelIndex];
  dry.setHex(level.sky);
  wetSky.setHex(level.wetSky);
  sun.color.setHex(level.sun);
  hemi.color.setHex(level.hemi);
  bike.reset(SPAWN, 0);
  perk = perks(garage);
  bike.accelMul = perk.accel;
  bike.topMul = perk.topSpeed;
  bike.setPaint(paintColor(garage));
  fares.hideMarkers();
  navArrow.hide();
  events.reset(level.track);
  bike.setHeadlight(level.night);
  mood.night.value = level.night ? 1 : 0;
  city.setFestival(level.track === 'festival');
  view.set(level);
  traffic.setDensity(level.traffic, level.cyclos, bike);
  hud.setLevelName(daily ? `Daily #${daily.day}` : endless ? level.name : `Level ${levelIndex + 1}`);
  hud.setEndless(endless);
  rampTraffic = level.traffic;
  wet = level.rain && level.rain[0] < 1 ? 1 : 0;
}

function setTouch(on: boolean) {
  document.body.classList.toggle('playing', on);
  if (!on) Object.assign(input.touch, { up: false, down: false, left: false, right: false, brake: false, steer: 0 });
}

function showMenu() {
  state = 'menu';
  fares.hideMarkers();
  navArrow.hide();
  events.reset('menu');
  bike.setPassenger(null);
  hud.showHud(false);
  setTouch(false);
  sfx.setEngine(0, false);
  sfx.setRain(false);
  sfx.setAmbience(false, false);
  sfx.playMusic('menu');
  hud.countdown('');
  hud.menu(progress, sfx.muted, garage.savings, net.account);
}

const boardId = () => (daily ? `d${daily.day}` : endless ? 'night' : `l${levelIndex}`);

async function openBoard(id: string) {
  state = 'menu';
  boardShown = id;
  hud.board(id, undefined, net.account);
  const data = await net.board(id);
  if (boardShown === id) hud.board(id, data, net.account);
}

/** Loads the signed-in player and saves a shift that was waiting for the sign-in. */
async function greet() {
  const back = new URLSearchParams(location.search).get('x');
  if (back) history.replaceState(null, '', location.pathname);
  const drawn = net.account.online;
  await account;
  const saved = back === 'ok' ? await net.claim() : null;
  if (saved && state === 'menu') await openBoard(saved.board);
  else if (!drawn && cover.open) showMenu();
  if (back === 'denied' && cover.open) hud.shareToast('X did not connect. You can try again.', 'error');
}

function showIntro(i: number) {
  daily = null;
  applyLevel(i);
  state = 'intro';
  hud.showHud(false);
  setTouch(false);
  sfx.setEngine(0, false);
  if (endless) hud.nightIntro(nightBest);
  else hud.intro(levelIndex, progress.best[levelIndex] ?? 0, goals);
}

function showDaily() {
  daily = { day: dayNumber(), scored: false };
  applyLevel(levelIndex);
  state = 'intro';
  hud.showHud(false);
  setTouch(false);
  sfx.setEngine(0, false);
  hud.dailyIntro(daily.day, level, loadDaily());
}

function ride() {
  applyLevel(levelIndex);
  bike.updateCamera(camera, 0, true);
  if (daily) daily.scored = startDaily(daily.day);
  fares.reset(bike.pos, level.patience * perk.patience, daily ? dailyRng(daily.day) : undefined);
  chain.end();
  run = new Run(goals, daily ? -1 : levelIndex);
  hud.ghost(null);
  clock = level.time;
  elapsed = 0;
  if (!daily || daily.scored) net.startRun(boardId());
  countT = COUNTDOWN;
  countShown = '';
  state = 'countdown';
  hud.hideOverlay();
  hud.showHud(true);
  hud.cinema(true, level.name, endless ? 'Endless shift' : `Goal ${vnd(level.goal)}`);
  hud.update(hudState());
  legendT = firstRide ? 60 : 7;
  hud.legend(true);
  setTouch(true);
  sfx.playMusic(level.track);
  sfx.setAmbience(true, level.night);
}

function pause() {
  if (state !== 'play' && state !== 'countdown') return;
  resumeTo = state;
  state = 'pause';
  setTouch(false);
  sfx.setEngine(0, false);
  hud.pause(sfx.muted);
}

function resume() {
  if (state !== 'pause') return;
  state = resumeTo;
  hud.hideOverlay();
  setTouch(true);
}

function finish() {
  state = 'result';
  fares.cash += chain.end();
  const banked = bank(garage, fares.cash);
  saveGarage(garage);
  setTouch(false);
  hud.showHud(false);
  sfx.setEngine(0, false);
  sfx.setRain(false);
  sfx.setAmbience(false, false);
  won = endless ? fares.cash > nightBest : starsFor(fares.cash, level.goal) > 0;
  showResult(banked);
  const id = boardId();
  const counts = !daily || daily.scored;
  void (counts ? net.finishRun(fares.cash, fares.rides) : Promise.resolve({ kind: 'offline' } as const)).then((saved) => hud.rank(saved, net.account.signIn, id));
}

function showResult(banked: number) {
  if (endless) {
    const record = fares.cash > nightBest;
    nightBest = Math.max(nightBest, fares.cash);
    saveNightBest(nightBest);
    if (record) sfx.levelComplete();
    else sfx.levelFail();
    hud.nightResult(fares.cash, fares.rides, nightBest, record);
    return;
  }
  const earned = starsFor(fares.cash, level.goal);
  if (earned > 0) sfx.levelComplete();
  else sfx.levelFail();
  if (daily) {
    hud.dailyResult(daily.day, level, fares.cash, fares.rides, !daily.scored, daily.scored ? finishDaily(fares.cash) : loadDaily());
    return;
  }
  const prevBest = progress.best[levelIndex] ?? 0;
  const record = fares.cash > prevBest;
  progress.best[levelIndex] = Math.max(prevBest, fares.cash);
  progress.stars[levelIndex] = Math.max(progress.stars[levelIndex] ?? 0, earned);
  if (earned > 0) progress.unlocked = Math.min(LEVELS.length - 1, Math.max(progress.unlocked, levelIndex + 1));
  saveProgress(progress);
  run.finish(fares.cash, earned > 0);
  hud.result(levelIndex, fares.cash, fares.rides, earned, progress.best[levelIndex], record && earned > 0, run, banked, garage.savings);
}

function onAction(action: string, arg?: string) {
  if (shutter.busy) return;
  boardShown = '';
  sfx.start();
  sfx.uiClick();
  if (action === 'level') showIntro(Number(arg));
  else if (action === 'daily') showDaily();
  else if (action === 'share') share();
  else if (action === 'levels') {
    state = 'menu';
    hud.levels(progress, goals);
  } else if (action === 'howto') hud.howto();
  else if (action === 'contacts') hud.contacts(fares.regulars);
  else if (action === 'credits') hud.credits();
  else if (action === 'garage' || action === 'upgrade' || action === 'paint') {
    const bought = action === 'upgrade' ? buyUpgrade(garage, arg as UpgradeId) : action === 'paint' ? choosePaint(garage, arg!) : false;
    if (bought) {
      saveGarage(garage);
      sfx.coin();
      bike.setPaint(paintColor(garage));
    }
    state = 'menu';
    hud.garage(garage);
  }
  else if (action === 'board') void openBoard(arg!);
  else if (action === 'connect') net.signIn(arg);
  else if (action === 'account' && net.account.user) hud.account(net.account.user);
  else if (action === 'signout') void net.signOut().then(showMenu);
  else if (action === 'forget') void net.forget().then(showMenu);
  else if (action === 'back') showMenu();
  else if (action === 'menu') void shutter.run(showMenu);
  else if (action === 'ride' || action === 'retry' || action === 'restart') void shutter.run(ride);
  else if (action === 'next') showIntro(levelIndex + 1);
  else if (action === 'pause') pause();
  else if (action === 'resume') resume();
  else if (action === 'mute') {
    sfx.setMuted(!sfx.muted);
    if (state === 'pause') hud.pause(sfx.muted);
    else hud.menu(progress, sfx.muted, garage.savings, net.account);
  }
}

async function share() {
  if (!daily) return;
  const text = shareText(daily.day, loadDaily());
  if (navigator.share) {
    try {
      await navigator.share({ text });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    hud.shareToast('Copied to clipboard');
  } catch {
    hud.shareToast(text);
  }
}

window.addEventListener('keydown', (e) => {
  if (e.repeat || shutter.busy) return;
  if (e.code === 'Enter' && hud.overlayOpen) {
    e.preventDefault();
    hud.primary();
  } else if (e.code === 'Escape' || e.code === 'KeyP') {
    if (state === 'play' || state === 'countdown') pause();
    else if (state === 'pause') resume();
    else if (state === 'menu' || state === 'intro') showMenu();
  } else if (e.code === 'KeyM') {
    sfx.setMuted(!sfx.muted);
    fares.say(sfx.muted ? 'Sound off' : 'Sound on', 1.2);
  } else if (e.code === 'KeyR' && (state === 'pause' || state === 'result')) void shutter.run(ride);
});
document.addEventListener('visibilitychange', () => document.hidden && pause());

hud.touchPad.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
  const key = b.dataset.t as 'up' | 'brake' | 'left' | 'right' | 'honk';
  const set = (on: boolean) => {
    b.classList.toggle('held', on);
    if (key === 'honk') {
      if (on) input.honkQueued = true;
    } else input.touch[key] = on;
  };
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    b.setPointerCapture(e.pointerId);
    set(true);
  });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => set(false));
  b.addEventListener('contextmenu', (e) => e.preventDefault());
});

function hudState() {
  const target = fares.target();
  rel.subVectors(target, bike.pos);
  const riding = fares.phase === 'riding';
  return {
    cash: fares.cash,
    goalCash: endless ? nightBest : level.goal,
    clock,
    goal: riding ? fares.rideGoal : `Pick up ${fares.name}`,
    dist: rel.length(),
    fare: riding ? Math.round(fares.meter / 500) * 500 : null,
    rideFrac: riding ? fares.rideLeft / fares.rideLimit : 0,
    ride: riding ? `${Math.ceil(fares.rideLeft)}s left · stop in the green ring` : 'Stop in the orange ring to pick up',
    combo: fares.combo,
    toast: fares.toastTime > 0 ? fares.toast : '',
    persona: fares.persona,
    riding,
    speech: fares.speechTime > 0 ? fares.speech : '',
    portrait: fares.portrait,
    stage: fares.stageLabel,
    mood: fares.mood,
  };
}

function weather(dt: number) {
  const active = state === 'play' || state === 'countdown' || state === 'pause' || state === 'intro';
  const want = active && level.rain !== null && elapsed >= level.rain[0] && elapsed < level.rain[1];
  if (want !== raining) {
    raining = want;
    sfx.setRain(raining && state !== 'intro');
    if (state === 'play') fares.say(raining ? 'Monsoon downpour! The road is slick' : 'The rain is clearing up', 2.4);
    if (state === 'play') fares.onWeather(raining);
  }
  if (state !== 'pause') wet += ((raining ? 1 : 0) - wet) * Math.min(1, dt * 0.7);
  sky.lerpColors(dry, wetSky, wet);
  mood.wet.value = wet;
  heavens.tint(level, wet);
  petals.set(level, wet);
  fog.color.copy(sky);
  fog.near = level.night ? 35 - 10 * wet : 50 - 25 * wet;
  fog.far = (level.night ? 170 : 210) - 80 * wet;
  hemi.intensity = level.hemiIntensity * 1.38 * (1 - 0.3 * wet);
  sun.intensity = level.sunIntensity * (1 - 0.7 * wet);
  rain.visible = wet > 0.05;
  if (!rain.visible) return;
  drops.forEach((d, i) => {
    if (state !== 'pause') d.y -= 30 * dt;
    if (d.y < 0) d.y += 26;
    dropMatrix.makeTranslation(camera.position.x + d.x, d.y, camera.position.z + d.z);
    rain.setMatrixAt(i, dropMatrix);
  });
  rain.instanceMatrix.needsUpdate = true;
}

function play(dt: number) {
  let crashed = bike.update(dt, input, 9 - 6.5 * wet * perk.wetLoss);
  const street = events.update(dt, bike, fares, traffic);
  crashed = street === 'crash' || crashed;
  if (street === 'fine') sfx.chime(false);
  traffic.update(dt, bike);
  const hit = traffic.collide(bike);
  crashed = hit.crashed || crashed;
  if (crashed) {
    city.crowd.startle(bike.pos, 12);
    run.crash();
    fares.onCrash();
    hud.crash();
    sfx.crash();
    if (chain.end() > 0) hud.chainEnd(0);
  }
  if (hit.near > 0 && !crashed) {
    const comboUp = chain.hit(hit.near) && fares.phase === 'riding';
    if (comboUp) fares.combo++;
    run.nearMiss(hit.near, fares.phase === 'riding');
    fares.say(comboUp ? `Near miss chain x${chain.step}! Combo up` : `Near miss! Chain x${chain.step}`, 1.2);
    fares.onNearMiss();
    sfx.nearMiss(chain.step);
  }
  const banked = chain.tick(dt);
  if (banked > 0) {
    fares.cash += banked;
    hud.chainEnd(banked);
    sfx.chainCash();
  }
  if (input.takeHonk()) {
    traffic.honk(bike, perk.honkRadius);
    city.crowd.startle(bike.pos, 7);
    fares.onHonk();
    sfx.honk();
  }
  const rider = fares.persona.id;
  const ev = fares.update(dt, bike);
  if (ev === 'drop') run.drop(rider, fares.crashes, fares.combo);
  if (ev === 'fail') run.fail();
  if (ev === 'pickup') {
    run.pickup();
    sfx.chime(true);
    if (firstRide) {
      firstRide = false;
      legendT = Math.min(legendT, 2);
      try {
        localStorage.setItem(LEGEND_KEY, '1');
      } catch {
        legendT = Math.min(legendT, 2);
      }
    }
  }
  if (ev === 'stop') sfx.chime(true);
  if (ev === 'drop') {
    sfx.coin();
    const bonus = timeBonus(fares.rideLeft / fares.rideLimit, endless ? 2 : 1);
    if (bonus > 0) {
      clock += bonus;
      hud.timeBonus(bonus);
    }
  }
  if (ev === 'fail') sfx.chime(false);
  sfx.setEngine(bike.speed, true);
  if (fares.mood !== lastMood) {
    lastMood = fares.mood;
    if (lastMood !== 'neutral' && fares.phase === 'riding') sfx.bark(fares.persona.id, lastMood);
  }
  clock -= dt;
  elapsed += dt;
  if (endless) {
    const ramp = nightRamp(elapsed);
    fares.patience = ramp.patience * perk.patience;
    if (ramp.traffic !== rampTraffic) {
      rampTraffic = ramp.traffic;
      traffic.setDensity(ramp.traffic, ramp.cyclos, bike, true);
    }
  }
  run.sample(elapsed, fares.cash);
  hud.ghost(run.pace(elapsed, fares.cash));
  for (const c of run.completed()) fares.say(`Challenge done: ${c.text}`, 2.6);
  if (clock <= 0) {
    clock = 0;
    finish();
  }
}

const timer = new THREE.Timer();
renderer.setAnimationLoop((time) => {
  timer.update(time);
  const dt = Math.min(timer.getDelta(), 0.05);

  if (state === 'play') play(dt);
  else if (state === 'countdown') {
    countT -= dt;
    if (countT < 0.85) hud.cinema(false);
    traffic.update(dt, bike);
    bike.idle(dt, 'ready');
    fares.update(0, bike);
    fares.animate(dt, bike);
    input.takeHonk();
    const label = countT > 0 ? String(Math.ceil(countT)) : 'GO!';
    if (label !== countShown) {
      countShown = label;
      hud.countdown(label);
      sfx.countdown(countT <= 0);
    }
    if (countT <= 0) {
      state = 'play';
      goT = 0.8;
    }
  } else if (state !== 'pause') {
    traffic.update(dt, bike);
    input.takeHonk();
    bike.idle(dt, state === 'result' && won ? 'win' : 'wait');
    if (state === 'result') fares.animate(dt, bike);
  }

  if (goT > 0 && (goT -= dt) <= 0) hud.countdown('');

  if (state === 'menu' || state === 'intro') {
    orbit += dt;
    const drift = Math.sin(orbit * 0.035) * CELL * 2;
    const pan = Math.sin(orbit * 0.06) * 0.3;
    camera.position.set(SPAWN.x + 3, 8.5 + Math.sin(orbit * 0.05) * 1.5, drift);
    camera.lookAt(SPAWN.x + 3 + Math.sin(pan) * 30, 5, drift + Math.cos(pan) * 30);
    camera.fov = 58;
    camera.updateProjectionMatrix();
  } else if (state === 'result') bike.portraitShot(camera, (orbit += dt));
  else if (state === 'countdown') bike.openingShot(camera, 1 - countT / COUNTDOWN);
  else if (state !== 'pause') bike.updateCamera(camera, dt);

  if (state === 'play' || state === 'countdown') {
    hud.update(hudState());
    hud.chain(chain.step, chain.frac, chain.pot);
    const t = fares.target();
    const riding = fares.phase === 'riding';
    hud.minimap(bike.pos.x, bike.pos.z, bike.yaw, t.x, t.z, riding);
    navArrow.update(dt, bike, t, riding, state === 'play');
    const touch = document.body.classList.contains('touch');
    const w = window.innerWidth;
    const h = window.innerHeight;
    const mark = navArrow.mark(t, camera, w, h, { top: w < 720 ? 150 : 110, bottom: touch ? (w <= 720 && h > w ? h * 0.38 : Math.min(220, h * 0.3)) : 220, side: touch ? 80 : 90 });
    hud.nav(rel.subVectors(t, bike.pos).length() < 6 ? null : mark, rel.length(), riding, fares.requested ? fares.name : '');
    if (state === 'play' && legendT > 0 && (legendT -= dt) <= 0) hud.legend(false);
  } else {
    hud.nav(null, 0, false);
    navArrow.hide();
  }

  if (state !== 'pause') city.crowd.update(dt, camera.position, bike);
  weather(dt);
  sun.target.position.copy(bike.pos);
  sun.position.set(bike.pos.x + 70, 84, bike.pos.z + 46);
  heavens.follow(camera.position, dt);
  city.cull(camera.position, fog.far * 0.95);
  view.speed.value = state === 'play' ? THREE.MathUtils.smoothstep(bike.speed, 13, 20) : 0;
  cover.tick(dt, time / 1000);
  if (!cover.covering) view.render();
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

applyLevel(Math.min(progress.unlocked, LEVELS.length - 1));
await cover.painted;
loading(1);
showMenu();
view.render();
setTimeout(() => boot.classList.add('done'), 350);
setTimeout(() => boot.remove(), 1500);
void greet();

if (import.meta.env.DEV) {
  Object.assign(window, {
    game: {
      bike,
      crowd: city.crowd,
      traffic,
      fares,
      events,
      sfx,
      camera,
      renderer,
      setClock: (s: number) => (clock = s),
      get clock() {
        return clock;
      },
      garage,
      resetProgress: () => {
        progress = { unlocked: 0, stars: [], best: [] };
        saveProgress(progress);
      },
      get state() {
        return state;
      },
      get level() {
        return levelIndex;
      },
      get wet() {
        return wet;
      },
    },
  });
}
