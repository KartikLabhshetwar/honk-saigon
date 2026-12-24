import type { Camera } from 'three/webgpu';
import { Bank, type Sound } from './bank';

/** Up to here the output is left alone, and the rest is bent to stay below full scale. */
const CEILING = 0.8;
const ROOM = 0.18;
/** Takes back what the limiter adds to quiet sounds. */
const TRIM = 0.66;
const PAUSE = 0.25;
const MUTE = 0.12;
/** How far apart the two halves of the bed are, from 0 to 1. */
const WIDTH = 0.75;
const AHEAD = 2.5;
const BESIDE = 3.5;
/** The walls of the street that throw a sound back: seconds and strength on the left and on the right. */
const WALLS = [
  [[0.019, 0.5], [0.043, 0.36], [0.087, 0.2]],
  [[0.025, 0.46], [0.052, 0.33], [0.078, 0.22]],
];

export interface Point {
  x: number;
  y: number;
  z: number;
}

/** How a sound is played once: `at` and `len` are seconds, `from` is where in the file it starts, `low` a low-pass in hertz. */
export interface Cue {
  vol?: number;
  rate?: number;
  at?: number;
  from?: number;
  len?: number;
  pan?: number;
  low?: number;
  echo?: number;
}

/** What gives way to a voice or a result: the share of its loudness that is left, or decibels for the tones that carry words. */
const FULL = { world: 1, bed: 1, music: 1, words: 0 };
export type Dip = Partial<typeof FULL>;

/** A sound parameter that is only touched when its goal moves enough to hear. */
export class Dial {
  private param: AudioParam;
  private goal: number;

  constructor(param: AudioParam) {
    this.param = param;
    this.goal = param.value;
  }

  /** Moves to a value and is nearly there after `ease` seconds. */
  to(value: number, now: number, ease: number) {
    if (Math.abs(value - this.goal) <= Math.abs(this.goal) * 0.003) return;
    this.goal = value;
    this.param.setTargetAtTime(value, now, ease / 3);
  }
}

/** The listener, who stands a little in front of the camera. */
export class Ear {
  far = 0;
  side = 0;
  front = 0;
  private x = 0;
  private y = 0;
  private z = 0;
  private right = [1, 0, 0];
  private back = [0, 0, 1];

  /** Follows the camera. */
  aim(camera: Camera) {
    const m = camera.matrixWorld.elements;
    this.x = m[12] - m[8] * AHEAD;
    this.y = m[13] - m[9] * AHEAD;
    this.z = m[14] - m[10] * AHEAD;
    for (let i = 0; i < 3; i++) {
      this.right[i] = m[i];
      this.back[i] = m[8 + i];
    }
  }

  /** Measures how far away a place is, how far to the side, from -1 on the left to 1 on the right, and how far in front, from -1 behind. */
  find(p: Point) {
    const x = p.x - this.x;
    const y = p.y - this.y;
    const z = p.z - this.z;
    this.far = Math.sqrt(x * x + y * y + z * z);
    const { right, back } = this;
    this.side = (x * right[0] + y * right[1] + z * right[2]) / Math.max(this.far, BESIDE);
    this.front = -(x * back[0] + y * back[1] + z * back[2]) / Math.max(this.far, BESIDE);
    return this;
  }
}

/** The echo between two rows of houses: a few slaps from the walls and a short dark tail. */
function street(ctx: BaseAudioContext) {
  const rate = ctx.sampleRate;
  const echo = ctx.createBuffer(2, Math.round(rate * 0.6), rate);
  WALLS.forEach((slaps, side) => {
    const x = echo.getChannelData(side);
    let dull = 0;
    for (let i = Math.round(0.03 * rate); i < x.length; i++) {
      const t = i / rate;
      dull += (Math.random() * 2 - 1 - dull) * (0.6 - 0.8 * t);
      x[i] = dull * 0.16 * Math.exp(-t * 11);
    }
    for (const [at, strength] of slaps) x[Math.round(at * rate)] += strength;
  });
  return echo;
}

/** A curve for inputs from -2 to 2 that never leaves the range of the output. */
function bent() {
  return Float32Array.from({ length: 4097 }, (_, i) => {
    const v = i / 1024 - 2;
    const over = Math.abs(v) - CEILING;
    return over <= 0 ? v : Math.sign(v) * (CEILING + ROOM * Math.tanh(over / ROOM));
  });
}

/** Goes to a value in a straight line. */
export function ramp(param: AudioParam, to: number, now: number, time: number) {
  param.cancelScheduledValues(now);
  param.setValueAtTime(param.value, now);
  param.linearRampToValueAtTime(to, now + time);
}

/** The mixing desk: the street, the voices and the music go through a pause fader, the interface does not, and one gentle limiter takes them all. */
export class Mixer {
  readonly ctx: AudioContext;
  readonly bank: Bank;
  readonly world: GainNode;
  readonly voice: GainNode;
  /** The sound that hangs over a whole place. */
  readonly bed: GainNode;
  /** The left and the right half of the bed, of one channel each, so that a stereo recording does not make the others louder. */
  readonly sides: readonly AudioNode[];
  readonly music: GainNode;
  /** The tones that carry words, in everything but the voices. */
  readonly words: BiquadFilterNode;
  readonly ui: GainNode;
  muted: boolean;
  private echo: ConvolverNode;
  private game: GainNode;
  private out: GainNode;
  private dips = { ...FULL, until: 0 };
  /** Until when the pause screen covers every fade. */
  private covered = 0;

  constructor(ctx: AudioContext, muted: boolean) {
    this.ctx = ctx;
    this.muted = muted;
    this.bank = new Bank(ctx);
    const bus = (to: AudioNode, gain = 1) => {
      const node = new GainNode(ctx, { gain });
      node.connect(to);
      return node;
    };
    this.out = bus(ctx.destination, muted ? 0 : 1);
    const guard = new WaveShaperNode(ctx, { curve: bent() });
    guard.connect(this.out);
    const limiter = new DynamicsCompressorNode(ctx, { threshold: -10, knee: 8, ratio: 8, attack: 0.003, release: 0.2 });
    limiter.connect(bus(guard, 0.5));
    const desk = bus(limiter, TRIM);
    this.game = bus(desk);
    this.ui = bus(desk);
    this.voice = bus(this.game);
    this.words = new BiquadFilterNode(ctx, { type: 'peaking', frequency: 2000, Q: 0.5 });
    this.words.connect(this.game);
    this.world = bus(this.words);
    this.bed = bus(this.words);
    this.music = bus(this.words);
    this.sides = [-WIDTH, WIDTH].map((pan) => {
      const side = new StereoPannerNode(ctx, { pan, channelCount: 1, channelCountMode: 'explicit' });
      side.connect(this.bed);
      return side;
    });
    this.echo = new ConvolverNode(ctx, { buffer: street(ctx) });
    this.echo.connect(this.world);
    document.addEventListener('visibilitychange', () => (document.hidden ? void ctx.suspend() : this.wake()));
    window.addEventListener('pointerup', () => this.wake());
  }

  get now() {
    return this.ctx.currentTime;
  }

  /** Brings the sound back after the browser or the phone has stopped it. */
  wake() {
    if (this.ctx.state !== 'running' && !document.hidden) void this.ctx.resume();
  }

  get held() {
    return this.covered === Infinity;
  }

  /** Silences everything but the interface behind a pause screen. */
  hold(on: boolean) {
    if (on === this.held) return;
    this.covered = on ? Infinity : this.now + PAUSE / 2;
    ramp(this.game.gain, on ? 0 : 1, this.now, PAUSE);
  }

  /** How long a fade may take: hardly any time behind the pause screen, so that nothing old comes back with the sound. */
  fade(time: number) {
    return this.now < this.covered ? 0.02 : time;
  }

  mute(on: boolean) {
    this.muted = on;
    ramp(this.out.gain, on ? 0 : 1, this.now, MUTE);
  }

  /** Pulls parts of the game back for some seconds. */
  duck(time: number, to: Dip) {
    const { now, dips } = this;
    const running = now < dips.until;
    dips.until = Math.max(running ? dips.until : 0, now + time);
    for (const name of ['world', 'bed', 'music', 'words'] as const) {
      const { gain } = this[name];
      dips[name] = Math.min(running ? dips[name] : FULL[name], to[name] ?? FULL[name]);
      gain.cancelScheduledValues(now);
      gain.setTargetAtTime(dips[name], now, 0.04);
      gain.setTargetAtTime(FULL[name], dips.until, 0.25);
    }
  }

  /** Sends a part of a sound into the echo of the street. */
  send(from: AudioNode, gain: number) {
    const node = new GainNode(this.ctx, { gain });
    from.connect(node).connect(this.echo);
    return node;
  }

  /** Plays a sound once, or fetches it for the next time if it is not there yet. */
  play(name: Sound, to: AudioNode, { vol = 1, rate = 1, at = 0, from = 0, len, pan, low = 0, echo = 0 }: Cue = {}) {
    const { ctx } = this;
    const src = this.bank.source(name);
    if (!src) return void this.bank.load(name);
    src.playbackRate.value = rate;
    const gain = new GainNode(ctx, { gain: vol });
    let last: AudioNode = low ? src.connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: low, Q: 0.5 })) : src;
    last = last.connect(gain);
    if (pan !== undefined) last = last.connect(new StereoPannerNode(ctx, { pan }));
    last.connect(to);
    if (echo) this.send(gain, echo);
    src.onended = () => gain.disconnect();
    src.start(ctx.currentTime + at, from, len);
    return gain;
  }
}

/** A loop that runs only while it can be heard. A placed one also has a side and a tone. */
export class Loop {
  private mix: Mixer;
  private name: Sound;
  private to: AudioNode;
  private placed: boolean;
  private live: { src: AudioBufferSourceNode; vol: Dial; rate: Dial; pan?: Dial; tone?: Dial } | null = null;
  private wanted = { vol: 0, ease: 0, rate: 1, from: 0 };

  constructor(mix: Mixer, name: Sound, to: AudioNode, placed = false) {
    this.mix = mix;
    this.name = name;
    this.to = to;
    this.placed = placed;
  }

  /** Moves to a loudness within `ease` seconds; `from` is where in the loop to come in, or anywhere. */
  set(vol: number, ease: number, rate = 1, from = -1) {
    Object.assign(this.wanted, { vol, ease, rate, from });
    const { now } = this.mix;
    if (!this.live && vol > 0) this.begin();
    const { live } = this;
    if (!live) return;
    const time = this.mix.fade(ease);
    live.vol.to(vol, now, time);
    if (vol > 0) return live.rate.to(rate, now, 0.1);
    live.src.stop(now + time * 3);
    this.live = null;
  }

  /** Turns a placed loop to a side and makes it dull with distance. */
  place(pan: number, tone: number, ease: number) {
    this.live?.pan?.to(pan, this.mix.now, ease);
    this.live?.tone?.to(tone, this.mix.now, ease);
  }

  private begin() {
    const { mix, name, placed } = this;
    const { ctx, bank } = mix;
    const src = bank.source(name);
    if (!src) {
      void bank.load(name).then(([buffer]) => {
        const { vol, ease, rate, from } = this.wanted;
        if (buffer && vol > 0 && !this.live) this.set(vol, ease, rate, from);
      });
      return;
    }
    const gain = new GainNode(ctx, { gain: 0 });
    const tone = placed ? new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 800, Q: 0.4 }) : null;
    const pan = placed ? new StereoPannerNode(ctx) : null;
    (tone ? src.connect(tone) : src).connect(gain);
    (pan ? gain.connect(pan) : gain).connect(this.to);
    if (placed) mix.send(gain, 0.3);
    src.playbackRate.value = this.wanted.rate;
    src.onended = () => gain.disconnect();
    const length = src.loopEnd - src.loopStart;
    const { from } = this.wanted;
    src.start(mix.now, src.loopStart + (from < 0 ? Math.random() * length : from % length));
    this.live = { src, vol: new Dial(gain.gain), rate: new Dial(src.playbackRate), pan: pan ? new Dial(pan.pan) : undefined, tone: tone ? new Dial(tone.frequency) : undefined };
  }
}
