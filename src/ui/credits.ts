import { page } from './parts';

const out = (href: string, label: string) => `<a href="${href}" target="_blank" rel="noopener">${label}</a>`;

type Credit = [role: string, names: string, more?: string];

const PICTURE: Credit[] = [
  ['Game and code', 'Kartik Labhshetwar', `${out('https://x.com/code_kartik', '@code_kartik')} on X, ${out('https://github.com/KartikLabhshetwar', 'GitHub')}`],
  ['Film look and movement', `Inspired by ${out('https://claude.ai/artifact/Ad1AgixsAzWAp4y6p6zkCA', 'Low Sun')}`, `by ${out('https://x.com/brandongalang', '@brandongalang')}. No code or pictures of it are used here.`],
  ['Faces', out('https://github.com/microsoft/Microsoft-Rocketbox', 'Microsoft Rocketbox'), `Photographed heads. Copyright 2020 Microsoft, ${out('/models/people/LICENSE-rocketbox.txt', 'MIT license')}`],
  ['Bodies and clothes', out('https://static.makehumancommunity.org/', 'MakeHuman and its community'), 'CC0'],
  ['Skies, surfaces and street props', out('https://polyhaven.com', 'Poly Haven'), 'CC0'],
  ['Lettering', 'Lâm Bảo, Tony Le, ViệtAnh Nguyễn', 'Be Vietnam Pro, SIL Open Font License'],
  ['Engine', out('https://threejs.org', 'three.js'), 'MIT license'],
];

const SOUND: Credit[] = [
  ['Music', out('https://loyaltyfreakmusic.com', 'Komiku'), 'From Komiku Incredible Kart Game, Poupi’s incredible adventures and Helice Awesome Dance Adventure'],
  ['Đàn tranh, marimba, bells, woodblock and whistle', out('https://github.com/sgossner/VCSL', 'Versilian Community Sample Library'), 'Versilian Studios'],
  ['Engines, horns and wind', 'Singular_Estudio, richwise, 3bagbrew, derjuli, rsn267, SieuAmThanh, 13FPanska_Mikova_Adela, innov8_Music, boedie, AntumDeluge, mcpable, kyles'],
  ['Streets and markets', 'polymorpheva, _Evile, kyles, alexandereberle, cynthia_1968, felix.blume, SieuAmThanh'],
  ['Weather', 'Borgory, conleec, kijjaz, SieuAmThanh, BonnyOrbit, macdaddyno1, ahill86, JSilverSound, TRP, loganzsound'],
  ['Voices, crowds, drums and fireworks', 'cloyen, Lancemartin, BeeProductive, Nox_Sound, D.jones, nomerodin1, cordilleradelosandes, Jor92, jakubp.jp, richwise'],
  ['Crashes and coins', 'audible-edge, roisin.gleeson, qubodup, Feed_, SpeedyVelcro, apinasaundi, leonelmail, xkeril, D4XX, jalastram, CapsLok'],
];

const roll = (title: string, credits: Credit[], note = '') =>
  `<div class="roll"><h2>${title}</h2><dl>${credits.map(([role, names, more]) => `<div><dt>${role}</dt><dd><b>${names}</b>${more ? `<small>${more}</small>` : ''}</dd></div>`).join('')}</dl>${note}</div>`;

/** Who and what the game is made of, as the end credits of a film. */
export const credits = () =>
  page(
    'Credits',
    'The people and the sources behind the game',
    `<section>${roll('Picture', PICTURE)}${roll('Sound', SOUND, `<p class="quiet">All music and sound is CC0. The names above are authors on ${out('https://freesound.org', 'Freesound')}. ${out('https://github.com/KartikLabhshetwar/honk-saigon/blob/main/CREDITS.md', 'CREDITS.md')} lists every file with its source.</p>`)}</section>`,
  );
