export type Track = 'menu' | 'morning' | 'noon' | 'monsoon' | 'night' | 'festival';

export interface Level {
  name: string;
  blurb: string;
  tip: string;
  time: number;
  goal: number;
  traffic: number;
  cyclos: number;
  rain: [number, number] | null;
  sky: number;
  zenith: number;
  wetSky: number;
  sun: number;
  sunIntensity: number;
  hemi: number;
  hemiIntensity: number;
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
    sky: 0xffdca6,
    zenith: 0x4fb3c4,
    wetSky: 0x6b7784,
    sun: 0xffdca0,
    sunIntensity: 2.5,
    hemi: 0xd8d2f2,
    hemiIntensity: 1.45,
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
    sky: 0xffe6b4,
    zenith: 0x239bbf,
    wetSky: 0x5d6976,
    sun: 0xffe9c0,
    sunIntensity: 2.7,
    hemi: 0xcfd6f6,
    hemiIntensity: 1.45,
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
    sky: 0xe8d2ae,
    zenith: 0x5b9fae,
    wetSky: 0x56626f,
    sun: 0xd8e0ea,
    sunIntensity: 2.2,
    hemi: 0xe6eef6,
    hemiIntensity: 1.6,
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
    sky: 0x5b2f74,
    zenith: 0x150d33,
    wetSky: 0x161a2c,
    sun: 0x8fa2ff,
    sunIntensity: 0.9,
    hemi: 0x9a86e0,
    hemiIntensity: 1.5,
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
    sky: 0x8c2f52,
    zenith: 0x1d0f3c,
    wetSky: 0x1a1a28,
    sun: 0xffb0c8,
    sunIntensity: 1.0,
    hemi: 0xb083d6,
    hemiIntensity: 1.55,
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
  sky: 0x2f3f86,
  zenith: 0x0c0e2e,
  wetSky: 0x161a2c,
  sun: 0x8fa2ff,
  sunIntensity: 0.9,
  hemi: 0x8090e6,
  hemiIntensity: 1.45,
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
