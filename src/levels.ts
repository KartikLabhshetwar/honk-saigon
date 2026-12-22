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
    time: 120,
    goal: 70000,
    traffic: 36,
    cyclos: 6,
    rain: null,
    sky: 0xf6d2a8,
    wetSky: 0x6b7784,
    sun: 0xffe2b0,
    sunIntensity: 2.5,
    hemi: 0xfff2dc,
    hemiIntensity: 1.8,
    night: false,
    track: 'morning',
    patience: 1.25,
  },
  {
    name: 'Lunch Rush',
    blurb: 'Everyone is hungry and in a hurry.',
    tip: 'Pass close to scooters at speed for Near Miss cash. Thrill seekers love it.',
    time: 150,
    goal: 130000,
    traffic: 62,
    cyclos: 8,
    rain: null,
    sky: 0xf0b98d,
    wetSky: 0x5d6976,
    sun: 0xffd6a0,
    sunIntensity: 2.6,
    hemi: 0xfff0d8,
    hemiIntensity: 1.7,
    night: false,
    track: 'noon',
    patience: 1.05,
  },
  {
    name: 'Monsoon Hour',
    blurb: 'The sky opens. Roads turn to glass.',
    tip: 'Rain cuts your grip. Brake early and steer gently.',
    time: 150,
    goal: 125000,
    traffic: 58,
    cyclos: 8,
    rain: [8, 999],
    sky: 0xd9b48e,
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
    time: 180,
    goal: 190000,
    traffic: 78,
    cyclos: 10,
    rain: null,
    sky: 0x1c2140,
    wetSky: 0x161a2c,
    sun: 0x8fa2ff,
    sunIntensity: 0.9,
    hemi: 0x7d86c9,
    hemiIntensity: 1.1,
    night: true,
    track: 'night',
    patience: 1.0,
  },
  {
    name: 'Festival Eve',
    blurb: 'Night traffic, sudden storms, the busiest shift of the year.',
    tip: 'Chain clean rides for a combo multiplier on every tip.',
    time: 180,
    goal: 230000,
    traffic: 92,
    cyclos: 12,
    rain: [70, 130],
    sky: 0x2a1f3d,
    wetSky: 0x1a1a28,
    sun: 0xffb0c8,
    sunIntensity: 1.0,
    hemi: 0x9c86c9,
    hemiIntensity: 1.15,
    night: true,
    track: 'festival',
    patience: 0.95,
  },
];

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
