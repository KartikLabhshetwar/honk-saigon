import { vnd } from './fares';
import type { Account, Board, Row, Saved, User } from './net';
import { LEVELS, NIGHT_INDEX, NIGHT_SHIFT, starsFor, type Level, type Progress } from './levels';
import { dayNumber, liveStreak, type DailyRecord } from './daily';
import { DRIVER, PERSONAS, STAGE_RIDES, type Persona } from './personas';
import type { Regulars } from './regulars';
import { Counter } from './ui/counter';
import { journey, type Shift } from './ui/journey';
import { StreetMap } from './ui/map';
import { Sign } from './ui/sign';
import type { Place, Step } from './nav';
import type { Dot, Twist } from './twist';
import { CHAIN_COMBO_AT } from './chain';
import { CHALLENGES, isDone, nextStar, type Goals, type Run } from './goals';
import { MAX_TIER, PAINTS, UPGRADES, nextPrice, type Garage } from './garage';

const portrait = (id: string, src = `/portraits/${id}.webp`) => `<img class="face" src="${src}" alt="" data-fallback="/portraits/${id}.webp" onerror="if(this.src.endsWith(this.dataset.fallback)){this.remove()}else{this.src=this.dataset.fallback}"/>`;

const svg = (body: string, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${body}</svg>`;
const ICON = {
  left: svg('<path d="M15 5l-7 7 7 7"/>'),
  right: svg('<path d="M9 5l7 7-7 7"/>'),
  gas: svg('<path d="M12 19V6"/><path d="M6 11l6-6 6 6"/>'),
  brake: svg('<rect x="6.5" y="6.5" width="11" height="11" rx="2"/>'),
  honk: svg('<path d="M4 10v4h4l6 4V6L8 10H4z"/><path d="M17.5 8.5a5 5 0 0 1 0 7"/><path d="M20 6a8.5 8.5 0 0 1 0 12"/>'),
  boost: svg('<path d="M13.5 3 5.5 13.5h5L10 21l8.5-10.5h-5.5z"/>'),
  pause: svg('<path d="M9 6v12M15 6v12"/>', 'stroke-width="3"'),
  x: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.24 2.25h3.31l-7.23 8.26 8.5 11.24h-6.66l-5.21-6.82-5.97 6.82H1.68l7.73-8.84L1.25 2.25h6.83l4.71 6.23zm-1.16 17.52h1.83L7.08 4.13H5.12z"/></svg>',
};
const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const plural = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;
const avatar = (u: User) => `<span class="avatar"><i>${esc(u.handle[0] ?? '?')}</i>${u.avatar.startsWith('https://') ? `<img src="${esc(u.avatar)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()"/>` : ''}</span>`;
const BOARDS = [...LEVELS.map((l, i) => ({ id: `l${i}`, name: l.name })), { id: 'night', name: NIGHT_SHIFT.name }];

const key = (k: string) => `<kbd>${k}</kbd>`;
const KEYBOARD = [
  [key('W') + key('A') + key('S') + key('D'), 'Drive, or use the arrow keys'],
  [key('S'), 'Brake, then reverse'],
  [key('Space'), 'Brake hard'],
  [key('Shift'), 'Boost, when the tank is full'],
  [key('H'), 'Honk, so scooters move aside'],
  [key('Esc'), 'Pause'],
  [key('M'), 'Sound on or off'],
  [key('Enter'), 'Ride'],
];
const TOUCH = [
  [ICON.left + ICON.right, 'Left thumb steers'],
  [ICON.gas, 'Right thumb for gas'],
  [ICON.brake, 'Brake, hold to reverse'],
  [ICON.boost, 'Boost, when the ring is full'],
  [ICON.honk, 'Honk, so scooters move aside'],
  [ICON.pause, 'Pause, top right'],
];
const controls = (list: string[][]) => `<dl class="controls">${list.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;

const pad = (t: string, icon: string, label: string, cls = '') => `<button data-t="${t}" class="${cls}" aria-label="${label}">${icon}<span>${label}</span></button>`;

const html = `
<div id="hud" data-k="hud" hidden>
  <div class="when">
    <p><b data-k="clock">3:00</b><span class="bonus" data-k="bonus"></span></p>
    <small data-k="levelname"></small>
  </div>
  <div class="way">
    <div class="sign" data-k="sign"></div>
    <p class="news" data-k="news" role="status"></p>
    <p class="toast" data-k="toast" role="status"></p>
  </div>
  <button class="halt" data-action="pause" aria-label="Pause">${ICON.pause}</button>
  <canvas class="map" data-k="map" width="400" height="400"></canvas>
  <div class="fare">
    <div class="who"><span data-k="face"></span><p><b data-k="who"></b><small data-k="role"></small></p></div>
    <div class="trip" data-k="trip"><i class="line"><i data-k="bar"></i></i><small data-k="left"></small><b data-k="fare"></b></div>
    <p class="speed"><b data-k="speed">0</b> km/h</p>
    <p class="boost" data-k="boost"><i class="line"><i data-k="boostbar"></i></i><span><b>Shift</b> boost</span></p>
  </div>
  <div class="earned">
    <p class="chain" data-k="chain"><span>Near miss</span> <b data-k="chainstep"></b> <em data-k="chainpot"></em><i class="line"><i data-k="chainbar"></i></i></p>
    <p class="combo" data-k="combo"></p>
    <p class="cash" data-k="cash"></p>
    <i class="line"><i data-k="goalbar"></i></i>
    <small data-k="goaltext"></small>
    <small class="pace" data-k="pace"></small>
  </div>
  <div class="foot">
    <p class="speech" data-k="speech" role="status"><b data-k="speaker"></b><span data-k="line"></span></p>
    <p class="legend" data-k="legend" aria-hidden="true">
      <span><b>W A S D</b> or arrows drive</span><span><b>Space</b> brake</span><span><b>Shift</b> boost</span><span><b>H</b> honk</span><span><b>Esc</b> pause</span>
    </p>
  </div>
  <div class="title" data-k="title" aria-hidden="true"><b data-k="titlename"></b><span data-k="titlesub"></span></div>
  <div class="count" data-k="count"></div>
  <div class="flash" data-k="flash"></div>
</div>
<div id="overlay" data-k="overlay" hidden><div data-k="card"></div></div>
<div id="touch" data-k="touch">
  <div class="pad left">${pad('left', ICON.left, 'Left')}${pad('right', ICON.right, 'Right')}</div>
  <div class="pad right">
    <div class="stack">${pad('honk', ICON.honk, 'Honk', 'small')}${pad('brake', ICON.brake, 'Brake')}</div>
    <div class="stack">${pad('boost', ICON.boost, 'Boost', 'small tank')}${pad('up', ICON.gas, 'Gas', 'gas')}</div>
  </div>
</div>
`;

export type Errand = 'pickup' | 'call' | 'drop';
/** A shift against the clock, one that goes on as long as early drop-offs buy time, or a ride without a clock. */
export type Mode = 'shift' | 'endless' | 'free';
const ERRAND_COLOR: Record<Errand, string> = { pickup: '#ffc163', call: '#8fc4ff', drop: '#8be8b4' };

export interface HudState {
  errand: Errand;
  goal: string;
  dist: number;
  step: Step;
  clock: number;
  speed: number;
  cash: number;
  goalCash: number;
  fare: number;
  rideFrac: number;
  rideLeft: number;
  combo: number;
  toast: string;
  persona: Persona;
  speaker: string;
  speech: string;
  portrait: string;
  stage: string;
  /** What the rule of the level has to tell, and the places it marks on the map. */
  news: string;
  tone: Twist['tone'];
  dots: Dot[];
}

export interface StartState {
  pick: Shift;
  level: Level;
  progress: Progress;
  goals: Goals;
  nightBest: number;
  daily: DailyRecord;
  muted: boolean;
  account: Account;
}

const stars = (n: number) => `<span class="stars" aria-label="${n} of 3 stars">${[0, 1, 2].map((i) => `<i class="${i < n ? 'on' : ''}" style="--i:${i}">★</i>`).join('')}</span>`;
const clockText = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const isTouch = () => document.body.classList.contains('touch');
const back = '<button class="text" data-action="back">Back</button>';
const TONES: [RegExp, string][] = [
  [/^\+|bonus|combo|challenge done|near miss/i, 'good'],
  [/crash|walked off|no fare|too slow!| took /i, 'bad'],
  [/slow down|rain|slick|downpour|hurry|careful/i, 'warn'],
];

function challengeList(level: number, goals: Goals, run?: Run) {
  const items = CHALLENGES[level].map((c, i) => {
    const done = isDone(goals, level, i);
    const mark = run?.isNew(i) ? 'New' : done ? '✓' : run ? `${Math.min(c.value(run.stats), c.target)}/${c.target}` : '';
    return `<li class="${done ? 'done' : ''}"><span>${c.text}</span><b>${mark}</b></li>`;
  });
  return `<ul class="challenges">${items.join('')}</ul>`;
}

const replay = (e: HTMLElement, name: string) => {
  e.classList.remove(name);
  void e.offsetWidth;
  e.classList.add(name);
};

export class Hud {
  /** The screen that is open, or nothing while riding. */
  on = '';
  private el: Record<string, HTMLElement> = {};
  private lastFace = '';
  private lastToast = '';
  private cash = new Counter(' VND');
  private map: StreetMap;
  private mode: Mode = 'shift';
  private sign: Sign;
  private chainPot = 0;
  private tank: HTMLElement;

  constructor(root: HTMLElement, onAction: (action: string, arg?: string) => void) {
    root.insertAdjacentHTML('beforeend', html);
    root.querySelectorAll<HTMLElement>('[data-k]').forEach((e) => (this.el[e.dataset.k!] = e));
    this.el.cash.append(this.cash.el);
    this.map = new StreetMap(this.el.map as HTMLCanvasElement);
    this.sign = new Sign(this.el.sign);
    this.tank = this.el.touch.querySelector('.tank')!;
    root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
      if (b && !b.hasAttribute('disabled')) onAction(b.dataset.action!, b.dataset.arg);
    });
  }

  get touchPad() {
    return this.el.touch;
  }

  /** Presses the main button of the open screen, unless the keyboard is on another control. */
  primary() {
    if (!this.on || this.el.card.contains(document.activeElement)) return false;
    this.el.card.querySelector<HTMLElement>('.primary')?.click();
    return true;
  }

  private set(k: string, v: string) {
    if (this.el[k].textContent !== v) this.el[k].textContent = v;
  }

  private screen(name: string, body: string) {
    const same = this.on === name;
    this.on = name;
    this.el.card.className = `card ${name}${same ? '' : ' enter'}`;
    this.el.card.innerHTML = body;
    this.el.overlay.dataset.on = name;
    this.el.overlay.hidden = false;
    if (!same) this.el.overlay.scrollTop = 0;
  }

  /** A screen of text over the dimmed picture. */
  private sheet(name: string, title: string, body: string, buttons = back) {
    this.screen(`sheet ${name}`, `<h2>${title}</h2>${body}<div class="buttons">${buttons}</div>`);
  }

  hideOverlay() {
    this.on = '';
    this.el.overlay.hidden = true;
  }

  /** Clears the HUD for the opening shot and puts the name of the shift on the picture. */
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

  /** The chosen shift over the live street, with the route of every shift beside it. */
  start({ pick, level, progress, goals, nightBest, daily, muted, account }: StartState) {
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
    const who = account.user ? link('account', `${avatar(account.user)}@${esc(account.user.handle)}`) : account.signIn ? link('connect', `${ICON.x}Connect X`) : '';
    const board = who ? link('board', 'Leaderboard', `data-arg="${pick === 'daily' ? `d${day}` : night ? 'night' : `l${pick}`}"`) : '';
    const held = document.activeElement?.matches('.stop:focus-visible') ?? false;
    const seen = this.el.card.querySelector('.journey')?.scrollTop;
    this.screen(
      'start',
      `<header><h1>Honk Saigon</h1><p>Get them there before their patience runs out</p></header>
      <nav class="links" aria-label="Menu">${link('daily', `Daily Shift #${day}`, `aria-pressed="${pick === 'daily'}"`)}${board}${link('contacts', 'Contacts')}${link('garage', 'Garage')}${link('howto', 'How to play')}</nav>
      ${journey(pick, progress)}
      <section class="pick">
        <p class="kicker">${kicker}${typeof pick === 'number' && progress.stars[pick] ? stars(progress.stars[pick]) : ''}</p>
        <h2>${level.name}</h2>
        <p class="blurb">${level.blurb}</p>
        <p class="facts">${facts.map((f) => `<span>${f}</span>`).join('')}</p>
        ${more}
        <div class="go"><button class="primary" data-action="ride">${played ? 'Practice' : 'Ride'}</button>${typeof pick === 'number' && !night ? '<button class="text" data-action="free">Free ride, no clock</button>' : ''}</div>
      </section>
      <nav class="links low" aria-label="Settings">${who}${link('mute', muted ? 'Sound is off' : 'Sound is on')}${link('credits', 'Credits')}</nav>
      <p class="note" role="status"></p>`,
    );
    const route = this.el.card.querySelector('.journey')!;
    const stop = route.querySelector<HTMLElement>('.stop.on');
    route.scrollTop = seen ?? 0;
    if (stop) route.scrollBy({ top: stop.getBoundingClientRect().top - route.getBoundingClientRect().top - route.clientHeight / 2, behavior: seen === undefined ? 'instant' : 'smooth' });
    if (held) stop?.focus({ preventScroll: true });
  }

  /** Leaderboard for one level, the Night Shift or today's Daily Shift. */
  board(id: string, data: Board | null | undefined, account: Account) {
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
    this.sheet('board', 'Leaderboard', `<div class="tabs">${tabs}</div>${body}`, `${account.signIn && !account.user ? `<button class="primary" data-action="connect">${ICON.x}Connect X to save scores</button>` : ''}${back}`);
    this.el.card.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  account(user: User) {
    this.sheet(
      'account',
      'Your account',
      `<div class="idcard">${avatar(user)}<p><b>${esc(user.name)}</b><span>@${esc(user.handle)}</span></p></div>
      <p>Your X name, handle and picture appear next to the scores you save. The game cannot post for you or read your messages.</p>`,
      `<button class="text" data-action="signout">Sign out</button><button class="text" data-action="forget">Delete my scores and sign out</button>${back}`,
    );
  }

  /** Fills the finish screen's leaderboard line once the server answers. */
  rank(saved: Saved, signIn: boolean, boardId: string) {
    const slot = this.el.card.querySelector<HTMLElement>('.rank');
    if (!slot) return;
    if (saved.kind === 'offline' || (saved.kind === 'ticket' && !signIn)) {
      slot.remove();
      return;
    }
    const place = `<b class="place">#${saved.rank}</b>`;
    slot.innerHTML =
      saved.kind === 'saved'
        ? `${place}<p>${saved.improved ? `On the leaderboard, out of ${plural(saved.total, 'driver')}` : `Your best still stands: ${vnd(saved.best)}`}</p><button class="text" data-action="board" data-arg="${boardId}">See the board</button>`
        : `${place}<p>Connect X to put your name here</p><button class="text" data-action="connect" data-arg="${esc(saved.ticket)}">${ICON.x}Save my score</button>`;
    slot.classList.add('in');
  }

  howto() {
    const people = PERSONAS.map((p) => `<li>${portrait(p.id)}<p><b>${p.name}</b><span>${p.title}</span><small>${p.trait}</small></p></li>`).join('');
    this.sheet(
      'howto',
      'How to play',
      `<ol class="rules">
        <li>The road sign at the top shows your next turn, and arrows on the road mark the corner. While it is <b class="pickup">amber</b> it leads to a waving customer. Stop inside the ring.</li>
        <li>Then the sign turns <b class="drop">green</b> and leads to the drop-off. Stop inside the ring there too.</li>
        <li>The meter grows with distance. Arrive early for a bigger tip and extra shift time. Crashes cut the tip.</li>
        <li>Clean rides in a row build a combo. Pass close to traffic at speed for Near Miss cash.</li>
        <li>Earn the goal before the shift ends to clear the level. Double it for 3 stars.</li>
      </ol>
      <p class="quiet">Money is in Vietnamese dong (VND). 1,000 VND is roughly 3 Indian rupees, so a 50,000 VND ride is about 165 rupees.</p>
      <div class="sides ${isTouch() ? 'flip' : ''}"><section><h3>Keyboard</h3>${controls(KEYBOARD)}</section><section><h3>Touch</h3>${controls(TOUCH)}</section></div>
      <h3>Your regulars</h3>
      <ul class="people">${people}</ul>`,
    );
  }

  contacts(book: Regulars) {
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
    this.sheet('contacts', 'Contacts', `<p>Every ride with a regular tells the next part of their story. Friends sometimes call you for a ride and tip extra.</p><ul class="people wide">${people}</ul>`);
  }

  garage(g: Garage) {
    const upgrades = UPGRADES.map((u) => {
      const price = nextPrice(g, u.id);
      const can = price !== null && g.savings >= price;
      const tier = Array.from({ length: MAX_TIER }, (_, i) => `<i class="${i < g.tiers[u.id] ? 'on' : ''}"></i>`).join('');
      return `<li><p><b>${u.name}</b><span class="tier" aria-label="Tier ${g.tiers[u.id]} of ${MAX_TIER}">${tier}</span><small>${u.blurb}</small></p><button class="text" data-action="upgrade" data-arg="${u.id}" ${can ? '' : 'disabled'}>${price === null ? 'Best there is' : vnd(price)}</button></li>`;
    }).join('');
    const paints = PAINTS.map((p) => {
      const owned = g.paints.includes(p.id);
      const on = g.paint === p.id;
      return `<button class="swatch" data-action="paint" data-arg="${p.id}" aria-pressed="${on}" ${owned || g.savings >= p.price ? '' : 'disabled'} style="--c:${hex(p.color)}"><i></i><b>${p.name}</b><small>${on ? 'On the bike' : owned ? 'Yours' : vnd(p.price)}</small></button>`;
    }).join('');
    this.sheet('garage', 'Garage', `<p class="blurb">Savings ${vnd(g.savings)}</p><ul class="upgrades">${upgrades}</ul><div class="swatches">${paints}</div>`);
  }

  credits() {
    const out = (href: string, label: string) => `<a href="${href}" target="_blank" rel="noopener">${label}</a>`;
    this.sheet(
      'credits',
      'Credits',
      `<dl class="credits">
        <div><dt>Game and code</dt><dd>Kartik Labhshetwar, ${out('https://x.com/code_kartik', '@code_kartik')} on X, ${out('https://github.com/KartikLabhshetwar', 'GitHub')}</dd></div>
        <div><dt>Film look and movement</dt><dd>Inspired by ${out('https://claude.ai/artifact/Ad1AgixsAzWAp4y6p6zkCA', 'Low Sun')} by ${out('https://x.com/brandongalang', '@brandongalang')}. No code or pictures of it are used here.</dd></div>
        <div><dt>Faces</dt><dd>Photographed heads from ${out('https://github.com/microsoft/Microsoft-Rocketbox', 'Microsoft Rocketbox')}, Copyright 2020 Microsoft, ${out('/models/people/LICENSE-rocketbox.txt', 'MIT license')}.</dd></div>
        <div><dt>Bodies and clothes</dt><dd>CC0 models from ${out('https://static.makehumancommunity.org/', 'MakeHuman')} and its community.</dd></div>
        <div><dt>Skies, surfaces and street props</dt><dd>CC0 photographs and scans from ${out('https://polyhaven.com', 'Poly Haven')}.</dd></div>
        <div><dt>Lettering</dt><dd>Be Vietnam Pro by the Be Vietnam Pro authors, SIL Open Font License.</dd></div>
        <div><dt>Rolling counter</dt><dd>Ported from ${out('https://rareui.com', 'Rare UI')} by Swami Malode.</dd></div>
        <div><dt>Engine</dt><dd>${out('https://threejs.org', 'three.js')} with its WebGPU renderer.</dd></div>
        <div><dt>Music and sound</dt><dd>Every source and license is in ${out('https://github.com/KartikLabhshetwar/honk-saigon/blob/main/CREDITS.md', 'CREDITS.md')}.</dd></div>
      </dl>`,
    );
  }

  pause(muted: boolean, free: boolean) {
    this.screen(
      'pause',
      `<h2>Paused</h2>
      <div class="buttons">
        <button class="primary" data-action="resume">Resume</button>
        ${free ? '' : '<button class="text" data-action="restart">Start again</button>'}
        <button class="text" data-action="mute">${muted ? 'Sound is off' : 'Sound is on'}</button>
        ${free ? '<button class="text" data-action="end">End the ride</button>' : '<button class="text" data-action="menu">Leave the shift</button>'}
      </div>`,
    );
  }

  /** The finish screen: what was earned, counted up beside the driver. */
  private finish(title: string, earned: number | null, cash: number, body: string, buttons: string) {
    this.screen('result', `<h2>${title}</h2>${earned === null ? '' : stars(earned)}<p class="total"></p>${body}<div class="buttons">${buttons}</div><p class="note" role="status"></p>`);
    this.el.card.querySelector<HTMLElement>('.primary')!.focus({ preventScroll: true });
    const total = new Counter(' VND');
    total.set(0, true);
    this.el.card.querySelector('.total')!.append(total.el);
    setTimeout(() => total.set(cash), 250);
  }

  result(index: number, cash: number, rides: number, earned: number, best: number, record: boolean, run: Run, banked: number, savings: number) {
    const last = index === LEVELS.length - 1;
    const win = earned > 0;
    const next = nextStar(cash, LEVELS[index].goal);
    this.finish(
      win ? (last ? 'You know every street' : 'Shift complete') : 'Shift over',
      earned,
      cash,
      `${next ? `<i class="line"><i style="width:${(next.frac * 100).toFixed(1)}%"></i></i><p class="quiet">${vnd(next.short)} short of ${next.stars === 1 ? 'the goal' : `${next.stars} stars`}</p>` : ''}
      <p class="facts"><span>${plural(rides, 'ride')}</span><span>${record ? 'New best' : `Best ${vnd(best)}`}</span><span>Savings ${vnd(savings)}, up ${vnd(banked)}</span></p>
      <div class="rank" role="status"></div>
      ${challengeList(index, run.goals, run)}`,
      `<button class="${win && !last ? 'text' : 'primary'}" data-action="retry">Ride again</button>${win && !last ? '<button class="primary" data-action="next">Next level</button>' : ''}<button class="text" data-action="menu">Menu</button>`,
    );
  }

  freeResult(cash: number, rides: number, savings: number) {
    this.finish(
      'Nice ride',
      null,
      cash,
      `<p class="facts"><span>${plural(rides, 'ride')}</span><span>Savings ${vnd(savings)}</span></p>`,
      '<button class="primary" data-action="retry">Ride on</button><button class="text" data-action="menu">Menu</button>',
    );
  }

  nightResult(cash: number, rides: number, best: number, record: boolean) {
    this.finish(
      record ? 'New best' : 'Clock out',
      null,
      cash,
      `<p class="facts"><span>${plural(rides, 'ride')}</span><span>Best ${vnd(best)}</span></p><div class="rank" role="status"></div>`,
      '<button class="primary" data-action="retry">Ride again</button><button class="text" data-action="menu">Menu</button>',
    );
  }

  dailyResult(day: number, l: Level, cash: number, rides: number, practice: boolean, d: DailyRecord) {
    this.finish(
      practice ? 'Practice over' : cash >= l.goal ? 'Daily cleared' : 'Daily done',
      starsFor(cash, l.goal),
      cash,
      `<p class="facts"><span>${plural(rides, 'ride')}</span><span>${practice ? `Today ${vnd(d.score)}` : `Best daily ${vnd(d.best)}`}</span><span>Streak ${plural(liveStreak(d, day), 'day')}</span></p><div class="rank" role="status"></div>`,
      '<button class="primary" data-action="share">Share</button><button class="text" data-action="retry">Practice again</button><button class="text" data-action="menu">Menu</button>',
    );
  }

  /** A short line at the edge of the open screen. */
  note(text: string) {
    const n = this.el.card.querySelector<HTMLElement>('.note');
    if (!n) return;
    n.textContent = text;
    replay(n, 'on');
  }

  timeBonus(seconds: number) {
    this.el.bonus.textContent = `+${seconds}s`;
    replay(this.el.bonus, 'gain');
  }

  setMode(mode: Mode) {
    this.mode = mode;
    this.el.hud.dataset.mode = mode;
  }

  countdown(text: string) {
    this.set('count', text);
    this.el.count.classList.remove('pop');
    if (text) replay(this.el.count, 'pop');
  }

  crash() {
    replay(this.el.flash, 'on');
  }

  chain(step: number, frac: number, pot: number) {
    this.el.chainbar.style.transform = `scaleX(${frac.toFixed(3)})`;
    if (pot === this.chainPot) return;
    this.chainPot = pot;
    if (pot === 0) return;
    this.set('chainstep', `x${step}`);
    this.set('chainpot', `+${pot.toLocaleString('en-US')}`);
    this.el.chain.className = 'chain';
    void this.el.chain.offsetWidth;
    this.el.chain.className = `chain on${step >= CHAIN_COMBO_AT ? ' hot' : ''}`;
  }

  /** Shows how full the boost tank is, beside the speed and round the button. */
  boost(tank: number, on: boolean) {
    this.el.boostbar.style.transform = `scaleX(${tank.toFixed(3)})`;
    this.tank.style.setProperty('--p', tank.toFixed(3));
    for (const e of [this.el.boost, this.tank]) {
      e.classList.toggle('ready', !on && tank >= 1);
      e.classList.toggle('on', on);
    }
  }

  /** Plays the chain's exit: banked when it paid out, lost when a crash wiped it. */
  chainEnd(banked: number) {
    this.chainPot = 0;
    this.set('chainpot', banked > 0 ? `+${vnd(banked)}` : 'lost');
    this.el.chain.className = `chain ${banked > 0 ? 'banked' : 'lost'}`;
  }

  ghost(diff: number | null) {
    this.set('pace', diff === null ? '' : diff === 0 ? 'Level with your best' : `${vnd(Math.abs(diff))} ${diff < 0 ? 'behind' : 'ahead of'} your best`);
    this.el.pace.classList.toggle('behind', diff !== null && diff < 0);
  }

  setLevelName(name: string) {
    this.set('levelname', name);
  }

  private goalText({ cash, goalCash }: HudState) {
    if (this.mode === 'free') return '';
    if (this.mode === 'endless') return cash > goalCash ? 'New best' : goalCash ? `Best ${vnd(goalCash)}` : 'Set your first best';
    return cash >= goalCash ? `Goal reached ${'★'.repeat(starsFor(cash, goalCash))}` : `Goal ${vnd(goalCash)}`;
  }

  update(s: HudState, way: Place[], me: Place, yaw: number, to: Place, dt: number) {
    const riding = s.errand === 'drop';
    const left = Math.max(0, Math.ceil(s.clock));
    this.el.hud.dataset.errand = s.errand;
    this.sign.update(s.step, s.goal, s.dist, dt);
    this.map.draw(me, yaw, way, to, ERRAND_COLOR[s.errand], s.dots, dt);
    if (s.news) this.set('news', s.news);
    this.el.news.className = `news ${s.tone}${s.news ? ' on' : ''}`;
    this.set('clock', this.mode === 'free' ? 'Free ride' : clockText(left));
    this.el.clock.classList.toggle('low', left <= 15);
    this.set('speed', String(Math.round(Math.abs(s.speed) * 3.6)));
    this.cash.set(s.cash);
    this.el.goalbar.style.width = `${Math.min(1, s.goalCash ? s.cash / s.goalCash : 0) * 100}%`;
    this.set('goaltext', this.goalText(s));
    this.set('combo', s.combo > 0 ? `Combo x${s.combo}` : '');
    this.el.trip.classList.toggle('on', riding);
    if (riding) {
      this.el.bar.style.width = `${Math.max(0, s.rideFrac) * 100}%`;
      this.el.trip.classList.toggle('low', s.rideFrac < 0.25);
      this.set('left', `${Math.max(0, Math.ceil(s.rideLeft))}s`);
      this.set('fare', vnd(s.fare));
    }
    if (s.toast !== this.lastToast) {
      this.lastToast = s.toast;
      const mine = s.toast.startsWith(`${DRIVER.name}: `);
      if (s.toast) this.el.toast.textContent = s.toast;
      this.el.toast.className = `toast ${mine ? 'mine' : (TONES.find(([words]) => words.test(s.toast))?.[1] ?? '')}${s.toast ? ' on' : ''}`;
    }
    const known = riding || s.speech !== '';
    const face = `${known}:${s.portrait}:${s.stage}`;
    if (face !== this.lastFace) {
      this.lastFace = face;
      this.el.face.innerHTML = portrait(s.portrait.split('/').pop()!.replace(/(_\w+)?\.webp$/, ''), s.portrait);
      this.set('who', s.persona.name);
      this.set('role', known ? `${s.persona.title}, ${s.stage}` : s.persona.trait);
    }
    this.el.speech.classList.toggle('on', s.speech !== '');
    if (!s.speech) return;
    this.set('speaker', s.speaker);
    this.set('line', s.speech);
  }
}
