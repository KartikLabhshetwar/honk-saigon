export type TrackName = 'menu' | 'morning' | 'noon' | 'monsoon' | 'night';

type Lead = 'pluck' | 'flute';

interface Track {
  seed: number;
  bpm: number;
  root: number;
  scale: number[];
  swing: number;
  pluck: OscillatorType;
  padWave: OscillatorType;
  padCutoff: number;
  leadA: Lead;
  leadB: Lead;
  a: string;
  b: string;
  chordsA: number[][];
  chordsB: number[][];
  bass: string;
  kick: string;
  snare: string;
  hat: string;
}

interface Note {
  deg: number;
  len: number;
}

const MAJOR = [0, 2, 4, 7, 9];
const MINOR = [0, 3, 5, 7, 10];
const LOOKAHEAD = 0.15;
const TICK_MS = 25;
const FADE = 1.5;
const FILL_STEPS = [8, 10, 12, 13, 14, 15];

const TRACKS: Record<TrackName, Track> = {
  menu: {
    seed: 11,
    bpm: 92,
    root: 62,
    scale: MAJOR,
    swing: 0.16,
    pluck: 'triangle',
    padWave: 'sawtooth',
    padCutoff: 800,
    leadA: 'pluck',
    leadB: 'flute',
    a: '5-.34-3-2---....' + '..2.3-5-4---2-..' + '5-.34-3-2-1-0---' + '1-2-1---0-------',
    b: '7---6-5-6---5-3-' + '4-----3-2-3-----' + '7---6-5-6-7-8---' + '7-6-5---3-------',
    chordsA: [[0, 4, 7, 11], [-3, 0, 4, 7], [-7, -3, 0, 4], [-5, -1, 2, 5]],
    chordsB: [[-7, -3, 0, 4], [-5, -1, 2, 5], [-8, -5, -1, 2], [-3, 0, 4, 7]],
    bass: 'R.....R...F.R...',
    kick: 'x......ox.......',
    snare: '....o.......o...',
    hat: '..o...o...o...o.',
  },
  morning: {
    seed: 23,
    bpm: 116,
    root: 67,
    scale: MAJOR,
    swing: 0.08,
    pluck: 'triangle',
    padWave: 'triangle',
    padCutoff: 1400,
    leadA: 'pluck',
    leadB: 'pluck',
    a: '0.2.3.5-3.2.0-..' + '3.3.4-3-2---....' + '0.2.3.5-6-5-3-2-' + '3-2-1-2-0---....',
    b: '5.5.6-5-3.3.5---' + '6.6.7-6-5---3---' + '8-7-6-5-6-5-3-2-' + '3---2---5-------',
    chordsA: [[0, 4, 7], [-5, -1, 2], [-3, 0, 4], [-7, -3, 0]],
    chordsB: [[-7, -3, 0], [0, 4, 7], [-5, -1, 2], [0, 4, 7]],
    bass: 'R..OR..O.R.OR...',
    kick: 'x.....x.x.......',
    snare: '....x.......x...',
    hat: 'o.x.o.x.o.x.o.xo',
  },
  noon: {
    seed: 37,
    bpm: 132,
    root: 57,
    scale: MAJOR,
    swing: 0,
    pluck: 'square',
    padWave: 'sawtooth',
    padCutoff: 1200,
    leadA: 'pluck',
    leadB: 'pluck',
    a: '5-5-7-8-..a-8-7-' + '8-7-5-..6-7-----' + '5-5-7-8-..a-b-a-' + 'c-b-a-8-a-------',
    b: 'a.a8.a.b-a.8-7--' + '8.87.8.a-8.7-5--' + 'a.a8.a.b-d.c-b--' + '8-a-b-c-a-------',
    chordsA: [[0, 4, 7], [-3, 0, 4], [-7, -3, 0], [-5, -1, 2]],
    chordsB: [[-7, -3, 0], [-5, -1, 2], [0, 4, 7], [-3, 0, 4]],
    bass: 'R.R.O.R.R.R.O.RF',
    kick: 'x...x...x...x...',
    snare: '....x.......x...',
    hat: 'oxoxoxoxoxoxoxox',
  },
  monsoon: {
    seed: 41,
    bpm: 100,
    root: 64,
    scale: MINOR,
    swing: 0.1,
    pluck: 'triangle',
    padWave: 'sawtooth',
    padCutoff: 650,
    leadA: 'flute',
    leadB: 'pluck',
    a: '3-----2-1-0-----' + '1---2---3-4-3---' + '5-----4-3-2-1---' + '2---1---0-------',
    b: '5.4.3.4.5---3---' + '4.3.2.3.4---1---' + '5.4.3.4.5.7.8---' + '7-5-4---3-------',
    chordsA: [[0, 3, 7, 10], [-4, 0, 3, 7], [-7, -4, 0, 3], [-5, -2, 2, 5]],
    chordsB: [[-4, 0, 3, 7], [-2, 2, 5, 9], [0, 3, 7, 10], [-5, -2, 2, 5]],
    bass: 'R.......R..F....',
    kick: 'x.......x.o.....',
    snare: '....o.......x...',
    hat: 'o.o.o.o.o.o.o.oo',
  },
  night: {
    seed: 53,
    bpm: 124,
    root: 60,
    scale: MINOR,
    swing: 0.04,
    pluck: 'square',
    padWave: 'sawtooth',
    padCutoff: 1600,
    leadA: 'pluck',
    leadB: 'flute',
    a: '5.5.4.5.7-5-4-3-' + '4-3-2-..3---0---' + '5.5.4.5.7-8-9-8-' + '7-5-4-3-5-------',
    b: '3.3.3.4-..3.2.0-' + '2.2.2.3-..2.1.0-' + '3.3.3.4-..5.7.8-' + '7---5---8-------',
    chordsA: [[0, 3, 7], [-4, 0, 3], [3, 7, 10], [-2, 2, 5]],
    chordsB: [[-4, 0, 3], [-2, 2, 5], [0, 3, 7], [-5, -1, 2]],
    bass: 'R.O.R.O.R.O.R.OF',
    kick: 'x...x...x...x...',
    snare: '....x.......x..o',
    hat: 'o.x.o.x.o.x.o.xx',
  },
};

const DEGREES = '0123456789abcdef';

function parsePhrase(s: string): (Note | null)[] {
  const notes: (Note | null)[] = [];
  for (let i = 0; i < s.length; i++) {
    const deg = DEGREES.indexOf(s[i]);
    if (deg < 0) {
      notes.push(null);
      continue;
    }
    let len = 1;
    while (s[i + len] === '-') len++;
    notes.push({ deg, len });
  }
  return notes;
}

function hash(...n: number[]): number {
  let h = 2166136261;
  for (const x of n) h = Math.imul(h ^ x, 16777619);
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

function hz(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

function velocity(c: string | undefined): number {
  return c === 'x' ? 1 : c === 'o' ? 0.55 : 0;
}

class Voices {
  private ctx: AudioContext;
  private out: AudioNode;
  private noise: AudioBuffer;

  constructor(ctx: AudioContext, out: AudioNode, noise: AudioBuffer) {
    this.ctx = ctx;
    this.out = out;
    this.noise = noise;
  }

  private release(src: AudioScheduledSourceNode, g: GainNode, t: number, end: number) {
    src.start(t);
    src.stop(end);
    src.onended = () => g.disconnect();
  }

  private burst(t: number, type: BiquadFilterType, freq: number, q: number, vol: number, decay: number) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + decay);
    s.connect(f).connect(g).connect(this.out);
    s.start(t, Math.random() * 1.5);
    s.stop(t + decay + 0.02);
    s.onended = () => g.disconnect();
  }

  kick(t: number, v: number) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(0.9 * v, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    o.connect(g).connect(this.out);
    this.release(o, g, t, t + 0.3);
  }

  snare(t: number, v: number) {
    this.burst(t, 'bandpass', 1800, 0.8, 0.45 * v, 0.14);
  }

  hat(t: number, v: number) {
    this.burst(t, 'highpass', 7000, 0.7, 0.16 * v, 0.045);
  }

  cymbal(t: number) {
    this.burst(t, 'highpass', 5000, 0.5, 0.1, 0.9);
  }

  bass(t: number, f: number, d: number) {
    const o = this.ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = f;
    const lp = this.ctx.createBiquadFilter();
    lp.frequency.value = 700;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.42, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.12, t + d);
    g.gain.exponentialRampToValueAtTime(0.001, t + d + 0.08);
    o.connect(lp).connect(g).connect(this.out);
    this.release(o, g, t, t + d + 0.1);
  }

  pad(t: number, freqs: number[], d: number, wave: OscillatorType, cutoff: number) {
    const lp = this.ctx.createBiquadFilter();
    lp.frequency.value = cutoff;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.045, t + 0.35);
    g.gain.setValueAtTime(0.045, t + d - 0.3);
    g.gain.linearRampToValueAtTime(0, t + d);
    lp.connect(g).connect(this.out);
    freqs.forEach((f, i) => {
      const o = this.ctx.createOscillator();
      o.type = wave;
      o.frequency.value = f;
      o.detune.value = i % 2 ? 7 : -7;
      o.connect(lp);
      o.start(t);
      o.stop(t + d + 0.02);
      if (i === 0) o.onended = () => g.disconnect();
    });
  }

  pluck(t: number, f: number, d: number, wave: OscillatorType, vol: number) {
    const o = this.ctx.createOscillator();
    o.type = wave;
    o.frequency.setValueAtTime(f * 1.03, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
    const lp = this.ctx.createBiquadFilter();
    lp.Q.value = 4;
    lp.frequency.setValueAtTime(Math.min(f * 8, 9000), t);
    lp.frequency.exponentialRampToValueAtTime(f * 1.5, t + 0.25);
    const g = this.ctx.createGain();
    const end = t + Math.max(0.35, Math.min(d, 0.9));
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, end);
    o.connect(lp).connect(g).connect(this.out);
    this.release(o, g, t, end + 0.02);
  }

  flute(t: number, f: number, d: number) {
    const ctx = this.ctx;
    const end = t + Math.max(d, 0.12);
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(f * 0.97, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.06);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 5.2;
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(f * 0.007, t + Math.min(0.3, d));
    lfo.connect(depth).connect(o.frequency);
    const breath = ctx.createBufferSource();
    breath.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = f * 2;
    bp.Q.value = 6;
    const air = ctx.createGain();
    air.gain.value = 0.5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.24, t + 0.07);
    g.gain.setValueAtTime(0.2, end - 0.1);
    g.gain.linearRampToValueAtTime(0, end);
    o.connect(g);
    breath.connect(bp).connect(air).connect(g);
    g.connect(this.out);
    lfo.start(t);
    lfo.stop(end + 0.02);
    breath.start(t, Math.random() * 1.5);
    breath.stop(end + 0.02);
    this.release(o, g, t, end + 0.02);
  }
}

class Player {
  readonly gain: GainNode;
  private ctx: AudioContext;
  private tr: Track;
  private voices: Voices;
  private a: (Note | null)[];
  private b: (Note | null)[];
  private stepDur: number;
  private step = 0;
  private next: number;
  private timer: number;

  constructor(ctx: AudioContext, out: AudioNode, noise: AudioBuffer, tr: Track) {
    this.ctx = ctx;
    this.tr = tr;
    this.gain = ctx.createGain();
    this.gain.connect(out);
    this.voices = new Voices(ctx, this.gain, noise);
    this.a = parsePhrase(tr.a);
    this.b = parsePhrase(tr.b);
    this.stepDur = 60 / tr.bpm / 4;
    const t = ctx.currentTime;
    this.next = t + 0.06;
    this.gain.gain.setValueAtTime(0, t);
    this.gain.gain.linearRampToValueAtTime(1, t + FADE);
    this.timer = window.setInterval(() => this.tick(), TICK_MS);
    this.tick();
  }

  fadeOut() {
    const t = this.ctx.currentTime;
    this.gain.gain.cancelScheduledValues(t);
    this.gain.gain.setValueAtTime(this.gain.gain.value, t);
    this.gain.gain.linearRampToValueAtTime(0, t + FADE);
    window.setTimeout(() => {
      clearInterval(this.timer);
      this.gain.disconnect();
    }, FADE * 1000 + 300);
  }

  private tick() {
    const now = this.ctx.currentTime;
    while (this.next < now) this.advance();
    while (this.next < now + LOOKAHEAD) {
      this.play(this.step, this.next + (this.step % 2 ? this.tr.swing * this.stepDur : 0));
      this.advance();
    }
  }

  private advance() {
    this.next += this.stepDur;
    this.step++;
  }

  private play(step: number, t: number) {
    const tr = this.tr;
    const s = step % 16;
    const bar = Math.floor(step / 16) % 16;
    const cycle = Math.floor(step / 256);
    const phrase = bar >> 2;
    const local = bar % 4;
    const isB = phrase === 2;
    const chord = (isB ? tr.chordsB : tr.chordsA)[local];
    const rnd = (k: number) => hash(tr.seed, cycle, bar, s, k);

    this.drums(s, bar, cycle, isB, t, rnd);

    if (s === 0) {
      const padRoot = tr.root - 12;
      this.voices.pad(t, chord.map((n) => hz(padRoot + n)), this.stepDur * 16, tr.padWave, tr.padCutoff);
    }

    const bassChar = tr.bass[s];
    if (bassChar !== '.') {
      const base = tr.root - 24 + (((chord[0] % 12) + 12) % 12);
      const off = bassChar === 'O' ? 12 : bassChar === 'F' ? 7 : 0;
      this.voices.bass(t, hz(base + off), this.stepDur * 1.8);
    }

    const lead = isB ? tr.leadB : phrase === 3 && cycle % 2 ? tr.leadB : tr.leadA;
    const note = (isB ? this.b : this.a)[local * 16 + s];
    if (note) {
      let deg = note.deg;
      const varied = (phrase === 1 || phrase === 3 || (isB && cycle % 2 === 1)) && local > 0 && s > 0;
      if (varied && rnd(1) < 0.3) deg = Math.max(0, deg + (rnd(2) < 0.5 ? -1 : 1));
      const midi = tr.root + tr.scale[deg % 5] + 12 * Math.floor(deg / 5);
      const d = note.len * this.stepDur;
      if (lead === 'flute') this.voices.flute(t, hz(midi), d * 0.95);
      else this.voices.pluck(t, hz(midi), d, tr.pluck, 0.26);
    }

    if (lead === 'flute' && s % 4 === 2) {
      const n = chord[(s >> 2) % chord.length];
      this.voices.pluck(t, hz(tr.root + n), this.stepDur * 2, tr.pluck, 0.08);
    }
  }

  private drums(s: number, bar: number, cycle: number, isB: boolean, t: number, rnd: (k: number) => number) {
    const tr = this.tr;
    const v = this.voices;
    const intro = cycle === 0 && bar < 2;
    const breakdown = isB && cycle % 2 === 1;
    const fill = bar % 8 === 7 && s >= 8;

    if (s === 0 && bar % 8 === 0 && (bar > 0 || cycle > 0)) v.cymbal(t);

    const hat = velocity(tr.hat[s]);
    if (hat) v.hat(t, hat);
    else if (rnd(3) < 0.1) v.hat(t, 0.3);

    if (intro) return;
    if (fill) {
      if (s === 8) v.kick(t, 1);
      const i = FILL_STEPS.indexOf(s);
      if (i >= 0) v.snare(t, 0.35 + i * 0.12);
      return;
    }
    const kick = velocity(tr.kick[s]);
    if (kick && !breakdown) v.kick(t, kick);
    const snare = velocity(tr.snare[s]);
    if (snare) v.snare(t, breakdown ? snare * 0.5 : snare);
  }
}

export class Music {
  private ctx: AudioContext;
  private out: AudioNode;
  private noise: AudioBuffer;
  private player?: Player;
  current?: TrackName;

  constructor(ctx: AudioContext, out: AudioNode, noise: AudioBuffer) {
    this.ctx = ctx;
    this.out = out;
    this.noise = noise;
  }

  play(name: TrackName) {
    if (name === this.current) return;
    this.player?.fadeOut();
    this.current = name;
    this.player = new Player(this.ctx, this.out, this.noise, TRACKS[name]);
  }

  stop() {
    this.player?.fadeOut();
    this.player = undefined;
    this.current = undefined;
  }
}
