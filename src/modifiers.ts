import type { PersonaId } from './personas';

export type Modifier = 'rush' | 'fragile' | 'twoStop' | 'thrill' | 'quiet';

export const MODIFIER_CHANCE = 0.4;
export const RUSH_TIME = 0.55;
export const RUSH_TIP = 2;
export const FRAGILE_TIP = 1.5;
export const THRILL_TIP = 2;
/** How many close calls and jumps a thrill seeker asks for. */
export const THRILLS = 3;
export const QUIET_TIP = 1.6;
export const STOP_TIME = 6;

const KINDS: Modifier[] = ['rush', 'fragile', 'twoStop', 'thrill', 'quiet'];

export const MODIFIER_TAG: Record<Modifier, string> = { rush: 'RUSH', fragile: 'FRAGILE', twoStop: 'TWO STOPS', thrill: 'THRILL', quiet: 'QUIET' };

export const CARGO: Record<PersonaId, string> = {
  aunty: 'tray of banh mi',
  student: 'science project',
  business: 'birthday cake',
  grandma: 'basket of eggs',
  tourist: 'ceramic vase',
  chef: 'pot of pho',
};

/** What happened on a ride. */
export interface Deeds {
  crashes: number;
  thrills: number;
  honks: number;
}

/** Rolls what a customer asks for on two rides in five, or null for a plain ride. */
export const rollModifier = (r = Math.random()): Modifier | null => (r < MODIFIER_CHANCE ? KINDS[Math.floor((r / MODIFIER_CHANCE) * KINDS.length)] : null);

/** How the special wish of a customer changes the tip, with 1 for no change. */
export function tipFactor(mod: Modifier | null, { crashes, thrills, honks }: Deeds) {
  if (mod === 'rush') return RUSH_TIP;
  if (mod === 'fragile') return crashes > 0 ? 0 : FRAGILE_TIP;
  if (mod === 'thrill') return thrills >= THRILLS ? THRILL_TIP : 1;
  if (mod === 'quiet') return honks > 0 ? 1 : QUIET_TIP;
  return 1;
}
