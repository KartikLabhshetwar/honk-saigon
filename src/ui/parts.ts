import { CHALLENGES, isDone, type Goals, type Run } from '../goals';
import type { User } from '../net';

/** The photographed face of somebody. A mood without a picture of its own falls back to the calm one. */
export const portrait = (id: string, src = `/portraits/${id}.webp`) => `<img class="face" src="${src}" alt="" data-fallback="/portraits/${id}.webp" onerror="if(this.src.endsWith(this.dataset.fallback)){this.remove()}else{this.src=this.dataset.fallback}"/>`;

const svg = (body: string, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${body}</svg>`;
export const ICON = {
  left: svg('<path d="M15 5l-7 7 7 7"/>'),
  right: svg('<path d="M9 5l7 7-7 7"/>'),
  gas: svg('<path d="M12 19V6"/><path d="M6 11l6-6 6 6"/>'),
  brake: svg('<rect x="6.5" y="6.5" width="11" height="11" rx="2"/>'),
  honk: svg('<path d="M4 10v4h4l6 4V6L8 10H4z"/><path d="M17.5 8.5a5 5 0 0 1 0 7"/><path d="M20 6a8.5 8.5 0 0 1 0 12"/>'),
  boost: svg('<path d="M13.5 3 5.5 13.5h5L10 21l8.5-10.5h-5.5z"/>'),
  pause: svg('<path d="M9 6v12M15 6v12"/>', 'stroke-width="3"'),
  x: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.24 2.25h3.31l-7.23 8.26 8.5 11.24h-6.66l-5.21-6.82-5.97 6.82H1.68l7.73-8.84L1.25 2.25h6.83l4.71 6.23zm-1.16 17.52h1.83L7.08 4.13H5.12z"/></svg>',
};

export const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const plural = (n: number, what: string) => `${n.toLocaleString('en-US')} ${what}${n === 1 ? '' : 's'}`;
export const clockText = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
export const avatar = (u: User) => `<span class="avatar" aria-hidden="true"><i>${esc([...(u.handle || u.name)][0] ?? '?')}</i>${u.avatar.startsWith('https://') ? `<img src="${esc(u.avatar)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()"/>` : ''}</span>`;
/** The name of the game as it is drawn on the loading page, where its letters come from. */
export const NAME = '<svg class="name" viewBox="0 -790 5907 1010" fill="currentColor" aria-hidden="true"><use href="#letters" y="-790" width="5907" height="1010"/><circle cx="954" cy="-265" r="276" fill="url(#sun)"/></svg>';
/** The way onto the leaderboard: a name and, where it is set up, X. */
export const signUp = (x: boolean) =>
  `<form class="join"><p><input name="name" aria-label="Your name for the leaderboard" placeholder="Your name" autocomplete="nickname" enterkeyhint="done" spellcheck="false" minlength="2" maxlength="20" required /><button>Save</button></p>${x ? `<button type="button" class="text" data-action="connect">${ICON.x}Or connect X</button>` : ''}<small role="alert"></small><small>Everyone can see this name. <a href="/privacy/" target="_blank" rel="noopener">Privacy</a></small></form>`;
export const stars = (n: number) => `<span class="stars" aria-label="${n} of 3 stars">${[0, 1, 2].map((i) => `<i class="${i < n ? 'on' : ''}" style="--i:${i}">★</i>`).join('')}</span>`;

/** A thin line with a stop for every step, filled as far as somebody has come. */
export const steps = (n: number, of: number, label: string) => `<span class="steps" role="img" aria-label="${label}" style="--n:${n.toFixed(2)};--of:${of}">${Array.from({ length: of }, (_, i) => `<i class="${i < Math.floor(n) ? 'on' : ''}"></i>`).join('')}</span>`;

/** The way to three stars: a line that is filled as far as the cash goes, with a star at the goal, at one and a half and at twice the goal. */
export const goalLine = (share: number) => {
  const won = [1, 1.5, 2].map((at) => share >= at);
  return `<span class="goals" role="img" aria-label="${won.filter(Boolean).length} of 3 stars" style="--n:${Math.min(1, share / 2).toFixed(3)}">${won.map((on, i) => `<i class="${on ? 'on' : ''}" style="--i:${i}">★</i>`).join('')}</span>`;
};

/** A page over the live street: the way back and its title where the start screen has its own, one line about it, and one section that scrolls below them. */
export const page = (title: string, line: string, section: string) =>
  `<button class="back" data-action="back" aria-label="Back">${ICON.left}</button><header><h1 tabindex="-1">${title}</h1><p>${line}</p></header>${section}`;

export function challengeList(level: number, goals: Goals, run?: Run) {
  const items = CHALLENGES[level].map((c, i) => {
    const done = isDone(goals, level, i);
    const fresh = run?.isNew(i);
    const mark = fresh ? 'New' : done ? '✓' : run ? `${Math.min(c.value(run.stats), c.target)}/${c.target}` : '';
    return `<li class="${done && !fresh ? 'done' : ''}"><span>${c.text}</span><b>${mark}</b></li>`;
  });
  return `<ul class="challenges">${items.join('')}</ul>`;
}
