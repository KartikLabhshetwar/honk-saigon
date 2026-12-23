import { LEVELS, NIGHT_INDEX, NIGHT_SHIFT, nightUnlocked, type Progress } from '../levels';

const WIDE = 360;
const TALL = 640;
const ROUND = 20;

type Point = [number, number];

/** A level by its number, or the shift of the day. */
export type Shift = number | 'daily';

/** The line of shifts through the city blocks, from the bottom up: the corners of each leg and where its name goes. */
const LEGS: { way: Point[]; name: Point }[] = [
  { way: [[66, 622], [66, 560], [188, 560], [188, 498]], name: [210, 528] },
  { way: [[188, 498], [188, 452], [300, 452], [300, 392]], name: [322, 420] },
  { way: [[300, 392], [300, 346], [172, 346], [172, 286]], name: [194, 314] },
  { way: [[172, 286], [172, 240], [74, 240], [74, 180]], name: [96, 208] },
  { way: [[74, 180], [74, 134], [206, 134], [206, 82]], name: [228, 106] },
  { way: [[206, 82], [206, 32], [292, 32]], name: [306, 32] },
];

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
    const open = i === NIGHT_INDEX ? nightUnlocked(progress) : i <= progress.unlocked;
    const on = i === pick;
    const stars = progress.stars[i] ?? 0;
    const note = !open ? `Clear level ${i} to open` : i === NIGHT_INDEX ? 'Endless' : stars ? '★'.repeat(stars) : '';
    return {
      line: `<g class="leg${on ? ' on' : ''}${open ? '' : ' shut'}"><path d="${rounded(way)}"/><path d="${rounded(way)}"/></g>`,
      tick: i ? `<path class="tick" d="M${way[0][0] - 9} ${way[0][1]}h18"/>` : '',
      stop: `<button class="stop${on ? ' on' : ''}" data-action="level" data-arg="${i}" aria-pressed="${on}" ${open ? '' : 'disabled'} style="left:${((x / WIDE) * 100).toFixed(1)}%;top:${((y / TALL) * 100).toFixed(1)}%"><b>${i === NIGHT_INDEX ? NIGHT_SHIFT.name : LEVELS[i].name}</b><small>${note}</small></button>`,
    };
  });
  const lit = legs.filter((_, i) => i === pick).map((l) => l.line);
  return `<nav class="journey" aria-label="Choose a shift"><svg viewBox="0 0 ${WIDE} ${TALL}" aria-hidden="true">${legs.map((l) => l.line).join('')}${lit.join('')}${legs.map((l) => l.tick).join('')}</svg>${legs.map((l) => l.stop).join('')}</nav>`;
}
