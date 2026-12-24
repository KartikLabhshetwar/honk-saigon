import { vnd } from '../fares';
import { PERSONAS, STAGE_RIDES, type PersonaId } from '../personas';
import type { Regulars } from '../regulars';
import { page, plural, portrait, steps } from './parts';

/** The regular customers: what is known about the one in the picture, what they say, and the row to choose from. `told` is the chapter of their story that is open. */
export function contacts(book: Regulars, id: PersonaId, told?: number) {
  const p = PERSONAS.find((one) => one.id === id)!;
  const { rides, bestTip, chapters } = book.get(id);
  const { stories } = p.lines;
  const stage = book.stage(id);
  const next = book.nextAt(id);
  const top = p.stages.length - 1;
  const way = next === null ? top : stage + (rides - STAGE_RIDES[stage]) / (next - STAGE_RIDES[stage]);
  const list = stories.map(({ title }, i) =>
    i < chapters ? `<li><button class="text" data-action="chapter" data-arg="${i}" aria-pressed="${i === told}">${title}</button></li>` : i === chapters ? `<li><span class="text">Next: ${title}</span></li>` : '',
  );
  const says = told === undefined ? [book.memory(id) || p.lines.wait[0]] : stories[told].lines;
  const faces = PERSONAS.map(({ id: one, name }) => {
    const mood = book.mood(one);
    return `<button data-action="meet" data-arg="${one}" aria-pressed="${one === id}">${portrait(one, mood === 'neutral' ? undefined : `/portraits/${one}_${mood}.webp`)}<span>${name}</span></button>`;
  });
  return page(
    'Contacts',
    'Ride with them to hear their stories',
    `<section class="${told === undefined ? 'new' : ''}">
      <div class="person"><h2>${p.name}</h2><p class="blurb">${p.title}</p><p>${p.bio}</p></div>
      <div class="bond">
        ${steps(way, top, `Stage ${stage} of ${top}`)}
        <p class="facts"><b>${p.stages[stage]}</b>${next === null ? '' : `<span>${plural(next - rides, 'ride')} to ${p.stages[stage + 1]}</span>`}</p>
        <p class="facts"><span>${plural(rides, 'ride')}</span>${bestTip ? `<span>Best tip ${vnd(bestTip)}</span>` : ''}</p>
        <p class="perk${book.maxed(id) ? ' on' : ''}"><b>${p.perk.name}</b> ${p.perk.text}${book.maxed(id) ? '' : ` Opens at ${p.stages[top]}.`}</p>
      </div>
      <div class="tale"><h3>Story</h3><ol>${list.join('')}</ol></div>
      <blockquote class="words">${told === undefined ? '' : `<b>${stories[told].title}</b>`}${says.map((line) => `<p>${line}</p>`).join('')}</blockquote>
      <div class="faces" role="group" aria-label="Regular customers" data-keys="ArrowLeft ArrowRight">${faces.join('')}</div>
    </section>`,
  );
}
