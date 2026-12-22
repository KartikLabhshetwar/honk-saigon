/** Segmented switch whose active tile pulls away with a gooey neck, ported from Rare UI's GooeyNav (rareui.com). */
export function gooeyNav(name: string, items: string[], active: number) {
  const tiles = items.map((label, i) => `<button type="button" class="goo-item${i === active ? ' on' : ''}" data-goo="${name}" data-i="${i}" aria-pressed="${i === active}">${label}</button>`).join('');
  return `<div class="goo" role="group"><div class="goo-blobs" aria-hidden="true">${items.map((_, i) => `<i class="${i === active ? 'on' : ''}"></i>`).join('')}</div><div class="goo-labels">${tiles}</div></div>`;
}

/** Wire clicks inside a gooey nav to show the matching panel. */
export function bindGooey(root: HTMLElement, name: string, onPick: (i: number) => void) {
  root.querySelectorAll<HTMLButtonElement>(`[data-goo="${name}"]`).forEach((b) =>
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      const i = Number(b.dataset.i);
      const nav = b.closest('.goo')!;
      nav.querySelectorAll('.goo-item').forEach((x, k) => {
        x.classList.toggle('on', k === i);
        x.setAttribute('aria-pressed', String(k === i));
      });
      nav.querySelectorAll('.goo-blobs i').forEach((x, k) => x.classList.toggle('on', k === i));
      onPick(i);
    }),
  );
}
