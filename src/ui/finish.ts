import { liveStreak, type DailyRecord } from '../daily';
import { vnd } from '../fares';
import { nextStar, type Run } from '../goals';
import { LEVELS, NIGHT_SHIFT, type Level } from '../levels';
import type { Saved } from '../net';
import { ICON, challengeList, esc, goalLine, plural } from './parts';

/** What was earned beside the driver. The sum itself is counted up in `.total`, the line below it leads over the goal to three stars. */
const finish = (shift: string, title: string, share: number | null, body: string, buttons: string) =>
  `<p class="kicker">${shift}</p><h1 tabindex="-1">${title}</h1><p class="total"></p>${share === null ? '' : goalLine(share)}${body}<div class="buttons">${buttons}</div><p class="note" role="status"></p>`;

export function result(index: number, cash: number, rides: number, best: number, record: boolean, run: Run, savings: number) {
  const { name, goal } = LEVELS[index];
  const win = cash >= goal;
  const next = nextStar(cash, goal);
  const on = win ? LEVELS[index + 1] : undefined;
  return finish(
    name,
    win ? (on ? 'Shift complete' : 'You know every street') : 'Shift over',
    cash / goal,
    `${next ? `<p class="quiet">${vnd(next.short)} short of ${next.stars === 1 ? 'the goal' : `${next.stars} stars`}</p>` : ''}
      <p class="facts"><span>${plural(rides, 'ride')}</span><span>${record ? 'New best' : `Best ${vnd(best)}`}</span><span>Savings ${vnd(savings)}</span></p>
      <div class="rank" role="status"></div>
      ${challengeList(index, run.goals, run)}`,
    `${on ? `<button class="primary" data-action="next">Next: ${on.name}</button>` : ''}<button class="${on ? 'text' : 'primary'}" data-action="retry">Ride again</button><button class="text" data-action="menu">Menu</button>`,
  );
}

export const freeResult = (shift: string, rides: number, savings: number) =>
  finish(
    `${shift}, free ride`,
    'Nice ride',
    null,
    `<p class="facts"><span>${plural(rides, 'ride')}</span><span>Savings ${vnd(savings)}</span></p>`,
    '<button class="primary" data-action="retry">Ride on</button><button class="text" data-action="menu">Menu</button>',
  );

export const nightResult = (rides: number, best: number, record: boolean) =>
  finish(
    NIGHT_SHIFT.name,
    record ? 'New best' : 'Clock out',
    null,
    `<p class="facts"><span>${plural(rides, 'ride')}</span><span>Best ${vnd(best)}</span></p><div class="rank" role="status"></div>`,
    '<button class="primary" data-action="retry">Ride again</button><button class="text" data-action="menu">Menu</button>',
  );

export const dailyResult = (day: number, l: Level, cash: number, rides: number, practice: boolean, d: DailyRecord) =>
  finish(
    `Daily Shift #${day}`,
    practice ? 'Practice over' : cash >= l.goal ? 'Daily cleared' : 'Daily done',
    cash / l.goal,
    `<p class="facts"><span>${plural(rides, 'ride')}</span><span>${practice ? `Today ${vnd(d.score)}` : `Best daily ${vnd(d.best)}`}</span><span>Streak ${plural(liveStreak(d, day), 'day')}</span></p><div class="rank" role="status"></div>`,
    '<button class="primary" data-action="share">Share</button><button class="text" data-action="retry">Practice again</button><button class="text" data-action="menu">Menu</button>',
  );

/** Where the shift stands on its leaderboard, or nothing when it cannot be saved. */
export function rank(saved: Saved, signIn: boolean, boardId: string) {
  if (saved.kind === 'offline' || (saved.kind === 'ticket' && !signIn)) return null;
  const place = `<b class="place">#${saved.rank}</b>`;
  return saved.kind === 'saved'
    ? `${place}<p>${saved.improved ? `of ${plural(saved.total, 'driver')} on the leaderboard` : `Your best still stands: ${vnd(saved.best)}`}</p><button class="text" data-action="board" data-arg="${boardId}">See the board</button>`
    : `${place}<p>Connect X to put your name here</p><button class="text" data-action="connect" data-arg="${esc(saved.ticket)}">${ICON.x}Save my score</button>`;
}
