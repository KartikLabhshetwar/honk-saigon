import type { Camera } from 'three/webgpu';
import type { Bike } from './bike';
import type { Track } from './levels';
import type { PersonaId } from './personas';
import type { Sound } from './sound/bank';
import { Engine } from './sound/engine';
import { Ear, Loop, Mixer, type Cue, type Point } from './sound/mix';
import { Street, type Vehicle } from './sound/street';

export type BarkMood = 'happy' | 'scared' | 'angry' | 'neutral';
export type Place = 'day' | 'evening' | 'night' | 'market' | 'storm' | 'match' | 'blackout';

const MUTE_KEY = 'honk-saigon-muted';
const MUSIC_GAIN = 0.54;
const MUSIC_FADE = 1.6;
/** The top speed without a boost, and how far beyond it the wind still grows. */
const TOP_SPEED = 19;
const GALLOP = 1.5;
const PHRASE = 0.9;
/** How many beats a second the recording of the lion dance has. */
const DRUM_PACE = 2.5;
const { max, min, random } = Math;

/** Where every shift takes place. */
export const PLACES: Record<Track, Place> = {
  menu: 'day',
  morning: 'day',
  noon: 'market',
  monsoon: 'day',
  night: 'night',
  festival: 'evening',
  sunset: 'evening',
  flowers: 'market',
  storm: 'storm',
  match: 'match',
  blackout: 'blackout',
};

/** How loud a place is, how often people honk there, and what else is heard now and then: the sounds, the pauses between them in seconds and their loudness. */
const STREETS: Record<Place, { vol: number; bustle: number; also?: { sounds: Sound[]; gap: [number, number]; vol: number } }> = {
  day: { vol: 0.5, bustle: 1 },
  evening: { vol: 0.52, bustle: 1.2 },
  night: { vol: 0.57, bustle: 0.9 },
  market: { vol: 0.53, bustle: 1.3 },
  storm: { vol: 0.58, bustle: 0.5 },
  match: { vol: 0.63, bustle: 3, also: { sounds: ['airHorn', 'vuvuzela', 'cheerSmall', 'vuvuzela', 'roar'], gap: [1.5, 5], vol: 0.3 } },
  blackout: { vol: 0.49, bustle: 0.4, also: { sounds: ['dog1', 'dog2'], gap: [5, 14], vol: 0.2 } },
};

const WET: Sound[] = ['rainLight', 'rainHeavy', 'spray', 'splash1', 'splash2', 'wade', 'windHowl', 'thunderNear1', 'thunderNear2', 'thunderFar1', 'thunderFar2'];
const BANGS: Sound[] = ['firework1', 'firework2'];
/** The sounds that belong to single shifts. */
const NEEDS: Partial<Record<Track, Sound[]>> = {
  monsoon: WET,
  storm: WET,
  night: ['whistleLong', 'whistleShort', ...BANGS, ...WET],
  festival: ['lionDrums', ...BANGS, ...WET],
  match: ['airHorn', 'vuvuzela', 'cheerSmall', 'roar', ...BANGS],
  blackout: ['dog1', 'dog2', ...BANGS],
};
const DOWNPOURS: Track[] = ['monsoon', 'storm'];

/** Semitones from the zither, which is tuned to B, to the key of each track. */
const KEYS: Record<Track, number> = { menu: -3, morning: 0, noon: 3, monsoon: 4, night: -4, festival: 3, sunset: -4, flowers: 0, storm: -1, match: 0, blackout: -1 };
const SLOT = 1.1;
/** What the zither plays: for every note its step on the scale, when it comes and how loud it is. */
type Tune = [step: number, at: number, vol: number][];
const TICK: Tune = [[2, 0, 0.42]];
const GO: Tune = [[5, 0, 0.46], [7, 0.02, 0.46]];
const WELCOME: Tune = [[2, 0, 0.37], [4, 0.08, 0.4], [5, 0.16, 0.46]];
const THANKS: Tune = [[4, 0.1, 0.3], [5, 0.18, 0.3], [7, 0.26, 0.38]];
const MORE_TIME: Tune = [[6, 0, 0.33], [7, 0.07, 0.33], [8, 0.14, 0.4]];
const SORRY: Tune = [[3, 0, 0.46], [0, 0.17, 0.5]];
const CASHED: Tune = [[5, 0, 0.32], [7, 0.07, 0.36]];
const STARS: Tune = [[5, 0.6, 0.42], [7, 0.82, 0.44], [9, 1.04, 0.46]];

const VOICES: Record<PersonaId, { file: Sound; rate: number }> = {
  aunty: { file: 'voiceF', rate: 1.04 },
  student: { file: 'voiceM', rate: 1.18 },
  business: { file: 'voiceM', rate: 0.9 },
  grandma: { file: 'voiceF', rate: 0.86 },
  tourist: { file: 'voiceF', rate: 1.18 },
  chef: { file: 'voiceM', rate: 1 },
};

const MOODS: Record<BarkMood, { rate: number; vol: number }> = {
  happy: { rate: 1.06, vol: 0.9 },
  scared: { rate: 1.16, vol: 0.98 },
  angry: { rate: 0.93, vol: 1 },
  neutral: { rate: 1, vol: 0.82 },
};

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeMuted(m: boolean) {
  try {
    localStorage.setItem(MUTE_KEY, m ? '1' : '0');
  } catch {
    return;
  }
}

const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)];
const between = (lo: number, hi: number) => lo + random() * (hi - lo);
const clamp = (x: number) => min(1, max(0, x));

interface MusicVoice {
  track: Track;
  gain: GainNode;
  src?: AudioBufferSourceNode;
}

/** The loops that follow the ride. */
type Follower = 'windRide' | 'windHowl' | 'skid' | 'spray' | 'wade' | 'rainLight' | 'rainHeavy' | 'lionDrums';

/** Everything the game sounds like. Every method may be called before `start`. */
export class Sfx {
  private coarse: boolean;
  private mix?: Mixer;
  private engine?: Engine;
  private street?: Street;
  private loops = new Map<Follower, Loop>();
  private bed?: { place: Place; loop: Loop };
  private ear = new Ear();
  private music?: MusicVoice;
  private wantTrack?: Track;
  private place?: Place;
  private raining = false;
  private wading = false;
  /** The wind a level has asked for. */
  private gale = 0;
  private isMuted = readMuted();
  private musicVolume = 1;
  private horn?: GainNode;
  private lastBark = 0;
  private lastWhistle = 0;
  private nextThunder = 0;
  private nextGuest = 0;

  constructor(coarse = false) {
    this.coarse = coarse;
  }

  start() {
    if (this.mix) return this.mix.wake();
    const mix = (this.mix = new Mixer(new AudioContext(), this.isMuted));
    this.engine = new Engine(mix);
    this.street = new Street(mix, this.coarse ? 4 : 7);
    for (const name of ['windRide', 'windHowl', 'skid', 'spray', 'wade', 'rainLight', 'rainHeavy'] as const) this.loops.set(name, new Loop(mix, name, mix.world));
    this.loops.set('lionDrums', new Loop(mix, 'lionDrums', mix.world, true));
    this.setMusicVolume(this.musicVolume);
    if (this.wantTrack) this.playMusic(this.wantTrack);
    if (this.place) this.setAmbience(true, this.place);
    this.setRain(this.raining);
    if (import.meta.env.DEV) (globalThis as { honkAudio?: Sfx }).honkAudio = this;
  }

  get muted(): boolean {
    return this.isMuted;
  }

  setMuted(m: boolean) {
    this.isMuted = m;
    writeMuted(m);
    this.mix?.mute(m);
  }

  setMusicVolume(v: number) {
    this.musicVolume = clamp(v);
    this.mix?.music.gain.setTargetAtTime(MUSIC_GAIN * this.musicVolume, this.mix.now, 0.1);
  }

  /** Silences the game while it is paused. The drums start again afterwards, on the beat of the dance that stood still. */
  hold(on: boolean) {
    this.mix?.hold(on);
    if (!on) this.loops.get('lionDrums')?.set(0, 0);
  }

  playMusic(track: Track) {
    this.wantTrack = track;
    const { mix } = this;
    if (!mix) return;
    mix.bank.stock(NEEDS[track] ?? []);
    if (this.music?.track !== track) this.begin(mix, track);
    mix.hold(false);
  }

  stopMusic() {
    this.wantTrack = undefined;
    this.fadeOutMusic();
  }

  /** The bike from frame to frame: engine and wind, tyres, water and kerbs. */
  ride(bike: Pick<Bike, 'speed' | 'gas' | 'slide' | 'thump'>, wet: number, wading: boolean) {
    const pace = this.engine?.box.flying ? 0 : clamp(Math.abs(bike.speed) / TOP_SPEED);
    this.setEngine(bike.speed, true, bike.gas);
    this.skid(bike.slide * (1 - 0.8 * wet));
    this.loop('spray', wading || wet < 0.35 ? 0 : 0.42 * wet * pace ** 1.3, 0.3, 0.8 + 0.4 * pace);
    this.loop('wade', wading ? 0.55 * clamp(pace * 4) : 0, 0.3, 0.9 + pace);
    if (wading && !this.wading) this.splash();
    this.wading = wading;
    if (bike.thump > 0) this.land(bike.thump * 0.6);
  }

  /** `gas` is how far the grip is turned, from 0 to 1. */
  setEngine(speed: number, on: boolean, gas = 0.5) {
    this.engine?.run(speed, on, gas);
    const pace = on ? min(GALLOP, Math.abs(speed) / TOP_SPEED) : 0;
    this.loop('windRide', 0.58 * pace * pace, 0.4, 0.75 + 0.5 * pace);
    if (!on) for (const name of ['skid', 'spray', 'wade'] as const) this.loop(name, 0, 0.2);
  }

  /** Tyres that slide over the road, from 0 to 1. */
  skid(amount: number) {
    this.loop('skid', 0.62 * clamp(amount), amount > 0 ? 0.05 : 0.18, 0.94 + 0.12 * clamp(amount));
  }

  /** Holds the bike at more than full gas, with the wind to go with it. */
  boost(on: boolean) {
    const { engine, mix } = this;
    if (!engine || !mix || on === engine.push > 0) return;
    engine.push = on ? 1 : 0;
    if (on) mix.play('whoosh', mix.world, { vol: 0.54, rate: 0.62, echo: 0.3 });
  }

  /** The wheels leave the ground. */
  launch() {
    if (!this.engine || !this.mix) return;
    this.engine.box.flying = true;
    this.mix.play('whoosh', this.mix.world, { vol: 0.5, rate: 0.78, echo: 0.25 });
  }

  /** The wheels come down on the road, from a kerb to a big jump. */
  land(strength: number) {
    if (!this.engine || !this.mix) return;
    const hard = clamp(strength);
    const { world } = this.mix;
    this.engine.box.flying = false;
    this.mix.play('bump', world, { vol: 0.45 + 0.85 * hard, rate: 1.15 - 0.3 * hard, echo: 0.1 });
    if (hard < 0.6) return;
    this.mix.play('crashPlastic2', world, { vol: 0.65 * hard, rate: 0.9, at: 0.03 });
    this.mix.play('crashBody', world, { vol: 0.4 * hard, rate: 1.1, at: 0.02, echo: 0.2 });
  }

  /** The bike goes into deep water. */
  splash() {
    this.mix?.play(pick(['splash1', 'splash2']), this.mix.world, { vol: 0.85, rate: between(0.86, 1), echo: 0.15 });
    this.mix?.duck(0.6, 0.6);
  }

  setRain(on: boolean) {
    this.raining = on;
    this.loop('rainLight', on ? (this.pouring ? 0.3 : 0.6) : 0, on ? 3 : 1.5);
    this.loop('rainHeavy', this.pouring ? 0.95 : 0, on ? 4 : 1.5);
    this.wind(this.gale);
    if (this.mix) this.nextThunder = this.mix.now + 1.5;
  }

  setAmbience(on: boolean, place: Place = 'day') {
    this.place = on ? place : undefined;
    if (!on) this.wind(0);
    if (!this.mix || (on && this.bed?.place === place)) return;
    this.bed?.loop.set(0, 1.2);
    this.bed = undefined;
    if (!on) return;
    this.bed = { place, loop: new Loop(this.mix, place, this.mix.world) };
    this.bed.loop.set(STREETS[place].vol, 2);
    this.nextGuest = this.mix.now + 4;
  }

  /** The howling of the weather, from 0 to 1, until the shift ends. A downpour brings some of its own. */
  wind(strength: number) {
    this.gale = clamp(strength);
    const howl = max(this.gale, this.pouring ? 0.3 : 0);
    this.loop('windHowl', howl, 1.2, 0.9 + 0.2 * howl);
  }

  /** From a far rumble at 0 to a strike in the next street at 1. */
  thunder(strength: number) {
    const { mix } = this;
    if (!mix) return;
    const near = strength > 0.6;
    mix.play(pick<Sound>(near ? ['thunderNear1', 'thunderNear2'] : ['thunderFar1', 'thunderFar2']), mix.world, { vol: 0.45 + 0.75 * clamp(strength), rate: between(0.9, 1.05) });
    if (near) mix.duck(0.55, 1.6);
  }

  /** The traffic around the camera, and whatever else the street has to say. */
  hear(camera: Camera, list: readonly Vehicle[]) {
    const { mix, place } = this;
    if (!mix) return;
    this.street!.hear(camera, list, place ? STREETS[place].bustle : 1);
    if (this.raining && place !== 'storm' && mix.now > this.nextThunder) {
      if (this.nextThunder > 0) this.thunder(random() ** 2);
      this.nextThunder = mix.now + between(11, 24);
    }
    const also = place && STREETS[place].also;
    if (!also || mix.now < this.nextGuest) return;
    this.nextGuest = mix.now + between(...also.gap);
    mix.play(pick(also.sounds), mix.world, { vol: also.vol * between(0.5, 1), rate: between(0.95, 1.05), pan: between(-0.8, 0.8), low: between(1800, 5000), echo: 0.5 });
  }

  /** The drums of the lion dance, heard from where they are; `beat` is how far the dance has come and `pace` how many beats it has a second. */
  drums(camera: Camera, at: Point | null, beat = 0, pace = DRUM_PACE) {
    const drums = this.loops.get('lionDrums');
    if (!drums) return;
    if (!at) return drums.set(0, 0.8);
    const { far, side } = this.aim(camera, at);
    drums.set(1.6 * (14 / (14 + far)) ** 1.5, 0.3, pace / DRUM_PACE, beat / DRUM_PACE);
    drums.place(side * 0.85, 900 + 13000 * Math.exp(-far / 22), 0.2);
  }

  /** The whistle of a police officer: a short one to warn, a long one to stop. */
  whistle(camera: Camera, at: Point, long = false) {
    const { mix } = this;
    if (!mix || (!long && mix.now - this.lastWhistle < 1.7)) return;
    this.lastWhistle = mix.now;
    const { far, side } = this.aim(camera, at);
    const cue = { vol: 1.05 * (24 / (24 + far)), pan: side * 0.85, low: 2500 + 12000 * Math.exp(-far / 25), echo: 0.5 };
    if (long) mix.play('whistleLong', mix.world, cue);
    else for (const wait of [0, 0.2]) mix.play('whistleShort', mix.world, { ...cue, at: wait });
  }

  honk() {
    const { mix } = this;
    if (!mix) return;
    mix.duck(0.6, 0.4);
    this.horn?.gain.setTargetAtTime(0, mix.now, 0.01);
    this.horn = mix.play('horn', mix.world, { vol: 0.83, rate: between(0.97, 1.03), echo: 0.3 }) ?? undefined;
    this.street!.answer(2);
  }

  chime(up: boolean) {
    this.mix?.duck(0.6, 0.5);
    this.tune(up ? WELCOME : SORRY);
  }

  coin() {
    this.cue('register', { vol: 0.42 });
    this.cue('coins', { vol: 0.36, at: 0.12 });
    this.tune(THANKS);
  }

  /** One note higher for every further envelope of a row. */
  gift(n: number) {
    this.tune([[min(9, 1 + n), 0, 0.4]]);
  }

  timeBonus() {
    this.tune(MORE_TIME, 0.55);
  }

  nearMiss(step = 1) {
    const { mix, street } = this;
    if (!mix || !street) return;
    mix.play('whoosh', mix.world, { vol: 0.8, rate: between(0.95, 1.05) + (step - 1) * 0.05, pan: street.side * 0.8, echo: 0.15 });
    this.tune([[min(9, 2 + step), 0.03, 0.39]]);
    if (random() < 0.4) street.answer(1);
  }

  chainCash() {
    this.cue('coins', { vol: 0.44, rate: 1.12 });
    this.tune(CASHED);
  }

  uiClick(back = false) {
    this.cue('tap', { vol: 0.54, rate: back ? 0.8 : 1 });
  }

  levelComplete() {
    this.finale('clear', 2);
  }

  levelFail() {
    this.finale('fail', 2.2);
  }

  /** A new best shift. */
  record() {
    this.finale('record', 3);
  }

  /** One note for each star as it lands. */
  stars(count: number) {
    this.tune(STARS.slice(0, count));
  }

  /** A burst of fireworks over the roofs, `at` seconds from now. */
  firework(at: number) {
    this.mix?.play(pick(BANGS), this.mix.world, { vol: between(0.3, 0.55), rate: between(0.8, 1.12), at });
  }

  cheer() {
    this.mix?.play(this.wantTrack === 'match' ? 'roar' : 'cheer', this.mix.world, { vol: 0.6, at: 0.5 });
  }

  countdown(final: boolean) {
    this.tune(final ? GO : TICK);
  }

  crash() {
    const { mix } = this;
    if (!mix) return;
    const { world } = mix;
    mix.duck(0.35, 0.9);
    this.engine!.box.cut(0.5);
    mix.play('crashBody', world, { vol: 1.1, rate: between(0.85, 1), echo: 0.2 });
    mix.play(pick(['crashMetal1', 'crashMetal2']), world, { vol: 0.88, rate: between(0.9, 1.1), echo: 0.3 });
    mix.play(pick(['crashPlastic1', 'crashPlastic2']), world, { vol: 0.73, rate: between(0.9, 1.15), at: 0.03 });
    mix.play('crashDebris', world, { vol: 0.55, rate: between(0.92, 1.08), at: 0.06, echo: 0.1 });
    this.street!.answer(2);
  }

  bark(id: PersonaId, mood: BarkMood) {
    const { mix } = this;
    const { file, rate } = VOICES[id];
    const feel = MOODS[mood];
    const buf = mix?.bank.get(file);
    if (!mix || !buf || mix.now - this.lastBark < 0.5) return;
    this.lastBark = mix.now;
    const phrase = Math.floor(random() * Math.round(buf.duration / PHRASE));
    mix.duck(0.5, 0.75, 0.75);
    mix.play(file, mix.voice, { vol: feel.vol, rate: rate * feel.rate * between(0.97, 1.03), from: phrase * PHRASE, len: PHRASE, echo: 0.06 });
  }

  private cue(name: Sound, cue: Cue) {
    this.mix?.play(name, this.mix.ui, cue);
  }

  /** Plays notes on the zither, in the key of the music. */
  private tune(notes: Tune, wait = 0) {
    const rate = this.key;
    for (const [step, at, vol] of notes) this.cue('notes', { vol, rate, at: wait + at, from: step * SLOT, len: SLOT });
  }

  private get pouring() {
    return this.raining && DOWNPOURS.includes(this.wantTrack ?? 'menu');
  }

  private get key() {
    return 2 ** (KEYS[this.wantTrack ?? 'menu'] / 12);
  }

  private finale(name: Sound, time: number) {
    this.mix?.duck(0.3, time);
    this.cue(name, { vol: 0.95, rate: this.key });
  }

  private loop(name: Follower, vol: number, ease: number, rate = 1) {
    this.loops.get(name)?.set(vol, ease, rate);
  }

  private aim(camera: Camera, at: Point) {
    this.ear.aim(camera);
    return this.ear.find(at);
  }

  private begin(mix: Mixer, track: Track) {
    this.fadeOutMusic();
    const gain = new GainNode(mix.ctx, { gain: 0 });
    gain.connect(mix.music);
    const voice: MusicVoice = (this.music = { track, gain });
    void mix.bank.music(track).then((src) => {
      if (!src || this.music !== voice) return;
      voice.src = src;
      src.connect(gain);
      src.start(0, src.loopStart);
      gain.gain.setTargetAtTime(1, mix.now, MUSIC_FADE / 3);
    });
  }

  private fadeOutMusic() {
    const old = this.music;
    this.music = undefined;
    if (!old || !this.mix) return;
    const { now } = this.mix;
    const time = this.mix.fade(MUSIC_FADE);
    old.gain.gain.cancelScheduledValues(now);
    old.gain.gain.setTargetAtTime(0, now, time / 4);
    if (!old.src) return old.gain.disconnect();
    old.src.onended = () => old.gain.disconnect();
    old.src.stop(now + time * 2.5);
  }
}
