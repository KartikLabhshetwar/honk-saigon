import { keep, recall } from './saved';

/** One step of the ladder: how the game is drawn. */
export interface Rung {
  /** What the picture goes through: a film camera with all it does, a short way with little of that, or nothing at all. */
  lens: 'film' | 'short' | 'bare';
  /** Points of the picture to a point of the page, and how many of those are drawn anew in every frame. */
  shown: number;
  drawn: number;
  /** Points across the picture of the shadows. Without one, soft spots lie under everyone on the road. */
  shadow: number;
  /** How many metres of street are drawn, and up to where vehicles are the detailed ones. */
  reach: number;
  near: number;
  /** Whether the street is full of people and parked bikes, which counts from the next visit on. */
  crowded: boolean;
  /** Whether finer shapes and full pictures come after the simple ones of the start. */
  detailed: boolean;
  sharp: boolean;
  /** How long the graphics chip takes for a frame, compared with the best step. */
  cost: number;
}

const film = { lens: 'film', reach: 300, near: 45, crowded: true, detailed: true, sharp: true } as const;
const short = { lens: 'short', shadow: 1024, reach: 200, near: 26, crowded: false, detailed: true, sharp: false } as const;
const bare = { lens: 'bare', shadow: 0, reach: 140, near: 0, crowded: false, detailed: false, sharp: false } as const;

export const LADDER: Rung[] = [
  { ...film, shown: 1.5, drawn: 1, shadow: 3072, cost: 1 },
  { ...film, shown: 1.5, drawn: 0.8, shadow: 2048, cost: 0.8 },
  { ...film, shown: 1.2, drawn: 0.65, shadow: 2048, cost: 0.62 },
  { ...film, shown: 1, drawn: 0.55, shadow: 2048, cost: 0.52 },
  { ...short, shown: 1.5, drawn: 1.5, cost: 0.4 },
  { ...short, shown: 1.2, drawn: 1.2, cost: 0.3 },
  { ...short, shown: 1, drawn: 1, cost: 0.24 },
  { ...short, shown: 0.8, drawn: 0.8, cost: 0.2 },
  { ...bare, shown: 1, drawn: 1, cost: 0.08 },
  { ...bare, shown: 0.6, drawn: 0.6, cost: 0.04 },
];
const END = LADDER.length - 1;
const LENSES = LADDER.map((rung) => rung.lens);

/** The step the game is on. */
export let quality = LADDER[0];

/** The last step with a lens. */
export const simplest = (lens: Rung['lens']) => LADDER[LENSES.lastIndexOf(lens)];

/** What a browser tells about the machine it runs on before anything is drawn. */
export interface Signs {
  touch: boolean;
  /** The name of the graphics chip, as far as it is told, and whether the processor has to draw in its place. */
  chip: string;
  software: boolean;
  cores: number;
  memory: number;
}

const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;
/** Chips inside a processor that hardly ever carry the whole film. */
const WEAK = /intel|mali|adreno|powervr|videocore|tegra|radeon(\(tm\))? (vega \d+ )?graphics/i;

export function signs(): Signs {
  const ask = (failIfMajorPerformanceCaveat: boolean) => document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat });
  const quick = ask(true);
  const gl = quick ?? ask(false);
  const more = gl?.getExtension('WEBGL_debug_renderer_info');
  const chip = gl ? String(gl.getParameter(more ? more.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : '';
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  const { hardwareConcurrency: cores = 4, deviceMemory: memory = 4 } = navigator as Navigator & { deviceMemory?: number };
  return { touch: matchMedia('(pointer: coarse)').matches, chip, software: !!gl && (!quick || SOFTWARE.test(chip)), cores, memory };
}

/** The step a machine starts on, and the best one that is worth trying there. Phones and tablets have no memory for the whole film. */
function place({ touch, chip, software, cores, memory }: Signs) {
  if (software) return { start: END, top: END };
  const start = LENSES.indexOf(touch || WEAK.test(chip) || cores < 4 || memory < 4 ? 'short' : 'film');
  return { start, top: touch ? start : 0 };
}

/** Below 50 frames a second, or 40 behind the still at the start, a step is too much. The next one should be good for 70. */
const SLOW = 1 / 50;
const HOPELESS = 1 / 40;
const AIM = 1 / 70;
/** Seconds of late frames that move the game down, and of even ones that let it try one step more. */
const TIRED = 1.5;
const RESTED = 40;
/** For how many days a step that was too much is not tried again. */
const WARY = 7;
const KEY = 'honk-saigon-quality';

/** Watches how evenly the frames come and finds the step of the ladder that fits. */
export class Pace {
  rung = 0;
  private roof: number;
  private chip: string;
  private day: number;
  private beat = 1 / 60;
  private mean = 1 / 60;
  private work = 0;
  private late = 0;
  private even = 0;
  /** Where the last way down began, and how long a frame took there. */
  private fell: { rung: number; roof: number; mean: number } | null = null;
  /** How long a frame may take where the browser itself holds them back. */
  private bound = 0;

  constructor(signs: Signs, day = Math.floor(Date.now() / 864e5)) {
    const { start, top } = place(signs);
    this.chip = signs.chip;
    this.day = day;
    let last: any = null;
    try {
      last = JSON.parse(recall(KEY) ?? 'null');
    } catch {}
    const known = last?.chip === signs.chip && [last.rung, last.roof, last.day].every(Number.isInteger);
    this.roof = known && day - last.day < WARY ? Math.min(END, Math.max(top, last.roof)) : top;
    this.move(known ? Math.min(END, Math.max(this.roof, last.rung)) : start);
  }

  /** Takes in how long the last frame took and how long the game worked on it. Tells whether the game now belongs on another step: at the best one frames are late when the screen could show more, further down only below 50 a second. */
  tick(dt: number, work: number) {
    if (dt > 1) return false;
    this.beat += (dt - this.beat) * (dt < this.beat ? 0.03 : 0.002);
    this.mean += (dt - this.mean) * 0.1;
    this.work += (work - this.work) * 0.1;
    const due = Math.max(this.bound, this.rung ? SLOW : Math.min(SLOW, this.beat * 1.4));
    this.late = dt > due ? this.late + dt : Math.max(0, this.late - dt / 2);
    this.even = dt > due ? 0 : this.even + dt;
    if (this.even > TIRED) this.fell = null;
    return this.late > TIRED && this.fall(this.mean, this.work, Math.min(END, this.rung + 1));
  }

  /** Judges the first frames, which nobody sees yet. */
  judge(dt: number, work: number) {
    return dt > Math.max(HOPELESS, this.bound) && this.fall(dt, work, this.roof);
  }

  /** Tries one step more after a long time without a late frame. A better lens takes long to set up, so that waits for the next visit. */
  rise() {
    if (this.even < RESTED || this.rung <= this.roof) return false;
    const up = this.rung - 1;
    if (LADDER[up].lens === quality.lens) return this.move(up);
    this.note(up);
    return false;
  }

  /** Goes on with the next simpler lens after the graphics chip has given up. */
  flee() {
    this.roof = Math.min(END, LENSES.lastIndexOf(quality.lens) + 1);
    this.move(this.roof);
  }

  /** Goes down to where a frame would be done in time, but first as far as this lens can go. When the last way down has not made frames any faster and the game itself is quick, it is the browser that holds them back, for example to save the battery: then it goes back up and takes them as they come. */
  private fall(mean: number, work: number, roof: number) {
    const { fell } = this;
    if (fell && mean > fell.mean * 0.9 && work < mean / 2) {
      this.bound = mean * 1.2;
      this.fell = null;
      this.roof = fell.roof;
      return this.move(fell.rung);
    }
    this.fell = { rung: this.rung, roof: this.roof, mean };
    this.roof = roof;
    const last = LENSES.lastIndexOf(quality.lens);
    const fits = LADDER.findIndex((rung, i) => i > this.rung && (mean * rung.cost) / quality.cost < AIM);
    return this.move(Math.min(fits < 0 ? END : fits, this.rung < last ? last : END));
  }

  private move(to: number) {
    const moves = to !== this.rung;
    this.rung = to;
    quality = LADDER[to];
    this.late = this.even = 0;
    this.mean = this.beat;
    if (moves) this.note(to);
    return moves;
  }

  /** Remembers where the next visit starts. */
  private note(rung: number) {
    const { roof, day, chip } = this;
    keep(KEY, JSON.stringify({ rung, roof, day, chip }));
  }
}

const TRIAL = 16;

/** How many seconds a frame takes just now: the middle one of sixteen, or of those that fit into a second. */
export const tempo = () =>
  new Promise<number>((done) => {
    const at: number[] = [];
    const tick = (now: number) => {
      at.push(now);
      if (at.length < 3 || (at.length <= TRIAL && now - at[0] < 1000)) return void requestAnimationFrame(tick);
      const took = at.slice(1).map((t, i) => t - at[i]).sort((a, b) => a - b);
      done(took[took.length >> 1] / 1000);
    };
    requestAnimationFrame(tick);
  });
