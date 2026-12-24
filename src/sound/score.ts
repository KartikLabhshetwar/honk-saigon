import { Dial, ramp, type Mixer } from './mix';
import { PIECES, type Theme } from './pieces';

const BASE = `${import.meta.env.BASE_URL}audio/music/`;
/** How often the music is looked after, in seconds. */
const TICK = 0.05;
/** For how many seconds a piece has to be wanted before it is fetched, and after how many milliseconds a failed one is tried again. */
const SETTLE = 1;
const RETRY = 8000;
/** The seconds from one piece to the next, across the place where a piece goes round, to another loudness and to silence. */
const SWAP = 3;
const SEAM = 0.06;
const EASE = 1.5;
const HUSH = 0.3;
/** How early the silent copy of a piece is started, how long it runs along to fall into step before it takes over, both in seconds, and how much faster or slower it may go for that. */
const EARLY = 0.015;
const MATCH = 0.5;
const HURRY = 0.25;

/** One of the two players that take turns. Phones let it play later only because it is made and loaded in the first touch. */
class Deck {
  readonly el = new Audio();
  readonly fader: GainNode;
  theme?: Theme;
  going = false;

  constructor(ctx: AudioContext, to: AudioNode) {
    this.el.preservesPitch = false;
    this.el.load();
    this.fader = new GainNode(ctx, { gain: 0 });
    new MediaElementAudioSourceNode(ctx, { mediaElement: this.el }).connect(this.fader).connect(to);
  }

  /** Puts a piece on, ready to start. */
  cue(theme: Theme, file: string) {
    if (theme === this.theme) return;
    this.theme = theme;
    this.going = false;
    this.el.src = file;
  }

  /** Goes on where it stands, and tries again if the browser or the phone has stopped it. */
  run() {
    this.going = true;
    if (this.el.paused && !this.el.ended) this.el.play().catch(() => undefined);
  }

  /** Stops and goes back to the beginning. */
  rest() {
    this.going = false;
    this.el.pause();
    this.el.currentTime = 0;
  }
}

/** Plays the music, one piece at a time and round and round. The files stay packed in memory and are unpacked while they play. */
export class Score {
  on: boolean;
  /** How much room the street leaves for the music, from 0 to 1. */
  room = 1;
  private mix: Mixer;
  /** The one that is heard and the one that waits. */
  private decks: Deck[];
  private level: Dial;
  private gain = 0;
  private wish?: Theme;
  private since = 0;
  /** Where the files are, or nothing while they are on their way. */
  private files = new Map<Theme, string>();
  private next = 0;
  private heard = 0;
  /** When the fade that is going on ends. */
  private fade = 0;

  constructor(mix: Mixer, on: boolean) {
    this.mix = mix;
    this.on = on;
    const level = new GainNode(mix.ctx, { gain: 0 });
    level.connect(mix.music);
    this.level = new Dial(level.gain);
    this.decks = [new Deck(mix.ctx, level), new Deck(mix.ctx, level)];
    document.addEventListener('visibilitychange', () => document.hidden && this.stop());
    window.addEventListener('pointerup', () => this.wanted && this.run());
  }

  /** How many semitones the zither has to go up to fit what is heard. */
  get key() {
    const { theme } = this.decks[this.fade ? 1 : 0];
    return this.on && theme ? PIECES[theme].key : 0;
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
    const { wish, wanted } = this;
    const { now } = this.mix;
    if (!wish || now < this.next) return;
    this.next = now + TICK;
    this.level.to(wanted ? this.gain * this.room : 0, now, wanted ? EASE : HUSH);
    if (!wanted) {
      if (now > this.heard + 2 * HUSH) this.stop();
      return;
    }
    this.heard = now;
    this.fetch(wish);
    this.run();
    if (this.fade) return now < this.fade ? undefined : this.turn();
    const [live, spare] = this.decks;
    if (live.el.ended) live.rest();
    const theme = this.files.get(wish) ? wish : live.theme;
    if (!theme) return;
    const file = this.files.get(theme)!;
    const over = live.going && theme === live.theme ? live.el.currentTime - PIECES[theme].loop : 0;
    spare.cue(theme, file);
    if (over < -2 * TICK) return;
    this.next = now;
    if (over < -EARLY) return;
    spare.run();
    if (!spare.el.currentTime) return;
    if (theme !== live.theme || !live.going) return this.cross(SWAP);
    const late = over - spare.el.currentTime;
    const left = live.el.duration - live.el.currentTime - SEAM;
    if (over > MATCH || left < TICK) return this.cross(SEAM);
    spare.el.playbackRate = 1 + Math.max(-HURRY, Math.min(HURRY, late * 12));
  }

  /** Whether music may be heard now. */
  private get wanted() {
    return this.on && !this.mix.muted && !this.mix.held;
  }

  private run() {
    for (const deck of this.decks) if (deck.going) deck.run();
  }

  private stop() {
    for (const { el } of this.decks) el.pause();
  }

  /** Fades over to the deck that has waited. */
  private cross(time: number) {
    const [live, spare] = this.decks;
    const { now } = this.mix;
    spare.el.playbackRate = 1;
    ramp(live.fader.gain, 0, now, time);
    ramp(spare.fader.gain, 10 ** (PIECES[spare.theme!].trim / 20), now, time);
    this.fade = now + time;
  }

  private turn() {
    this.fade = 0;
    this.decks.reverse();
    this.decks[1].rest();
  }

  private fetch(theme: Theme) {
    if (this.files.has(theme) || this.mix.now < this.since + SETTLE) return;
    this.files.set(theme, '');
    fetch(BASE + PIECES[theme].file, { priority: 'low' })
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(theme))))
      .then((data) => this.files.set(theme, URL.createObjectURL(data)))
      .catch(() => setTimeout(() => this.files.delete(theme), RETRY));
  }
}
