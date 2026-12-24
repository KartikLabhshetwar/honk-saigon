import { dayNumber, liveStreak, type DailyRecord } from '../daily';
import { vnd } from '../fares';
import type { Goals } from '../goals';
import { NIGHT_INDEX, type Level, type Progress } from '../levels';
import type { Account } from '../net';
import { journey, type Shift } from './journey';
import { ICON, NAME, avatar, challengeList, clockText, esc, plural, stars } from './parts';

export interface StartState {
  pick: Shift;
  level: Level;
  progress: Progress;
  goals: Goals;
  nightBest: number;
  daily: DailyRecord;
  muted: boolean;
  music: boolean;
  account: Account;
  /** The board of a finished shift that waits for a name. */
  waiting: string;
  /** The question about cookies as long as it is open. */
  ask: string;
}

/** The chosen shift over the live street, with the route of every shift beside it. */
export function start({ pick, level, progress, goals, nightBest, daily, muted, music, account, waiting, ask }: StartState) {
  const night = pick === NIGHT_INDEX;
  const day = dayNumber();
  const played = pick === 'daily' && daily.last === day;
  const best = pick === 'daily' ? daily.best : night ? nightBest : (progress.best[pick] ?? 0);
  const kicker = pick === 'daily' ? 'The same city for every rider today' : night ? 'Endless' : `Level ${pick + 1}`;
  const facts = [night ? 'No goal' : `Goal ${vnd(level.goal)}`, clockText(level.time), played ? `Today ${vnd(daily.score)}` : best ? `Best ${vnd(best)}` : ''].filter(Boolean);
  const more =
    pick === 'daily'
      ? `<p class="tip">${played ? 'You already rode today. This run is practice.' : 'Your first run today counts. Later runs are practice.'} Streak: ${plural(liveStreak(daily, day), 'day')}.</p>`
      : `<p class="tip">${level.tip}</p>${night ? '' : challengeList(pick, goals)}`;
  const link = (action: string, label: string, extra = '') => `<button class="text" data-action="${action}" ${extra}>${label}</button>`;
  const { user } = account;
  const who = user
    ? link('account', `${avatar(user)}${user.handle ? `@${esc(user.handle)}` : `<bdi>${esc(user.name)}</bdi>`}`)
    : waiting
      ? link('board', 'Put your name on the board', `data-arg="${waiting}"`)
      : account.signIn
        ? link('connect', `${ICON.x}Connect X`)
        : '';
  const board = account.names ? link('board', 'Leaderboard', `data-arg="${pick === 'daily' ? `d${day}` : night ? 'night' : `l${pick}`}"`) : '';
  return `<header><h1 aria-label="Honk Saigon">${NAME}</h1><p>Get them there before their patience runs out</p></header>
      <nav class="links" aria-label="Menu">${link('daily', `Daily Shift #${day}`, `aria-pressed="${pick === 'daily'}"`)}${board}${link('contacts', 'Contacts')}${link('garage', 'Garage')}${link('howto', 'How to play')}</nav>
      ${journey(pick, progress)}
      <section class="pick">
        <p class="kicker">${kicker}${typeof pick === 'number' && progress.stars[pick] ? stars(progress.stars[pick]) : ''}</p>
        <h2 style="--len:${level.name.length}">${level.name}</h2>
        <p class="blurb">${level.blurb}</p>
        <p class="facts">${facts.map((f) => `<span>${f}</span>`).join('')}</p>
        ${more}
        <div class="go"><button class="primary" data-action="ride">${played ? 'Practice' : 'Ride'}</button>${typeof pick === 'number' && !night ? '<button class="primary ghost" data-action="free" title="No clock and no goal: the whole city is yours">Free ride</button>' : ''}</div>
      </section>
      <nav class="links low" aria-label="Settings">${who}${link('mute', muted ? 'Sound is off' : 'Sound is on')}${link('music', music ? 'Music is on' : 'Music is off')}${link('credits', 'Credits')}<a class="text" href="/privacy/" target="_blank" rel="noopener">Privacy</a></nav>
      <p class="note" role="status"></p>
      ${ask}`;
}
