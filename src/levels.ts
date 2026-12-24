export type Track = 'menu' | 'morning' | 'noon' | 'monsoon' | 'night' | 'festival' | 'sunset' | 'flowers' | 'storm' | 'match' | 'blackout';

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
  sky: { picture: 'morning' | 'noon' | 'monsoon' | 'night' | 'festival' | 'moon'; light: number; sun: [number, number] };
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
}

export const LEVELS: Level[] = [
  {
    name: 'Morning Commute',
    blurb: 'Golden light, light traffic. Learn the streets.',
    tip: 'Stop inside the orange ring to pick up. Follow the arrow and stop in the green ring.',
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
export const nightUnlocked = (p: Progress) => (p.stars[LEVELS.length - 1] ?? 0) > 0;

/** Seconds added to the shift clock for a drop-off with `left` of the ride timer remaining (0 to 1). */
export const timeBonus = (left: number, scale = 1) => (left < 0.25 ? 0 : Math.round(Math.min(15, 5 + 20 * (left - 0.25)) * scale));

/** Endless ramp at `t` seconds in: traffic, cyclos and passenger patience. */
export const nightRamp = (t: number) => {
  const k = Math.min(1, t / NIGHT_RAMP);
  return { traffic: Math.round(66 + 26 * k), cyclos: Math.round(10 + 2 * k), patience: 1.05 - 0.3 * k };
};

const NIGHT_KEY = 'honk-saigon-night-best';

export function loadNightBest() {
  try {
    return Number(localStorage.getItem(NIGHT_KEY)) || 0;
  } catch {
    return 0;
  }
}

export function saveNightBest(cash: number) {
  localStorage.setItem(NIGHT_KEY, String(cash));
}

const PROGRESS_KEY = 'honk-saigon-progress';

export interface Progress {
  unlocked: number;
  stars: number[];
  best: number[];
}

export function loadProgress(): Progress {
  try {
    const p = JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? '') as Progress;
    if (typeof p.unlocked === 'number' && Array.isArray(p.stars) && Array.isArray(p.best)) return p;
  } catch {
    return { unlocked: 0, stars: [], best: [] };
  }
  return { unlocked: 0, stars: [], best: [] };
}

export function saveProgress(p: Progress) {
  localStorage.setItem(PROGRESS_KEY, JSON.stringify(p));
}

export const starsFor = (cash: number, goal: number) => (cash >= goal * 2 ? 3 : cash >= goal * 1.5 ? 2 : cash >= goal ? 1 : 0);
