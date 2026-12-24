const CLOSE_MS = 220;
const OPEN_MS = 520;

/** Dips the picture to black, runs a change behind it and brings the picture back. A low sun glows there when that takes long. */
export class Shutter {
  busy = false;
  private el = document.createElement('div');

  constructor(root: HTMLElement) {
    this.el.className = 'shutter';
    this.el.setAttribute('aria-hidden', 'true');
    root.append(this.el);
  }

  async run(swap: () => Promise<unknown>) {
    if (this.busy) return;
    this.busy = true;
    this.el.classList.add('on');
    await this.fade(0, 1, CLOSE_MS);
    await swap();
    await new Promise((r) => setTimeout(r, 90));
    this.busy = false;
    this.el.classList.remove('on');
    await this.fade(1, 0, OPEN_MS);
  }

  private fade(from: number, to: number, duration: number) {
    return this.el.animate([{ opacity: from }, { opacity: to }], { duration, easing: 'ease-in-out', fill: 'forwards' }).finished;
  }
}
