const FACES = [...'01234567890123456789'];
const mod = (n: number, m: number) => ((n % m) + m) % m;

/** Odometer-style rolling number, ported from Rare UI's AnimatedCounter (rareui.com). */
export class Counter {
  el: HTMLSpanElement;
  private wheels: { el: HTMLSpanElement; pos: number }[] = [];
  private marks: HTMLSpanElement[] = [];
  private value = NaN;
  private label: HTMLSpanElement;

  private suffix: string;

  constructor(suffix = '', className = '') {
    this.suffix = suffix;
    this.el = document.createElement('span');
    this.el.className = `counter ${className}`;
    this.label = document.createElement('span');
    this.label.className = 'sr-only';
    this.el.append(this.label);
  }

  set(value: number, instant = false) {
    const v = Math.max(0, Math.round(value));
    if (v === this.value) return;
    this.value = v;
    const text = v.toLocaleString('en-US');
    this.label.textContent = `${text}${this.suffix}`;
    const digits = text.replace(/\D/g, '');
    while (this.wheels.length < digits.length) this.addWheel();
    while (this.wheels.length > digits.length) this.wheels.shift()!.el.parentElement!.remove();
    this.layout(text);
    [...digits].forEach((d, i) => this.roll(this.wheels[i], Number(d), instant));
  }

  private addWheel() {
    const slot = document.createElement('span');
    slot.className = 'wheel';
    slot.setAttribute('aria-hidden', 'true');
    const stack = document.createElement('span');
    stack.className = 'stack';
    stack.innerHTML = FACES.map((f) => `<span>${f}</span>`).join('');
    slot.append(stack);
    const w = { el: stack, pos: 0 };
    stack.addEventListener('transitionend', () => {
      if (w.pos < 10) return;
      w.pos -= 10;
      stack.style.transition = 'none';
      stack.style.transform = `translateY(${-w.pos * 5}%)`;
    });
    this.wheels.unshift(w);
    this.el.append(slot);
  }

  private layout(text: string) {
    for (const m of this.marks) m.remove();
    this.marks = [];
    const slots = this.wheels.map((w) => w.el.parentElement!);
    let i = 0;
    const out: HTMLElement[] = [];
    for (const ch of text) {
      if (/\d/.test(ch)) out.push(slots[i++]);
      else {
        const m = document.createElement('span');
        m.className = 'mark';
        m.setAttribute('aria-hidden', 'true');
        m.textContent = ch;
        this.marks.push(m);
        out.push(m);
      }
    }
    if (this.suffix) {
      const s = document.createElement('span');
      s.className = 'mark unit';
      s.setAttribute('aria-hidden', 'true');
      s.textContent = this.suffix;
      this.marks.push(s);
      out.push(s);
    }
    this.el.append(...out);
  }

  private roll(w: { el: HTMLSpanElement; pos: number }, digit: number, instant: boolean) {
    if (mod(w.pos, 10) === digit) return;
    if (w.pos >= 10) {
      w.pos -= 10;
      w.el.style.transition = 'none';
      w.el.style.transform = `translateY(${-w.pos * 5}%)`;
      void w.el.offsetHeight;
    }
    w.pos = instant ? digit : w.pos + mod(digit - w.pos, 10);
    w.el.style.transition = instant ? 'none' : '';
    w.el.style.transform = `translateY(${-w.pos * 5}%)`;
  }
}
