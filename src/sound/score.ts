import { Dial, ramp, type Mixer } from './mix';
import { PIECES, type Theme } from './pieces';

const BASE = `${import.meta.env.BASE_URL}audio/music/`;
/** For how many seconds a piece has to be wanted before it is fetched, and after how many milliseconds a failed one is tried again. */
const SETTLE = 1;
const RETRY = 8000;
/** The seconds from one piece to the next, to another loudness and to silence. */
const SWAP = 3;
const EASE = 1.5;
const HUSH = 0.3;

/** The samples in a frame of an MP3 and the frames in a part. So many frames are a whole number of samples at every usual rate, and only then do the parts fit together exactly. */
const FRAME = 1152;
const FRAMES = 245;
/** The seconds a part is unpacked ahead of time, those it runs unheard because its first frames need older ones, those in which it takes over, and how many more frames that takes. */
const AHEAD = 3;
const LEAD = 0.25;
const SEAM = 0.06;
const SPARE = 14;
/** How many seconds ahead of the first note the order to play goes out. */
const SOON = 0.1;

const KBPS = [NaN, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const HERTZ = [44100, 48000, 32000];

/** A packed piece: its bytes, its sample rate and where every frame begins. The first frame holds no music. */
interface Tape {
  data: ArrayBuffer;
  hz: number;
  starts: number[];
}

/** Finds the frames of an MP3. */
export function wind(data: ArrayBuffer): Tape {
  const x = new Uint8Array(data);
  const starts: number[] = [];
  let hz = 0;
  let at = x[0] === 0x49 ? 10 + ((x[6] << 21) | (x[7] << 14) | (x[8] << 7) | x[9]) : 0;
  while (x[at] === 0xff) {
    hz = HERTZ[(x[at + 2] >> 2) & 3];
    starts.push(at);
    at += Math.floor((144000 * KBPS[x[at + 2] >> 4]) / hz) + ((x[at + 2] >> 1) & 1);
  }
  if (!starts.length) throw new Error('not an MP3');
  return { data, hz, starts };
}

/** A piece that goes round and round. It stays packed, and a few seconds at a time are unpacked and joined on the exact sample. All counts are samples. */
class Reel {
  readonly theme: Theme;
  readonly fader: GainNode;
  private tape: Tape;
  private parts = new Set<AudioBufferSourceNode>();
  private busy = false;
  /** How much is laid out to play, and when it would have begun if it had never stood still. */
  private laid = 0;
  private zero = 0;

  constructor(theme: Theme, tape: Tape, to: AudioNode) {
    this.theme = theme;
    this.tape = tape;
    this.fader = new GainNode(to.context, { gain: 0 });
    this.fader.connect(to);
  }

  /** Whether it is time for the next part. */
  get hungry() {
    const { currentTime, sampleRate } = this.fader.context;
    return !this.busy && this.zero + this.laid < (currentTime + AHEAD) * sampleRate;
  }

  /** Unpacks the next part and lays it out behind the last one. One that cannot be unpacked stays silent. */
  async feed() {
    const { tape, laid } = this;
    const { context } = this.fader;
    const rate = context.sampleRate;
    const part = Math.round((FRAMES * FRAME * rate) / tape.hz);
    const loop = Math.round(PIECES[this.theme].loop * rate);
    const into = laid % loop;
    const nth = Math.floor(into / part);
    const skip = into - nth * part;
    const first = 1 + nth * FRAMES;
    this.busy = true;
    const buffer = await context.decodeAudioData(tape.data.slice(tape.starts[first], tape.starts[first + FRAMES + SPARE])).catch(() => context.createBuffer(1, 1, rate));
    this.busy = false;
    if (laid !== this.laid) return;
    this.zero = Math.max(this.zero, Math.round((context.currentTime + SOON) * rate) - laid);
    this.laid += Math.min(part - skip, loop - into);
    this.lay(buffer, (this.zero + laid) / rate, (this.zero + this.laid) / rate, skip / rate + LEAD);
  }

  /** Stands still, to go on from there when it is fed again. */
  stop() {
    const { currentTime, sampleRate } = this.fader.context;
    if (this.parts.size) this.laid = Math.min(this.laid, Math.max(0, Math.round(currentTime * sampleRate) - this.zero));
    for (const src of this.parts) src.stop();
    this.parts.clear();
  }

  /** Plays a part between two times, from a place in it, and lets it fade into its neighbours. */
  private lay(buffer: AudioBuffer, begin: number, end: number, from: number) {
    const { context } = this.fader;
    const src = new AudioBufferSourceNode(context, { buffer });
    const vol = new GainNode(context, { gain: 0 });
    vol.gain.setValueAtTime(0, begin);
    vol.gain.linearRampToValueAtTime(1, begin + SEAM);
    vol.gain.setValueAtTime(1, end);
    vol.gain.linearRampToValueAtTime(0, end + SEAM);
    src.connect(vol).connect(this.fader);
    src.onended = () => {
      vol.disconnect();
      this.parts.delete(src);
    };
    src.start(begin, from, end + SEAM - begin);
    this.parts.add(src);
  }
}

/** Plays the music, one piece at a time. */
export class Score {
  on: boolean;
  /** How much room the street leaves for the music, from 0 to 1. */
  room = 1;
  private mix: Mixer;
  private bus: GainNode;
  private level: Dial;
  private gain = 0;
  private wish?: Theme;
  private since = 0;
  /** The files, or nothing while they are on their way. */
  private tapes = new Map<Theme, Tape | null>();
  /** The piece that goes out, if there is one, and the piece that is heard. */
  private reels: Reel[] = [];
  /** When music was last wanted, and when the change to another piece is over. */
  private heard = 0;
  private over = 0;

  constructor(mix: Mixer, on: boolean) {
    this.mix = mix;
    this.on = on;
    this.bus = new GainNode(mix.ctx, { gain: 0 });
    this.bus.connect(mix.music);
    this.level = new Dial(this.bus.gain);
  }

  /** How many semitones the zither has to go up to fit what is heard. */
  get key() {
    const reel = this.reels.at(-1);
    return this.on && reel ? PIECES[reel.theme].key : 0;
  }

  /** Asks for a piece and its loudness. */
  play(theme: Theme, gain: number) {
    this.gain = gain;
    if (theme === this.wish) return;
    this.wish = theme;
    this.since = this.mix.now;
  }

  /** Keeps the music going, from frame to frame. */
  tick() {
    const { wish, reels, mix } = this;
    const { now } = mix;
    if (!wish) return;
    const wanted = this.on && !mix.muted && !mix.held;
    this.level.to(wanted ? this.gain * this.room : 0, now, wanted ? EASE : HUSH);
    if (wanted) this.heard = now;
    else if (now > this.heard + 2 * HUSH) for (const reel of reels) reel.stop();
    if (!wanted) return;
    this.load(wish);
    if (now >= this.over) this.turn(wish);
    for (const reel of reels) if (reel.hungry) void reel.feed();
  }

  /** Puts away what has gone out, and fades over to another piece when it is wanted and there. */
  private turn(theme: Theme) {
    const { reels, mix } = this;
    if (reels.length > 1) {
      const old = reels.shift()!;
      old.stop();
      old.fader.disconnect();
    }
    const tape = this.tapes.get(theme);
    if (!tape || reels[0]?.theme === theme) return;
    const { now } = mix;
    if (reels.length) ramp(reels[0].fader.gain, 0, now, SWAP);
    const reel = new Reel(theme, tape, this.bus);
    ramp(reel.fader.gain, 10 ** (PIECES[theme].trim / 20), now, SWAP);
    reels.push(reel);
    this.over = now + SWAP;
  }

  private load(theme: Theme) {
    if (this.tapes.has(theme) || this.mix.now < this.since + SETTLE) return;
    this.tapes.set(theme, null);
    fetch(BASE + PIECES[theme].file, { priority: 'low' })
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(theme))))
      .then((data) => this.tapes.set(theme, wind(data)))
      .catch(() => setTimeout(() => this.tapes.delete(theme), RETRY));
  }
}
