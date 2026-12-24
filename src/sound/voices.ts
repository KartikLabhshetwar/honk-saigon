import type { Camera } from 'three/webgpu';
import type { FOLK } from './bank';
import { fresh } from './fresh';
import { Dial, Ear, type Mixer, type Point } from './mix';
import takes from './takes.json';

export type Kind = keyof typeof FOLK;

/** Somebody or something to hear beside the road. It may move, and it may come as a new object every time. */
export interface Place {
  p: Point;
  kind: Kind;
}

/** Beyond this many metres nobody beside the road is heard. */
const REACH = 46;
const FADE = 12;
/** What is behind the listener counts as this much farther away. */
const BEHIND = 1.5;
const TICK = 0.05;
/** A place that is found again within this many metres is still the same one. */
const SAME = 3;
/** For how many places it is remembered what they said and when they may say it again. */
const MEMORY = 16;
const LET_GO = 0.4;
const FASTEST = 25;
const SPEED_OF_SOUND = 343;

/** How loud each kind is. Those who call also have their calls and the shortest and the longest pause between two of them. */
const TALK: Record<Kind, { vol: number; calls?: number[][]; rest?: [number, number] }> = {
  seller: { vol: 1.8, calls: takes.seller.calls, rest: [1.2, 3.5] },
  caller: { vol: 1.6, calls: takes.caller.calls, rest: [7, 15] },
  kids: { vol: 1.3, calls: takes.kids.calls, rest: [1.5, 5] },
  market: { vol: 2.4 },
  cafe: { vol: 2.4 },
  radio: { vol: 1.9 },
  fans: { vol: 2.8 },
  generator: { vol: 1.5 },
};
const { exp, hypot, max, min, random, sqrt } = Math;

/** A place that has been heard: a seller always calls the same thing, and whoever is heard again and again makes longer pauses. */
interface Spot {
  kind: Kind;
  x: number;
  z: number;
  call: number[] | null;
  times: number;
  /** Until when it has nothing to say. */
  quiet: number;
}

interface Voice {
  spot: Spot | null;
  src: AudioBufferSourceNode | null;
  rate: Dial | null;
  vol: Dial;
  wet: Dial;
  tone: Dial;
  pan: Dial;
  input: BiquadFilterNode;
  far: number;
  /** When a call is over. */
  end: number;
  /** When it can be given to somebody else. */
  free: number;
}

const loudness = (far: number) => (5 / (5 + far)) ** 1.25 * min(1, max(0, (REACH - far) / FADE));
const clearness = (far: number) => 1500 + 12000 * exp(-far / 16);
const beside = (spot: Spot, { p, kind }: Place) => spot.kind === kind && hypot(p.x - spot.x, p.z - spot.z) < SAME;

/** The people beside the road: the nearest few are heard from where they are, with pauses, and never all at once. */
export class Voices {
  private mix: Mixer;
  private ear = new Ear();
  private voices: Voice[];
  private spots: Spot[] = [];
  private then = 0;
  private next = 0;

  constructor(mix: Mixer, voices: number) {
    const { ctx } = mix;
    this.mix = mix;
    this.voices = Array.from({ length: voices }, () => {
      const input = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1500, Q: 0.3 });
      const vol = new GainNode(ctx, { gain: 0 });
      const pan = new StereoPannerNode(ctx);
      input.connect(vol).connect(pan).connect(mix.world);
      const wet = mix.send(input, 0);
      return { spot: null, src: null, rate: null, vol: new Dial(vol.gain), wet: new Dial(wet.gain), tone: new Dial(input.frequency), pan: new Dial(pan.pan), input, far: 0, end: 0, free: 0 };
    });
  }

  /** Moves every voice with its place, and lets the nearest place that has been quiet for long enough speak up. */
  hear(camera: Camera, places: readonly Place[]) {
    const { now } = this.mix;
    const dt = now - this.then;
    if (dt < TICK) return;
    this.then = now;
    this.ear.aim(camera);
    for (const voice of this.voices) if (voice.spot) this.follow(voice, voice.spot, places, now, dt);
    if (now >= this.next) this.invite(places, now);
  }

  private follow(voice: Voice, spot: Spot, places: readonly Place[], now: number, dt: number) {
    if (now >= voice.end) return this.release(voice, now);
    for (const place of places) {
      if (!beside(spot, place)) continue;
      spot.x = place.p.x;
      spot.z = place.p.z;
      if (this.ear.find(place.p).far > REACH) break;
      return this.move(voice, spot, now, dt, 0.15);
    }
    this.release(voice, now);
  }

  private invite(places: readonly Place[], now: number) {
    let best: Place | null = null;
    let closest = REACH;
    for (const place of places) {
      const { far, front } = this.ear.find(place.p);
      const away = front < 0 ? far * BEHIND : far;
      if (away >= closest || this.busy(place, now)) continue;
      closest = away;
      best = place;
    }
    if (!best) return;
    this.next = now + 0.25 + random() * 0.6;
    const voice = this.idle(closest, now);
    if (voice) this.begin(voice, best, now);
  }

  /** Whether a place is talking already, still has its pause, or has to wait until another one of its kind has called. */
  private busy(place: Place, now: number) {
    for (const { spot } of this.voices) if (spot && (beside(spot, place) || (spot.kind === place.kind && TALK[spot.kind].calls))) return true;
    for (const spot of this.spots) if (now < spot.quiet && beside(spot, place)) return true;
    return false;
  }

  /** A voice that nobody has, or none for now while the farthest one is taken back for somebody much nearer. */
  private idle(near: number, now: number) {
    let last = this.voices[0];
    for (const voice of this.voices) {
      if (!voice.spot && now >= voice.free) return voice;
      if (voice.spot && voice.far > last.far) last = voice;
    }
    if (last.spot && last.far > near * 1.8) this.release(last, now);
    return null;
  }

  private begin(voice: Voice, place: Place, now: number) {
    const { kind } = place;
    const src = this.mix.bank.source(kind);
    if (!src) return void this.mix.bank.load(kind);
    const spot = this.recall(place);
    const { calls, rest } = TALK[kind];
    voice.spot = spot;
    voice.src = src;
    voice.rate = new Dial(src.playbackRate);
    voice.end = Infinity;
    voice.far = this.ear.find(place.p).far;
    src.connect(voice.input);
    if (calls && rest) {
      if (!spot.call || kind !== 'seller') spot.call = fresh(calls);
      const [from, len] = spot.call;
      voice.end = now + len;
      spot.quiet = voice.end + (rest[0] + random() * (rest[1] - rest[0])) * (1 + spot.times / 2);
      src.start(now, from, len);
    } else src.start(now, src.loopStart + random() * (src.loopEnd - src.loopStart));
    spot.times++;
    this.move(voice, spot, now, TICK, calls ? 0.01 : 0.6);
  }

  /** What is known of a place, or a new entry over the oldest one. */
  private recall(place: Place) {
    for (const spot of this.spots) if (beside(spot, place)) return spot;
    const spot: Spot = { kind: place.kind, x: place.p.x, z: place.p.z, call: null, times: 0, quiet: 0 };
    if (this.spots.length === MEMORY) this.spots.splice(this.spots.findIndex((old) => !this.voices.some((voice) => voice.spot === old)), 1);
    this.spots.push(spot);
    return spot;
  }

  private release(voice: Voice, now: number) {
    voice.vol.to(0, now, LET_GO / 2);
    voice.wet.to(0, now, LET_GO / 2);
    voice.src?.stop(now + LET_GO);
    Object.assign(voice, { spot: null, src: null, rate: null, far: 0, free: now + LET_GO });
  }

  private move(voice: Voice, spot: Spot, now: number, dt: number, ease: number) {
    const { far, side, front } = this.ear;
    const { vol } = TALK[spot.kind];
    const level = loudness(far);
    const tail = min(0, front);
    const closing = max(-FASTEST, min(FASTEST, (voice.far - far) / dt));
    voice.far = far;
    voice.vol.to(vol * level * (1 + 0.3 * tail), now, ease);
    voice.wet.to(vol * 0.12 * sqrt(level), now, ease);
    voice.tone.to(clearness(far) * (1 + 0.4 * tail), now, ease);
    voice.pan.to(side * 0.85, now, ease);
    voice.rate!.to(1 + closing / SPEED_OF_SOUND, now, 0.15);
  }
}
