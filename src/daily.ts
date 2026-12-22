import { makeRng } from './city';
import { vnd } from './fares';
import { LEVELS, starsFor, type Level } from './levels';

const LAUNCH = Date.UTC(2026, 11, 22);
const DAY_MS = 86400000;
const KEY = 'honk-saigon-daily';
const URL = 'https://honksaigon.fun';

export interface DailyRecord {
  last: number;
  streak: number;
  score: number;
  best: number;
}

/** Daily Shift number for a moment: 1 on launch day, counting UTC calendar days. */
export const dayNumber = (now = Date.now()) => Math.floor((now - LAUNCH) / DAY_MS) + 1;

/** Seeded random source for the fares of one daily shift. */
export const dailyRng = (day: number) => makeRng(day * 2654435761);

/** The daily shift's level: rotates through the five shifts' weather and traffic with a tougher goal. */
export function dailyLevel(day: number): Level {
  const base = LEVELS[((day % LEVELS.length) + LEVELS.length) % LEVELS.length];
  return { ...base, name: `Daily Shift #${day}`, goal: Math.round((base.goal * 1.2) / 5000) * 5000 };
}

export function loadDaily(): DailyRecord {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? '') as DailyRecord;
    if (typeof d.last === 'number' && typeof d.streak === 'number') return { last: d.last, streak: d.streak, score: d.score ?? 0, best: d.best ?? 0 };
  } catch {
    return { last: 0, streak: 0, score: 0, best: 0 };
  }
  return { last: 0, streak: 0, score: 0, best: 0 };
}

function saveDaily(d: DailyRecord) {
  try {
    localStorage.setItem(KEY, JSON.stringify(d));
  } catch {
    return;
  }
}

/** Streak still alive today: played today or yesterday. */
export const liveStreak = (d: DailyRecord, day = dayNumber()) => (d.last >= day - 1 ? d.streak : 0);

/** Claims today's scored attempt; returns false when today was already played, so the run is practice. */
export function startDaily(day: number) {
  const d = loadDaily();
  if (d.last === day) return false;
  saveDaily({ ...d, last: day, streak: d.last === day - 1 ? d.streak + 1 : 1, score: 0 });
  return true;
}

/** Saves the scored run's cash and returns the updated record. */
export function finishDaily(cash: number) {
  const d = loadDaily();
  const next = { ...d, score: cash, best: Math.max(d.best, cash) };
  saveDaily(next);
  return next;
}

/** Wordle-style share line for today's scored run. */
export function shareText(day: number, d: DailyRecord) {
  const stars = starsFor(d.score, dailyLevel(day).goal);
  return `Honk Saigon Daily #${day} 🛵 ${vnd(d.score)} ${stars ? '⭐'.repeat(stars) : '0⭐'} 🔥x${liveStreak(d, day)} streak ${URL}`;
}
