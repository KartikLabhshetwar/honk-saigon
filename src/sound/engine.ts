import type { Sound } from './bank';
import { Dial, type Mixer } from './mix';

/** Power strokes a second when nobody touches the gas. */
const IDLE = 11.5;
/** Power strokes a second for every metre a second, from first to third gear. */
const GEARS = [6.6, 3.5, 2.15];
const UP = 46;
const DOWN = 18;
const SHIFT = 0.16;
const BITE = 15;
const FREE = 28;
const ROLLING = 0.5;
/** What the wheel spins up to while it is in the air, or how much faster than before if that is more. */
const AIRBORNE = 53;
const LOOSE = 1.1;
/** How much the revs wander by themselves, as they do under a real hand on a real road. */
const SWAY = 0.012;
const { abs, exp, log, max, min, sin } = Math;
const clamp = (x: number) => min(1, max(0, x));

/** A small engine with three gears and a clutch that bites by itself: turns the pace of the bike and the hand on the gas into revs and load. */
export class Gearbox {
  /** Power strokes a second. */
  revs = IDLE;
  /** How hard the engine pulls, from 0 to 1. */
  load = 0;
  gear = 0;
  /** Off the ground, with nothing for the wheel to push against. */
  flying = false;
  private shifting = 0;
  private was = 0;
  private pull = 0;

  update(dt: number, speed: number, gas: number) {
    if (dt <= 0) return;
    const pace = abs(speed);
    this.pull += (clamp((pace - this.was) / dt / 7) - this.pull) * min(1, dt * 12);
    this.was = pace;
    if ((this.shifting = max(0, this.shifting - dt)) === 0) this.choose(pace);
    const wheel = pace * GEARS[this.gear];
    const free = this.flying ? max(AIRBORNE, wheel * LOOSE) * gas : this.gear > 0 ? 0 : IDLE + gas * (pace < ROLLING ? FREE : BITE);
    const goal = max(IDLE, wheel, free);
    const slipping = free > wheel;
    this.revs += (goal - this.revs) * (1 - exp(-dt / (this.shifting > 0 ? 0.03 : !slipping ? 0.045 : goal > this.revs ? 0.07 : 0.24)));
    const load = this.shifting > 0 ? 0 : gas * (slipping ? 0.9 : 0.5 + 0.5 * this.pull);
    this.load += (load - this.load) * (1 - exp(-dt / (load > this.load ? 0.04 : 0.09)));
  }

  /** Takes the power away for a moment, as after a crash. */
  cut(time: number) {
    this.shifting = max(this.shifting, time);
  }

  private choose(pace: number) {
    const turning = pace * GEARS[this.gear];
    const by = turning > UP && this.gear < GEARS.length - 1 ? 1 : this.gear > 0 && turning < DOWN ? -1 : 0;
    if (by === 0 || this.flying) return;
    this.gear += by;
    this.shifting = SHIFT;
  }
}

/** Every loop is stored at this many power strokes a second. */
const STORED = 25;
/** The loops from low to high revs with the power strokes a second at which they were recorded: rolling along, and under gas. */
const ROLL: [Sound, number][] = [['engineIdle', 10.9], ['engineLow', 21.3], ['engineMid', 26.7], ['engineHigh', 36.2]];
const PULL: [Sound, number][] = [['pullLow', 30.6], ['pullHigh', 44.1]];
const CATCH = 1.25;

interface Part {
  vol: Dial;
  own: number;
  below: number;
  above: number;
  pulls: boolean;
}

/** How much of a loop is heard: all of it at its own revs and nothing at those of its neighbours. */
function share(revs: number, { own, below, above }: Part) {
  const next = revs < own ? below : above;
  return next === own ? 1 : 1 - clamp(log(revs / own) / log(next / own));
}

/** The engine of the player: loops of one cylinder that all turn at the same pace and blend into each other. */
export class Engine {
  readonly box = new Gearbox();
  /** How much harder it works than the gas asks for. */
  push = 0;
  private mix: Mixer;
  private pace: Dial;
  private tone: Dial;
  private level: Dial;
  private parts: Part[] = [];
  private running = false;
  private then = 0;
  private warm = 0;

  constructor(mix: Mixer) {
    const { ctx } = mix;
    this.mix = mix;
    const pace = new ConstantSourceNode(ctx, { offset: IDLE / STORED });
    const tone = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1600, Q: 0.4 });
    const level = new GainNode(ctx, { gain: 0 });
    tone.connect(level).connect(mix.world);
    mix.send(level, 0.07);
    pace.start();
    this.pace = new Dial(pace.offset);
    this.tone = new Dial(tone.frequency);
    this.level = new Dial(level.gain);
    void this.assemble(pace, tone);
  }

  /** Starts all loops at the same moment, so that their strokes stay together. */
  private async assemble(pace: ConstantSourceNode, out: AudioNode) {
    const { ctx, bank } = this.mix;
    await bank.load(...[...ROLL, ...PULL].map(([name]) => name));
    const at = ctx.currentTime + 0.05;
    for (const set of [ROLL, PULL]) {
      set.forEach(([name, own], i) => {
        const src = bank.source(name);
        if (!src) return;
        const vol = new GainNode(ctx, { gain: 0 });
        src.playbackRate.value = 0;
        pace.connect(src.playbackRate);
        src.connect(vol).connect(out);
        src.start(at, src.loopStart);
        this.parts.push({ vol: new Dial(vol.gain), own, below: set[i - 1]?.[1] ?? own, above: set[i + 1]?.[1] ?? own, pulls: set === PULL });
      });
    }
  }

  run(speed: number, on: boolean, gas: number) {
    const { now } = this.mix;
    const dt = min(0.1, now - this.then);
    this.then = now;
    if (!on) {
      this.running = this.box.flying = false;
      this.push = 0;
      return this.level.to(0, now, this.mix.fade(0.25));
    }
    if (!this.running) {
      this.running = true;
      this.warm = this.mix.play('engineStart', this.mix.world, { vol: 0.65, echo: 0.12 }) ? now + CATCH : now;
    }
    const { box, push } = this;
    box.update(dt, speed, max(gas, push));
    const revs = box.revs * (1 + push * 0.12) * (1 + SWAY * sin(now * 1.9) * sin(now * 0.73));
    this.pace.to(revs / STORED, now, 0.03);
    for (const part of this.parts) part.vol.to((part.pulls ? box.load : 0.75) * share(revs, part) ** 0.75, now, 0.05);
    this.tone.to(1500 + revs * 28 + box.load * 6000, now, 0.08);
    if (now >= this.warm) this.level.to(0.4 + 0.17 * box.load + 0.07 * clamp(revs / 45), now, this.warm > now - 0.6 ? 0.6 : 0.12);
  }
}
