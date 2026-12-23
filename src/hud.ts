import { vnd } from './fares';
import { CELL, GRID, ORIGIN } from './city';
import type { Account, Board, Row, Saved, User } from './net';
import { LEVELS, NIGHT_INDEX, NIGHT_SHIFT, loadNightBest, nightUnlocked, starsFor, type Level, type Progress } from './levels';
import { dayNumber, liveStreak, loadDaily, type DailyRecord } from './daily';
import { PERSONAS, STAGE_RIDES, type Persona } from './personas';
import type { Regulars } from './regulars';
import { Counter } from './ui/counter';
import { toastIcon, toastKind, type ToastKind } from './ui/toast';
import { bindGooey, gooeyNav } from './ui/gooey';
import type { NavMark } from './nav';
import { CHAIN_COMBO_AT } from './chain';
import { CHALLENGES, doneCount, isDone, nextStar, type Goals, type Run } from './goals';
import { MAX_TIER, PAINTS, UPGRADES, nextPrice, type Garage } from './garage';

const portrait = (id: string, initials: string, color: number, src = `/portraits/${id}.webp`) =>
  `<span class="face" style="--c:#${color.toString(16).padStart(6, '0')}"><i>${initials}</i><img src="${src}" alt="" data-fallback="/portraits/${id}.webp" onerror="if(this.dataset.fallback&&!this.src.endsWith(this.dataset.fallback)){this.src=this.dataset.fallback}else{this.remove()}"/></span>`;

const initialsOf = (name: string) => name.replace('.', '').split(' ').map((w) => w[0]).join('').slice(0, 2);

const svg = (body: string, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" ${extra}>${body}</svg>`;
const ICON = {
  left: svg('<path d="M15 5l-7 7 7 7"/>'),
  right: svg('<path d="M9 5l7 7-7 7"/>'),
  gas: svg('<path d="M12 19V6"/><path d="M6 11l6-6 6 6"/>'),
  brake: svg('<rect x="6" y="6" width="12" height="12" rx="2.5"/>'),
  honk: svg('<path d="M4 10v4h4l6 4V6L8 10H4z"/><path d="M17.5 8.5a5 5 0 0 1 0 7"/><path d="M20 6a8.5 8.5 0 0 1 0 12"/>'),
  pause: svg('<path d="M9 6v12M15 6v12"/>', 'stroke-width="3"'),
  pin: svg('<path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4" fill="currentColor"/>'),
  person: svg('<circle cx="12" cy="7.5" r="3.5"/><path d="M5 20c.8-4 3.6-6 7-6s6.2 2 7 6"/>'),
  sound: svg('<path d="M4 10v4h4l6 4V6L8 10H4z"/><path d="M17.5 8.5a5 5 0 0 1 0 7"/>'),
  mute: svg('<path d="M4 10v4h4l6 4V6L8 10H4z"/><path d="M17 9l5 6M22 9l-5 6"/>'),
  lock: svg('<rect x="5" y="11" width="14" height="9" rx="2" fill="currentColor"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  x: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M18.24 2.25h3.31l-7.23 8.26 8.5 11.24h-6.66l-5.21-6.82-5.97 6.82H1.68l7.73-8.84L1.25 2.25h6.83l4.71 6.23zm-1.16 17.52h1.83L7.08 4.13H5.12z"/></svg>',
};
const LEVEL_ART = ['morning', 'lunch', 'monsoon', 'neon', 'festival'];
const poster = (art: string) => `<img class="poster" src="/art/level/${art}.webp" alt="" draggable="false"/>`;
const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const avatar = (u: User) => `<span class="avatar"><i>${esc(u.handle[0] ?? '?')}</i>${u.avatar.startsWith('https://') ? `<img src="${esc(u.avatar)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()"/>` : ''}</span>`;
const LIVES = [...LEVELS.map((l, i) => ({ id: `l${i}`, name: l.name })), { id: 'night', name: NIGHT_SHIFT.name }];

const key = (k: string, wide = false) => `<kbd class="key${wide ? ' wide' : ''}">${k}</kbd>`;
const KEYBOARD = [
  [key('W') + key('A') + key('S') + key('D'), 'Drive (or arrow keys)'],
  [key('W') + key('↑'), 'Gas'],
  [key('A') + key('D') + key('←') + key('→'), 'Steer'],
  [key('S') + key('↓'), 'Brake, then reverse'],
  [key('Space', true), 'Brake'],
  [key('H'), 'Honk (scooters move aside)'],
  [key('Esc') + key('P'), 'Pause'],
  [key('M'), 'Mute'],
  [key('Enter', true), 'Confirm in menus'],
];
const TOUCH = [
  [`<span class="tk">${ICON.left}</span><span class="tk">${ICON.right}</span>`, 'Left thumb: steer'],
  [`<span class="tk gas">${ICON.gas}</span>`, 'Right thumb: gas'],
  [`<span class="tk">${ICON.brake}</span>`, 'Brake, hold to reverse'],
  [`<span class="tk">${ICON.honk}</span>`, 'Honk (scooters move aside)'],
  [`<span class="tk">${ICON.pause}</span>`, 'Pause (top right)'],
];
const rows = (list: string[][]) => list.map(([k, v]) => `<div class="crow"><span class="ckeys">${k}</span><span>${v}</span></div>`).join('');

const legendHtml = `
<div class="legend" data-k="legend" aria-hidden="true">
  <div class="legend-keys">
    <span>${key('W')}${key('A')}${key('S')}${key('D')}<em>or arrows to drive</em></span>
    <span>${key('Space', true)}<em>Brake</em></span>
    <span>${key('H')}<em>Honk</em></span>
    <span>${key('Esc')}<em>Pause</em></span>
  </div>
  <div class="legend-touch">
    <span><b>Left thumb</b> steer</span>
    <span><b>Right thumb</b> gas, brake, honk</span>
  </div>
</div>`;

const pad = (t: string, icon: string, label: string, cls = '') => `<button data-t="${t}" class="${cls}" aria-label="${label}">${icon}<span>${label}</span></button>`;

const html = `
<div id="hud" data-k="hud" hidden>
  <div class="pill cash">
    <small>Earnings</small><b data-k="cash"></b>
    <div class="goalbar"><i data-k="goalbar"></i></div>
    <small class="goaltext" data-k="goaltext"></small>
    <small class="pace" data-k="pace"></small>
  </div>
  <div class="pill clock">
    <small data-k="levelname">Shift</small><b data-k="clock">3:00</b>
    <span class="bonus" data-k="bonus"></span>
  </div>
  <button class="pause" data-action="pause" aria-label="Pause">${ICON.pause}</button>
  <div class="goal">
    <div class="goal-text" data-k="goal"></div>
    <div class="goal-dist" data-k="goaldist"></div>
  </div>
  <div class="navpin" data-k="navpin">
    <div class="navpin-arrow" data-k="navarrow">${svg('<path d="M5 12h13"/><path d="M12 5l7 7-7 7"/>', 'stroke-width="3.2"')}</div>
    <div class="navpin-tag"><span data-k="navicon"></span><b data-k="navlabel"></b><span data-k="navdist"></span></div>
  </div>
  <div class="ride">
    <div class="bubble" data-k="bubble"></div>
    <div class="ride-top">
      <div data-k="face"></div>
      <div class="who"><b data-k="who"></b><small data-k="role"></small><em data-k="trait"></em></div>
    </div>
    <div class="ride-meter"><span>METER</span><span class="combo" data-k="combo"></span></div>
    <div class="led" data-k="fare">--</div>
    <div class="bar"><i data-k="bar"></i></div>
    <div class="meter-foot" data-k="ride">Waiting for a fare</div>
  </div>
  <canvas class="map" data-k="map" width="150" height="150"></canvas>
  <div class="chain" data-k="chain"><small>Near miss</small><b data-k="chainstep"></b><div class="chainbar"><i data-k="chainbar"></i></div><small data-k="chainpot"></small></div>
  <div class="toast" data-k="toast"><span data-k="toasticon"></span><span data-k="toasttext"></span></div>
  ${legendHtml}
  <div class="title" data-k="title" aria-hidden="true"><b data-k="titlename"></b><span data-k="titlesub"></span></div>
  <div class="count" data-k="count"></div>
  <div class="flash" data-k="flash"></div>
</div>
<svg class="defs" aria-hidden="true" width="0" height="0"><filter id="goo"><feGaussianBlur in="SourceGraphic" stdDeviation="6" result="b"/><feColorMatrix in="b" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9"/></filter></svg>
<div id="overlay" data-k="overlay">
  <div class="card" data-k="card"></div>
</div>
<div id="touch" data-k="touch">
  <div class="pad left">
    ${pad('left', ICON.left, 'Left')}${pad('right', ICON.right, 'Right')}
  </div>
  <div class="pad right">
    <div class="stack">${pad('honk', ICON.honk, 'Honk', 'small')}${pad('brake', ICON.brake, 'Brake')}</div>
    ${pad('up', ICON.gas, 'Gas', 'gas')}
  </div>
</div>
`;

export interface HudState {
  cash: number;
  goalCash: number;
  clock: number;
  goal: string;
  dist: number;
  fare: number | null;
  rideFrac: number;
  ride: string;
  combo: number;
  toast: string;
  persona: Persona;
  riding: boolean;
  speech: string;
  portrait: string;
  stage: string;
  mood: string;
}

const dailyChip = () => {
  const d = loadDaily();
  return `🏮 ${liveStreak(d)}${d.last === dayNumber() ? ' ✓' : ''}`;
};
const stars = (n: number) => '★'.repeat(n) + '☆'.repeat(3 - n);
const clockText = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const isTouch = () => document.body.classList.contains('touch');
const challengeList = (level: number, goals: Goals, run?: Run) =>
  `<ul class="challenges">${CHALLENGES[level]
    .map((c, i) => {
      const done = isDone(goals, level, i);
      const fresh = run?.isNew(i);
      const mark = fresh ? 'New!' : done ? '✓' : run ? `${Math.min(c.value(run.stats), c.target)}/${c.target}` : '';
      return `<li class="${done ? 'done' : ''}${fresh ? ' new' : ''}"><span>${c.text}</span><b>${mark}</b></li>`;
    })
    .join('')}</ul>`;

export class Hud {
  private el: Record<string, HTMLElement> = {};
  private lastPersona = '';
  private lastToast = '';
  private cash = new Counter(' VND', 'cash-counter');
  private endless = false;
  private chainPot = 0;
  private onScreen: (name: string) => void;

  constructor(root: HTMLElement, onAction: (action: string, arg?: string) => void, onScreen: (name: string) => void) {
    this.onScreen = onScreen;
    root.insertAdjacentHTML('beforeend', html);
    root.querySelectorAll<HTMLElement>('[data-k]').forEach((e) => (this.el[e.dataset.k!] = e));
    this.el.cash.append(this.cash.el);
    root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
      if (b && !b.hasAttribute('disabled')) onAction(b.dataset.action!, b.dataset.arg);
    });
  }

  get touchPad() {
    return this.el.touch;
  }

  get overlayOpen() {
    return !this.el.overlay.hidden;
  }

  primary() {
    this.el.card.querySelector<HTMLElement>('.primary')?.click();
  }

  private set(k: string, v: string) {
    if (this.el[k].textContent !== v) this.el[k].textContent = v;
  }

  private screen(name: string, body: string) {
    this.el.card.className = `card ${name}`;
    this.el.card.innerHTML = body;
    this.el.overlay.className = name;
    this.el.overlay.hidden = false;
    this.el.overlay.scrollTop = 0;
    this.onScreen(name);
  }

  hideOverlay() {
    this.el.overlay.hidden = true;
    this.onScreen('');
  }

  /** Clears the HUD for the opening shot and shows the level name as a street sign. */
  cinema(on: boolean, name = '', sub = '') {
    this.el.hud.classList.toggle('cine', on);
    if (!on) return;
    this.set('titlename', name);
    this.set('titlesub', sub);
  }

  showHud(on: boolean) {
    this.el.hud.hidden = !on;
    if (on) this.cash.set(0, true);
  }

  legend(on: boolean) {
    this.el.legend.classList.toggle('on', on);
  }

  menu(progress: Progress, muted: boolean, savings: number, account: Account) {
    const total = progress.stars.reduce((a, b) => a + (b ?? 0), 0);
    const next = Math.min(progress.unlocked, LEVELS.length - 1);
    const who = account.user
      ? `<button class="plate half" data-action="account">${avatar(account.user)}<span>@${esc(account.user.handle)}</span></button>`
      : account.signIn
        ? `<button class="plate half" data-action="connect">Connect X${ICON.x}</button>`
        : '';
    this.screen(
      'menu',
      `<h1 class="word"><img src="/art/cover/word.webp" width="929" height="673" alt="Honk Saigon"/><i></i></h1>
      <nav class="post" aria-label="Main menu">
        <button class="btn primary" data-action="level" data-arg="${next}">${progress.unlocked > 0 ? `Continue level ${next + 1}` : 'Start your shift'}</button>
        <button class="plate" data-action="daily">Daily Shift #${dayNumber()}<span class="chip">${dailyChip()}</span></button>
        <button class="plate" data-action="levels">Levels<span class="chip">${total}/${LEVELS.length * 3} ★</span></button>
        ${who && `<button class="plate half" data-action="board" data-arg="l${next}">Leaderboard</button>${who}`}
        <button class="plate small" data-action="contacts">Contacts</button>
        <button class="plate small" data-action="garage" title="Savings: ${vnd(savings)}">Garage</button>
        <button class="plate small" data-action="howto">How to play</button>
      </nav>
      <div class="row foot">
        <button class="btn ghost" data-action="mute">${muted ? ICON.mute : ICON.sound}${muted ? 'Sound off' : 'Sound on'}</button>
        <button class="btn ghost" data-action="credits">Credits</button>
      </div>
      <div class="share-toast" role="status"></div>`,
    );
  }

  /** Leaderboard for one level, the Night Shift or today's Daily Shift. */
  board(id: string, data: Board | null | undefined, account: Account) {
    const day = `d${dayNumber()}`;
    const tabs = [...LIVES, { id: day, name: `Daily #${dayNumber()}` }]
      .map((b) => `<button class="tab${b.id === id ? ' on' : ''}" data-action="board" data-arg="${b.id}" aria-pressed="${b.id === id}">${b.name}</button>`)
      .join('');
    const line = (r: Row, mine: boolean) =>
      `<li class="${mine ? 'mine' : ''}"><span class="num">${r.rank}</span>${avatar(r)}<a href="https://x.com/${encodeURIComponent(r.handle)}" target="_blank" rel="noopener"><b>${esc(r.name)}</b><small>@${esc(r.handle)}</small></a><span class="score"><b>${vnd(r.score)}</b><small>${r.rides} ride${r.rides === 1 ? '' : 's'}</small></span></li>`;
    const body =
      data === undefined
        ? `<ol class="ranks loading">${'<li><span class="num"></span><span class="avatar"></span><a><b>&nbsp;</b></a></li>'.repeat(5)}</ol>`
        : data === null
          ? '<p class="empty">The leaderboard did not answer. Your scores are still saved on this device. Check your connection and open this page again.</p>'
          : data.rows.length === 0
            ? '<p class="empty">Nobody has saved a score here yet. Finish this shift and put your name at the top.</p>'
            : `<ol class="ranks">${data.rows.map((r) => line(r, r.handle === data.me?.handle)).join('')}${data.me && data.me.rank > data.rows.length ? `<li class="gap" aria-hidden="true">···</li>${line(data.me, true)}` : ''}</ol>`;
    this.screen(
      'board',
      `<h2>Leaderboard</h2><div class="tabs">${tabs}</div>${body}
      <div class="buttons">${account.signIn && !account.user ? `<button class="btn" data-action="connect">${ICON.x}Connect X to save scores</button>` : ''}<button class="btn primary" data-action="back">Back</button></div>`,
    );
    this.el.card.querySelector('.tab.on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  account(user: User) {
    this.screen(
      'account',
      `<h2>Your account</h2>
      <div class="idcard">${avatar(user)}<div><b>${esc(user.name)}</b><span>@${esc(user.handle)}</span></div></div>
      <p>Your X name, handle and picture appear next to the scores you save. The game cannot post for you or read your messages.</p>
      <div class="buttons">
        <button class="btn primary" data-action="back">Back</button>
        <button class="btn" data-action="signout">Sign out</button>
        <button class="btn ghost" data-action="forget">Delete my scores and sign out</button>
      </div>`,
    );
  }

  /** Fills the finish screen's leaderboard strip once the server answers. */
  rank(saved: Saved, signIn: boolean, boardId: string) {
    const slot = this.el.card.querySelector<HTMLElement>('.rank');
    if (!slot) return;
    if (saved.kind === 'offline' || (saved.kind === 'ticket' && !signIn)) {
      slot.remove();
      return;
    }
    const place = `<span class="plaque">#${saved.rank}</span>`;
    slot.innerHTML =
      saved.kind === 'saved'
        ? `${place}<div><b>${saved.improved ? 'On the leaderboard' : 'Your best still stands'}</b><small>${saved.improved ? `Out of ${saved.total} driver${saved.total === 1 ? '' : 's'}` : `Best ${vnd(saved.best)}`}</small></div><button class="btn" data-action="board" data-arg="${boardId}">See the board</button>`
        : `${place}<div><b>Put your name here</b><small>Connect X to save this score</small></div><button class="btn" data-action="connect" data-arg="${esc(saved.ticket)}">${ICON.x}Save my score</button>`;
    slot.classList.add('in');
  }

  levels(progress: Progress, goals: Goals) {
    const cards = LEVELS.map((l, i) => {
      const locked = i > progress.unlocked;
      return `<button class="lvl${locked ? ' locked' : ''}" data-action="level" data-arg="${i}" ${locked ? 'disabled' : ''} style="--i:${i}">
        <span class="front">${poster(LEVEL_ART[i])}${locked ? `<span class="roller">${ICON.lock}</span>` : ''}</span>
        <span class="num">${i + 1}</span>
        <span class="lname">${l.name}</span>
        <span class="stars">${locked ? `Clear level ${i} to open` : stars(progress.stars[i] ?? 0)}</span>
        <span class="dim">${progress.best[i] ? `Best ${vnd(progress.best[i])}` : `Goal ${vnd(l.goal)}`}</span>
        ${locked ? '' : `<span class="dim">${doneCount(goals, i)} of ${CHALLENGES[i].length} challenges</span>`}
      </button>`;
    }).join('');
    const open = nightUnlocked(progress);
    const best = loadNightBest();
    const night = `<button class="lvl night${open ? '' : ' locked'}" data-action="level" data-arg="${NIGHT_INDEX}" ${open ? '' : 'disabled'} style="--i:${NIGHT_INDEX}">
        <span class="front">${poster('night')}${open ? '' : `<span class="roller">${ICON.lock}</span>`}</span>
        <span class="num">∞</span>
        <span class="lname">${NIGHT_SHIFT.name}</span>
        <span class="stars">${open ? 'Endless' : `Clear level ${LEVELS.length} to open`}</span>
        <span class="dim">${best ? `Best ${vnd(best)}` : 'No goal. Beat your best.'}</span>
      </button>`;
    this.screen('levels', `<h2>Pick a shift</h2><div class="lvls">${cards}${night}</div><div class="buttons"><button class="btn" data-action="back">Back</button></div>`);
  }

  howto() {
    const people = PERSONAS.map((p) => `<li>${portrait(p.id, initialsOf(p.name), p.look.shirt)}<div><b>${p.name}</b> <span class="dim">${p.title}</span><br/>${p.trait}</div></li>`).join('');
    const touchFirst = isTouch();
    this.screen(
      'howto',
      `<h2>Rules of the road</h2>
      <ol class="rules">
        <li>Follow the <b class="o">orange arrow</b> to the waving customer and stop inside the orange ring.</li>
        <li>The arrow turns <b class="g">green</b>. Follow it to the green beacon and stop inside the ring.</li>
        <li>The meter grows with distance. Arrive early for a bigger tip and extra shift time. Crashes cut the tip.</li>
        <li>Clean rides in a row build a combo. Pass close to traffic at speed for Near Miss cash.</li>
        <li>Earn the goal before the shift ends to clear the level. Double it for 3 stars.</li>
      </ol>
      <p class="money">Money is in Vietnamese dong (VND). 1,000 VND is roughly 3 Indian rupees, so a 50,000 VND ride is about 165 rupees.</p>
      <h3>Controls</h3>
      ${gooeyNav('ctl', ['Keyboard', 'Touch'], touchFirst ? 1 : 0)}
      <div class="controls">
        <div class="cpanel" data-panel="0" ${touchFirst ? 'hidden' : ''}>${rows(KEYBOARD)}</div>
        <div class="cpanel" data-panel="1" ${touchFirst ? '' : 'hidden'}>${rows(TOUCH)}</div>
      </div>
      <h3>Your regulars</h3>
      <ul class="people">${people}</ul>
      <div class="buttons"><button class="btn primary" data-action="back">Got it</button></div>`,
    );
    bindGooey(this.el.card, 'ctl', (i) => this.el.card.querySelectorAll<HTMLElement>('.cpanel').forEach((p) => (p.hidden = Number(p.dataset.panel) !== i)));
  }

  contacts(book: Regulars) {
    const people = PERSONAS.map((p, i) => {
      const m = book.get(p.id);
      const stage = book.stage(p.id);
      const next = book.nextAt(p.id);
      const prev = STAGE_RIDES[stage];
      const fill = next === null ? 1 : (m.rides - prev) / (next - prev);
      const chapters = p.lines.stories.map((c, n) =>
        n < m.chapters
          ? `<details class="chap"><summary>${n + 1}. ${c.title}</summary><p>${c.lines.join(' ')}</p></details>`
          : `<div class="chap locked">${n + 1}. ${n === m.chapters ? `${c.title}<small>Ride with ${p.name} to hear it</small>` : 'Locked'}</div>`,
      ).join('');
      return `<li class="contact" style="--i:${i}">
        <div class="contact-top">${portrait(p.id, initialsOf(p.name), p.look.shirt)}<div><b>${p.name}</b> <span class="dim">${p.title}</span><br/><span class="stage">${p.stages[stage]}</span></div></div>
        <div class="stagebar"><i style="width:${(fill * 100).toFixed(0)}%"></i></div>
        <div class="contact-facts"><span>${m.rides} ride${m.rides === 1 ? '' : 's'}</span><span>Best tip ${m.bestTip ? vnd(m.bestTip) : '--'}</span><span>${next === null ? 'Top stage' : `${next - m.rides} to ${p.stages[stage + 1]}`}</span></div>
        <div class="perk${book.maxed(p.id) ? ' on' : ''}"><b>${p.perk.name}</b> ${p.perk.text}${book.maxed(p.id) ? '' : `<small>Unlocks at ${p.stages[p.stages.length - 1]}</small>`}</div>
        <div class="chaps">${chapters}</div>
      </li>`;
    }).join('');
    this.screen(
      'contacts',
      `<h2>Contacts</h2>
      <p>Every ride with a regular tells the next part of their story. Friends sometimes call you for a ride and tip extra.</p>
      <ul class="contact-list">${people}</ul>
      <div class="buttons"><button class="btn primary" data-action="back">Back</button></div>`,
    );
  }

  garage(g: Garage) {
    const pips = (n: number) => Array.from({ length: MAX_TIER }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('');
    const ups = UPGRADES.map((u) => {
      const price = nextPrice(g, u.id);
      const can = price !== null && g.savings >= price;
      return `<div class="gitem"><div><b>${u.name}</b> <span class="pips">${pips(g.tiers[u.id])}</span><br/><span class="dim">${u.blurb}</span></div>
        <button class="btn${can ? '' : ' off'}" data-action="upgrade" data-arg="${u.id}" ${can ? '' : 'disabled'}>${price === null ? 'Maxed' : vnd(price)}</button></div>`;
    }).join('');
    const paints = PAINTS.map((p) => {
      const owned = g.paints.includes(p.id);
      const on = g.paint === p.id;
      const can = owned || g.savings >= p.price;
      return `<button class="swatch${on ? ' on' : ''}" data-action="paint" data-arg="${p.id}" ${can ? '' : 'disabled'} style="--c:#${p.color.toString(16).padStart(6, '0')}">
        <i></i><b>${p.name}</b><span class="dim">${on ? 'Equipped' : owned ? 'Owned' : vnd(p.price)}</span></button>`;
    }).join('');
    this.screen(
      'garage',
      `<h2>Garage</h2>
      <div class="facts"><div><small>Savings</small><b>${vnd(g.savings)}</b></div></div>
      <div class="gitems">${ups}</div>
      <h3>Paint</h3>
      <div class="swatches">${paints}</div>
      <div class="buttons"><button class="btn" data-action="back">Back</button></div>`,
    );
  }

  credits() {
    this.screen(
      'credits',
      `<h2>Credits</h2>
      <ul class="credits">
        <li><b>Game, code and 3D models</b><br/>Kartik Labhshetwar. Models built in Blender by script.<br/><a href="https://x.com/code_kartik" target="_blank" rel="noopener">X @code_kartik</a> · <a href="https://github.com/KartikLabhshetwar" target="_blank" rel="noopener">GitHub @KartikLabhshetwar</a></li>
        <li><b>Painted art</b><br/>Cover, cast, shopfronts and level posters made for this game with Google Gemini.</li>
        <li><b>Lettering</b><br/>Bungee by David Jonathan Ross and Be Vietnam Pro by the Be Vietnam Pro authors, SIL Open Font License.</li>
        <li><b>UI components</b><br/>Animated counter, toast icons and gooey switch ported from <a href="https://rareui.com" target="_blank" rel="noopener">Rare UI</a> by Swami Malode.</li>
        <li><b>Engine</b><br/><a href="https://threejs.org" target="_blank" rel="noopener">three.js</a> WebGPU renderer.</li>
        <li><b>Music and sound</b><br/>Every source and license is listed in <a href="https://github.com/KartikLabhshetwar/honk-saigon/blob/main/CREDITS.md" target="_blank" rel="noopener">CREDITS.md</a>.</li>
      </ul>
      <div class="buttons"><button class="btn primary" data-action="back">Back</button></div>`,
    );
  }

  intro(index: number, best: number, goals: Goals) {
    const l = LEVELS[index];
    this.screen(
      'intro',
      `${poster(LEVEL_ART[index])}<span class="num">${index + 1}</span>
      <div class="brief"><h2>${l.name}</h2>
      <p>${l.blurb}</p>
      <div class="facts"><div><small>Goal</small><b>${vnd(l.goal)}</b></div><div><small>Shift</small><b>${clockText(l.time)}</b></div><div><small>Best</small><b>${best ? vnd(best) : '--'}</b></div></div>
      <p class="tip">Tip: ${l.tip}</p>
      ${challengeList(index, goals)}
      <div class="buttons"><button class="btn primary" data-action="ride">Ride!</button><button class="btn ghost" data-action="levels">All levels</button></div></div>`,
    );
  }

  nightIntro(best: number) {
    const l = NIGHT_SHIFT;
    this.screen(
      'intro',
      `${poster('night')}<span class="num">∞</span>
      <div class="brief"><h2>${l.name}</h2>
      <p>${l.blurb}</p>
      <div class="facts"><div><small>Goal</small><b>None</b></div><div><small>Start</small><b>${clockText(l.time)}</b></div><div><small>Best</small><b>${best ? vnd(best) : '--'}</b></div></div>
      <p class="tip">Tip: ${l.tip}</p>
      <div class="buttons"><button class="btn primary" data-action="ride">Ride!</button><button class="btn ghost" data-action="levels">All levels</button></div></div>`,
    );
  }

  dailyIntro(day: number, l: Level, d: DailyRecord) {
    const played = d.last === day;
    this.screen(
      'intro',
      `${poster('daily')}<span class="num">${day}</span>
      <div class="brief"><h2>${l.name}</h2>
      <p>${l.blurb} Every rider gets the same city today.</p>
      <div class="facts"><div><small>Goal</small><b>${vnd(l.goal)}</b></div><div><small>Shift</small><b>${clockText(l.time)}</b></div><div><small>${played ? 'Today' : 'Best'}</small><b>${played ? vnd(d.score) : d.best ? vnd(d.best) : '--'}</b></div></div>
      <p class="tip">${played ? 'You already rode today. This run is practice and will not change your score.' : 'Your first run today counts. Retries are practice.'} Streak: ${liveStreak(d, day)} 🔥</p>
      <div class="buttons"><button class="btn primary" data-action="ride">${played ? 'Practice' : 'Ride!'}</button><button class="btn ghost" data-action="menu">Menu</button></div></div>`,
    );
  }

  dailyResult(day: number, l: Level, cash: number, rides: number, practice: boolean, d: DailyRecord) {
    const earned = starsFor(cash, l.goal);
    this.screen(
      `result ${earned > 0 ? 'win' : 'lose'}`,
      `<h2>${practice ? 'Practice over' : earned > 0 ? 'Daily cleared!' : 'Daily done'}</h2>
      <div class="bigstars">${[0, 1, 2].map((i) => `<span class="${i < earned ? 'on' : ''}" style="--d:${0.5 + i * 0.25}s">★<i></i></span>`).join('')}</div>
      <div class="total" data-k="total"></div>
      <p>${rides} ride${rides === 1 ? '' : 's'} done. ${practice ? `Today's score: ${vnd(d.score)}.` : `Best daily: ${vnd(d.best)}.`} Streak: ${liveStreak(d, day)} 🔥</p>
      <div class="rank" role="status"></div>
      <div class="buttons">
        <button class="btn primary" data-action="share">Share</button>
        <button class="btn" data-action="retry">Practice again</button>
        <button class="btn ghost" data-action="menu">Menu</button>
      </div>
      <div class="share-toast" data-k="sharetoast"></div>`,
    );
    const total = new Counter(' VND', 'total-counter');
    total.set(0, true);
    this.el.card.querySelector('.total')!.append(total.el);
    setTimeout(() => total.set(cash), 250);
  }

  shareToast(text: string, kind: ToastKind = 'success') {
    const t = this.el.card.querySelector<HTMLElement>('.share-toast');
    if (!t) return;
    t.innerHTML = `${toastIcon(kind)}<span></span>`;
    t.lastElementChild!.textContent = text;
    t.classList.add('on');
  }

  pause(muted: boolean) {
    this.screen(
      'pause',
      `<h2>Paused</h2>
      <div class="buttons">
        <button class="btn primary" data-action="resume">Resume</button>
        <button class="btn" data-action="restart">Restart level</button>
        <button class="btn" data-action="mute">${muted ? ICON.mute : ICON.sound}${muted ? 'Sound off' : 'Sound on'}</button>
        <button class="btn ghost" data-action="menu">Quit to menu</button>
      </div>
      <div class="hint keys-only">${key('Esc')} resume ${key('R')} restart</div>`,
    );
  }

  result(index: number, cash: number, rides: number, earned: number, best: number, record: boolean, run: Run, banked: number, savings: number) {
    const l = LEVELS[index];
    const last = index === LEVELS.length - 1;
    const win = earned > 0;
    const title = win ? (last ? 'You conquered Saigon!' : 'Shift complete!') : 'Shift over';
    const line = win
      ? `${rides} ride${rides === 1 ? '' : 's'} done.${record ? ' New best!' : ` Best: ${vnd(best)}`}`
      : `${rides} ride${rides === 1 ? '' : 's'} done.`;
    const next = nextStar(cash, l.goal);
    const almost = next
      ? `<div class="almost"><small>${vnd(next.short)} short of ${next.stars === 1 ? 'the goal' : `${next.stars} stars`}</small><div class="goalbar"><i style="width:${(next.frac * 100).toFixed(1)}%"></i></div></div>`
      : '';
    this.screen(
      `result ${win ? 'win' : 'lose'}`,
      `<h2>${title}</h2>
      <div class="bigstars">${[0, 1, 2].map((i) => `<span class="${i < earned ? 'on' : ''}" style="--d:${0.5 + i * 0.25}s">★<i></i></span>`).join('')}</div>
      <div class="total" data-k="total"></div>
      ${almost}
      <p>${line}</p>
      <div class="rank" role="status"></div>
      ${challengeList(index, run.goals, run)}
      <p class="banked">+${vnd(banked)} banked, savings ${vnd(savings)}</p>
      <div class="buttons">
        <button class="btn primary" data-action="retry">Retry</button>
        ${win && !last ? '<button class="btn" data-action="next">Next level</button>' : ''}
        <button class="btn ghost" data-action="menu">Menu</button>
      </div>
      <div class="hint keys-only">${key('Enter', true)} or ${key('R')} retry</div>`,
    );
    this.el.card.querySelector<HTMLElement>('.primary')!.focus({ preventScroll: true });
    const total = new Counter(' VND', 'total-counter');
    total.set(0, true);
    this.el.card.querySelector('.total')!.append(total.el);
    setTimeout(() => total.set(cash), 250);
  }

  nightResult(cash: number, rides: number, best: number, record: boolean) {
    this.screen(
      `result ${record ? 'win' : 'lose'}`,
      `<h2>${record ? 'New best!' : 'Clock out'}</h2>
      <div class="total" data-k="total"></div>
      <p>${rides} ride${rides === 1 ? '' : 's'} done. Best: ${vnd(best)}</p>
      <div class="rank" role="status"></div>
      <div class="buttons">
        <button class="btn primary" data-action="retry">Ride again</button>
        <button class="btn" data-action="levels">Levels</button>
        <button class="btn ghost" data-action="menu">Menu</button>
      </div>`,
    );
    const total = new Counter(' VND', 'total-counter');
    total.set(0, true);
    this.el.card.querySelector('.total')!.append(total.el);
    setTimeout(() => total.set(cash), 250);
  }

  timeBonus(seconds: number) {
    this.el.bonus.textContent = `+${seconds}s`;
    for (const e of [this.el.bonus, this.el.clock]) {
      e.classList.remove('gain');
      void e.offsetWidth;
      e.classList.add('gain');
      e.addEventListener('animationend', () => e.classList.remove('gain'), { once: true });
    }
  }

  setEndless(on: boolean) {
    this.endless = on;
  }

  countdown(text: string) {
    this.set('count', text);
    this.el.count.classList.remove('pop');
    void this.el.count.offsetWidth;
    if (text) this.el.count.classList.add('pop');
  }

  crash() {
    const f = this.el.flash;
    f.classList.remove('on');
    void f.offsetWidth;
    f.classList.add('on');
  }

  chain(step: number, frac: number, pot: number) {
    this.el.chainbar.style.transform = `scaleX(${frac.toFixed(3)})`;
    if (pot === this.chainPot) return;
    this.chainPot = pot;
    if (pot === 0) return;
    this.set('chainstep', `x${step}`);
    this.set('chainpot', `+${vnd(pot)}`);
    const c = this.el.chain;
    c.className = 'chain';
    void c.offsetWidth;
    c.className = `chain on${step >= CHAIN_COMBO_AT ? ' hot' : ''}`;
  }

  /** Plays the chain's exit: banked when it paid out, lost when a crash wiped it. */
  chainEnd(banked: number) {
    this.chainPot = 0;
    this.set('chainpot', banked > 0 ? `+${vnd(banked)} banked` : 'Chain lost');
    this.el.chain.className = `chain ${banked > 0 ? 'banked' : 'lost'}`;
  }

  ghost(diff: number | null) {
    const text = diff === null ? '' : diff === 0 ? 'Even with best' : `${diff < 0 ? '-' : '+'}${Math.abs(diff).toLocaleString('en-US')} ${diff < 0 ? 'behind' : 'ahead of'} best`;
    this.set('pace', text);
    this.el.pace.classList.toggle('behind', diff !== null && diff < 0);
  }

  setLevelName(name: string) {
    this.set('levelname', name);
  }

  nav(m: NavMark | null, dist: number, riding: boolean, caller = '') {
    const pin = this.el.navpin;
    if (!m) {
      pin.classList.remove('on');
      return;
    }
    pin.classList.add('on');
    pin.classList.toggle('edge', !m.onScreen);
    pin.classList.toggle('drop', riding);
    pin.classList.toggle('call', !riding && caller !== '');
    const { innerWidth: w, innerHeight: h } = window;
    const touch = document.body.classList.contains('touch');
    const overPanel = !m.onScreen && !touch && (m.x < 420 || m.x > w - 270);
    const x = touch && w > h ? Math.max(m.x, 270) : m.x;
    const y = overPanel ? Math.min(m.y, Math.max(160, h - 320)) : m.y;
    pin.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    this.el.navarrow.style.transform = `rotate(${m.angle.toFixed(3)}rad)`;
    const label = riding ? 'Drop off' : caller ? `${caller} called` : 'Pick up';
    if (this.el.navlabel.textContent !== label) {
      this.el.navlabel.textContent = label;
      this.el.navicon.innerHTML = riding ? ICON.pin : ICON.person;
    }
    this.set('navdist', `${Math.round(dist)} m`);
  }

  update(s: HudState) {
    const t = Math.max(0, Math.ceil(s.clock));
    this.cash.set(s.cash);
    this.el.goalbar.style.width = `${Math.min(1, s.cash / s.goalCash) * 100}%`;
    this.el.goalbar.classList.toggle('done', s.cash >= s.goalCash);
    if (this.endless) this.set('goaltext', s.cash > s.goalCash ? 'New best!' : s.goalCash ? `Best ${vnd(s.goalCash)}` : 'Set your first best');
    else this.set('goaltext', s.cash >= s.goalCash ? `Goal reached! ${s.cash >= s.goalCash * 2 ? '★★★' : s.cash >= s.goalCash * 1.5 ? '★★' : '★'}` : `Goal ${vnd(s.goalCash)}`);
    this.set('clock', clockText(t));
    this.el.clock.classList.toggle('low', t <= 15);
    this.set('goal', s.goal);
    this.set('goaldist', `${Math.round(s.dist)} m`);
    this.el.goaldist.classList.toggle('drop', s.riding);
    this.set('fare', s.fare === null ? '--' : vnd(s.fare));
    this.el.bar.style.width = `${Math.max(0, s.rideFrac) * 100}%`;
    this.el.bar.classList.toggle('low', s.rideFrac < 0.25);
    this.set('ride', s.ride);
    this.set('combo', s.combo > 0 ? `COMBO x${s.combo}` : '');
    if (s.toast !== this.lastToast) {
      this.lastToast = s.toast;
      if (s.toast) {
        this.el.toasticon.innerHTML = toastIcon(toastKind(s.toast));
        this.el.toasttext.textContent = s.toast;
      }
      this.el.toast.classList.toggle('on', s.toast !== '');
    }
    const key = `${s.persona.id}:${s.riding}:${s.portrait}:${s.stage}`;
    if (key !== this.lastPersona) {
      this.lastPersona = key;
      const id = s.portrait.split('/').pop()!.replace(/(_\w+)?\.webp$/, '');
      this.el.face.innerHTML = portrait(id, initialsOf(s.persona.name), s.persona.look.shirt, s.portrait);
      this.el.face.dataset.mood = s.mood;
      this.set('who', s.riding ? s.persona.name : `Next: ${s.persona.name}`);
      this.set('role', `${s.persona.title} · ${s.stage}`);
      this.set('trait', s.persona.trait);
    }
    this.set('bubble', s.speech);
    this.el.bubble.classList.toggle('on', s.speech !== '');
  }

  minimap(px: number, pz: number, yaw: number, tx: number, tz: number, riding: boolean) {
    const cv = this.el.map as HTMLCanvasElement;
    const g = cv.getContext('2d')!;
    const span = CELL * GRID;
    const pad = 8;
    const k = (cv.width - pad * 2) / span;
    const sx = (x: number) => pad + (x - ORIGIN) * k;
    g.clearRect(0, 0, cv.width, cv.height);
    g.fillStyle = '#dcae6c';
    g.fillRect(0, 0, cv.width, cv.height);
    g.strokeStyle = '#fff1d6';
    g.lineWidth = 4.5;
    g.beginPath();
    for (let i = 0; i <= GRID; i++) {
      const v = sx(ORIGIN + i * CELL);
      g.moveTo(v, pad);
      g.lineTo(v, cv.height - pad);
      g.moveTo(pad, v);
      g.lineTo(cv.width - pad, v);
    }
    g.stroke();
    g.strokeStyle = riding ? '#1f8f74' : '#c8202f';
    g.lineWidth = 2;
    g.setLineDash([4, 4]);
    g.beginPath();
    g.moveTo(sx(px), sx(pz));
    g.lineTo(sx(tx), sx(tz));
    g.stroke();
    g.setLineDash([]);
    g.fillStyle = riding ? '#1f8f74' : '#c8202f';
    g.strokeStyle = '#2a1430';
    g.beginPath();
    g.arc(sx(tx), sx(tz), 6, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.save();
    g.translate(sx(px), sx(pz));
    g.rotate(-yaw);
    g.fillStyle = '#1c4fa1';
    g.beginPath();
    g.moveTo(0, 9);
    g.lineTo(6, -6);
    g.lineTo(-6, -6);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
  }
}
