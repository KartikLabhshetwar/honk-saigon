import { NEAR_MISS_CASH } from '../chain';
import { PERFECT_PAY, vnd } from '../fares';
import { FRAGILE_TIP, MODIFIER_TAG, QUIET_TIP, THRILLS } from '../modifiers';
import type { Step } from '../nav';
import { ICON, goalLine, page } from './parts';

/** What the road signs on the page show, in their order: the next turn, where it leads and how far that is. */
export const SIGNS: [step: Step, goal: string, dist: number][] = [
  [{ move: 'left', far: 60, street: 'Lê Lợi', turn: 0 }, 'Pick up Minh', 180],
  [{ move: 'right', far: 40, street: 'Hàm Nghi', turn: 0 }, 'Aunty Lan called you', 230],
  [{ move: 'straight', far: 90, street: 'Đồng Khởi', turn: 0 }, 'Take Minh to the River Ferry', 420],
];

const RING = '<svg class="ring" viewBox="0 0 220 60" aria-hidden="true"><ellipse cx="110" cy="30" rx="100" ry="24"/><ellipse class="core" cx="110" cy="30" rx="44" ry="10.5"/><path d="M110 19 119 41 110 36 101 41Z"/></svg>';
const METER = '<p class="trip on"><i class="line"><i></i></i><small>42s</small><b>27,000 VND</b></p>';
const CHAIN = `<span class="chain on hot">Near miss <b>x3</b> <em>+${(NEAR_MISS_CASH * 6).toLocaleString('en-US')}</em><i class="line"><i></i></i></span>`;
const tank = (touch: boolean) => `<span class="boost ready"><i class="line"><i></i></i><span>${touch ? 'Boost' : '<b>Shift</b> boost'}</span></span>`;
const more = (factor: number) => `${Math.round(factor * 100 - 100)}% more tip`;
const tag = (text: string) => `<span class="tag" data-errand="drop">${text}</span>`;

const list = (title: string, items: [name: string, text: string][], kind = '') => `<div class="topic ${kind}"><h2>${title}</h2><dl>${items.map(([name, text]) => `<div><dt>${name}</dt><dd>${text}</dd></div>`).join('')}</dl></div>`;
const keys = (title: string, items: [key: string, what: string][]) => `<p><b>${title}</b>${items.map(([key, what]) => `<span><kbd>${key}</kbd>${what}</span>`).join('')}</p>`;

/** The game in a minute, told with the things that are on the screen while riding. The controls in use come first. */
export function howto(touch: boolean) {
  const steps: [scene: string, name: string, text: string][] = [
    ['<div class="sign" data-errand="pickup"></div><div class="sign" data-errand="call"></div>', 'Follow the sign', 'Amber leads to a waving customer. Blue: a regular called you and tips 50% more.'],
    [`<p>Perfect stop! +${vnd(PERFECT_PAY)}</p>${RING}`, 'Stop inside the ring', 'Right in the middle is a perfect stop and pays extra.'],
    [`${METER}<div class="sign" data-errand="drop"></div>`, 'Drop them off', 'The meter runs. Be early for a bigger tip and 5 to 15 more seconds on the clock.'],
    [`<p class="cash">120,000 <small>VND</small></p>${goalLine(1.6)}`, 'Reach the goal', 'One star opens the next level. Twice the goal is three stars.'],
  ];
  const keyboard = keys('Keyboard', [['W A S D', 'or arrows drive'], ['Space', 'brake'], ['Shift', 'boost'], ['H', 'honk'], ['Esc', 'pause'], ['M', 'sound']]);
  const thumbs = keys('Touch', [[ICON.left + ICON.right, 'steer'], [ICON.gas, 'gas'], [ICON.brake, 'brake, hold it to roll back'], [ICON.boost, 'boost'], [ICON.honk, 'honk'], [ICON.pause, 'pause']]);
  return page(
    'How to play',
    'One ride, four stops',
    `<section tabindex="0" aria-label="How a shift works">
      <ol class="ride">${steps.map(([scene, name, text]) => `<li><div class="scene">${scene}</div><h2>${name}</h2><p>${text}</p></li>`).join('')}</ol>
      <div class="controls">${touch ? thumbs + keyboard : keyboard + thumbs}</div>
      <div class="topics">
        ${list('Earn more', [
          [CHAIN, 'Pass others closely, again and again'],
          ['<span class="combo">Combo x3</span>', 'Each clean ride adds 25% to the tip. A crash ends it'],
          [tank(touch), 'Near misses, jumps, perfect stops and drop-offs fill it'],
          [`Jump! 0.9 s in the air +${vnd(6000)}`, 'Take the ramps, over the other riders'],
          ['Shortcuts', 'Cut through alleys, parks and squares. The sign finds the way from anywhere'],
        ])}
        ${list('Customers with a wish', [
          [tag(MODIFIER_TAG.rush), 'Half the time, double tip'],
          [tag(MODIFIER_TAG.fragile), `${more(FRAGILE_TIP)}, but none after a crash`],
          [tag(MODIFIER_TAG.twoStop), 'One short stop on the way'],
          [tag(MODIFIER_TAG.thrill), `${THRILLS} near misses or jumps, double tip`],
          [tag(MODIFIER_TAG.quiet), `No honking, ${more(QUIET_TIP)}`],
        ])}
        ${list('Levels with their own rule', [
          ['Golden Hour', 'Get there before Khoa'],
          ['Flower Market', 'Ride through the red envelopes'],
          ['Typhoon Warning', 'Steer into the gusts'],
          ['Football Night', 'Honk with fans, goals double fares'],
          ['Blackout', 'Reach the goal and the lights come back'],
        ])}
        ${list('More shifts', [
          ['Night Shift', 'No end: early drop-offs buy time. Opens after Festival Eve'],
          ['Daily Shift', 'The same for everybody, and your first run counts'],
          ['Free ride', 'No clock and no stars, but you keep the money'],
        ])}
      </div>
      <p class="quiet">1,000 VND (Vietnamese dong) is about 3 Indian rupees, so a 50,000 VND ride is about 165 rupees.</p>
    </section>`,
  );
}
