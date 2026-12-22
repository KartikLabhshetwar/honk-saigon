export type UpgradeId = 'tires' | 'horn' | 'engine' | 'seat';

export interface Upgrade {
  id: UpgradeId;
  name: string;
  blurb: string;
  prices: number[];
}

export interface Paint {
  id: string;
  name: string;
  color: number;
  price: number;
}

export interface Garage {
  savings: number;
  tiers: Record<UpgradeId, number>;
  paints: string[];
  paint: string;
}

export const UPGRADES: Upgrade[] = [
  { id: 'horn', name: 'Loud horn', blurb: 'Honk reaches scooters further away.', prices: [80000, 200000, 450000] },
  { id: 'tires', name: 'Rain tires', blurb: 'More grip on wet roads.', prices: [100000, 250000, 550000] },
  { id: 'seat', name: 'Comfy seat', blurb: 'Passengers stay patient a little longer.', prices: [120000, 280000, 600000] },
  { id: 'engine', name: 'Tuned engine', blurb: 'Slightly quicker pickup and top speed.', prices: [150000, 350000, 750000] },
];

export const PAINTS: Paint[] = [
  { id: 'teal', name: 'Saigon Teal', color: 0x2a9d8f, price: 0 },
  { id: 'red', name: 'Lucky Red', color: 0xc62828, price: 150000 },
  { id: 'cream', name: 'Vintage Cream', color: 0xeadcb8, price: 250000 },
  { id: 'gold', name: 'Festival Gold', color: 0xe9b824, price: 400000 },
  { id: 'neon', name: 'Neon Violet', color: 0x7b3fd0, price: 600000 },
];

export const MAX_TIER = 3;
const KEY = 'honk-saigon-garage';
const fresh = (): Garage => ({ savings: 0, tiers: { tires: 0, horn: 0, engine: 0, seat: 0 }, paints: ['teal'], paint: 'teal' });
const count = (n: unknown, max = Infinity) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(0, Math.floor(n))) : 0);

/** Parses saved garage JSON, falling back to a fresh garage for anything missing or invalid. */
export function parseGarage(raw: string | null): Garage {
  const g = fresh();
  try {
    const p = JSON.parse(raw ?? '') as Partial<Garage>;
    g.savings = count(p.savings);
    for (const u of UPGRADES) g.tiers[u.id] = count(p.tiers?.[u.id], MAX_TIER);
    if (Array.isArray(p.paints)) g.paints = [...new Set(['teal', ...p.paints.filter((id) => PAINTS.some((c) => c.id === id))])];
    if (typeof p.paint === 'string' && g.paints.includes(p.paint)) g.paint = p.paint;
  } catch {
    return g;
  }
  return g;
}

export function loadGarage(): Garage {
  try {
    return parseGarage(localStorage.getItem(KEY));
  } catch {
    return fresh();
  }
}

export function saveGarage(g: Garage) {
  localStorage.setItem(KEY, JSON.stringify(g));
}

/** Adds a shift's earnings to savings and returns the amount banked. */
export function bank(g: Garage, cash: number) {
  const banked = count(cash);
  g.savings += banked;
  return banked;
}

/** Price of the next tier of an upgrade, or null when it is maxed. */
export const nextPrice = (g: Garage, id: UpgradeId) => UPGRADES.find((u) => u.id === id)!.prices[g.tiers[id]] ?? null;

/** Buys the next tier of an upgrade if savings cover it. */
export function buyUpgrade(g: Garage, id: UpgradeId) {
  const price = nextPrice(g, id);
  if (price === null || g.savings < price) return false;
  g.savings -= price;
  g.tiers[id]++;
  return true;
}

/** Equips an owned paint, or buys and equips it if savings cover it. */
export function choosePaint(g: Garage, id: string) {
  const paint = PAINTS.find((p) => p.id === id);
  if (!paint) return false;
  if (!g.paints.includes(id)) {
    if (g.savings < paint.price) return false;
    g.savings -= paint.price;
    g.paints.push(id);
  }
  g.paint = id;
  return true;
}

export const paintColor = (g: Garage) => PAINTS.find((p) => p.id === g.paint)!.color;

/** Gameplay multipliers for the current upgrade tiers. */
export const perks = (g: Garage) => ({
  wetLoss: 1 - 0.1 * g.tiers.tires,
  honkRadius: 18 + 3 * g.tiers.horn,
  accel: 1 + 0.05 * g.tiers.engine,
  topSpeed: 1 + 0.03 * g.tiers.engine,
  patience: 1 + 0.05 * g.tiers.seat,
});
