import * as THREE from 'three/webgpu';
import './style.css';
import { makeRng, nodePos } from './city';
import { buildCity } from './street';
import { Finish, NEW, Petals, Rain, Sky, blow, haze, idle, mood, patient, pictures, skyPhoto, soften } from './look';
import { Bike, Input } from './bike';
import { Traffic } from './traffic';
import { Fares, vnd } from './fares';
import { Hud, type Errand } from './hud';
import { Sfx } from './audio';
import { placesAround } from './sound/places';
import { LEVELS, NIGHT_INDEX, NIGHT_SHIFT, type TwistName, isOpen, loadNightBest, loadProgress, nightRamp, saveNightBest, saveProgress, starsFor, timeBonus, unlock } from './levels';
import { keep, recall } from './saved';
import { loadAssets } from './assets';
import { watch } from './bring';
import { catchUp, settle, settleAll } from './later';
import { Pace, quality, signs, simplest, tempo } from './quality';
import { nextStep, remaining, wayFor } from './nav';
import { Lanes } from './lanes';
import { Cruise } from './cruise';
import { Boost } from './boost';
import { Chain } from './chain';
import { Run, loadGoals } from './goals';
import { dailyLevel, dailyRng, dayNumber, finishDaily, loadDaily, shareText, startDaily } from './daily';
import { bank, buyUpgrade, choosePaint, loadGarage, paintColor, perks, saveGarage, type UpgradeId } from './garage';
import { StreetEvents } from './events';
import { BEAT } from './liondance';
import { steady } from './show';
import { Effects } from './effects';
import { Twist, type Stage } from './twist';
import { Party } from './party';
import { Rival } from './rival';
import { Gifts } from './gifts';
import { Gusts } from './gusts';
import { Fans } from './match';
import { Blackout } from './blackout';
import { Visit } from './visit';
import { Net, type Account, type Board } from './net';
import type { PersonaId } from './personas';
import { Studio, type Sitting } from './studio';
import type { Shift } from './ui/journey';
import { watchPads } from './ui/pads';
import { Shutter } from './ui/shutter';
import { Spots } from './spots';

type State = 'menu' | 'countdown' | 'play' | 'pause' | 'result';

declare global {
  interface Window {
    /** Shows the page of index.html that says why the game cannot go on. */
    stuck: (why: 'graphics' | 'lost') => void;
  }
}

if (!NEW) await import('./older');

const seen = signs();
const pace = new Pace(seen);
/** Whether fewer people are about and simpler shapes stand in, which cannot change any more once the city is built. */
const coarse = !quality.crowded;
if (seen.touch) document.body.classList.add('touch');
window.addEventListener('touchstart', () => document.body.classList.add('touch'), { once: true, passive: true });

const boot = document.querySelector<HTMLElement>('#boot')!;
const still = boot.querySelector('img')!;
const title = boot.querySelector<SVGElement>('.name')!;
/** What the loading page says from which share on. */
const NEARER: [share: number, text: string][] = [
  [0.92, 'There they are'],
  [0.64, 'Around the corner'],
  [0.32, 'Two streets to go'],
];
let loaded = 0;
function loading(p: number) {
  loaded = Math.max(loaded, p);
  document.body.style.setProperty('--p', String(loaded));
  const [, text] = NEARER.find(([share]) => loaded >= share) ?? [];
  if (text) boot.querySelector('.note')!.textContent = text;
}
watch((share) => loading(share * 0.8));

const root = document.querySelector<HTMLElement>('#app')!;
root.replaceChildren();
const renderer = new THREE.WebGPURenderer({ antialias: false });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
root.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fogNode = haze();

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 460);
const sun = new THREE.DirectionalLight(0xffd6a0, 2.4);
sun.shadow.bias = -0.0004;
Object.assign(sun.shadow.camera, { left: -62, right: 62, top: 46, bottom: -46, near: 1, far: 320 });
scene.add(sun, sun.target);

const input = new Input();
const sfx = new Sfx(coarse);
const hud = new Hud(root, onAction);
const shutter = new Shutter(root);
const net = new Net();
const visit = new Visit();
const account = net.refresh();
const COUNTDOWN = 3;
/** How much longer customers wait on a free ride. */
const EASY = 1.5;
/** Seconds in the air from which a hop counts as a jump, and what a jump pays: at all, for every second, and for everyone it passed over. */
const LEAP = 0.45;
const JUMP_PAY = { base: 1500, second: 5000, over: 3000 };
/** Below this strength the moon, or the sun behind rain, casts shadows so faint that every other frame is enough for them. */
const FAINT = 0.3;
/** How strongly lightning lights the street. */
const STRIKE = 4;
const DIP_MS = 260;
/** How many milliseconds the loading page has for itself. After that the start screen comes and the rest loads behind it. */
const LONG = 8000;
const FLIGHT_MS = 900;
/** How many seconds the street celebrates behind the result of a shift that is won. */
const WIN_PARTY = 9;
/** What needs the street, and starts by itself once it is there when it is asked for too early. */
const STREET = ['ride', 'free', 'contacts', 'garage'];
/** The pages about somebody who has their picture taken. */
const SITTINGS: Record<string, Sitting> = { 'sheet garage': 'bike', 'sheet contacts': 'people' };
const LEGEND_KEY = 'honk-saigon-seen-controls';
let legendT = 0;
let firstRide = recall(LEGEND_KEY) !== '1';

const rel = new THREE.Vector3();
const SPAWN = nodePos(4, 4).add(new THREE.Vector3(-3, 0, 10));

let state: State = 'menu';
let resumeTo: State = 'play';
let progress = loadProgress();
let pick: Shift = Math.min(progress.unlocked, LEVELS.length - 1);
let levelIndex = pick;
let level = LEVELS[pick];
let lighted = level;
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
let invited = false;
const goals = loadGoals();
let run = new Run(goals, 0);
const garage = loadGarage();
let perk = perks(garage);
let lastLine = 0;
let over = 0;
let endless = false;
let free = false;
/** How much of the cash is in the savings already. */
let kept = 0;
/** How many stars this shift has celebrated. */
let stars = 0;
let nightBest = loadNightBest();
let rampTraffic = 0;
let daily: { day: number; scored: boolean } | null = null;
let dipping = false;
let ready = false;
let wish: [action: string, arg?: string] | null = null;
let lit: Promise<unknown> = Promise.resolve();
let chance = Math.random;
/** Turns the shift that was picked into the one to ride. */
function choose(shift: Shift) {
  pick = shift;
  wish = null;
  daily = shift === 'daily' ? { day: dayNumber(), scored: false } : null;
  endless = shift === NIGHT_INDEX;
  if (shift !== 'daily') levelIndex = shift;
  level = daily ? dailyLevel(daily.day) : endless ? NIGHT_SHIFT : LEVELS[levelIndex];
}

/** Lights and fills the street for the shift. */
function setScene() {
  lighted = level;
  sun.color.setHex(level.sun);
  events.reset(state === 'menu' ? null : level.track);
  bike.setHeadlight(+level.night);
  mood.night.value = level.night ? 1 : 0;
  mood.festival.value = level.decor === 'lanterns' ? 1 : 0;
  city.decorate(level.decor);
  if (view.lens !== quality.lens) {
    view.dispose();
    view = mount();
    unmeet();
  }
  refine();
  view.set(level);
  twist.leave(stage);
  traffic.setDensity(level.traffic, level.cyclos, bike);
  twist = level.twist ? twists[level.twist] : plain;
  twist.enter(stage);
  wet = level.rain && level.rain[0] < 20 && state === 'menu' ? 1 : 0;
  raining = false;
  sfx.enter(level.track, state === 'menu');
  sfx.setRain(false);
  if (settleAll()) unmeet();
  lit = Promise.all([heavens.set(level, wet), events.rehearse(bike, traffic), made()]).then(() => heavens.again());
}

/** Puts the bike at the start of the shift. */
function setOut() {
  studio.close();
  bike.reset(SPAWN, 0);
  perk = perks(garage);
  bike.accelMul = perk.accel;
  bike.topMul = perk.topSpeed;
  setScene();
  hud.setLevelName(level.name);
  hud.setMode(free ? 'free' : endless ? 'endless' : 'shift');
  rampTraffic = level.traffic;
}

/** Sends the driver up the main street behind the start screen. */
function strollOut() {
  studio.close();
  bike.reset(cruise.from, 0);
  bike.accelMul = bike.topMul = 1;
  bike.speed = 8;
  setScene();
  bike.titleShot(camera, 0, true);
}

/** Makes the picture behind the text follow the page and the level that is picked. */
function follow() {
  if (studio.on === (SITTINGS[hud.on] ?? null) && lighted === level) return;
  void dip(() => {
    const sitting = SITTINGS[hud.on];
    if (!sitting && studio.on) return strollOut();
    if (sitting && studio.on !== sitting) {
      city.decorate(level.decor);
      studio.open(sitting, bike, (id) => fares.regulars.mood(id));
    }
    setScene();
  });
}

/** Changes the picture behind the text while it is dark. */
async function dip(swap: () => void) {
  if (dipping) return;
  dipping = true;
  const canvas = renderer.domElement;
  await canvas.animate([{ opacity: 1 }, { opacity: 0 }], { duration: DIP_MS, fill: 'forwards' }).finished;
  if (state === 'menu') swap();
  await lit;
  dipping = false;
  canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: DIP_MS * 2.4, fill: 'forwards' });
}

function setTouch(on: boolean) {
  document.body.classList.toggle('playing', on);
  if (!on) Object.assign(input.touch, { up: false, down: false, left: false, right: false, brake: false, steer: 0 });
}

function openStart() {
  hud.start({ pick, level, progress, goals, nightBest, daily: loadDaily(), muted: sfx.muted, music: sfx.music, account: net.account, waiting: net.waiting, ask: window.consent?.question() ?? '' });
}

function showMenu() {
  state = 'menu';
  fares.hideMarkers();
  lanes.show([]);
  hud.showHud(false);
  setTouch(false);
  sfx.setEngine(0, false);
  hud.countdown('');
  strollOut();
  openStart();
}

function browse(shift: Shift) {
  if (shift === pick && hud.on === 'start') return;
  choose(shift);
  openStart();
  if (ready) return;
  boot.querySelector('video')?.remove();
  still.src = still.src.replace(/\d+(?=(_tall)?\.webp)/, String(shift === 'daily' ? dayNumber() % LEVELS.length : shift));
}

/** The next open shift along the route from the one that is picked. */
function step(by: number) {
  let to = (pick === 'daily' ? levelIndex : pick) + by;
  while (to >= 0 && to <= NIGHT_INDEX && !isOpen(progress, to)) to += by;
  if (to >= 0 && to <= NIGHT_INDEX) browse(to);
}

/** Whether the shift may end up on a leaderboard. */
const counts = () => !free && (!daily || daily.scored);
const boardId = () => (daily ? `d${daily.day}` : endless ? 'night' : `l${levelIndex}`);

async function openBoard(id: string) {
  state = 'menu';
  boardShown = id;
  const today = loadDaily();
  const best = { ...Object.fromEntries(progress.best.map((cash, i) => [`l${i}`, cash])), night: nightBest, [`d${today.last}`]: today.score };
  const show = (data?: Board | null) => hud.board(id, data, net.account, best, net.waiting !== '');
  show();
  const data = await net.board(id);
  if (boardShown === id) show(data);
}

/** Signs up under a name, on the finish screen or on a board, and shows the place that the waiting shift has there. */
async function join(name: string) {
  const { on } = hud;
  hud.joining('', true);
  const answer = await net.join(name);
  if (hud.on !== on) return;
  if (typeof answer === 'string') hud.joining(answer);
  else if (state === 'result') hud.rank(answer, net.account.signIn, answer.board);
  else await openBoard(answer.board);
}

/** Loads the signed-in player and saves the shifts that were waiting for them. */
async function greet() {
  const back = new URLSearchParams(location.search).get('x');
  if (back) history.replaceState(null, '', location.pathname);
  invited ||= back !== null;
  await account;
  const saved = await net.claim();
  if (saved && back === 'ok' && state === 'menu') await openBoard(saved.board);
  else if (hud.on === 'start') openStart();
  if (back === 'denied') hud.note('X did not connect. You can try again.');
}

/** Leaves the account page once the server has answered, and says so when it has not. */
function left({ online, user }: Account) {
  if (hud.on !== 'sheet account') return;
  openStart();
  if (!online || user) hud.note('The server did not answer. Try again later.');
}

function ride() {
  state = 'countdown';
  pace.rise();
  setOut();
  bike.updateCamera(camera, 0, true);
  if (daily) daily.scored = startDaily(daily.day);
  fares.reset(bike.pos, level.patience * perk.patience * (free ? EASY : 1), daily ? dailyRng(daily.day) : undefined);
  chain.end();
  boost.reset();
  over = kept = stars = 0;
  party.stop();
  run = new Run(goals, daily || free ? -1 : levelIndex);
  hud.ghost(null);
  clock = free ? Infinity : level.time;
  chance = daily ? makeRng(daily.day * 7919) : Math.random;
  twist.start(stage);
  elapsed = 0;
  if (counts()) net.startRun(boardId());
  countT = COUNTDOWN;
  countShown = '';
  hud.hideOverlay();
  hud.showHud(true);
  hud.cinema(true, level.name, free ? 'Free ride' : endless ? 'Endless shift' : `Goal ${vnd(level.goal)}`);
  guide(0);
  legendT = firstRide ? 60 : 7;
  hud.legend(true);
  setTouch(true);
}

/** Changes the scene while the picture is dark and brings it back once its light is ready. */
function cut(change: () => void) {
  void shutter.run(() => {
    change();
    return lit;
  });
}

function pause() {
  if (state !== 'play' && state !== 'countdown') return;
  resumeTo = state;
  state = 'pause';
  setTouch(false);
  sfx.hold(true);
  hud.pause(sfx.muted, sfx.music, free);
}

/** Leaves a page for the one that led to it: the start screen, or the shift that stands still. */
function leave() {
  if (state === 'pause') hud.pause(sfx.muted, sfx.music, free);
  else openStart();
}

function resume() {
  if (state !== 'pause') return;
  state = resumeTo;
  sfx.hold(false);
  hud.hideOverlay();
  setTouch(true);
}

/** Puts what was earned since the last time into the savings. */
function save() {
  bank(garage, fares.cash - kept);
  kept = fares.cash;
  saveGarage(garage);
}

function finish() {
  state = 'result';
  visit.finishShift();
  fares.cash += chain.end();
  fares.waypoint.hide();
  save();
  setTouch(false);
  hud.showHud(false);
  sfx.setEngine(0, false);
  won = free ? fares.rides > 0 : endless ? fares.cash > nightBest : starsFor(fares.cash, level.goal) > 0;
  if (won && !free) party.start(WIN_PARTY, level.night);
  showResult();
  const id = boardId();
  void (counts() ? net.finishRun(fares.cash, fares.rides) : Promise.resolve({ kind: 'offline' } as const)).then((saved) => hud.rank(saved, net.account.signIn, id));
}

function showResult() {
  if (free) {
    sfx.levelComplete();
    hud.freeResult(level.name, fares.cash, fares.rides, garage.savings);
    return;
  }
  if (endless) {
    const record = fares.cash > nightBest;
    nightBest = Math.max(nightBest, fares.cash);
    saveNightBest(nightBest);
    if (record) {
      sfx.record();
      sfx.cheer();
    } else sfx.levelFail();
    hud.nightResult(fares.cash, fares.rides, nightBest, record);
    return;
  }
  const earned = starsFor(fares.cash, level.goal);
  const prevBest = progress.best[levelIndex] ?? 0;
  if (earned === 0) sfx.levelFail();
  else if (!daily && prevBest > 0 && fares.cash > prevBest) sfx.record();
  else sfx.levelComplete();
  sfx.stars(earned);
  if (earned === 3) sfx.cheer();
  if (daily) {
    hud.dailyResult(daily.day, level, fares.cash, fares.rides, !daily.scored, daily.scored ? finishDaily(fares.cash) : loadDaily());
    return;
  }
  const record = fares.cash > prevBest;
  progress.best[levelIndex] = Math.max(prevBest, fares.cash);
  progress.stars[levelIndex] = Math.max(progress.stars[levelIndex] ?? 0, earned);
  saveProgress(unlock(progress));
  run.finish(fares.cash, earned > 0);
  hud.result(levelIndex, fares.cash, fares.rides, progress.best[levelIndex], record && earned > 0, run, garage.savings);
}

function onAction(action: string, arg?: string) {
  if (shutter.busy) return;
  boardShown = '';
  sfx.start();
  sfx.uiClick(action === 'back' || action === 'menu');
  wish = ready || !STREET.includes(action) ? null : [action, arg];
  if (wish) return hud.note('The street is on its way. One moment.');
  if (action === 'level') browse(Number(arg));
  else if (action === 'daily') browse('daily');
  else if (action === 'share') void share();
  else if (action === 'howto') hud.howto();
  else if (action === 'contacts' || action === 'meet' || action === 'chapter') {
    if (action === 'meet') studio.meet(arg as PersonaId);
    hud.contacts(fares.regulars, studio.who, action === 'chapter' ? Number(arg) : undefined);
  } else if (action === 'credits') hud.credits();
  else if (action === 'garage' || action === 'upgrade' || action === 'paint') {
    const before = garage.savings;
    const done = action === 'upgrade' ? buyUpgrade(garage, arg as UpgradeId) : action === 'paint' && choosePaint(garage, arg!);
    const bought = garage.savings < before;
    if (done) {
      saveGarage(garage);
      bike.setPaint(paintColor(garage));
    }
    if (bought) {
      sfx.coin();
      studio.cheer();
    }
    hud.garage(garage, bought ? arg : '');
  } else if (action === 'board') void openBoard(arg!);
  else if (action === 'connect') net.signIn();
  else if (action === 'join') void join(arg!);
  else if ((action === 'account' || action === 'forget') && net.account.user) hud.account(net.account.user, action === 'forget', net.account.signIn);
  else if (action === 'signout') void net.signOut().then(left);
  else if (action === 'erase') void net.forget().then(left);
  else if (action === 'back') leave();
  else if (action === 'menu') cut(showMenu);
  else if (action === 'ride' || action === 'free') {
    if (net.account.signIn && !net.account.user && !invited) {
      invited = true;
      return hud.invite(action);
    }
    free = action === 'free';
    cut(ride);
  } else if (action === 'retry' || action === 'restart') cut(ride);
  else if (action === 'end') {
    sfx.hold(false);
    finish();
  } else if (action === 'next') {
    choose(levelIndex + 1);
    cut(showMenu);
  } else if (action === 'pause') pause();
  else if (action === 'resume') resume();
  else if (action === 'mute') {
    sfx.setMuted(!sfx.muted);
    leave();
  } else if (action === 'music') {
    sfx.setMusic(!sfx.music);
    leave();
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
    hud.note('Copied to the clipboard');
  } catch {
    hud.note(text);
  }
}

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;
  if (hud.holds(e)) e.preventDefault();
  if (e.repeat || shutter.busy) return;
  if (e.code === 'Enter') {
    if (hud.primary()) e.preventDefault();
  } else if (e.code === 'Escape' || e.code === 'KeyP') {
    if (state === 'play' || state === 'countdown') pause();
    else if (hud.on === 'pause') resume();
    else if ((state === 'menu' || state === 'pause') && !hud.unfolded) leave();
  } else if (e.code === 'KeyM' && (hud.on === 'start' || hud.on === 'pause')) onAction('mute');
  else if (e.code === 'KeyM') {
    sfx.setMuted(!sfx.muted);
    fares.say(sfx.muted ? 'Sound off' : 'Sound on', 1.2);
  } else if (e.code === 'KeyR' && (hud.on === 'pause' || state === 'result')) cut(ride);
  else if (hud.on === 'start' && (e.code === 'ArrowUp' || e.code === 'ArrowRight')) step(1);
  else if (hud.on === 'start' && (e.code === 'ArrowDown' || e.code === 'ArrowLeft')) step(-1);
  else hud.arrow(e.code);
});
/** When the page came back into sight, and for how many milliseconds after that a graphics chip that gives up does so because the page was away. */
let back = -Infinity;
const AWAY = 5000;
document.addEventListener('visibilitychange', () => {
  back = performance.now();
  if (!document.hidden) return;
  pause();
  visit.send();
});

watchPads(hud.touchPad, (pad, on) => {
  if (pad === 'honk') input.honkQueued ||= on;
  else if (pad === 'boost') input.boostQueued ||= on;
  else input.touch[pad] = on;
});

/** Shows the way to the next stop and how the ride is going. */
function guide(dt: number) {
  const to = fares.target();
  const way = wayFor(bike.pos, to, bike.yaw);
  const riding = fares.phase === 'riding';
  const errand: Errand = riding ? 'drop' : fares.requested ? 'call' : 'pickup';
  const state = {
    errand,
    dist: remaining(bike.pos, way),
    goal: riding ? fares.rideGoal : errand === 'call' ? `${fares.name} called you` : `Pick up ${fares.name}`,
    step: nextStep(bike.pos, bike.yaw, way, to),
    clock,
    speed: bike.speed,
    cash: fares.cash,
    goalCash: endless ? nightBest : level.goal,
    fare: Math.round(fares.meter / 500) * 500,
    rideFrac: riding ? fares.rideLeft / fares.rideLimit : 0,
    rideLeft: fares.rideLeft,
    combo: fares.combo,
    toast: fares.toastTime > 0 ? fares.toast : '',
    persona: fares.shown,
    speaker: fares.speaker.name,
    speech: fares.speechTime > 0 ? fares.speech : '',
    portrait: fares.portrait,
    stage: fares.stageLabel,
    news: twist.note,
    tone: twist.tone,
    dots: twist.dots,
  };
  lanes.show(way);
  hud.update(state, way, bike.pos, bike.yaw, to, dt);
}

function weather(dt: number) {
  const [from, until] = level.rain ?? [Infinity, 0];
  const want = state === 'menu' ? from < 20 : elapsed >= from && elapsed < until;
  if (want !== raining) {
    raining = want;
    sfx.setRain(raining);
    if (state === 'play') fares.say(raining ? 'Monsoon downpour! The road is slick' : 'The rain is clearing up', 2.4);
    if (state === 'play') fares.onWeather(raining);
  }
  if (state !== 'pause') wet += ((raining ? 1 : 0) - wet) * Math.min(1, dt * 0.7);
  heavens.weather(level, wet);
  blow(twist.air, dt);
  petals.set(party.confetti > 0 ? 'confetti' : twist.litter, party.confetti || twist.fill, wet);
  sun.intensity = level.sunIntensity * (1 - 0.8 * wet) + mood.bolt.value * STRIKE;
  rain.update(camera, state === 'pause' ? 0 : dt);
}

/** Pays for a jump once the wheels are back on the road. */
function land() {
  const { flown, fall } = bike.flight;
  sfx.land(Math.min(1, fall / 7));
  if (flown >= LEAP) {
    const pay = Math.round((JUMP_PAY.base + JUMP_PAY.second * flown + JUMP_PAY.over * over) / 500) * 500;
    fares.cash += pay;
    sfx.chainCash();
    fares.say(`${over ? `Over ${over === 1 ? 'a rider' : `${over} riders`}!` : 'Jump!'} ${flown.toFixed(1)} s in the air  +${vnd(pay)}`, 1.8);
    boost.add('jump');
    run.feat('jump');
    if (over) run.feat('over', over);
  }
  over = 0;
}

/** Spends the tank when the player asks for it, and ends the burst on a crash or an empty tank. */
function push(dt: number) {
  if (input.takeBoost() && boost.start()) {
    bike.shake(0.16);
    bike.dust += 5;
  }
  boost.update(dt);
  bike.boosting = boost.on;
  sfx.boost(boost.on);
}

function play(dt: number) {
  push(dt);
  input.settle(dt, bike);
  let crashed = bike.update(dt, input, 9 - 6.5 * wet * perk.wetLoss);
  if (bike.touch === 'launch') {
    sfx.launch();
    if (bike.flight.rise > 2) fares.onJump();
  } else if (bike.touch === 'land') land();
  const street = events.update(dt, bike, fares, traffic);
  crashed = street === 'crash' || crashed;
  if (street === 'fine' || street === 'warning') sfx.whistle(camera, events.mid, street === 'fine');
  if (street === 'fine') sfx.chime(false);
  traffic.update(dt, bike);
  const hit = traffic.collide(bike);
  crashed = hit.crashed || crashed;
  over += hit.over;
  if (crashed) {
    boost.on = false;
    city.crowd.startle(bike.pos, 12);
    effects.crash(bike);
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
    boost.add('near', hit.near);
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
    twist.honk(stage);
  }
  const rider = fares.persona.id;
  const ev = fares.update(dt, bike);
  twist.update(dt, stage);
  if (ev === 'drop') {
    run.drop(rider, fares.crashes, fares.combo);
    boost.add('drop');
  }
  if ((ev === 'pickup' || ev === 'stop' || ev === 'drop') && fares.perfect) {
    boost.add('perfect');
    sfx.chainCash();
    run.feat('perfect');
  }
  if (ev === 'fail') run.fail();
  if (ev === 'pickup') {
    run.pickup();
    sfx.chime(true);
    if (firstRide) {
      firstRide = false;
      legendT = Math.min(legendT, 2);
      keep(LEGEND_KEY, '1');
    }
  }
  if (ev === 'stop') sfx.chime(true);
  if (ev === 'drop') {
    sfx.coin();
    if (free) save();
    const bonus = free ? 0 : timeBonus(fares.rideLeft / fares.rideLimit, endless ? 2 : 1);
    if (bonus > 0) {
      clock += bonus;
      hud.timeBonus(bonus);
      sfx.timeBonus();
    }
  }
  if (ev === 'fail') sfx.chime(false);
  sfx.meet(fares.persona.id);
  if (fares.talkCount !== lastLine) {
    lastLine = fares.talkCount;
    sfx.bark(fares.speaker.id, fares.mood);
  }
  if (!fares.holding) clock -= dt;
  elapsed += dt;
  if (endless) {
    const ramp = nightRamp(elapsed);
    fares.patience = ramp.patience * perk.patience;
    if (ramp.traffic !== rampTraffic) {
      rampTraffic = ramp.traffic;
      traffic.setDensity(ramp.traffic, ramp.cyclos, bike, true);
    }
  }
  celebrate();
  run.sample(elapsed, fares.cash);
  hud.ghost(run.pace(elapsed, fares.cash));
  for (const c of run.completed()) fares.say(`Challenge done: ${c.text}`, 2.6);
  if (clock <= 0) {
    clock = 0;
    finish();
  }
}

/** Throws a party in the middle of the ride for every star that the shift earns, or for the best night so far. */
function celebrate() {
  const earned = free ? 0 : endless ? +(nightBest > 0 && fares.cash > nightBest) : starsFor(fares.cash, level.goal);
  if (earned <= stars) return;
  stars = earned;
  party.start(4 + 2 * earned, level.night);
  sfx.cheer();
  hud.countdown('★'.repeat(earned));
  const { goal } = level;
  fares.say(endless ? 'Your best night so far!' : [`Goal reached! Two stars at ${vnd(goal * 1.5)}`, `Two stars! Three at ${vnd(goal * 2)}`, 'Three stars! The city loves you'][earned - 1], 3.4);
}

/** Puts the lens that the ladder asks for on the camera, and has the sun throw shadows that suit it. */
function mount() {
  const { lens, shadow } = quality;
  sun.castShadow = shadow > 0;
  sun.shadow.normalBias = lens === 'film' ? 0.03 : 0.07;
  sun.shadow.mapSize.setScalar(shadow);
  soften(sun.shadow, lens !== 'film');
  if (shadow) spots.removeFromParent();
  else scene.add(spots);
  return new Finish(renderer, scene, camera, lens);
}

/** Draws as finely as the ladder asks for. Another lens has to wait until the picture is dark, and until then the simplest step with this one has to do. */
function refine() {
  const { shown, drawn, shadow } = view.lens === quality.lens ? quality : simplest(view.lens);
  const ratio = Math.min(window.devicePixelRatio, shown);
  renderer.setPixelRatio(ratio);
  view.draw(Math.min(1, drawn / ratio));
  sun.shadow.mapSize.setScalar(shadow);
}

/** How many milliseconds the start waits for even frames, which never come where a processor draws. */
const UNEVEN = 1500;

/** Finds the step that this machine can carry while the still covers the picture, and waits a moment for even frames. */
async function weigh() {
  for (;;) {
    await lit;
    await idle(renderer);
    if (!pace.judge(await tempo(), busy)) break;
    if (view.lens === quality.lens) refine();
    else setScene();
  }
  await Promise.race([steady(), new Promise((r) => setTimeout(r, UNEVEN))]);
}

/** Follows the ladder when frames come late for a while. */
function keepPace(dt: number) {
  if (view.lens !== quality.lens) {
    if (state === 'menu') void dip(setScene);
  } else if (pace.tick(dt, busy)) refine();
}

let rehearsed = false;
/** What has been drawn at least once, and how many things are drawn for the first time in one frame. */
const met = new Set<THREE.Object3D>();
let guests = 4;
/** How many milliseconds such a frame may take. */
const PATIENCE = 24;

/** Has everything drawn once more, for the things that have changed. */
function unmeet() {
  met.clear();
  rehearsed = false;
}

/** Resolves once everything has been drawn and nothing is left to compile. */
async function made() {
  while (!rehearsed || brewing()) await new Promise(requestAnimationFrame);
}

/** Draws everything once, hidden things too, so that nothing has to be made ready in the middle of a ride. Takes a few things at a time, so that the page answers meanwhile. */
function drawAll() {
  const before: [THREE.Object3D, boolean, boolean, number][] = [];
  let left = guests;
  scene.traverse((o) => {
    before.push([o, o.visible, o.frustumCulled, o.layers.mask]);
    o.visible = true;
    o.frustumCulled = false;
    if (!(o as THREE.Mesh).isMesh) return;
    if (met.has(o) || !left) o.layers.mask = 0;
    else {
      met.add(o);
      left--;
    }
  });
  const from = performance.now();
  view.render(0);
  guests = Math.ceil(Math.min(guests * 2, (guests * PATIENCE) / (performance.now() - from)));
  for (const [o, visible, frustumCulled, mask] of before) {
    Object.assign(o, { visible, frustumCulled });
    o.layers.mask = mask;
  }
  rehearsed = left > 0;
}

hud.showHud(false);
void greet();
document.body.classList.add('loading');
setTimeout(open, LONG);

const cargo = Promise.all([loadAssets(), skyPhoto(level.sky.picture)]);
/** What older versions of Chrome draw with when there is no graphics chip. It gets the light of most shaders wrong. */
const MISREADS = 'Google SwiftShader';
await (seen.chip === MISREADS ? Promise.reject() : renderer.init()).catch(() => {
  window.stuck('graphics');
  return new Promise(() => {});
});
const { onDeviceLost } = renderer;
renderer.onDeviceLost = (info) => {
  onDeviceLost.call(renderer, info);
  if (state !== 'menu' && state !== 'result') save();
  if (!document.hidden && performance.now() - back > AWAY) pace.flee();
  renderer.setAnimationLoop(null);
  sfx.hold(true);
  window.stuck('lost');
};
const brewing = patient(renderer);
const [assets] = await cargo;
loading(0.85);
const city = await buildCity(scene, assets, coarse);
const lanes = new Lanes(scene, city.paint);
loading(0.92);
const heavens = new Sky(scene, renderer);
const petals = new Petals(scene, coarse ? 800 : 2000);
const rain = new Rain(scene, coarse ? 900 : 3200);
const effects = new Effects(scene);
const spots = new Spots(Math.max(...LEVELS.map((l) => l.traffic + l.cyclos)) + 2);
let view = mount();
const bike = new Bike(scene, assets);
const traffic = new Traffic(scene, Math.max(...LEVELS.map((l) => l.traffic)), Math.max(...LEVELS.map((l) => l.cyclos)), assets, coarse);
const fares = new Fares(scene, assets);
const chain = new Chain();
const boost = new Boost();
const party = new Party(scene, coarse);
const cruise = new Cruise();
const events = new StreetEvents(scene, assets, coarse);
const studio = new Studio(scene, assets, city.crowd);
studio.meet(fares.regulars.closest());
const plain = new Twist();
const twists: Record<TwistName, Twist> = {
  rival: new Rival(scene),
  envelopes: new Gifts(scene),
  gusts: new Gusts(),
  fans: new Fans(scene, Math.max(...LEVELS.map((l) => l.traffic))),
  blackout: new Blackout(),
};
let twist = plain;
const stage: Stage = {
  bike,
  fares,
  traffic,
  boost,
  party,
  sfx,
  camera,
  get run() {
    return run;
  },
  get clock() {
    return clock;
  },
  get goal() {
    return level.goal;
  },
  get rand() {
    return chance;
  },
};

const timer = new THREE.Timer();
/** How many seconds the game itself worked on the last frame. */
let busy = 0;
renderer.setAnimationLoop((time) => {
  const from = performance.now();
  timer.update(time);
  const dt = Math.min(timer.getDelta(), 0.05);
  if (ready) {
    keepPace(timer.getDelta());
    visit.tick(Math.min(timer.getDelta(), 1), state === 'play');
  }

  if (state === 'play') play(dt);
  else if (state === 'countdown') {
    if (!shutter.busy) countT -= dt;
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
  } else if (state === 'menu') {
    input.takeHonk();
    follow();
    if (studio.on) studio.update(dt, camera, bike, traffic);
    else {
      if (cruise.drive(dt, bike, traffic)) void dip(strollOut);
      bike.update(dt, cruise, 9);
    }
    traffic.update(dt, bike);
  } else if (state === 'result') {
    input.takeHonk();
    events.go(dt, bike, traffic);
    traffic.update(dt, bike);
    bike.idle(dt, won ? 'win' : 'wait');
    fares.animate(dt, bike);
  }

  if (goT > 0 && (goT -= dt) <= 0) hud.countdown('');

  const posed = state === 'result' || studio.on !== null;
  if (state === 'result') bike.portraitShot(camera, (orbit += dt));
  else if (studio.on) studio.shoot(camera, dt);
  else if (state === 'menu') bike.titleShot(camera, dt);
  else if (state === 'countdown') bike.openingShot(camera, 1 - countT / COUNTDOWN);
  else if (state !== 'pause') bike.updateCamera(camera, dt);
  view.aim(camera, studio.on ? studio.focus : bike.pos, posed ? 1 : state === 'menu' ? 0.5 : state === 'countdown' ? THREE.MathUtils.smoothstep(countT / COUNTDOWN, 0.02, 0.3) : 0);

  if (state === 'play' || state === 'countdown') {
    guide(dt);
    hud.chain(chain.step, chain.frac, chain.pot);
    hud.boost(boost.tank, boost.on);
    if (state === 'play' && legendT > 0 && (legendT -= dt) <= 0) hud.legend(false);
  }

  if (state !== 'pause') {
    city.crowd.update(dt, camera.position, bike);
    effects.ride(bike, wet, dt, events.wading);
    if (state === 'play' || state === 'countdown') sfx.ride(bike, wet, events.wading);
    effects.update(dt, camera);
  }
  sfx.hear(camera, traffic.list, placesAround(bike.pos, level.track));
  sfx.drums(camera, events.kind === 'lion' && events.active ? events.tail : null, events.time * BEAT, BEAT);
  weather(dt);
  sun.target.position.copy(bike.pos).addScaledVector(bike.forward(rel), 22);
  sun.position.copy(sun.target.position).addScaledVector(mood.sunDir.value, 160);
  sun.shadow.autoUpdate = sun.intensity >= FAINT || !sun.shadow.autoUpdate;
  heavens.follow(camera.position);
  city.look(camera, quality.reach);
  traffic.look(camera, quality.near);
  if (spots.parent) spots.look([{ p: bike.pos, yaw: bike.yaw }, ...traffic.list]);
  twist.look(state === 'pause' ? 0 : dt, stage);
  party.update(state === 'pause' ? 0 : dt, camera, sfx);
  if (!heavens.lit) return;
  if (rehearsed) view.render(state === 'pause' ? 0 : dt, shutter.busy || dipping || !boot.classList.contains('done'));
  else drawAll();
  if (ready) settle();
  busy = (performance.now() - from) / 1000;
});

/** Fits the picture to the window. */
function fit() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  refine();
  renderer.setSize(window.innerWidth, window.innerHeight);
}

/** Swaps the loading page for the start screen, where the name of the game flies to its place before the texts come in. */
function open() {
  if (/open|stuck/.test(boot.className)) return;
  const from = title.getBoundingClientRect();
  boot.classList.add('open');
  if (!hud.on) openStart();
  const name = root.querySelector('.start .name');
  if (!name || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  root.querySelector('.start')!.classList.add('landing');
  const to = name.getBoundingClientRect();
  name.animate([{ transform: `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${from.width / to.width})` }, { transform: 'none' }], { duration: FLIGHT_MS, easing: 'cubic-bezier(0.5, 0, 0.1, 1)' });
}

/** Shows the street behind the start screen and does what was asked for before it was there. */
function unveil() {
  if (boot.classList.contains('stuck')) return;
  ready = true;
  open();
  document.body.classList.remove('loading');
  boot.classList.add('done');
  setTimeout(() => boot.classList.contains('done') && boot.remove(), 1500);
  if (wish) onAction(...wish);
  else if (seen.software) hud.note('Slow? Turn on hardware acceleration in your browser.');
  catchUp();
}

window.addEventListener('resize', fit);
fit();
bike.setPaint(paintColor(garage));
fares.hideMarkers();
strollOut();
await Promise.all([pictures(), weigh()]);
loading(1);
unveil();

if (import.meta.env.DEV) {
  Object.assign(window, {
    game: {
      bike,
      boost,
      crowd: city.crowd,
      traffic,
      fares,
      events,
      sfx,
      studio,
      camera,
      renderer,
      scene,
      heavens,
      get view() {
        return view;
      },
      pace,
      mood,
      sun,
      levels: LEVELS,
      choose,
      setScene,
      strollOut,
      get twist() {
        return twist;
      },
      stage,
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
      get shift() {
        return level;
      },
      get wet() {
        return wet;
      },
    },
  });
}
