const DROP_MS = 300;
const LIFT_MS = 520;

/** Steel shop shutter that rolls down over the screen, runs a change behind it, then rolls back up. */
export class Shutter {
  busy = false;
  private el = document.createElement('div');
  private onMove: () => void;

  constructor(root: HTMLElement, onMove: () => void) {
    this.onMove = onMove;
    this.el.className = 'shutter';
    this.el.setAttribute('aria-hidden', 'true');
    this.el.innerHTML = '<b>Honk Saigon</b><i></i>';
    root.append(this.el);
  }

  async run(swap: () => void) {
    if (this.busy) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      swap();
      return;
    }
    this.busy = true;
    this.onMove();
    await this.move('translateY(-101%)', 'translateY(0)', DROP_MS, 'cubic-bezier(0.55, 0, 0.9, 0.6)');
    swap();
    await new Promise((r) => setTimeout(r, 120));
    this.busy = false;
    this.onMove();
    await this.move('translateY(0)', 'translateY(-101%)', LIFT_MS, 'cubic-bezier(0.5, 0, 0.2, 1)');
  }

  private move(from: string, to: string, duration: number, easing: string) {
    return this.el.animate([{ transform: from }, { transform: to }], { duration, easing, fill: 'forwards' }).finished;
  }
}
