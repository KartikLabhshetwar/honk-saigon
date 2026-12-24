const last = new WeakMap<object, number>();

/** Any of the items but the one that this list gave the last time. */
export function fresh<T>(items: readonly T[]): T {
  const before = last.get(items) ?? items.length;
  let k = Math.floor(Math.random() * (items.length - (before < items.length ? 1 : 0)));
  if (k >= before) k++;
  last.set(items, k);
  return items[k];
}
