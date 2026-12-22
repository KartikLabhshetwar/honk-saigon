import { vnd } from './fares';
import { CELL, GRID, ORIGIN } from './city';
import { LEVELS, NIGHT_INDEX, NIGHT_SHIFT, loadNightBest, nightUnlocked, starsFor, type Level, type Progress } from './levels';
import { dayNumber, liveStreak, loadDaily, type DailyRecord } from './daily';
import { PERSONAS, STAGE_RIDES, type Persona } from './personas';
import type { Regulars } from './regulars';
import { Counter } from './ui/counter';
import { toastIcon, toastKind } from './ui/toast';
import { bindGooey, gooeyNav } from './ui/gooey';
import type { NavMark } from './nav';
import { CHAIN_COMBO_AT } from './chain';
import { CHALLENGES, doneCount, isDone, nextStar, type Goals, type Run } from './goals';
import { MAX_TIER, PAINTS, UPGRADES, nextPrice, type Garage } from './garage';

const portrait = (id: string, initials: string, color: number, src = `/portraits/${id}.png`) =>
  `<span class="face" style="--c:#${color.toString(16).padStart(6, '0')}"><i>${initials}</i><img src="${src}" alt="" data-fallback="/portraits/${id}.png" onerror="if(this.dataset.fallback&&!this.src.endsWith(this.dataset.fallback)){this.src=this.dataset.fallback}else{this.remove()}"/></span>`;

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
};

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

  constructor(root: HTMLElement, onAction: (action: string, arg?: string) => void) {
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
    this.el.overlay.hidden = false;
    this.el.overlay.scrollTop = 0;
  }

  hideOverlay() {
    this.el.overlay.hidden = true;
  }

  showHud(on: boolean) {
    this.el.hud.hidden = !on;
    if (on) this.cash.set(0, true);
  }

  legend(on: boolean) {
    this.el.legend.classList.toggle('on', on);
  }

  menu(progress: Progress, muted: boolean, savings: number) {
    const total = progress.stars.reduce((a, b) => a + (b ?? 0), 0);
    const next = Math.min(progress.unlocked, LEVELS.length - 1);
    this.screen(
      'menu',
      `<div class="kicker">A Saigon motorbike taxi game</div>
      <h1>Honk<br/>Saigon</h1>
      <p>Pick up quirky customers, weave through the scooter swarm and get them there before their patience runs out.</p>
      <div class="buttons">
        <button class="btn primary" data-action="level" data-arg="${next}">${progress.unlocked > 0 ? `Continue: Level ${next + 1}` : 'Start your shift'}</button>
        <button class="btn" data-action="daily">Daily Shift #${dayNumber()} <span class="chip">${dailyChip()}</span></button>
        <button class="btn" data-action="levels">Levels <span class="chip">${total}/${LEVELS.length * 3} ★</span></button>
        <button class="btn" data-action="contacts">Contacts</button>
        <button class="btn" data-action="garage">Garage <span class="chip">${vnd(savings)}</span></button>
        <button class="btn" data-action="howto">How to play</button>
        <div class="row">
          <button class="btn ghost" data-action="mute">${muted ? ICON.mute : ICON.sound}${muted ? 'Sound off' : 'Sound on'}</button>
          <button class="btn ghost" data-action="credits">Credits</button>
        </div>
      </div>
      <div class="hint keys-only">${key('Enter', true)} start ${key('Esc')} pause ${key('M')} mute</div>`,
    );
  }

  levels(progress: Progress, goals: Goals) {
    const cards = LEVELS.map((l, i) => {
      const locked = i > progress.unlocked;
      return `<button class="lvl${locked ? ' locked' : ''}" data-action="level" data-arg="${i}" ${locked ? 'disabled' : ''} style="--i:${i}">
        <span class="num">${i + 1}</span>
        <span class="lname">${l.name}</span>
        <span class="stars">${locked ? 'Locked' : stars(progress.stars[i] ?? 0)}</span>
        <span class="dim">Goal ${vnd(l.goal)}${progress.best[i] ? `<br/>Best ${vnd(progress.best[i])}` : ''}</span>
        ${locked ? '' : `<span class="chip">${doneCount(goals, i)}/${CHALLENGES[i].length} challenges</span>`}
      </button>`;
    }).join('');
    const open = nightUnlocked(progress);
    const best = loadNightBest();
    const night = `<button class="lvl night${open ? '' : ' locked'}" data-action="level" data-arg="${NIGHT_INDEX}" ${open ? '' : 'disabled'} style="--i:${NIGHT_INDEX}">
        <span class="num">∞</span>
        <span class="lname">${NIGHT_SHIFT.name}</span>
        <span class="stars">${open ? 'Endless' : 'Locked'}</span>
        <span class="dim">${open ? (best ? `Best ${vnd(best)}` : 'No goal. Beat your best.') : `Clear ${LEVELS[LEVELS.length - 1].name} to unlock`}</span>
      </button>`;
    this.screen('levels', `<div class="kicker">Choose your shift</div><h2>Levels</h2><div class="lvls">${cards}${night}</div><div class="buttons"><button class="btn primary ghost" data-action="back">Back</button></div>`);
  }

  howto() {
    const people = PERSONAS.map((p) => `<li>${portrait(p.id, initialsOf(p.name), p.look.shirt)}<div><b>${p.name}</b> <span class="dim">${p.title}</span><br/>${p.trait}</div></li>`).join('');
    const touchFirst = isTouch();
    this.screen(
      'howto',
      `<div class="kicker">How to play</div><h2>Rules of the road</h2>
      <ol class="rules">
        <li>Follow the <b class="o">orange arrow</b> to the waving customer and stop inside the orange ring.</li>
        <li>The arrow turns <b class="g">green</b>. Follow it to the green beacon and stop inside the ring.</li>
        <li>The meter grows with distance. Arrive early for a bigger tip and extra shift time. Crashes cut the tip.</li>
        <li>Clean rides in a row build a combo. Pass close to traffic at speed for Near Miss cash.</li>
        <li>Earn the goal before the shift ends to clear the level. Double it for 3 stars.</li>
      </ol>
      <p class="money">Money is in Vietnamese dong (VND). 1,000 VND is roughly 3 Indian rupees, so a 50,000 VND ride is about 165 rupees.</p>
      <div class="kicker">Controls</div>
      ${gooeyNav('ctl', ['Keyboard', 'Touch'], touchFirst ? 1 : 0)}
      <div class="controls">
        <div class="cpanel" data-panel="0" ${touchFirst ? 'hidden' : ''}>${rows(KEYBOARD)}</div>
        <div class="cpanel" data-panel="1" ${touchFirst ? '' : 'hidden'}>${rows(TOUCH)}</div>
      </div>
      <div class="kicker">Your regulars</div>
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
      `<div class="kicker">Your regulars</div><h2>Contacts</h2>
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
      `<div class="kicker">Spend your savings</div><h2>Garage</h2>
      <div class="facts"><div><small>Savings</small><b>${vnd(g.savings)}</b></div></div>
      <div class="gitems">${ups}</div>
      <div class="kicker">Paint</div>
      <div class="swatches">${paints}</div>
      <div class="buttons"><button class="btn primary ghost" data-action="back">Back</button></div>`,
    );
  }

  credits() {
    this.screen(
      'credits',
      `<div class="kicker">Credits</div><h2>Thanks</h2>
      <ul class="credits">
        <li><b>Game, code, 3D models and portraits</b><br/>Kartik Labhshetwar. Models built in Blender by script.<br/><a href="https://x.com/code_kartik" target="_blank" rel="noopener">X @code_kartik</a> · <a href="https://github.com/KartikLabhshetwar" target="_blank" rel="noopener">GitHub @KartikLabhshetwar</a></li>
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
      `<div class="kicker">Level ${index + 1} of ${LEVELS.length}</div>
      <h2>${l.name}</h2>
      <p>${l.blurb}</p>
      <div class="facts"><div><small>Goal</small><b>${vnd(l.goal)}</b></div><div><small>Shift</small><b>${clockText(l.time)}</b></div><div><small>Best</small><b>${best ? vnd(best) : '--'}</b></div></div>
      <p class="tip">Tip: ${l.tip}</p>
      <div class="kicker">Challenges ${doneCount(goals, index)}/${CHALLENGES[index].length}</div>
      ${challengeList(index, goals)}
      <div class="buttons"><button class="btn primary" data-action="ride">Ride!</button><button class="btn ghost" data-action="levels">Levels</button></div>`,
    );
  }

  nightIntro(best: number) {
    const l = NIGHT_SHIFT;
    this.screen(
      'intro',
      `<div class="kicker">Endless mode</div>
      <h2>${l.name}</h2>
      <p>${l.blurb}</p>
      <div class="facts"><div><small>Goal</small><b>None</b></div><div><small>Start</small><b>${clockText(l.time)}</b></div><div><small>Best</small><b>${best ? vnd(best) : '--'}</b></div></div>
      <p class="tip">Tip: ${l.tip}</p>
      <div class="buttons"><button class="btn primary" data-action="ride">Ride!</button><button class="btn ghost" data-action="levels">Levels</button></div>`,
    );
  }

  dailyIntro(day: number, l: Level, d: DailyRecord) {
    const played = d.last === day;
    this.screen(
      'intro',
      `<div class="kicker">Daily Shift · same city for every rider today</div>
      <h2>${l.name}</h2>
      <p>${l.blurb}</p>
      <div class="facts"><div><small>Goal</small><b>${vnd(l.goal)}</b></div><div><small>Shift</small><b>${clockText(l.time)}</b></div><div><small>${played ? 'Today' : 'Best'}</small><b>${played ? vnd(d.score) : d.best ? vnd(d.best) : '--'}</b></div></div>
      <p class="tip">${played ? 'You already rode today. This run is practice and will not change your score.' : 'Your first run today counts. Retries are practice.'} Streak: ${liveStreak(d, day)} 🔥</p>
      <div class="buttons"><button class="btn primary" data-action="ride">${played ? 'Practice' : 'Ride!'}</button><button class="btn ghost" data-action="menu">Menu</button></div>`,
    );
  }

  dailyResult(day: number, l: Level, cash: number, rides: number, practice: boolean, d: DailyRecord) {
    const earned = starsFor(cash, l.goal);
    this.screen(
      `result ${earned > 0 ? 'win' : 'lose'}`,
      `<div class="kicker">${l.name}${practice ? ' · practice' : ''}</div>
      <h2>${practice ? 'Practice over' : earned > 0 ? 'Daily cleared!' : 'Daily done'}</h2>
      <div class="bigstars">${[0, 1, 2].map((i) => `<span class="${i < earned ? 'on' : ''}" style="--d:${0.5 + i * 0.25}s">★<i></i></span>`).join('')}</div>
      <div class="total" data-k="total"></div>
      <p>${rides} ride${rides === 1 ? '' : 's'} done. ${practice ? `Today's score: ${vnd(d.score)}.` : `Best daily: ${vnd(d.best)}.`} Streak: ${liveStreak(d, day)} 🔥</p>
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

  shareToast(text: string) {
    const t = this.el.card.querySelector<HTMLElement>('.share-toast');
    if (!t) return;
    t.innerHTML = `${toastIcon('success')}<span></span>`;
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
      `<div class="kicker">Level ${index + 1}: ${l.name}</div>
      <h2>${title}</h2>
      <div class="bigstars">${[0, 1, 2].map((i) => `<span class="${i < earned ? 'on' : ''}" style="--d:${0.5 + i * 0.25}s">★<i></i></span>`).join('')}</div>
      <div class="total" data-k="total"></div>
      ${almost}
      <p>${line}</p>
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
      `<div class="kicker">${NIGHT_SHIFT.name}</div>
      <h2>${record ? 'New best!' : 'Clock out'}</h2>
      <div class="total" data-k="total"></div>
      <p>${rides} ride${rides === 1 ? '' : 's'} done. Best: ${vnd(best)}</p>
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
    pin.style.transform = `translate(${m.x.toFixed(1)}px, ${m.y.toFixed(1)}px)`;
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
      const id = s.portrait.split('/').pop()!.replace(/(_\w+)?\.png$/, '');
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
    g.fillStyle = 'rgba(22, 16, 13, 0.78)';
    g.fillRect(0, 0, cv.width, cv.height);
    g.strokeStyle = 'rgba(255, 236, 205, 0.3)';
    g.lineWidth = 3;
    g.beginPath();
    for (let i = 0; i <= GRID; i++) {
      const v = sx(ORIGIN + i * CELL);
      g.moveTo(v, pad);
      g.lineTo(v, cv.height - pad);
      g.moveTo(pad, v);
      g.lineTo(cv.width - pad, v);
    }
    g.stroke();
    g.strokeStyle = riding ? 'rgba(53, 224, 160, 0.55)' : 'rgba(255, 176, 32, 0.55)';
    g.lineWidth = 2;
    g.setLineDash([4, 4]);
    g.beginPath();
    g.moveTo(sx(px), sx(pz));
    g.lineTo(sx(tx), sx(tz));
    g.stroke();
    g.setLineDash([]);
    g.fillStyle = riding ? '#35e0a0' : '#ffb020';
    g.beginPath();
    g.arc(sx(tx), sx(tz), 6, 0, Math.PI * 2);
    g.fill();
    g.save();
    g.translate(sx(px), sx(pz));
    g.rotate(-yaw);
    g.fillStyle = '#fff6e4';
    g.beginPath();
    g.moveTo(0, 8);
    g.lineTo(5, -5);
    g.lineTo(-5, -5);
    g.closePath();
    g.fill();
    g.restore();
  }
}
