/** The player asked for less motion. */
export const calm = matchMedia('(prefers-reduced-motion: reduce)');
/** How long a sum runs, in milliseconds: at least, and more for every digit it gains or loses. */
const RUN = 260;
const PER_DIGIT = 140;
/** While it runs, the sum moves in steps of this size, so that its last digits stay readable. */
const STEP = 100;
const text = (sum: number) => sum.toLocaleString('en-US');

/** A sum of money that runs to its new value like a taxi meter. */
export class Counter {
  readonly el = document.createElement('span');
  private spoken = document.createElement('span');
  private digits = new Text();
  private unit: string;
  private goal = NaN;
  private sum = 0;
  private frame = 0;

  constructor(unit: string) {
    this.unit = unit;
    this.el.className = 'counter';
    this.spoken.className = 'unseen';
    const seen = document.createElement('span');
    const small = document.createElement('small');
    small.textContent = unit;
    seen.setAttribute('aria-hidden', 'true');
    seen.append(this.digits, small);
    this.el.append(this.spoken, seen);
  }

  set(value: number, instant = false) {
    const goal = Math.max(0, Math.round(value));
    if (goal === this.goal) return;
    this.goal = goal;
    this.spoken.textContent = `${text(goal)} ${this.unit}`;
    cancelAnimationFrame(this.frame);
    const from = this.sum;
    const gap = goal - from;
    const lasts = gap === 0 || instant || calm.matches ? 0 : RUN + PER_DIGIT * Math.log10(Math.abs(gap));
    const began = performance.now();
    const run = () => {
      const k = lasts ? Math.min(1, (performance.now() - began) / lasts) : 1;
      this.sum = k < 1 ? Math.round((from + gap * (1 - (1 - k) ** 3)) / STEP) * STEP : goal;
      this.digits.data = text(this.sum);
      if (k < 1) this.frame = requestAnimationFrame(run);
    };
    run();
  }
}
