import type { Camera } from 'three/webgpu';
import type { Sound } from './bank';
import { Dial, Ear, type Mixer, type Point } from './mix';

/** Beyond this many metres a scooter is part of the background. */
const REACH = 42;
const FADE = 10;
const TICK = 0.05;
const SPEED_OF_SOUND = 343;
const STORED = 25;
/** How many of the nearest are kept in view, so that a voice does not jump between two that are about as far. */
const SPARE = 2;
/** The engines of the street with their power strokes a second at a normal pace. */
const ENGINES: [Sound, number][] = [['scooterHonda', 35], ['scooterVespa', 54], ['scooterHonda', 39], ['scooterHonda', 32], ['scooterKinetic', 63]];
const HORNS: [Sound, number][] = [['hornJawa', 1], ['hornSkoda', 1], ['hornSimson', 1.05], ['hornAlfa', 1], ['horn', 1.18], ['hornSkoda', 0.84], ['hornJawa', 1.12]];
const NORMAL = 9;
/** How loud all engines together may get: about as loud as one that is close. */
const CROWD = 0.4;
const { exp, max, min, random, sqrt } = Math;

/** Somebody else on the road. */
export interface Vehicle {
  p: Point;
  speed: number;
  cyclo: boolean;
  slot: number;
}

interface Voice {
  on: Vehicle | null;
  src: AudioBufferSourceNode | null;
  rate: Dial | null;
  input: BiquadFilterNode;
  tone: Dial;
  vol: Dial;
  pan: Dial;
  far: number;
  /** When its last scooter has faded away. */
  free: number;
}

const pitch = (v: Vehicle) => (ENGINES[v.slot % ENGINES.length][1] / STORED) * (0.42 + (0.58 * v.speed) / NORMAL);
const loudness = (far: number) => (4 / (4 + far)) ** 1.4 * min(1, max(0, (REACH - far) / FADE));
const clearness = (far: number) => 1300 + 11000 * exp(-far / 12);

/** The traffic around the listener: the nearest scooters, each with an engine that moves past, and horns and bells that answer now and then. */
export class Street {
  private mix: Mixer;
  private ear = new Ear();
  private voices: Voice[];
  private near: Vehicle[] = [];
  private cyclo: Vehicle | null = null;
  private away: number[] = [];
  private then = 0;
  private next = 0;
  private calls: { at: number; from: Vehicle }[] = [];

  constructor(mix: Mixer, voices: number) {
    const { ctx } = mix;
    this.mix = mix;
    this.voices = Array.from({ length: voices }, () => {
      const input = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1500, Q: 0.3 });
      const vol = new GainNode(ctx, { gain: 0 });
      const pan = new StereoPannerNode(ctx);
      input.connect(vol).connect(pan).connect(mix.world);
      mix.send(vol, 0.12);
      return { on: null, src: null, rate: null, input, tone: new Dial(input.frequency), vol: new Dial(vol.gain), pan: new Dial(pan.pan), far: 0, free: 0 };
    });
  }

  /** Gives the voices to the nearest scooters and moves every voice with its scooter. */
  hear(camera: Camera, list: readonly Vehicle[], bustle: number) {
    const { now } = this.mix;
    const dt = now - this.then;
    if (dt < TICK) return;
    this.then = now;
    this.ear.aim(camera);
    this.rank(list);
    for (const voice of this.voices) if (voice.on && !this.near.includes(voice.on)) this.release(voice, now);
    for (let i = 0; i < min(this.voices.length, this.near.length); i++) {
      const v = this.near[i];
      if (!this.voices.some((voice) => voice.on === v)) this.take(v, now);
    }
    let sum = 0;
    for (const voice of this.voices) if (voice.on) sum += loudness(voice.far) ** 2;
    const room = min(1, CROWD / sqrt(sum));
    for (const voice of this.voices) if (voice.on) this.move(voice, voice.on, room, now, dt);
    this.toot(now, list.length, bustle);
  }

  /** The side of the nearest scooter, from -1 on the left to 1 on the right. */
  get side() {
    return this.near.length > 0 ? this.ear.find(this.near[0].p).side : 0;
  }

  /** Lets some of the nearest honk soon. */
  answer(most: number) {
    const { now } = this.mix;
    for (let i = 0; i < most; i++) {
      const from = this.cyclo && random() < 0.25 ? this.cyclo : this.near[Math.floor(random() * this.near.length)];
      if (from && random() > 0.35 * i) this.calls.push({ at: now + 0.35 + random() * 0.85, from });
    }
  }

  private rank(list: readonly Vehicle[]) {
    const { near, away, ear } = this;
    const most = this.voices.length + SPARE;
    near.length = away.length = 0;
    this.cyclo = null;
    let closest = REACH;
    for (const v of list) {
      const { far } = ear.find(v.p);
      if (v.cyclo && far < closest) {
        closest = far;
        this.cyclo = v;
      }
      if (v.cyclo || far > REACH || (near.length === most && far > away[most - 1])) continue;
      let i = min(near.length, most - 1);
      for (; i > 0 && away[i - 1] > far; i--) {
        away[i] = away[i - 1];
        near[i] = near[i - 1];
      }
      away[i] = far;
      near[i] = v;
    }
  }

  private take(v: Vehicle, now: number) {
    const voice = this.voices.find((o) => !o.on && now >= o.free);
    const src = voice && this.mix.bank.source(ENGINES[v.slot % ENGINES.length][0]);
    if (!voice || !src) return;
    src.playbackRate.value = pitch(v);
    src.connect(voice.input);
    src.start(now, src.loopStart + random() * (src.loopEnd - src.loopStart));
    Object.assign(voice, { on: v, src, rate: new Dial(src.playbackRate), far: this.ear.find(v.p).far });
  }

  private release(voice: Voice, now: number) {
    voice.vol.to(0, now, 0.2);
    voice.src?.stop(now + 0.4);
    Object.assign(voice, { on: null, src: null, rate: null, free: now + 0.4 });
  }

  private move(voice: Voice, v: Vehicle, room: number, now: number, dt: number) {
    const { far, side } = this.ear.find(v.p);
    const closing = max(-30, min(30, (voice.far - far) / dt));
    voice.far = far;
    voice.vol.to(room * loudness(far) * (0.77 + 0.63 * min(1, v.speed / NORMAL)), now, 0.15);
    voice.pan.to(side * 0.9, now, 0.15);
    voice.tone.to(clearness(far), now, 0.15);
    voice.rate!.to(pitch(v) * (1 + closing / SPEED_OF_SOUND), now, 0.15);
  }

  /** Sounds the horns that are due, and now and then one for no reason, the more the busier the street. */
  private toot(now: number, traffic: number, bustle: number) {
    if (now >= this.next) {
      if (this.next > 0 && traffic > 0) this.answer(1);
      this.next = now + ((4 + random() * 7) * 60) / (max(30, traffic) * bustle);
    }
    for (let i = this.calls.length - 1; i >= 0; i--) {
      const { at, from } = this.calls[i];
      if (now < at) continue;
      this.calls.splice(i, 1);
      const { far, side } = this.ear.find(from.p);
      const [horn, rate] = HORNS[from.slot % HORNS.length];
      this.mix.play(from.cyclo ? 'bell' : horn, this.mix.world, { vol: 1.5 * loudness(far), rate, pan: side * 0.9, low: clearness(far), echo: 0.35 });
    }
  }
}
