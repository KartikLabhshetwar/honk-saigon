import { keep, recall } from './saved.ts';

export type Track = 'menu' | 'morning' | 'noon' | 'monsoon' | 'night' | 'festival' | 'sunset' | 'flowers' | 'storm' | 'match' | 'blackout';
/** The rule that only one level has. */
export type TwistName = 'rival' | 'envelopes' | 'gusts' | 'fans' | 'blackout';
/** What hangs and stands in the streets for the occasion. */
export type Decor = 'lanterns' | 'blossom' | 'pennants';

export interface Level {
  name: string;
  blurb: string;
  tip: string;
  time: number;
  goal: number;
  traffic: number;
  cyclos: number;
  rain: [number, number] | null;
  /** The photographed sky in public/art/sky, how bright it is, and where its sun stands in the picture: degrees across and degrees up. */
  sky: {
    picture: 'morning' | 'noon' | 'monsoon' | 'night' | 'festival' | 'moon' | 'sunset' | 'flowers' | 'storm' | 'match' | 'stars';
    light: number;
    sun: [number, number];
  };
  /** How wet the road is before any rain falls. */
  damp: number;
  /** The grey of the clouds when it rains. */
  wetSky: number;
  sun: number;
  sunIntensity: number;
  /** Where the sun or moon stands: degrees round from the way every shift starts, and degrees up. */
  sunAt: [number, number];
  haze: number;
  /** How bright the picture comes out. */
  exposure: number;
  /** How much of the house fronts stands in the sun and throws its light back into the street. */
  fronts: number;
  night: boolean;
  track: Track;
  patience: number;
  twist?: TwistName;
  decor?: Decor;
}

export const LEVELS: Level[] = [
  {
    name: 'Morning Commute',
    blurb: 'Golden light, light traffic. Learn the streets.',
    tip: 'Follow the road sign at the top. Stop inside the ring to pick up, then again to drop off.',
    time: 105,
    goal: 75000,
    traffic: 36,
    cyclos: 6,
    rain: null,
    sky: { picture: 'morning', light: 1, sun: [229.75, 7.2] },
    damp: 0,
    wetSky: 0x9aa3ab,
    sun: 0xffd6a6,
    sunIntensity: 10,
    sunAt: [8, 13],
    haze: 0.0018,
    exposure: 0.48,
    fronts: 0.7,
    night: false,
    track: 'morning',
    patience: 1.25,
  },
  {
    name: 'Lunch Rush',
    blurb: 'Everyone is hungry and in a hurry.',
    tip: 'Pass close to scooters at speed for Near Miss cash. Thrill seekers love it.',
    time: 130,
    goal: 145000,
    traffic: 62,
    cyclos: 8,
    rain: null,
    sky: { picture: 'noon', light: 1.7, sun: [214.3, 48] },
    damp: 0,
    wetSky: 0x8f9aa3,
    sun: 0xfff1dc,
    sunIntensity: 8.5,
    sunAt: [-24, 46],
    haze: 0.0014,
    exposure: 0.48,
    fronts: 0.8,
    night: false,
    track: 'noon',
    patience: 1.05,
  },
  {
    name: 'Monsoon Hour',
    blurb: 'The sky opens. Roads turn to glass.',
    tip: 'Rain cuts your grip. Brake early and steer gently.',
    time: 130,
    goal: 140000,
    traffic: 58,
    cyclos: 8,
    rain: [8, 999],
    sky: { picture: 'monsoon', light: 1.9, sun: [120, 40] },
    damp: 0.35,
    wetSky: 0x8c979f,
    sun: 0xf4f1ea,
    sunIntensity: 0.9,
    sunAt: [18, 40],
    haze: 0.003,
    exposure: 0.82,
    fronts: 0,
    night: false,
    track: 'monsoon',
    patience: 1.1,
  },
  {
    name: 'Neon Night',
    blurb: 'Lanterns glow and the city never sleeps.',
    tip: 'Honk (H) to clear scooters out of your lane.',
    time: 155,
    goal: 210000,
    traffic: 78,
    cyclos: 10,
    rain: null,
    sky: { picture: 'night', light: 0.16, sun: [230, 30] },
    damp: 0.55,
    wetSky: 0x3a4150,
    sun: 0xa9bce8,
    sunIntensity: 0.22,
    sunAt: [34, 42],
    haze: 0.0018,
    exposure: 0.27,
    fronts: 0,
    night: true,
    track: 'night',
    patience: 1.0,
  },
  {
    name: 'Festival Eve',
    blurb: 'Night traffic, sudden storms, the busiest shift of the year.',
    tip: 'Chain clean rides for a combo multiplier on every tip.',
    time: 155,
    goal: 255000,
    traffic: 92,
    cyclos: 12,
    rain: [70, 130],
    sky: { picture: 'festival', light: 0.26, sun: [230, 30] },
    damp: 0.4,
    wetSky: 0x474450,
    sun: 0xffb49a,
    sunIntensity: 0.25,
    sunAt: [-26, 38],
    haze: 0.0034,
    exposure: 0.3,
    fronts: 0,
    night: true,
    track: 'festival',
    patience: 0.95,
    decor: 'lanterns',
  },
  {
    name: 'Golden Hour',
    blurb: 'Low sun, long shadows, and a rival who wants your customers.',
    tip: 'Khoa in the orange jacket rides for the same customer. Get there first for a bounty.',
    time: 150,
    goal: 230000,
    traffic: 64,
    cyclos: 8,
    rain: null,
    sky: { picture: 'sunset', light: 1, sun: [247, 3] },
    damp: 0,
    wetSky: 0x9a8f88,
    sun: 0xffa860,
    sunIntensity: 9,
    sunAt: [5, 7],
    haze: 0.0024,
    exposure: 0.5,
    fronts: 0.5,
    night: false,
    track: 'sunset',
    patience: 1,
    twist: 'rival',
  },
  {
    name: 'Flower Market',
    blurb: 'Lunar New Year. Blossom on every corner, luck in every street.',
    tip: 'Ride through the red envelopes. They hold lucky money.',
    time: 150,
    goal: 270000,
    traffic: 72,
    cyclos: 12,
    rain: null,
    sky: { picture: 'flowers', light: 1.5, sun: [216, 43] },
    damp: 0,
    wetSky: 0x93a0a8,
    sun: 0xfff3e2,
    sunIntensity: 11,
    sunAt: [-28, 34],
    haze: 0.0013,
    exposure: 0.5,
    fronts: 0.8,
    night: false,
    track: 'flowers',
    patience: 1,
    twist: 'envelopes',
    decor: 'blossom',
  },
  {
    name: 'Typhoon Warning',
    blurb: 'The last rides before the storm. The wind has its own ideas.',
    tip: 'Steer into the gusts. The trees show where they come from.',
    time: 150,
    goal: 220000,
    traffic: 50,
    cyclos: 6,
    rain: [0, 999],
    sky: { picture: 'storm', light: 1.5, sun: [209, 23] },
    damp: 0.6,
    wetSky: 0x7f8a93,
    sun: 0xe8ecf2,
    sunIntensity: 0.7,
    sunAt: [20, 35],
    haze: 0.0042,
    exposure: 0.8,
    fronts: 0,
    night: false,
    track: 'storm',
    patience: 1.1,
    twist: 'gusts',
  },
  {
    name: 'Football Night',
    blurb: 'Vietnam plays. The whole city is on two wheels.',
    tip: 'Honk with the fans for cash. When Vietnam scores, every fare pays double.',
    time: 160,
    goal: 330000,
    traffic: 92,
    cyclos: 10,
    rain: null,
    sky: { picture: 'match', light: 0.4, sun: [216, 38] },
    damp: 0.55,
    wetSky: 0x3a4150,
    sun: 0xb4c6ee,
    sunIntensity: 0.5,
    sunAt: [24, 34],
    haze: 0.0024,
    exposure: 0.38,
    fronts: 0,
    night: true,
    track: 'match',
    patience: 1,
    twist: 'fans',
    decor: 'pennants',
  },
  {
    name: 'Blackout',
    blurb: 'The power is out. Your headlight is the only lamp.',
    tip: 'Reach the goal and the city lights come back on.',
    time: 165,
    goal: 280000,
    traffic: 76,
    cyclos: 10,
    rain: null,
    sky: { picture: 'stars', light: 0.15, sun: [60, 30] },
    damp: 0.2,
    wetSky: 0x262c38,
    sun: 0xaebfe6,
    sunIntensity: 0.55,
    sunAt: [12, 40],
    haze: 0.0012,
    exposure: 0.37,
    fronts: 0,
    night: true,
    track: 'blackout',
    patience: 1,
    twist: 'blackout',
  },
];

export const NIGHT_SHIFT: Level = {
  name: 'Night Shift',
  blurb: 'Endless. Every early drop-off buys more time. The city only gets busier.',
  tip: 'Arrive early for the biggest time bonus. Late rides add nothing.',
  time: 90,
  goal: 0,
  traffic: 66,
  cyclos: 10,
  rain: [150, 240],
  sky: { picture: 'moon', light: 0.065, sun: [216, 13.9] },
  damp: 0.3,
  wetSky: 0x323a4a,
  sun: 0xb9c9ff,
  sunIntensity: 0.2,
  sunAt: [16, 24],
  haze: 0.002,
  exposure: 0.25,
  fronts: 0,
  night: true,
  track: 'night',
  patience: 1.05,
};

export const NIGHT_INDEX = LEVELS.length;
export const NIGHT_RAMP = 300;
/** The level that opens the Night Shift. */
export const NIGHT_AFTER = LEVELS.findIndex((l) => l.name === 'Festival Eve');
export const nightUnlocked = (p: Progress) => (p.stars[NIGHT_AFTER] ?? 0) > 0;
export const isOpen = (p: Progress, shift: number) => (shift === NIGHT_INDEX ? nightUnlocked(p) : shift <= p.unlocked);

/** Seconds added to the shift clock for a drop-off with `left` of the ride timer remaining (0 to 1). */
export const timeBonus = (left: number, scale = 1) => (left < 0.25 ? 0 : Math.round(Math.min(15, 5 + 20 * (left - 0.25)) * scale));

/** Endless ramp at `t` seconds in: traffic, cyclos and passenger patience. */
export const nightRamp = (t: number) => {
  const k = Math.min(1, t / NIGHT_RAMP);
  return { traffic: Math.round(66 + 26 * k), cyclos: Math.round(10 + 2 * k), patience: 1.05 - 0.3 * k };
};

const NIGHT_KEY = 'honk-saigon-night-best';

export const loadNightBest = () => Number(recall(NIGHT_KEY)) || 0;
export const saveNightBest = (cash: number) => keep(NIGHT_KEY, String(cash));

const PROGRESS_KEY = 'honk-saigon-progress';

export interface Progress {
  unlocked: number;
  stars: number[];
  best: number[];
}

/** Opens the levels that follow a cleared one, also those that are newer than the saved progress. */
export function unlock(p: Progress): Progress {
  while (p.unlocked < LEVELS.length - 1 && (p.stars[p.unlocked] ?? 0) > 0) p.unlocked++;
  return p;
}

export function loadProgress(): Progress {
  try {
    const p = JSON.parse(recall(PROGRESS_KEY) ?? '') as Progress;
    if (typeof p.unlocked === 'number' && Array.isArray(p.stars) && Array.isArray(p.best)) return unlock(p);
  } catch {
    return { unlocked: 0, stars: [], best: [] };
  }
  return { unlocked: 0, stars: [], best: [] };
}

export const saveProgress = (p: Progress) => keep(PROGRESS_KEY, JSON.stringify(p));

export const starsFor = (cash: number, goal: number) => (cash >= goal * 2 ? 3 : cash >= goal * 1.5 ? 2 : cash >= goal ? 1 : 0);
