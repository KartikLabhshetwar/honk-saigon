import { starsFor } from './levels';
import type { PersonaId } from './personas';
import { keep, recall } from './saved';

/** Things that are counted over a shift. */
export type Feat = 'jump' | 'over' | 'perfect' | 'rival' | 'envelope' | 'trail' | 'fan' | 'lights';

export interface RunStats {
  near: number;
  rideNear: number;
  bestRideNear: number;
  crashes: number;
  combo: number;
  rides: number;
  fails: number;
  clean: PersonaId[];
  cleared: boolean;
  feats: Partial<Record<Feat, number>>;
}

export interface Challenge {
  text: string;
  target: number;
  value: (s: RunStats) => number;
}

const rides = (n: number): Challenge => ({ text: `Deliver ${n} riders in one shift`, target: n, value: (s) => s.rides });
const combo = (n: number): Challenge => ({ text: `Reach a x${n} combo`, target: n, value: (s) => s.combo });
const nearRide = (n: number): Challenge => ({ text: `${n} near misses in one ride`, target: n, value: (s) => s.bestRideNear });
const nearShift = (n: number): Challenge => ({ text: `${n} near misses in one shift`, target: n, value: (s) => s.near });
const clean = (id: PersonaId, name: string): Challenge => ({ text: `Deliver ${name} with zero crashes`, target: 1, value: (s) => +s.clean.includes(id) });
const noCrash = (level: string): Challenge => ({ text: `Clear ${level} without a single crash`, target: 1, value: (s) => +(s.cleared && s.crashes === 0) });
const noWalkOff = (level: string): Challenge => ({ text: `Clear ${level} with no rider walking off`, target: 1, value: (s) => +(s.cleared && s.fails === 0) });
const feat = (kind: Feat, target: number, text: string): Challenge => ({ text, target, value: (s) => s.feats[kind] ?? 0 });

export const CHALLENGES: Challenge[][] = [
  [rides(3), clean('aunty', 'Aunty Lan'), noCrash('Morning Commute')],
  [nearRide(5), clean('chef', 'Chef Bao'), combo(3)],
  [noCrash('Monsoon Hour'), clean('grandma', 'Grandma Tu'), noWalkOff('Monsoon Hour')],
  [nearShift(10), clean('tourist', 'Priya'), combo(4)],
  [nearRide(6), clean('business', 'Mr. Hoang'), rides(7)],
  [feat('rival', 4, 'Beat Khoa to 4 customers'), feat('perfect', 5, '5 perfect stops in one shift'), clean('student', 'Minh')],
  [feat('envelope', 30, 'Collect 30 red envelopes'), feat('trail', 3, 'Collect 3 full trails of envelopes'), noWalkOff('Flower Market')],
  [feat('jump', 4, 'Jump 4 ramps in the storm'), rides(6), noCrash('Typhoon Warning')],
  [feat('fan', 25, 'Honk with 25 fans'), combo(5), nearShift(15)],
  [feat('lights', 40, 'Bring the lights back with 40 seconds to spare'), feat('over', 1, 'Fly over a scooter'), rides(8)],
];

const GOALS_KEY = 'honk-saigon-goals';
const CASH_STEP = 500;

export interface Goals {
  done: number[];
  ghost: number[][];
}

/** Loads challenge completions (bitmask per level) and best-run ghosts (cash per second in 500 VND steps). */
export function loadGoals(): Goals {
  try {
    const g = JSON.parse(recall(GOALS_KEY) ?? '') as Goals;
    if (Array.isArray(g.done) && Array.isArray(g.ghost)) return g;
  } catch {
    return { done: [], ghost: [] };
  }
  return { done: [], ghost: [] };
}

export const saveGoals = (g: Goals) => keep(GOALS_KEY, JSON.stringify(g));

export const isDone = (g: Goals, level: number, i: number) => ((g.done[level] ?? 0) & (1 << i)) !== 0;
export const doneCount = (g: Goals, level: number) => CHALLENGES[level].filter((_, i) => isDone(g, level, i)).length;

/** Next star the run missed: how much cash was short and how far along the bar from the previous star. */
export function nextStar(cash: number, goal: number) {
  const steps = [0, goal, goal * 1.5, goal * 2];
  const n = starsFor(cash, goal);
  if (n >= 3) return null;
  return { stars: n + 1, short: steps[n + 1] - cash, frac: Math.max(0, (cash - steps[n]) / (steps[n + 1] - steps[n])) };
}

/** Tracks one shift: challenge stats and the cash-over-time ghost, compared against the saved best run. */
export class Run {
  stats: RunStats = Run.blank();
  curve: number[] = [];
  private announced = 0;
  readonly goals: Goals;
  readonly level: number;

  constructor(goals: Goals, level: number) {
    this.goals = goals;
    this.level = level;
  }

  private static blank(): RunStats {
    return { near: 0, rideNear: 0, bestRideNear: 0, crashes: 0, combo: 0, rides: 0, fails: 0, clean: [], cleared: false, feats: {} };
  }

  get challenges() {
    return CHALLENGES[this.level] ?? [];
  }

  nearMiss(n: number, riding: boolean) {
    this.stats.near += n;
    if (!riding) return;
    this.stats.rideNear += n;
    this.stats.bestRideNear = Math.max(this.stats.bestRideNear, this.stats.rideNear);
  }

  crash() {
    this.stats.crashes++;
  }

  pickup() {
    this.stats.rideNear = 0;
  }

  drop(id: PersonaId, crashes: number, combo: number) {
    this.stats.rides++;
    this.stats.combo = Math.max(this.stats.combo, combo);
    if (crashes === 0 && !this.stats.clean.includes(id)) this.stats.clean.push(id);
  }

  fail() {
    this.stats.fails++;
  }

  feat(kind: Feat, n = 1) {
    this.stats.feats[kind] = (this.stats.feats[kind] ?? 0) + n;
  }

  /** Marks and saves challenges met this run, returning the ones not announced before. */
  completed(): Challenge[] {
    const fresh = this.challenges.filter((c, i) => !(this.announced & (1 << i)) && c.value(this.stats) >= c.target && !isDone(this.goals, this.level, i));
    if (fresh.length === 0) return fresh;
    for (const c of fresh) {
      const bit = 1 << this.challenges.indexOf(c);
      this.announced |= bit;
      this.goals.done[this.level] = (this.goals.done[this.level] ?? 0) | bit;
    }
    saveGoals(this.goals);
    return fresh;
  }

  isNew(i: number) {
    return (this.announced & (1 << i)) !== 0;
  }

  /** Samples cash once per elapsed second. */
  sample(elapsed: number, cash: number) {
    while (this.curve.length <= elapsed) this.curve.push(Math.round(cash / CASH_STEP));
  }

  /** Cash ahead (positive) or behind (negative) the best run at this time, or null with no saved best. */
  pace(elapsed: number, cash: number) {
    const best = this.goals.ghost[this.level];
    if (!best?.length) return null;
    return cash - best[Math.min(Math.floor(elapsed), best.length - 1)] * CASH_STEP;
  }

  /** Ends the shift: settles clear-the-level challenges and keeps the curve if it beat the saved best. */
  finish(cash: number, cleared: boolean) {
    this.stats.cleared = cleared;
    this.curve.push(Math.round(cash / CASH_STEP));
    const best = this.goals.ghost[this.level];
    const beat = !best?.length || cash > best[best.length - 1] * CASH_STEP;
    if (beat) this.goals.ghost[this.level] = this.curve;
    this.completed();
    saveGoals(this.goals);
  }
}
