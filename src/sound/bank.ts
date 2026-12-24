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
} as const;

/** Sounds of single levels, fetched when one of them is about to need them. */
export const RARE = {
  road: ['sfx/ambience-road.mp3', 46],
  birds: ['sfx/ambience-birds.mp3', 42],
  bazaar: ['sfx/ambience-bazaar.mp3', 46],
  crowd: ['sfx/ambience-crowd.mp3', 46],
  awning: ['sfx/ambience-awning.mp3', 46],
  insects: ['sfx/ambience-insects.mp3', 46],
  victory: ['sfx/ambience-victory.mp3', 46],
  storm: ['sfx/ambience-storm.mp3', 22],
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

/** The voices of the passengers, each fetched when its owner is about to get on. */
export const CAST = {
  aunty: ['voice/aunty.mp3'],
  student: ['voice/student.mp3'],
  business: ['voice/business.mp3'],
  grandma: ['voice/grandma.mp3'],
  tourist: ['voice/tourist.mp3'],
  chef: ['voice/chef.mp3'],
} as const;

/** The people beside the road, fetched when the first of a kind comes near: some call now and then, a crowd goes on all the time. */
export const FOLK = {
  seller: ['street/seller.mp3'],
  caller: ['street/caller.mp3'],
  kids: ['street/kids.mp3'],
  market: ['street/market.mp3', 17],
  cafe: ['street/cafe.mp3', 14],
  radio: ['street/radio.mp3', 20],
  fans: ['street/fans.mp3', 14],
  generator: ['street/generator.mp3', 6],
} as const;

export type Sound = keyof typeof CORE | keyof typeof RARE | keyof typeof CAST | keyof typeof FOLK;

const SOUNDS: Record<Sound, readonly [file: string, loop?: number]> = { ...CORE, ...RARE, ...CAST, ...FOLK };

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

  /** Gets some sounds of a shelf and forgets the others on it. */
  stock(shelf: typeof RARE | typeof CAST | typeof FOLK, names: readonly Sound[]) {
    for (const name of Object.keys(shelf) as Sound[]) if (!names.includes(name)) this.drop(SOUNDS[name][0]);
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
