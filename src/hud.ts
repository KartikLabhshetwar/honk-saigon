import { vnd } from './fares';
import { CELL, GRID, ORIGIN } from './city';
import { LEVELS, type Progress } from './levels';
import { PERSONAS, type Persona } from './personas';

const portrait = (id: string, initials: string, color: number) =>
  `<span class="face" style="--c:#${color.toString(16).padStart(6, '0')}"><i>${initials}</i><img src="/portraits/${id}.png" alt="" onerror="this.remove()"/></span>`;

const initialsOf = (name: string) => name.replace('.', '').split(' ').map((w) => w[0]).join('').slice(0, 2);

const html = `
<div id="hud" data-k="hud" hidden>
  <div class="pill cash">
    <small>Earnings</small><b data-k="cash">0₫</b>
    <div class="goalbar"><i data-k="goalbar"></i></div>
    <small class="goaltext" data-k="goaltext"></small>
  </div>
  <div class="pill clock">
    <small data-k="levelname">Shift</small><b data-k="clock">3:00</b>
  </div>
  <button class="pause" data-action="pause" aria-label="Pause">II</button>
  <div class="goal">
    <div data-k="goal"></div>
    <div class="nav"><div class="arrow" data-k="arrow"></div><span data-k="dist"></span></div>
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
  <div class="toast" data-k="toast"></div>
  <div class="count" data-k="count"></div>
  <div class="flash" data-k="flash"></div>
</div>
<div id="overlay" data-k="overlay">
  <div class="card" data-k="card"></div>
</div>
<div id="touch" data-k="touch">
  <div class="pad left">
    <button data-t="left" aria-label="Steer left">◀</button><button data-t="right" aria-label="Steer right">▶</button>
  </div>
  <div class="pad right">
    <button data-t="honk" class="small" aria-label="Honk">HONK</button>
    <button data-t="brake" aria-label="Brake">BRAKE</button>
    <button data-t="up" class="gas" aria-label="Gas">GAS</button>
  </div>
</div>
`;

export interface HudState {
  cash: number;
  goalCash: number;
  clock: number;
  goal: string;
  arrow: number;
  dist: number;
  fare: number | null;
  rideFrac: number;
  ride: string;
  combo: number;
  toast: string;
  persona: Persona;
  riding: boolean;
  speech: string;
}

const stars = (n: number) => '★'.repeat(n) + '☆'.repeat(3 - n);
const clockText = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export class Hud {
  private el: Record<string, HTMLElement> = {};
  private lastPersona = '';

  constructor(root: HTMLElement, onAction: (action: string, arg?: string) => void) {
    root.insertAdjacentHTML('beforeend', html);
    root.querySelectorAll<HTMLElement>('[data-k]').forEach((e) => (this.el[e.dataset.k!] = e));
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
  }

  menu(progress: Progress, muted: boolean) {
    const total = progress.stars.reduce((a, b) => a + (b ?? 0), 0);
    const next = Math.min(progress.unlocked, LEVELS.length - 1);
    this.screen(
      'menu',
      `<div class="kicker">A Saigon motorbike taxi game</div>
      <h1>Honk<br/>Saigon</h1>
      <p>Pick up quirky customers, weave through the scooter swarm and get them there before their patience runs out.</p>
      <div class="buttons">
        <button class="btn primary" data-action="level" data-arg="${next}">${progress.unlocked > 0 ? `Continue: Level ${next + 1}` : 'Start your shift'}</button>
        <button class="btn" data-action="levels">Levels <span class="dim">${total}/${LEVELS.length * 3} ★</span></button>
        <button class="btn" data-action="howto">How to play</button>
        <button class="btn ghost" data-action="mute">${muted ? 'Sound: Off' : 'Sound: On'}</button>
      </div>
      <div class="hint">Enter to start · Esc to pause · M to mute</div>`,
    );
  }

  levels(progress: Progress) {
    const cards = LEVELS.map((l, i) => {
      const locked = i > progress.unlocked;
      return `<button class="lvl${locked ? ' locked' : ''}" data-action="level" data-arg="${i}" ${locked ? 'disabled' : ''}>
        <span class="num">${i + 1}</span>
        <span class="lname">${l.name}</span>
        <span class="stars">${locked ? 'Locked' : stars(progress.stars[i] ?? 0)}</span>
        <span class="dim">Goal ${vnd(l.goal)}${progress.best[i] ? ` · Best ${vnd(progress.best[i])}` : ''}</span>
      </button>`;
    }).join('');
    this.screen('levels', `<div class="kicker">Choose your shift</div><h2>Levels</h2><div class="lvls">${cards}</div><div class="buttons"><button class="btn primary ghost" data-action="back">Back</button></div>`);
  }

  howto() {
    const people = PERSONAS.map((p) => `<li>${portrait(p.id, initialsOf(p.name), p.look.shirt)}<div><b>${p.name}</b> <span class="dim">${p.title}</span><br/>${p.trait}</div></li>`).join('');
    this.screen(
      'howto',
      `<div class="kicker">How to play</div><h2>Rules of the road</h2>
      <ol class="rules">
        <li>Ride to the <b class="o">orange ring</b> and stop to pick up the waving customer.</li>
        <li>Follow the arrow and map to the <b class="g">green beacon</b>, then stop inside the ring.</li>
        <li>The meter grows with distance. Arrive early for a bigger tip. Crashes cut the tip.</li>
        <li>Clean rides in a row build a combo. Pass close to traffic at speed for Near Miss cash.</li>
        <li>Earn the goal before the shift ends to clear the level. Double it for 3 stars.</li>
      </ol>
      <div class="controls">
        <div><b>Keyboard</b><br/>W / ↑ gas · S / ↓ brake, reverse · A D / ← → steer<br/>Space brake · H honk · Esc pause · M mute</div>
        <div><b>Touch</b><br/>Left thumb: ◀ ▶ steer<br/>Right thumb: GAS, BRAKE, HONK · II pause</div>
      </div>
      <div class="kicker">Your regulars</div>
      <ul class="people">${people}</ul>
      <div class="buttons"><button class="btn primary" data-action="back">Got it</button></div>`,
    );
  }

  intro(index: number, best: number) {
    const l = LEVELS[index];
    this.screen(
      'intro',
      `<div class="kicker">Level ${index + 1} of ${LEVELS.length}</div>
      <h2>${l.name}</h2>
      <p>${l.blurb}</p>
      <div class="facts"><div><small>Goal</small><b>${vnd(l.goal)}</b></div><div><small>Shift</small><b>${clockText(l.time)}</b></div><div><small>Best</small><b>${best ? vnd(best) : '--'}</b></div></div>
      <p class="tip">Tip: ${l.tip}</p>
      <div class="buttons"><button class="btn primary" data-action="ride">Ride!</button><button class="btn ghost" data-action="levels">Levels</button></div>`,
    );
  }

  pause(muted: boolean) {
    this.screen(
      'pause',
      `<h2>Paused</h2>
      <div class="buttons">
        <button class="btn primary" data-action="resume">Resume</button>
        <button class="btn" data-action="restart">Restart level</button>
        <button class="btn" data-action="mute">${muted ? 'Sound: Off' : 'Sound: On'}</button>
        <button class="btn ghost" data-action="menu">Quit to menu</button>
      </div>`,
    );
  }

  result(index: number, cash: number, rides: number, earned: number, best: number, record: boolean) {
    const l = LEVELS[index];
    const last = index === LEVELS.length - 1;
    const win = earned > 0;
    const title = win ? (last ? 'You conquered Saigon!' : 'Shift complete!') : 'Shift over';
    const line = win
      ? `${rides} ride${rides === 1 ? '' : 's'} done.${record ? ' New best!' : ` Best: ${vnd(best)}`}`
      : `You needed ${vnd(l.goal - cash)} more. ${rides} ride${rides === 1 ? '' : 's'} done.`;
    this.screen(
      `result ${win ? 'win' : 'lose'}`,
      `<div class="kicker">Level ${index + 1} · ${l.name}</div>
      <h2>${title}</h2>
      <div class="bigstars">${[0, 1, 2].map((i) => `<span class="${i < earned ? 'on' : ''}" style="--d:${0.2 + i * 0.25}s">★</span>`).join('')}</div>
      <div class="total">${vnd(cash)}</div>
      <p>${line}</p>
      <div class="buttons">
        ${win && !last ? '<button class="btn primary" data-action="next">Next level</button>' : ''}
        <button class="btn ${win && !last ? '' : 'primary'}" data-action="retry">Retry</button>
        <button class="btn ghost" data-action="menu">Menu</button>
      </div>`,
    );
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

  setLevelName(name: string) {
    this.set('levelname', name);
  }

  update(s: HudState) {
    const t = Math.max(0, Math.ceil(s.clock));
    this.set('cash', vnd(s.cash));
    this.el.goalbar.style.width = `${Math.min(1, s.cash / s.goalCash) * 100}%`;
    this.el.goalbar.classList.toggle('done', s.cash >= s.goalCash);
    this.set('goaltext', s.cash >= s.goalCash ? `Goal reached! ${s.cash >= s.goalCash * 2 ? '★★★' : s.cash >= s.goalCash * 1.5 ? '★★' : '★'}` : `Goal ${vnd(s.goalCash)}`);
    this.set('clock', clockText(t));
    this.el.clock.classList.toggle('low', t <= 15);
    this.set('goal', s.goal);
    this.el.arrow.style.transform = `rotate(${s.arrow}rad)`;
    this.set('dist', `${Math.round(s.dist)} m`);
    this.set('fare', s.fare === null ? '--' : vnd(s.fare));
    this.el.bar.style.width = `${Math.max(0, s.rideFrac) * 100}%`;
    this.el.bar.classList.toggle('low', s.rideFrac < 0.25);
    this.set('ride', s.ride);
    this.set('combo', s.combo > 0 ? `COMBO x${s.combo}` : '');
    this.set('toast', s.toast);
    this.el.toast.classList.toggle('on', s.toast !== '');
    const key = `${s.persona.id}:${s.riding}`;
    if (key !== this.lastPersona) {
      this.lastPersona = key;
      this.el.face.innerHTML = portrait(s.persona.id, initialsOf(s.persona.name), s.persona.look.shirt);
      this.set('who', s.riding ? s.persona.name : `Next: ${s.persona.name}`);
      this.set('role', s.persona.title);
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
    g.fillStyle = 'rgba(32, 20, 14, 0.72)';
    g.fillRect(0, 0, cv.width, cv.height);
    g.strokeStyle = 'rgba(255, 236, 205, 0.35)';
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
