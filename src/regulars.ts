import { PERSONAS, STAGE_RIDES, type PersonaId } from './personas';

export interface Memory {
  rides: number;
  crashes: number;
  lastCrashed: boolean;
  lastLate: boolean;
  bestTip: number;
}

const KEY = 'honk-saigon-regulars';
const blank = (): Memory => ({ rides: 0, crashes: 0, lastCrashed: false, lastLate: false, bestTip: 0 });

function read(): Record<PersonaId, Memory> {
  const out = Object.fromEntries(PERSONAS.map((p) => [p.id, blank()])) as Record<PersonaId, Memory>;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Record<PersonaId, Partial<Memory>>>;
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

  record(id: PersonaId, delivered: boolean, crashes: number, tip: number) {
    const m = this.data[id];
    if (delivered) m.rides++;
    m.crashes += crashes;
    m.lastCrashed = crashes > 0;
    m.lastLate = !delivered;
    m.bestTip = Math.max(m.bestTip, tip);
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch {
      return;
    }
  }

  clear() {
    for (const p of PERSONAS) this.data[p.id] = blank();
    try {
      localStorage.removeItem(KEY);
    } catch {
      return;
    }
  }
}
