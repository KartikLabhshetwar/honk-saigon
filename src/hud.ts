import { vnd } from './fares';
import { CELL, GRID, ORIGIN } from './city';

const html = `
<div id="hud" data-k="hud" hidden>
  <div class="pill cash"><small>Earnings</small><b data-k="cash">0₫</b></div>
  <div class="pill clock"><small>Shift</small><b data-k="clock">3:00</b></div>
  <div class="goal">
    <div data-k="goal"></div>
    <div class="nav"><div class="arrow" data-k="arrow"></div><span data-k="dist"></span></div>
  </div>
  <div class="meter">
    <div class="meter-head"><span>ĐỒNG HỒ</span><span data-k="combo"></span></div>
    <div class="led" data-k="fare">--</div>
    <div class="bar"><i data-k="bar"></i></div>
    <div class="meter-foot" data-k="ride">Waiting for a fare</div>
  </div>
  <canvas class="map" data-k="map" width="150" height="150"></canvas>
  <div class="toast" data-k="toast"></div>
  <div class="flash" data-k="flash"></div>
</div>
<div id="overlay">
  <div class="card">
    <div class="kicker" data-k="kicker">Xe ôm shift · rush hour</div>
    <h1 data-k="title">Honk<br/>Saigon</h1>
    <p data-k="body"></p>
    <div class="cta" data-k="cta">Press Enter / Tap to start</div>
    <ul class="keys">
      <li><kbd>W</kbd><kbd>↑</kbd> throttle</li>
      <li><kbd>A</kbd><kbd>D</kbd> steer</li>
      <li><kbd>S</kbd> reverse</li>
      <li><kbd>Space</kbd> brake</li>
      <li><kbd>H</kbd> honk</li>
    </ul>
  </div>
</div>
<div id="touch">
  <button data-t="left">◀</button><button data-t="right">▶</button>
  <span></span>
  <button data-t="honk">📣</button><button data-t="brake">■</button><button data-t="up">▲</button>
</div>
`;

export interface HudState {
  cash: number;
  clock: number;
  goal: string;
  arrow: number;
  dist: number;
  fare: number | null;
  rideFrac: number;
  ride: string;
  combo: number;
  toast: string;
}

export class Hud {
  private el: Record<string, HTMLElement> = {};
  overlay: HTMLElement;
  touchPad: HTMLElement;

  constructor(root: HTMLElement) {
    root.insertAdjacentHTML('beforeend', html);
    root.querySelectorAll<HTMLElement>('[data-k]').forEach((e) => (this.el[e.dataset.k!] = e));
    this.overlay = root.querySelector('#overlay')!;
    this.touchPad = root.querySelector('#touch')!;
  }

  private set(k: string, v: string) {
    if (this.el[k].textContent !== v) this.el[k].textContent = v;
  }

  showTitle(best: number) {
    this.el.title.innerHTML = 'Honk<br/>Saigon';
    this.set('kicker', 'Xe ôm shift · rush hour');
    this.set('body', `Pick up waving customers, weave through the scooter swarm and drop them off before their patience runs out. Three minutes on the clock.${best ? ` Best shift: ${vnd(best)}` : ''}`);
    this.set('cta', 'Press Enter / Tap to start');
    this.overlay.hidden = false;
    this.el.hud.hidden = true;
  }

  showOver(cash: number, rides: number, best: number, record: boolean) {
    this.el.title.textContent = vnd(cash);
    this.set('kicker', record ? 'Shift over · new best!' : 'Shift over');
    this.set('body', `${rides} ride${rides === 1 ? '' : 's'} completed. Best shift: ${vnd(best)}.`);
    this.set('cta', 'Press Enter / Tap to ride again');
    this.overlay.hidden = false;
  }

  play() {
    this.overlay.hidden = true;
    this.el.hud.hidden = false;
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
    g.arc(sx(tx), sx(tz), 5, 0, Math.PI * 2);
    g.fill();
    g.save();
    g.translate(sx(px), sx(pz));
    g.rotate(-yaw);
    g.fillStyle = '#fff6e4';
    g.beginPath();
    g.moveTo(0, 7);
    g.lineTo(4.5, -5);
    g.lineTo(-4.5, -5);
    g.closePath();
    g.fill();
    g.restore();
  }

  crash() {
    const f = this.el.flash;
    f.classList.remove('on');
    void f.offsetWidth;
    f.classList.add('on');
  }

  update(s: HudState) {
    const t = Math.max(0, Math.ceil(s.clock));
    this.set('cash', vnd(s.cash));
    this.set('clock', `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`);
    this.el.clock.classList.toggle('low', t <= 20);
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
  }
}
