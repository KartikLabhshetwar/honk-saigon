import './older.css';

/** Stands in for what browsers from before 2024 do not know yet. Only they load this file. */
AbortSignal.timeout ??= (ms) => {
  const late = new AbortController();
  setTimeout(() => late.abort(), ms);
  return late.signal;
};

if (!('ariaPressed' in Element.prototype)) Object.defineProperty(Element.prototype, 'ariaPressed', {
  get(this: Element) {
    return this.getAttribute('aria-pressed');
  },
});

document.addEventListener('click', ({ target }) => {
  const list = (target as Element).closest('[popovertarget]')?.getAttribute('popovertarget');
  if (list) document.getElementById(list)?.scrollIntoView({ behavior: 'smooth' });
});

new MutationObserver((changes) => {
  for (const { target } of changes) document.body.dataset.page = (target as HTMLElement).dataset.on;
}).observe(document.body, { subtree: true, attributeFilter: ['data-on'] });
