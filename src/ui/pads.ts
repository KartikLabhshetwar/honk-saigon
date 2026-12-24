export type Pad = 'left' | 'right' | 'up' | 'brake' | 'honk' | 'boost';

/** The pads that are held down, in contrast to those that are tapped. */
const HOLDS = ['left', 'right', 'up', 'brake'].map((t) => `[data-t="${t}"]`).join();

/** Tells which pads the fingers press. A finger that slides from one held pad to another presses that one, and a finger beside the pads stays on its last one. */
export function watchPads(root: HTMLElement, press: (pad: Pad, on: boolean) => void) {
  const fingers = new Map<number, HTMLElement>();
  const under = (e: PointerEvent, which: string) => document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>(which);
  const move = (id: number, to?: HTMLElement) => {
    const from = fingers.get(id);
    if (to === from) return;
    fingers.delete(id);
    if (from && ![...fingers.values()].includes(from)) show(from, false);
    if (!to) return;
    fingers.set(id, to);
    show(to, true);
  };
  const show = (pad: HTMLElement, on: boolean) => {
    pad.classList.toggle('held', on);
    press(pad.dataset.t as Pad, on);
  };
  root.addEventListener('pointerdown', (e) => {
    const pad = under(e, '[data-t]');
    if (!pad) return;
    e.preventDefault();
    pad.setPointerCapture(e.pointerId);
    move(e.pointerId, pad);
  });
  root.addEventListener('pointermove', (e) => {
    const pad = fingers.get(e.pointerId)?.matches(HOLDS) && under(e, HOLDS);
    if (pad) move(e.pointerId, pad);
  });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) root.addEventListener(ev, (e) => move(e.pointerId));
  root.addEventListener('contextmenu', (e) => e.preventDefault());
}
