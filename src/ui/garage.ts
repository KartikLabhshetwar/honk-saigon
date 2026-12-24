import { MAX } from '../bike';
import { vnd } from '../fares';
import { MAX_TIER, PAINTS, UPGRADES, nextPrice, perks, type Garage, type UpgradeId } from '../garage';
import { page } from './parts';

type Perks = ReturnType<typeof perks>;

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
/** What each upgrade improves, how much of it there is, and in which unit. */
const GAINS: Record<UpgradeId, [what: string, much: (p: Perks) => number, unit: string]> = {
  horn: ['Honk reaches', (p) => p.honkRadius, ' m'],
  tires: ['Less slip in the rain', (p) => 100 - p.wetLoss * 100, '%'],
  seat: ['Extra patience', (p) => p.patience * 100 - 100, '%'],
  engine: ['Faster, up to', (p) => MAX * 3.6 * p.topSpeed, ' km/h'],
};

/** The shop for the bike: upgrades and paint, paid from the savings. `fresh` is what was bought just now. */
export function garage(g: Garage, fresh: string) {
  const price = (cost: number, what: string) =>
    g.savings < cost ? `<span class="unseen">${what} costs </span>${vnd(cost)}<small>${(cost - g.savings).toLocaleString('en-US')} short</small>` : `<span class="unseen">Buy ${what} for </span>${vnd(cost)}`;
  const upgrades = UPGRADES.map(({ id, name }) => {
    const tier = g.tiers[id];
    const cost = nextPrice(g, id);
    const [what, much, unit] = GAINS[id];
    const at = (n: number) => Math.round(much(perks({ tiers: { ...g.tiers, [id]: n } })));
    return `<li class="${fresh === id ? 'fresh' : ''}">
        <h3>${name}</h3>
        <p>${what} <span class="much">${cost === null ? `<b>${at(tier)}${unit}</b>` : `<b>${at(tier)}</b> <i aria-hidden="true">→</i><i class="unseen"> now, then </i> <b class="next">${at(tier + 1)}${unit}</b>`}</span></p>
        <span class="steps" role="img" aria-label="${tier} of ${MAX_TIER} steps" style="--n:${tier}">${Array.from({ length: MAX_TIER }, (_, i) => `<i class="${i < tier ? 'on' : ''}"></i>`).join('')}</span>
        ${cost === null ? '<span class="price">Fully tuned</span>' : `<button class="price" data-action="upgrade" data-arg="${id}" ${g.savings < cost ? 'aria-disabled="true"' : ''}>${price(cost, name)}</button>`}
      </li>`;
  }).join('');
  const paints = PAINTS.map((p) => {
    const owned = g.paints.includes(p.id);
    const on = g.paint === p.id;
    return `<button class="swatch" data-action="paint" data-arg="${p.id}" aria-pressed="${on}" ${owned || g.savings >= p.price ? '' : 'aria-disabled="true"'} style="--c:${hex(p.color)}"><i></i><b>${p.name}</b><small>${on ? 'On the bike' : owned ? 'Yours' : vnd(p.price).replace(' VND', '<i> VND</i>')}</small></button>`;
  }).join('');
  return page('Garage', 'What you earn goes into your savings', `<section class="till"><p class="kicker">Savings</p><h2 class="sum"></h2><ul class="upgrades">${upgrades}</ul><div class="swatches" role="group" aria-label="Paint">${paints}</div></section>`);
}
