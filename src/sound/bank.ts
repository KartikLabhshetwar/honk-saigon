import type { Track } from '../levels';

const BASE = `${import.meta.env.BASE_URL}audio/`;

/** Sounds that every ride needs, each loop with its length in seconds. */
const CORE = {
  tap: ['sfx/tap.mp3'],
  notes: ['sfx/notes.mp3'],
  engineIdle: ['sfx/engine-idle.mp3', 2.32],
  engineLow: ['sfx/engine-low.mp3', 2.16],
  engineMid: ['sfx/engine-mid.mp3', 2.88],
  engineHigh: ['sfx/engine-high.mp3', 4.4],
  pullLow: ['sfx/engine-pull-low.mp3', 2.8],
  pullHigh: ['sfx/engine-pull-high.mp3', 3.12],
  engineStart: ['sfx/engine-start.mp3'],
  scooterHonda: ['sfx/scooter-honda.mp3', 3.04],
  scooterVespa: ['sfx/scooter-vespa.mp3', 3.92],
  scooterKinetic: ['sfx/scooter-kinetic.mp3', 4.4],
  horn: ['sfx/horn.mp3'],
  hornJawa: ['sfx/horn-jawa.mp3'],
  hornSimson: ['sfx/horn-simson.mp3'],
  hornSkoda: ['sfx/horn-skoda.mp3'],
  hornAlfa: ['sfx/horn-alfa.mp3'],
  bell: ['sfx/bell.mp3'],
  windRide: ['sfx/wind-ride.mp3', 8],
  skid: ['sfx/skid.mp3', 6],
  bump: ['sfx/bump.mp3'],
  crashMetal1: ['sfx/crash-metal-1.mp3'],
  crashMetal2: ['sfx/crash-metal-2.mp3'],
  crashPlastic1: ['sfx/crash-plastic-1.mp3'],
  crashPlastic2: ['sfx/crash-plastic-2.mp3'],
  crashBody: ['sfx/crash-body.mp3'],
  crashDebris: ['sfx/crash-debris.mp3'],
  whoosh: ['sfx/whoosh.mp3'],
  coins: ['sfx/coins.mp3'],
  register: ['sfx/register.mp3'],
  clear: ['sfx/clear.mp3'],
  record: ['sfx/record.mp3'],
  fail: ['sfx/fail.mp3'],
  cheer: ['sfx/cheer.mp3'],
  voiceF: ['voice/voice-female.mp3'],
  voiceM: ['voice/voice-male.mp3'],
} as const;

/** Sounds of single levels, fetched when one of them is about to need them. */
const RARE = {
  day: ['sfx/ambience-day.mp3', 24],
  evening: ['sfx/ambience-evening.mp3', 24],
  night: ['sfx/ambience-night.mp3', 24],
  market: ['sfx/ambience-market.mp3', 20],
  storm: ['sfx/ambience-storm.mp3', 22],
  match: ['sfx/ambience-match.mp3', 24],
  blackout: ['sfx/ambience-blackout.mp3', 24],
  rainLight: ['sfx/rain-light.mp3', 16],
  rainHeavy: ['sfx/rain-heavy.mp3', 16],
  spray: ['sfx/spray.mp3', 5],
  wade: ['sfx/wade.mp3', 5],
  splash1: ['sfx/splash-1.mp3'],
  splash2: ['sfx/splash-2.mp3'],
  windHowl: ['sfx/wind-howl.mp3', 18],
  thunderNear1: ['sfx/thunder-near-1.mp3'],
  thunderNear2: ['sfx/thunder-near-2.mp3'],
  thunderFar1: ['sfx/thunder-far-1.mp3'],
  thunderFar2: ['sfx/thunder-far-2.mp3'],
  lionDrums: ['sfx/lion-drums.mp3', 19.2],
  whistleLong: ['sfx/whistle-long.mp3'],
  whistleShort: ['sfx/whistle-short.mp3'],
  cheerSmall: ['sfx/cheer-small.mp3'],
  roar: ['sfx/roar.mp3'],
  airHorn: ['sfx/air-horn.mp3'],
  vuvuzela: ['sfx/vuvuzela.mp3'],
  firework1: ['sfx/firework-1.mp3'],
  firework2: ['sfx/firework-2.mp3'],
  dog1: ['sfx/dog-1.mp3'],
  dog2: ['sfx/dog-2.mp3'],
} as const;

/** The length of every music loop in seconds. */
const MUSIC: Record<Track, number> = {
  menu: 41.7391,
  morning: 67.5377,
  noon: 152,
  monsoon: 88,
  night: 68,
  festival: 64,
  sunset: 107.52,
  flowers: 109.7143,
  storm: 88,
  match: 92.16,
  blackout: 113.1429,
};

export type Sound = keyof typeof CORE | keyof typeof RARE;

const SOUNDS: Record<Sound, readonly [file: string, loop?: number]> = { ...CORE, ...RARE };

/** How much of a loop its file repeats before and after it. */
const PAD = 0.1;
/** After how many milliseconds a file that could not be loaded is tried again. */
const RETRY = 8000;
/** The silence that some browsers leave in front of an MP3. */
const LEAD = 1105 / 44100;

/** Makes a source go round `length` seconds of its sound without a seam. */
function around(src: AudioBufferSourceNode, length: number) {
  const spare = src.buffer!.duration - length;
  const padded = spare > PAD;
  src.loop = true;
  src.loopStart = (padded ? PAD : 0) + (spare - (padded ? 2 * PAD : 0) > 0.01 ? LEAD : 0);
  src.loopEnd = src.loopStart + length;
  return src;
}

/** Fetches sounds and keeps them ready to play. */
export class Bank {
  private ctx: BaseAudioContext;
  private jobs = new Map<string, Promise<AudioBuffer | null>>();
  private ready = new Map<string, AudioBuffer>();

  constructor(ctx: BaseAudioContext) {
    this.ctx = ctx;
    this.load(...(Object.keys(CORE) as Sound[]));
  }

  get(name: Sound) {
    return this.ready.get(SOUNDS[name][0]);
  }

  load(...names: Sound[]) {
    return Promise.all(names.map((name) => this.fetch(SOUNDS[name][0])));
  }

  /** Gets the sounds of a level and forgets those of the others. */
  stock(names: readonly Sound[]) {
    for (const name of Object.keys(RARE) as Sound[]) if (!names.includes(name)) this.drop(SOUNDS[name][0]);
    void this.load(...names);
  }

  /** A source for a sound that has arrived, set to go round if the sound is a loop. */
  source(name: Sound) {
    const buffer = this.get(name);
    if (!buffer) return;
    const src = new AudioBufferSourceNode(this.ctx, { buffer });
    const length = SOUNDS[name][1];
    return length ? around(src, length) : src;
  }

  /** The music of a track, which is not kept because it is large. */
  async music(track: Track) {
    const path = `music/${track}.mp3`;
    const buffer = await this.fetch(path);
    this.drop(path);
    return buffer && around(new AudioBufferSourceNode(this.ctx, { buffer }), MUSIC[track]);
  }

  private fetch(path: string) {
    const running = this.jobs.get(path);
    if (running) return running;
    const job = fetch(BASE + path)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(path))))
      .then((data) => this.ctx.decodeAudioData(data))
      .then((buffer) => {
        if (this.jobs.get(path) === job) this.ready.set(path, buffer);
        return buffer;
      })
      .catch(() => {
        setTimeout(() => this.jobs.get(path) === job && this.jobs.delete(path), RETRY);
        return null;
      });
    this.jobs.set(path, job);
    return job;
  }

  private drop(path: string) {
    this.jobs.delete(path);
    this.ready.delete(path);
  }
}
