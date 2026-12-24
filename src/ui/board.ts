import { dayNumber } from '../daily';
import { vnd } from '../fares';
import { LEVELS, NIGHT_SHIFT } from '../levels';
import type { Account, Board, Row } from '../net';
import { ICON, avatar, esc, page, plural, signUp } from './parts';

const SHIFTS = [...LEVELS.map((l, i) => ({ id: `l${i}`, name: l.name })), { id: 'night', name: NIGHT_SHIFT.name }];
const driver = ({ handle, name }: Row) =>
  handle
    ? `<a class="driver" href="https://x.com/${encodeURIComponent(handle)}" target="_blank" rel="noopener"><b><bdi>${esc(name)}</bdi></b><small>@${esc(handle)}</small></a>`
    : `<span class="driver"><b><bdi>${esc(name)}</bdi></b></span>`;
const WAITING = `<ol class="ranks loading" aria-hidden="true">${'<li><b class="place">&nbsp;</b><span class="avatar"></span><span class="driver"><b>&nbsp;</b><small>&nbsp;</small></span></li>'.repeat(8)}</ol>`;

/** The ranking of one shift, beside a line with every shift and the best of this device on it. */
export function board(id: string, data: Board | null | undefined, account: Account, best: Record<string, number>, waits: boolean) {
  const daily = id.startsWith('d');
  const day = daily ? Number(id.slice(1)) : dayNumber();
  const all = [...SHIFTS, { id: `d${day}`, name: `Daily Shift #${day}` }];
  const at = all.findIndex((b) => b.id === id);
  const turn = (by: number, name: string, icon: string) => {
    const to = all[at + by];
    return `<button class="turn" id="${name}" ${to ? `data-action="board" data-arg="${to.id}" aria-label="${to.name}"` : `aria-disabled="true" aria-label="No ${name} shift"`}>${icon}</button>`;
  };
  const stops = all.map((b) => `<li><button data-action="board" data-arg="${b.id}" aria-pressed="${b.id === id}"><b>${b.name}</b>${best[b.id] ? `<small>${best[b.id].toLocaleString('en-US')}</small>` : ''}</button></li>`).join('');
  const top = data?.rows[0]?.score ?? 1;
  const line = (r: Row, mine: boolean) =>
    `<li class="${mine ? 'mine' : ''}" style="--n:${(r.score / top).toFixed(3)}"><b class="place">${r.rank}</b>${avatar(r)}${driver(r)}<span class="score"><b>${vnd(r.score)}</b><small>${plural(r.rides, 'ride')}</small></span></li>`;
  const rows = data?.rows.map((r) => line(r, r.rank === data.me?.rank)).join('') ?? '';
  const below = data?.me && data.me.rank > data.rows.length ? `<li class="gap" aria-hidden="true">···</li>${line(data.me, true)}` : '';
  const join = account.user ? '' : waits ? signUp(account.signIn) : account.signIn ? `<button class="primary" data-action="connect">${ICON.x}Connect X to save scores</button>` : '';
  const place = data?.me ? `You are number ${data.me.rank.toLocaleString('en-US')}` : !rows || join ? '' : account.user ? 'No score of yours yet' : 'Finish a shift and put your name here';
  const facts = [data === undefined ? 'Loading' : rows ? plural(data!.total, 'driver') : '', daily ? 'The first run of the day counts' : '', place].filter(Boolean);
  const list =
    data === undefined
      ? WAITING
      : data === null
        ? `<div class="empty"><p class="blurb">The leaderboard did not answer.</p><p>Your scores are still saved on this device.</p><button class="primary" data-action="board" data-arg="${id}">Try again</button></div>`
        : rows
          ? `<ol class="ranks">${rows}${below}</ol>`
          : `<div class="empty"><p class="blurb">Nobody has saved a score here yet.</p>${waits ? '<p>You have finished a shift. Put your name on the board.</p>' : '<p>Finish this shift and put your name at the top.</p>'}${join}</div>`;
  return page(
    'Leaderboard',
    'The best shift of every driver',
    `<section>
      <nav class="shifts" id="shifts" popover aria-label="All shifts">
        <button class="back" popovertarget="shifts" aria-label="Close">${ICON.left}</button>
        <p class="kicker"><b>All shifts</b><span>Your best on this device</span></p>
        <ol data-keys="ArrowUp ArrowDown ArrowLeft ArrowRight">${stops}</ol>
      </nav>
      <div class="lead">
        <h2>${all[at].name}</h2>
        <p class="turns">${turn(-1, 'earlier', ICON.left)}${turn(1, 'later', ICON.right)}</p>
        <button class="text all" popovertarget="shifts"><span class="stops" aria-hidden="true">${all.map((_, i) => `<i class="${i === at ? 'on' : ''}"></i>`).join('')}</span>All shifts</button>
        <p class="facts">${facts.map((f) => `<span>${f}</span>`).join('')}</p>
        ${rows || (data === undefined && !waits) ? join : ''}
      </div>
      ${list}
    </section>`,
  );
}
