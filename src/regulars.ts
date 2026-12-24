import { PERSONAS, STAGE_RIDES, type Effects, type Mood, type PersonaId } from './personas';
import { forget, keep, recall } from './saved';

export interface Memory {
  rides: number;
  crashes: number;
  lastCrashed: boolean;
  lastLate: boolean;
  bestTip: number;
  chapters: number;
}

const KEY = 'honk-saigon-regulars';
const CALL_CHANCE = 0.25;
const MAX_STAGE = STAGE_RIDES.length - 1;
const blank = (): Memory => ({ rides: 0, crashes: 0, lastCrashed: false, lastLate: false, bestTip: 0, chapters: 0 });
const byId = (id: PersonaId) => PERSONAS.find((p) => p.id === id)!;

function read(): Record<PersonaId, Memory> {
  const out = Object.fromEntries(PERSONAS.map((p) => [p.id, blank()])) as Record<PersonaId, Memory>;
  try {
    const saved = JSON.parse(recall(KEY) ?? '{}') as Partial<Record<PersonaId, Partial<Memory>>>;
    for (const p of PERSONAS) Object.assign(out[p.id], saved[p.id]);
  } catch {
    return out;
  }
  return out;
}

export class Regulars {
  private data = read();

  get(id: PersonaId) {
    return this.data[id];
  }

  stage(id: PersonaId) {
    const rides = this.data[id].rides;
    let s = 0;
    while (s + 1 < STAGE_RIDES.length && rides >= STAGE_RIDES[s + 1]) s++;
    return s;
  }

  /** Rides needed for the next stage, or null at the top stage. */
  nextAt(id: PersonaId) {
    return STAGE_RIDES[this.stage(id) + 1] ?? null;
  }

  maxed(id: PersonaId) {
    return this.stage(id) === MAX_STAGE;
  }

  /** How they feel about the driver: cross after a bad ride, glad once they know him. */
  mood(id: PersonaId): Mood {
    const { lastCrashed, lastLate } = this.data[id];
    if (lastCrashed || lastLate) return 'angry';
    return this.stage(id) > 0 ? 'happy' : 'neutral';
  }

  /** What they say about the last ride, or nothing before the first one. */
  memory(id: PersonaId) {
    const { rides, lastCrashed, lastLate } = this.data[id];
    const { memoryCrash, memoryLate, memorySmooth } = byId(id).lines;
    return lastCrashed ? memoryCrash : lastLate ? memoryLate : rides > 0 ? memorySmooth : '';
  }

  /** The one who rode with the driver most often. */
  closest() {
    return PERSONAS.map(({ id }) => id).reduce((a, b) => (this.data[b].rides > this.data[a].rides ? b : a));
  }

  /** Index of the next untold story chapter, or null when the arc is finished. */
  nextChapter(id: PersonaId) {
    const n = this.data[id].chapters;
    return n < byId(id).lines.stories.length ? n : null;
  }

  tell(id: PersonaId, chapter: number) {
    const m = this.data[id];
    m.chapters = Math.min(byId(id).lines.stories.length, Math.max(m.chapters, chapter + 1));
    this.save();
  }

  /** Combined perk effects of every regular at the top stage. */
  effects(): Effects {
    const out: Effects = { tip: 1, fare: 1, time: 1, crash: 1, calls: 1, combo: 1 };
    for (const p of PERSONAS) {
      if (!this.maxed(p.id)) continue;
      for (const [k, v] of Object.entries(p.perk.effect) as [keyof Effects, number][]) out[k] *= v;
    }
    return out;
  }

  /** Picks a regular who calls for the next ride, preferring unfinished stories, or null. */
  caller(exclude: PersonaId, rand = Math.random): PersonaId | null {
    if (rand() >= CALL_CHANCE * this.effects().calls) return null;
    const known = PERSONAS.filter((p) => p.id !== exclude && this.stage(p.id) >= 1);
    const unfinished = known.filter((p) => this.nextChapter(p.id) !== null);
    const list = unfinished.length ? unfinished : known;
    return list.length ? list[Math.floor(rand() * list.length)].id : null;
  }

  record(id: PersonaId, delivered: boolean, crashes: number, tip: number) {
    const m = this.data[id];
    if (delivered) m.rides++;
    m.crashes += crashes;
    m.lastCrashed = crashes > 0;
    m.lastLate = !delivered;
    m.bestTip = Math.max(m.bestTip, tip);
    this.save();
  }

  clear() {
    for (const p of PERSONAS) this.data[p.id] = blank();
    forget(KEY);
  }

  private save() {
    keep(KEY, JSON.stringify(this.data));
  }
}
