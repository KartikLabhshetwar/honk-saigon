import type { PersonaId } from './personas';

export type Modifier = 'rush' | 'fragile' | 'twoStop';

export const MODIFIER_CHANCE = 1 / 3;
export const RUSH_TIME = 0.55;
export const RUSH_TIP = 2;
export const FRAGILE_TIP = 1.5;
export const STOP_TIME = 6;

export const MODIFIER_TAG: Record<Modifier, string> = { rush: 'RUSH', fragile: 'FRAGILE', twoStop: 'TWO STOPS' };

export const CARGO: Record<PersonaId, string> = {
  aunty: 'tray of banh mi',
  student: 'science project',
  business: 'birthday cake',
  grandma: 'basket of eggs',
  tourist: 'ceramic vase',
  chef: 'pot of pho',
};

/** Rolls a ride modifier about one ride in three, or null for a plain ride. */
export function rollModifier(r = Math.random()): Modifier | null {
  if (r >= MODIFIER_CHANCE) return null;
  const k = r / MODIFIER_CHANCE;
  return k < 1 / 3 ? 'rush' : k < 2 / 3 ? 'fragile' : 'twoStop';
}

/** Applies a modifier to the raw tip: rush doubles it, fragile pays a bonus when clean and nothing after a crash. */
export function modifyTip(raw: number, mod: Modifier | null, crashes: number) {
  if (mod === 'rush') return raw * RUSH_TIP;
  if (mod === 'fragile') return crashes > 0 ? 0 : raw * FRAGILE_TIP;
  return raw;
}
