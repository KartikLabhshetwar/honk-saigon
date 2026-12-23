import './cover.css';
import { PERSONAS } from '../personas';

const ART = '/art/cover';
const PETALS = 18;
const FADE_MS = 420;
const PAINT_MS = 6000;

interface Member {
  id: string;
  name: string;
  says: string[];
}

const TUAN: Member = { id: 'tuan', name: 'Tuan', says: ['Beep beep! Hop on!', 'Helmet on, smile on.', 'Where to, boss?'] };
const CAST: Member[] = [...PERSONAS.map((p) => ({ id: p.id as string, name: p.name, says: [...p.lines.wait, ...p.lines.happy[0]] })), TUAN];

const layer = (name: string, src: string) => `<img class="cv-${name}" src="${src}" alt="" draggable="false" decoding="async"/>`;

const html = `
<div class="cv-rays"></div><div class="cv-sun"></div>
${[0, 1, 2].map((i) => layer(`cloud c${i}`, `/art/cloud_${i}.webp`)).join('')}
${layer('skyline', `${ART}/skyline.webp`)}
${layer('road', `${ART}/road.webp`)}
${layer('row left', `${ART}/row_left.webp`)}
${layer('row right', `${ART}/row_right.webp`)}
<div class="cv-cast">
  ${CAST.map((c, i) => `<button class="cv-who ${c.id}" data-who="${c.id}" style="--n:${i}" aria-label="Say hi to ${c.name}"><img src="${ART}/cast_${c.id}.webp" alt="" draggable="false"/></button>`).join('')}
  <div class="cv-say" role="status"></div>
</div>
${layer('branch', `${ART}/branch.webp`)}
<div class="cv-petals">${Array.from({ length: PETALS }, () => `<i style="--x:${(Math.random() * 110 - 5).toFixed(1)}%;--s:${(0.6 + Math.random() * 0.9).toFixed(2)};--t:${(7 + Math.random() * 8).toFixed(1)}s;--w:${(-Math.random() * 15).toFixed(1)}s;--k:${(Math.random() * 12 - 2).toFixed(1)}vw"></i>`).join('')}</div>`;

/** Painted title poster: layered street, drifting petals and a cast that reacts to taps. */
export class Cover {
  private el = document.createElement('div');
  private say: HTMLElement;
  private aim = { x: 0, y: 0 };
  private at = { x: 0, y: 0 };
  private shownAt = 0;
  private sayTimer = 0;
  private turns = new Map<string, number>();
  open = false;
  /** Settles once every layer can be drawn, or after a few seconds on a slow connection. */
  painted: Promise<unknown>;

  constructor(root: HTMLElement, onPoke: (id: string) => void) {
    this.el.className = 'cover';
    this.el.hidden = true;
    this.el.innerHTML = html;
    root.append(this.el);
    const layers = [...this.el.querySelectorAll('img')].map((img) => img.decode());
    this.painted = Promise.race([Promise.allSettled(layers), new Promise((done) => setTimeout(done, PAINT_MS))]);
    this.say = this.el.querySelector('.cv-say')!;
    this.el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-who]');
      if (!b) return;
      this.poke(b);
      onPoke(b.dataset.who!);
    });
    window.addEventListener('pointermove', (e) => {
      this.aim.x = (e.clientX / window.innerWidth) * 2 - 1;
      this.aim.y = (e.clientY / window.innerHeight) * 2 - 1;
    });
  }

  /** True once the poster is opaque, so the 3D scene behind it can rest. */
  get covering() {
    return this.open && performance.now() - this.shownAt > FADE_MS;
  }

  show(on: boolean) {
    if (on === this.open) return;
    this.open = on;
    this.shownAt = performance.now();
    if (on) this.el.hidden = false;
    this.el.classList.toggle('leaving', !on);
    if (!on) setTimeout(() => (this.el.hidden = !this.open), FADE_MS);
  }

  tick(dt: number, t: number) {
    if (!this.open) return;
    const still = matchMedia('(pointer: coarse)').matches;
    const x = still ? Math.sin(t * 0.35) * 0.5 : this.aim.x;
    const y = still ? Math.cos(t * 0.27) * 0.3 : this.aim.y;
    const k = Math.min(1, dt * 4);
    this.at.x += (x - this.at.x) * k;
    this.at.y += (y - this.at.y) * k;
    this.el.style.setProperty('--mx', this.at.x.toFixed(3));
    this.el.style.setProperty('--my', this.at.y.toFixed(3));
  }

  private poke(b: HTMLElement) {
    const who = CAST.find((c) => c.id === b.dataset.who)!;
    const turn = this.turns.get(who.id) ?? 0;
    this.turns.set(who.id, turn + 1);
    b.classList.remove('hop');
    void b.offsetWidth;
    b.classList.add('hop');
    this.say.textContent = who.says[turn % who.says.length];
    this.say.style.left = `${b.offsetLeft + b.offsetWidth / 2}px`;
    this.say.style.bottom = `${(b.offsetParent as HTMLElement).clientHeight - b.offsetTop + 6}px`;
    this.say.classList.add('on');
    clearTimeout(this.sayTimer);
    this.sayTimer = window.setTimeout(() => this.say.classList.remove('on'), 2200);
  }
}
