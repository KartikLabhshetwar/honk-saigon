import { vnd } from '../fares';
import { MAX_TIER, PAINTS, UPGRADES, nextPrice, type Garage } from '../garage';
import { sheet } from './parts';

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

/** The shop for the bike: upgrades and paint, paid from the savings. */
export function garage(g: Garage) {
  const upgrades = UPGRADES.map((u) => {
    const price = nextPrice(g, u.id);
    const can = price !== null && g.savings >= price;
    const tier = Array.from({ length: MAX_TIER }, (_, i) => `<i class="${i < g.tiers[u.id] ? 'on' : ''}"></i>`).join('');
    return `<li><p><b>${u.name}</b><span class="tier" aria-label="Tier ${g.tiers[u.id]} of ${MAX_TIER}">${tier}</span><small>${u.blurb}</small></p><button class="text" data-action="upgrade" data-arg="${u.id}" ${can ? '' : 'disabled'}>${price === null ? 'Best there is' : vnd(price)}</button></li>`;
  }).join('');
  const paints = PAINTS.map((p) => {
    const owned = g.paints.includes(p.id);
    const on = g.paint === p.id;
    return `<button class="swatch" data-action="paint" data-arg="${p.id}" aria-pressed="${on}" ${owned || g.savings >= p.price ? '' : 'disabled'} style="--c:${hex(p.color)}"><i></i><b>${p.name}</b><small>${on ? 'On the bike' : owned ? 'Yours' : vnd(p.price)}</small></button>`;
  }).join('');
  return sheet('Garage', `<p class="blurb">Savings ${vnd(g.savings)}</p><ul class="upgrades">${upgrades}</ul><div class="swatches">${paints}</div>`);
}
