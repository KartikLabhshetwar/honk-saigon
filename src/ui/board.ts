import { dayNumber } from '../daily';
import { vnd } from '../fares';
import { LEVELS, NIGHT_SHIFT } from '../levels';
import type { Account, Board, Row } from '../net';
import { ICON, avatar, back, esc, plural, sheet } from './parts';

const BOARDS = [...LEVELS.map((l, i) => ({ id: `l${i}`, name: l.name })), { id: 'night', name: NIGHT_SHIFT.name }];

/** Leaderboard for one level, the Night Shift or today's Daily Shift. */
export function board(id: string, data: Board | null | undefined, account: Account) {
  const tabs = [...BOARDS, { id: `d${dayNumber()}`, name: `Daily #${dayNumber()}` }]
    .map((b) => `<button class="text" data-action="board" data-arg="${b.id}" aria-pressed="${b.id === id}">${b.name}</button>`)
    .join('');
  const line = (r: Row, mine: boolean) =>
    `<li class="${mine ? 'mine' : ''}"><b class="place">${r.rank}</b>${avatar(r)}<a href="https://x.com/${encodeURIComponent(r.handle)}" target="_blank" rel="noopener"><b>${esc(r.name)}</b><small>@${esc(r.handle)}</small></a><span class="score"><b>${vnd(r.score)}</b><small>${plural(r.rides, 'ride')}</small></span></li>`;
  const body =
    data === undefined
      ? `<ol class="ranks loading">${'<li><b class="place"></b><span class="avatar"></span><a><b>&nbsp;</b></a></li>'.repeat(5)}</ol>`
      : data === null
        ? '<p class="empty">The leaderboard did not answer. Your scores are still saved on this device. Check your connection and open this page again.</p>'
        : data.rows.length === 0
          ? '<p class="empty">Nobody has saved a score here yet. Finish this shift and put your name at the top.</p>'
          : `<ol class="ranks">${data.rows.map((r) => line(r, r.handle === data.me?.handle)).join('')}${data.me && data.me.rank > data.rows.length ? `<li class="gap" aria-hidden="true">···</li>${line(data.me, true)}` : ''}</ol>`;
  return sheet('Leaderboard', `<div class="tabs">${tabs}</div>${body}`, `${account.signIn && !account.user ? `<button class="primary" data-action="connect">${ICON.x}Connect X to save scores</button>` : ''}${back}`);
}
