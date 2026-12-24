import { LEVELS, NIGHT_AFTER, NIGHT_INDEX, NIGHT_SHIFT, isOpen, type Progress } from '../levels';

const WIDE = 360;
const TALL = 640;
const ROUND = 13;
/** Where the line of shifts turns up again after each leg. */
const STOPS = [66, 176, 300, 188, 74, 196, 306, 178, 62, 172, 296, 214];
const FOOT = TALL - 14;
const RISE = (FOOT - 10) / (STOPS.length - 1);
/** How much of a leg goes up before it turns. */
const LOW = 0.36;
const LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 11V8a5 5 0 0 1 10 0v3"/><rect x="5" y="11" width="14" height="9" rx="2"/></svg>';

type Point = [number, number];

/** A level by its number, or the shift of the day. */
export type Shift = number | 'daily';

/** The line of shifts through the city blocks, from the bottom up: the corners of each leg and where its name goes. */
const LEGS = STOPS.slice(1).map((x, i): { way: Point[]; name: Point } => {
  const from = STOPS[i];
  const y = FOOT - i * RISE;
  const across = y - RISE * LOW;
  return { way: [[from, y], [from, across], [x, across], [x, y - RISE]], name: [x + 22, y - RISE * (0.5 + LOW / 2)] };
});

const toward = ([x, y]: Point, [tx, ty]: Point, far: number): Point => {
  const d = Math.hypot(tx - x, ty - y) || 1;
  return [x + ((tx - x) / d) * far, y + ((ty - y) / d) * far];
};

function rounded(way: Point[]) {
  const bends = way.slice(1, -1).map((p, i) => `L${toward(p, way[i], ROUND)}Q${p} ${toward(p, way[i + 2], ROUND)}`);
  return `M${way[0]}${bends.join('')}L${way[way.length - 1]}`;
}

/** Draws every shift as one leg of a route and lights the chosen one. */
export function journey(pick: Shift, progress: Progress) {
  const legs = LEGS.map(({ way, name: [x, y] }, i) => {
    const open = isOpen(progress, i);
    const on = i === pick;
    const stars = progress.stars[i] ?? 0;
    const need = open ? '' : `Clear ${LEVELS[i === NIGHT_INDEX ? NIGHT_AFTER : i - 1].name} to open`;
    return {
      line: `<g class="leg${on ? ' on' : ''}${open ? '' : ' shut'}"><path d="${rounded(way)}"/><path d="${rounded(way)}"/></g>`,
      tick: i ? `<path class="tick" d="M${way[0][0] - 8} ${way[0][1]}h16"/>` : '',
      stop: `<button class="stop${on ? ' on' : ''}" data-action="level" data-arg="${i}" aria-pressed="${on}" ${open ? '' : `disabled title="${need}"`} style="left:${((x / WIDE) * 100).toFixed(1)}%;top:${((y / TALL) * 100).toFixed(1)}%"><b>${i === NIGHT_INDEX ? NIGHT_SHIFT.name : LEVELS[i].name}</b><small>${open ? '★'.repeat(stars) : `${LOCK}<span class="unseen">${need}</span>`}</small></button>`,
    };
  });
  const lit = legs.filter((_, i) => i === pick).map((l) => l.line);
  return `<nav class="journey" aria-label="Choose a shift"><div class="route"><svg viewBox="0 0 ${WIDE} ${TALL}" preserveAspectRatio="none" aria-hidden="true">${legs.map((l) => l.line).join('')}${lit.join('')}${legs.map((l) => l.tick).join('')}</svg>${legs.map((l) => l.stop).join('')}</div></nav>`;
}
