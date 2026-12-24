import { vnd } from '../fares';
import { PERSONAS, STAGE_RIDES } from '../personas';
import type { Regulars } from '../regulars';
import { plural, portrait, sheet } from './parts';

/** The regular customers: how well they know the driver and how far their stories have been told. */
export function contacts(book: Regulars) {
  const people = PERSONAS.map((p) => {
    const m = book.get(p.id);
    const stage = book.stage(p.id);
    const next = book.nextAt(p.id);
    const from = STAGE_RIDES[stage];
    const fill = next === null ? 1 : (m.rides - from) / (next - from);
    const chapters = p.lines.stories
      .map((c, n) =>
        n < m.chapters
          ? `<details><summary>${n + 1}. ${c.title}</summary><p>${c.lines.join(' ')}</p></details>`
          : `<p class="shut">${n + 1}. ${n === m.chapters ? `${c.title}. Ride with ${p.name} to hear it.` : 'Not told yet'}</p>`,
      )
      .join('');
    const facts = [plural(m.rides, 'ride'), m.bestTip ? `Best tip ${vnd(m.bestTip)}` : 'No tip yet', next === null ? 'Top stage' : `${next - m.rides} to ${p.stages[stage + 1]}`];
    return `<li>${portrait(p.id)}<div>
        <p><b>${p.name}</b><span>${p.title}</span></p>
        <p class="stage">${p.stages[stage]}</p>
        <i class="line"><i style="width:${(fill * 100).toFixed(0)}%"></i></i>
        <p class="facts">${facts.map((f) => `<span>${f}</span>`).join('')}</p>
        <p class="${book.maxed(p.id) ? 'perk on' : 'perk'}"><b>${p.perk.name}</b> ${p.perk.text}${book.maxed(p.id) ? '' : `<small>Opens at ${p.stages[p.stages.length - 1]}</small>`}</p>
        ${chapters}</div></li>`;
  }).join('');
  return sheet('Contacts', `<p>Every ride with a regular tells the next part of their story. Friends sometimes call you for a ride and tip extra.</p><ul class="people wide">${people}</ul>`);
}
