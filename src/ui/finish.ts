import { liveStreak, type DailyRecord } from '../daily';
import { vnd } from '../fares';
import { nextStar, type Run } from '../goals';
import { LEVELS, starsFor, type Level } from '../levels';
import type { Saved } from '../net';
import { ICON, challengeList, esc, plural, stars } from './parts';

/** What was earned beside the driver. The sum itself is counted up in `.total`. */
const finish = (title: string, earned: number | null, body: string, buttons: string) =>
  `<h2>${title}</h2>${earned === null ? '' : stars(earned)}<p class="total"></p>${body}<div class="buttons">${buttons}</div><p class="note" role="status"></p>`;

export function result(index: number, cash: number, rides: number, earned: number, best: number, record: boolean, run: Run, banked: number, savings: number) {
  const last = index === LEVELS.length - 1;
  const win = earned > 0;
  const next = nextStar(cash, LEVELS[index].goal);
  return finish(
    win ? (last ? 'You know every street' : 'Shift complete') : 'Shift over',
    earned,
    `${next ? `<i class="line"><i style="width:${(next.frac * 100).toFixed(1)}%"></i></i><p class="quiet">${vnd(next.short)} short of ${next.stars === 1 ? 'the goal' : `${next.stars} stars`}</p>` : ''}
      <p class="facts"><span>${plural(rides, 'ride')}</span><span>${record ? 'New best' : `Best ${vnd(best)}`}</span><span>Savings ${vnd(savings)}, up ${vnd(banked)}</span></p>
      <div class="rank" role="status"></div>
      ${challengeList(index, run.goals, run)}`,
    `<button class="${win && !last ? 'text' : 'primary'}" data-action="retry">Ride again</button>${win && !last ? '<button class="primary" data-action="next">Next level</button>' : ''}<button class="text" data-action="menu">Menu</button>`,
  );
}

export const freeResult = (rides: number, savings: number) =>
  finish(
    'Nice ride',
    null,
    `<p class="facts"><span>${plural(rides, 'ride')}</span><span>Savings ${vnd(savings)}</span></p>`,
    '<button class="primary" data-action="retry">Ride on</button><button class="text" data-action="menu">Menu</button>',
  );

export const nightResult = (rides: number, best: number, record: boolean) =>
  finish(
    record ? 'New best' : 'Clock out',
    null,
    `<p class="facts"><span>${plural(rides, 'ride')}</span><span>Best ${vnd(best)}</span></p><div class="rank" role="status"></div>`,
    '<button class="primary" data-action="retry">Ride again</button><button class="text" data-action="menu">Menu</button>',
  );

export const dailyResult = (day: number, l: Level, cash: number, rides: number, practice: boolean, d: DailyRecord) =>
  finish(
    practice ? 'Practice over' : cash >= l.goal ? 'Daily cleared' : 'Daily done',
    starsFor(cash, l.goal),
    `<p class="facts"><span>${plural(rides, 'ride')}</span><span>${practice ? `Today ${vnd(d.score)}` : `Best daily ${vnd(d.best)}`}</span><span>Streak ${plural(liveStreak(d, day), 'day')}</span></p><div class="rank" role="status"></div>`,
    '<button class="primary" data-action="share">Share</button><button class="text" data-action="retry">Practice again</button><button class="text" data-action="menu">Menu</button>',
  );

/** Where the shift stands on its leaderboard, or nothing when it cannot be saved. */
export function rank(saved: Saved, signIn: boolean, boardId: string) {
  if (saved.kind === 'offline' || (saved.kind === 'ticket' && !signIn)) return null;
  const place = `<b class="place">#${saved.rank}</b>`;
  return saved.kind === 'saved'
    ? `${place}<p>${saved.improved ? `On the leaderboard, out of ${plural(saved.total, 'driver')}` : `Your best still stands: ${vnd(saved.best)}`}</p><button class="text" data-action="board" data-arg="${boardId}">See the board</button>`
    : `${place}<p>Connect X to put your name here</p><button class="text" data-action="connect" data-arg="${esc(saved.ticket)}">${ICON.x}Save my score</button>`;
}
