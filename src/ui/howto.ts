import { PERSONAS } from '../personas';
import { ICON, portrait, sheet } from './parts';

const key = (k: string) => `<kbd>${k}</kbd>`;
const KEYBOARD = [
  [key('W') + key('A') + key('S') + key('D'), 'Drive, or use the arrow keys'],
  [key('S'), 'Brake, then reverse'],
  [key('Space'), 'Brake hard'],
  [key('Shift'), 'Boost, when the tank is full'],
  [key('H'), 'Honk, so scooters move aside'],
  [key('Esc'), 'Pause'],
  [key('M'), 'Sound on or off'],
  [key('Enter'), 'Ride'],
];
const TOUCH = [
  [ICON.left + ICON.right, 'Left thumb steers'],
  [ICON.gas, 'Right thumb for gas'],
  [ICON.brake, 'Brake, hold to reverse'],
  [ICON.boost, 'Boost, when the ring is full'],
  [ICON.honk, 'Honk, so scooters move aside'],
  [ICON.pause, 'Pause, top right'],
];
const controls = (list: string[][]) => `<dl class="controls">${list.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;

/** The rules and the controls, those of the device in use first. */
export function howto(touch: boolean) {
  const people = PERSONAS.map((p) => `<li>${portrait(p.id)}<p><b>${p.name}</b><span>${p.title}</span><small>${p.trait}</small></p></li>`).join('');
  return sheet(
    'How to play',
    `<ol class="rules">
        <li>The road sign at the top shows your next turn, and arrows on the road mark the corner. While it is <b class="pickup">amber</b> it leads to a waving customer. Stop inside the ring.</li>
        <li>Then the sign turns <b class="drop">green</b> and leads to the drop-off. Stop inside the ring there too.</li>
        <li>The meter grows with distance. Arrive early for a bigger tip and extra shift time. Crashes cut the tip.</li>
        <li>Clean rides in a row build a combo. Pass close to traffic at speed for Near Miss cash.</li>
        <li>Earn the goal before the shift ends to clear the level. Double it for 3 stars.</li>
      </ol>
      <p class="quiet">Money is in Vietnamese dong (VND). 1,000 VND is roughly 3 Indian rupees, so a 50,000 VND ride is about 165 rupees.</p>
      <div class="sides ${touch ? 'flip' : ''}"><section><h3>Keyboard</h3>${controls(KEYBOARD)}</section><section><h3>Touch</h3>${controls(TOUCH)}</section></div>
      <h3>Your regulars</h3>
      <ul class="people">${people}</ul>`,
  );
}
