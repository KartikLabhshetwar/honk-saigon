import { vnd } from './fares';
import type { Account, Board, Saved, User } from './net';
import { starsFor, type Level } from './levels';
import type { DailyRecord } from './daily';
import { DRIVER, type Persona, type PersonaId } from './personas';
import type { Regulars } from './regulars';
import type { Place, Step } from './nav';
import type { Dot, Twist } from './twist';
import { CHAIN_COMBO_AT } from './chain';
import type { Run } from './goals';
import type { Garage } from './garage';
import { account, invite } from './ui/account';
import { board } from './ui/board';
import { contacts } from './ui/contacts';
import { Counter, calm } from './ui/counter';
import { credits } from './ui/credits';
import { dailyResult, freeResult, nightResult, rank, result } from './ui/finish';
import { garage } from './ui/garage';
import { SIGNS, howto } from './ui/howto';
import { StreetMap } from './ui/map';
import { ICON, clockText, portrait } from './ui/parts';
import { pause } from './ui/pause';
import { Sign } from './ui/sign';
import { start, type StartState } from './ui/start';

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

const isTouch = () => document.body.classList.contains('touch');
const TONES: [RegExp, string][] = [
  [/^\+|bonus|combo|challenge done|near miss/i, 'good'],
  [/crash|walked off|no fare|too slow!| took /i, 'bad'],
  [/slow down|rain|slick|downpour|hurry|careful/i, 'warn'],
];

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
  private cash = new Counter('VND');
  private savings = new Counter('VND');
  /** The link on the start screen or the pause page that opened the page. */
  private opener = '';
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
      if (b && !b.matches(':disabled, [aria-disabled="true"]')) onAction(b.dataset.action!, b.dataset.arg);
    });
    root.addEventListener('submit', (e) => {
      e.preventDefault();
      const form = e.target as HTMLFormElement;
      onAction('join', form.querySelector('input')!.value);
    });
  }

  get touchPad() {
    return this.el.touch;
  }

  /** Presses the main button of the open screen, unless the keyboard is on another control. */
  primary() {
    const at = document.activeElement;
    if (!this.on || (this.el.card.contains(at) && !at!.matches('.result h1'))) return false;
    this.el.card.querySelector<HTMLElement>('.primary')?.click();
    return true;
  }

  /** The row of choices on the open page that a key moves along, unless the keyboard is on a link. */
  private row(code: string) {
    const row = this.on && !document.activeElement?.matches('a') ? this.el.card.querySelector<HTMLElement>('[data-keys]') : null;
    return row?.dataset.keys!.split(' ').includes(code) ? row : null;
  }

  /** Whether the game keeps a key from the browser: arrows and the space bar on a ride, on a page only the arrows that move its choices. */
  holds({ code, repeat }: KeyboardEvent) {
    if (code === 'Space') return !this.on || repeat;
    return code.startsWith('Arrow') && (!this.on || this.on === 'start' || this.row(code) !== null);
  }

  /** Moves on along the choices of the open page. Their keys come in pairs: back, on. */
  arrow(code: string) {
    const row = this.row(code);
    if (!row) return;
    const all = [...row.querySelectorAll<HTMLElement>('[data-action]')];
    const by = row.dataset.keys!.split(' ').indexOf(code) % 2 ? 1 : -1;
    const next = all[all.findIndex((b) => b.ariaPressed === 'true') + by];
    if (row.contains(document.activeElement)) next?.focus();
    next?.click();
  }

  private set(k: string, v: string) {
    if (this.el[k].textContent !== v) this.el[k].textContent = v;
  }

  /** Shows a page. The keyboard stays on the control it was on, starts at the title of a new page and comes back to the link that led there. */
  private screen(name: string, body: string) {
    const { card, overlay } = this.el;
    const same = this.on === name;
    const held = card.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
    const control = held?.id ? `#${held.id}` : held?.dataset.action ? `[data-action="${held.dataset.action}"]${held.dataset.arg === undefined ? '' : `[data-arg="${CSS.escape(held.dataset.arg)}"]`}` : '';
    const typed = held?.matches(':focus-visible') ?? false;
    const seen = same ? card.querySelector('section')?.scrollTop : 0;
    if (!same && (this.on === 'start' || this.on === 'pause')) this.opener = control;
    this.on = name;
    card.className = `card ${name}${same ? '' : ' enter'}`;
    card.innerHTML = body;
    overlay.dataset.on = name;
    overlay.hidden = false;
    if (seen) card.querySelector('section')!.scrollTop = seen;
    const back = typed ? this.opener : '';
    const next = same ? control || (held ? 'h1' : '') : name === 'start' ? back : name === 'pause' ? back || '.primary' : 'h1';
    if (next) card.querySelector<HTMLElement>(next)?.focus({ preventScroll: true });
    if (held && !card.contains(document.activeElement)) card.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
  }

  hideOverlay() {
    this.on = this.el.overlay.dataset.on = '';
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
  start(state: StartState) {
    const held = document.activeElement?.matches('.stop:focus-visible') ?? false;
    const seen = this.el.card.querySelector('.journey')?.scrollTop;
    this.screen('start', start(state));
    const route = this.el.card.querySelector('.journey')!;
    const stop = route.querySelector<HTMLElement>('.stop.on');
    route.scrollTop = seen ?? 0;
    if (stop) route.scrollBy({ top: stop.getBoundingClientRect().top - route.getBoundingClientRect().top - route.clientHeight / 2, behavior: seen === undefined ? 'instant' : 'smooth' });
    if (held) stop?.focus({ preventScroll: true });
  }

  board(id: string, data: Board | null | undefined, who: Account, best: Record<string, number>, waits: boolean) {
    this.screen('sheet board', board(id, data, who, best, waits));
  }

  /** Holds the sign-up form while the server looks at the name, or says what is wrong with it. */
  joining(fault = '', busy = false) {
    const form = this.el.card.querySelector<HTMLFormElement>('.join');
    if (!form) return;
    form.querySelector('button')!.disabled = busy;
    form.querySelector('small')!.textContent = fault;
    if (fault) form.querySelector('input')!.select();
  }

  /** Whether a list of choices lies over the page. Escape closes it without our help. */
  get unfolded() {
    return 'popover' in HTMLElement.prototype && this.el.card.querySelector(':popover-open') !== null;
  }

  account(user: User, sure: boolean, signIn: boolean) {
    this.screen('sheet account', account(user, sure, signIn));
  }

  invite(ride: string) {
    this.screen('sheet account invite', invite(ride));
  }

  /** Fills the finish screen's leaderboard line once the server answers. */
  rank(saved: Saved, signIn: boolean, boardId: string) {
    const slot = this.el.card.querySelector<HTMLElement>('.rank');
    if (!slot) return;
    const line = rank(saved, signIn, boardId);
    if (line === null) {
      slot.remove();
      return;
    }
    slot.innerHTML = line;
    slot.classList.add('in');
  }

  howto() {
    this.screen('sheet howto', howto(isTouch()));
    this.el.card.querySelectorAll<HTMLElement>('.sign').forEach((sign, i) => new Sign(sign).update(...SIGNS[i], 0));
  }

  contacts(book: Regulars, id: PersonaId, told?: number) {
    this.screen('sheet contacts', contacts(book, id, told));
    if (told !== undefined) this.el.card.querySelector('.words')!.scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' });
  }

  /** The shop for the bike. What was bought just now is paid from the savings before the player's eyes. */
  garage(g: Garage, fresh = '') {
    this.screen('sheet garage', garage(g, fresh));
    this.el.card.querySelector('.sum')!.append(this.savings.el);
    this.savings.set(g.savings, !fresh);
  }

  credits() {
    this.screen('sheet credits', credits());
  }

  pause(muted: boolean, music: boolean, free: boolean) {
    this.screen('pause', pause(muted, music, free));
  }

  /** The finish screen: what was earned, counted up beside the driver. */
  private finish(cash: number, body: string) {
    this.screen('result', body);
    const total = new Counter('VND');
    total.set(0, true);
    this.el.card.querySelector('.total')!.append(total.el);
    setTimeout(() => total.set(cash), 250);
  }

  result(index: number, cash: number, rides: number, best: number, record: boolean, run: Run, savings: number) {
    this.finish(cash, result(index, cash, rides, best, record, run, savings));
  }

  freeResult(shift: string, cash: number, rides: number, savings: number) {
    this.finish(cash, freeResult(shift, rides, savings));
  }

  nightResult(cash: number, rides: number, best: number, record: boolean) {
    this.finish(cash, nightResult(rides, best, record));
  }

  dailyResult(day: number, l: Level, cash: number, rides: number, practice: boolean, d: DailyRecord) {
    this.finish(cash, dailyResult(day, l, cash, rides, practice, d));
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
