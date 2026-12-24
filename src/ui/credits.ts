import { PIECES, type Theme } from '../sound/pieces';
import { page } from './parts';

const out = (href: string, label: string) => `<a href="${href}" target="_blank" rel="noopener">${label}</a>`;

type Credit = [role: string, names: string, more?: string];

const PICTURE: Credit[] = [
  ['Game and code', 'Kartik Labhshetwar', `${out('https://x.com/code_kartik', '@code_kartik')} on X, ${out('https://github.com/KartikLabhshetwar', 'GitHub')}`],
  ['Film look and movement', `Inspired by ${out('https://claude.ai/artifact/Ad1AgixsAzWAp4y6p6zkCA', 'Low Sun')}`, `by ${out('https://x.com/brandongalang', '@brandongalang')}. No code or pictures of it are used here.`],
  ['Faces', out('https://github.com/microsoft/Microsoft-Rocketbox', 'Microsoft Rocketbox'), `Photographed heads. Copyright 2020 Microsoft, ${out('/models/people/LICENSE-rocketbox.txt', 'MIT license')}`],
  ['Bodies and clothes', out('https://static.makehumancommunity.org/', 'MakeHuman and its community'), 'CC0'],
  ['Skies, surfaces and street props', `${out('https://polyhaven.com', 'Poly Haven')}, ${out('https://ambientcg.com', 'ambientCG')}`, 'CC0'],
  ['Lettering', 'Lâm Bảo, Tony Le, ViệtAnh Nguyễn', 'Be Vietnam Pro, SIL Open Font License'],
  ['Engine', out('https://threejs.org', 'three.js'), 'MIT license'],
];

const SOUND: Credit[] = [
  ['Đàn tranh, marimba, bells, woodblock and whistle', out('https://github.com/sgossner/VCSL', 'Versilian Community Sample Library'), 'Versilian Studios'],
  ['Engines, horns and wind', 'Singular_Estudio, richwise, 3bagbrew, derjuli, rsn267, SieuAmThanh, 13FPanska_Mikova_Adela, innov8_Music, boedie, AntumDeluge, mcpable, kyles'],
  ['Streets, sellers and crowds', 'SieuAmThanh, aUREa, Julien_Matthey', 'Recorded on the streets and markets of Vietnam, the football night in Switzerland.'],
  ['Weather', 'Borgory, conleec, kijjaz, SieuAmThanh, BonnyOrbit, macdaddyno1, ahill86, JSilverSound, TRP, loganzsound'],
  ['Voices of the passengers', 'SieuAmThanh, Sadiquecat, Reitanna, ValentinPetiteau, esperar, Volvion', 'Real people. Aunty Lan speaks Vietnamese.'],
  ['Crowds, drums and fireworks', 'BeeProductive, Nox_Sound, D.jones, nomerodin1, Jor92, jakubp.jp, richwise'],
  ['Crashes and coins', 'audible-edge, roisin.gleeson, qubodup, Feed_, SpeedyVelcro, apinasaundi, leonelmail, xkeril, D4XX, jalastram, CapsLok'],
];

/** Where the music of every mood is heard. */
const HEARD: Record<Theme, string> = {
  golden: 'Start screen, Golden Hour',
  morning: 'Morning Commute, Flower Market',
  busy: 'Lunch Rush, Festival Eve, Football Night',
  rain: 'Monsoon Hour, Blackout',
  night: 'Neon Night, Night Shift',
  storm: 'Typhoon Warning',
};
const MUSIC = (Object.keys(HEARD) as Theme[]).map((theme): Credit => [HEARD[theme], out(PIECES[theme].source, PIECES[theme].title), PIECES[theme].credit]);

const BY = out('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0');

const roll = (title: string, credits: Credit[], note = '') =>
  `<div class="roll"><h2>${title}</h2><dl>${credits.map(([role, names, more]) => `<div><dt>${role}</dt><dd><b>${names}</b>${more ? `<small>${more}</small>` : ''}</dd></div>`).join('')}</dl>${note}</div>`;

/** Who and what the game is made of, as the end credits of a film. */
export const credits = () =>
  page(
    'Credits',
    'The people and the sources behind the game',
    `<section>${roll('Picture', PICTURE)}${roll('Music', MUSIC, `<p class="quiet">Every piece keeps its own license, ${BY} or ${out('https://creativecommons.org/publicdomain/zero/1.0/', 'CC0')}. The music is not part of the Apache-2.0 code of the game.</p>`)}${roll('Sound', SOUND, `<p class="quiet">The sounds are CC0, only the evening crowd by ${out('https://freesound.org/people/aUREa/sounds/398655/', 'aUREa')} is ${BY} (shortened and looped). The names above are authors on ${out('https://freesound.org', 'Freesound')}. ${out('https://github.com/KartikLabhshetwar/honk-saigon/blob/main/CREDITS.md', 'CREDITS.md')} lists every file with its source.</p>`)}</section>`,
  );
