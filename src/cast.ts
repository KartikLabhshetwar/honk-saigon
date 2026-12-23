/** Moves a small pool of actors onto the nearest things in reach; actors already on one of those stay put. */
export function recast<T, A extends { on: T | null }>(pool: A[], things: T[], reach: number, distance: (thing: T) => number, enter: (actor: A, thing: T) => void, leave: (actor: A) => void) {
  const wanted = things
    .map((thing) => ({ thing, d: distance(thing) }))
    .filter(({ d }) => d < reach)
    .sort((a, b) => a.d - b.d)
    .slice(0, pool.length)
    .map(({ thing }) => thing);
  for (const actor of pool) if (actor.on && !wanted.includes(actor.on)) leave(actor);
  const free = pool.filter((actor) => !actor.on);
  const held = new Set(pool.map((actor) => actor.on));
  for (const thing of wanted) if (!held.has(thing)) enter(free.pop()!, thing);
}
