import { rounded, type Move, type Step } from '../nav';

const HEAD = '<path class="tip" d="M32 3 52 27H12Z"/>';
const ARROWS: Record<Move, string> = {
  straight: `<path d="M32 61V22"/>${HEAD}`,
  here: `<path d="M32 61V22"/>${HEAD}`,
  left: '<path d="M45 61V39q0-14-14-14H22"/><path class="tip" d="M3 25 27 5V45Z"/>',
  right: '<path d="M19 61V39q0-14 14-14H42"/><path class="tip" d="M61 25 37 5V45Z"/>',
  around: '<path d="M49 61V24a14.5 14.5 0 0 0-29 0V38"/><path class="tip" d="M20 61 0 37H40Z"/>',
};
const SAYS: Partial<Record<Move, string>> = { straight: 'Straight on', around: 'Turn around', here: 'Stop in the ring' };
const NEAR = 16;
/** Seconds that a move stays up at least, so that the sign keeps still while somebody swings round. */
const HOLD = 0.5;

/** A road sign that shows the next turn, how far off it is and the street it leads to. */
export class Sign {
  private step?: Step;
  private shown = 0;
  private turn = 0;
  private arrow: SVGElement;
  private what: HTMLElement;
  private street: HTMLElement;
  private goal: HTMLElement;
  private el: HTMLElement;

  constructor(el: HTMLElement) {
    this.el = el;
    el.innerHTML = '<svg viewBox="0 0 64 64" aria-hidden="true"></svg><p><b></b> <span></span><small></small></p>';
    this.arrow = el.querySelector('svg')!;
    [this.what, this.street, this.goal] = ['b', 'span', 'small'].map((tag) => el.querySelector<HTMLElement>(tag)!);
  }

  update(next: Step, goal: string, dist: number, dt: number) {
    this.shown += dt;
    const last = this.step?.move;
    if (next.move === last || !last || !dt || this.shown > HOLD) this.step = next;
    const { move, far, street, turn } = this.step!;
    if (move !== last) {
      this.shown = 0;
      this.arrow.innerHTML = ARROWS[move];
      this.arrow.animate([{ scale: 0.7, opacity: 0.2 }, { scale: 1, opacity: 1 }], { duration: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
      this.turn = turn;
    }
    const swing = turn - this.turn;
    this.turn += Math.atan2(Math.sin(swing), Math.cos(swing)) * (dt > 0 ? 1 - Math.exp(-dt * 8) : 1);
    this.arrow.style.rotate = move === 'here' ? `${(-this.turn).toFixed(3)}rad` : '';
    this.el.dataset.now = String((move === 'left' || move === 'right') && far < NEAR);
    set(this.what, SAYS[move] ?? (far < 5 ? 'Now' : `${rounded(far)}\u00a0m`));
    set(this.street, street);
    set(this.goal, move === 'here' ? goal : `${goal}, ${rounded(dist)}\u00a0m`);
  }
}

const set = (e: HTMLElement, text: string) => {
  if (e.textContent !== text) e.textContent = text;
};
