import { sheet } from './parts';

const out = (href: string, label: string) => `<a href="${href}" target="_blank" rel="noopener">${label}</a>`;

/** Who and what the game is made of. */
export const credits = () =>
  sheet(
    'Credits',
    `<dl class="credits">
        <div><dt>Game and code</dt><dd>Kartik Labhshetwar, ${out('https://x.com/code_kartik', '@code_kartik')} on X, ${out('https://github.com/KartikLabhshetwar', 'GitHub')}</dd></div>
        <div><dt>Film look and movement</dt><dd>Inspired by ${out('https://claude.ai/artifact/Ad1AgixsAzWAp4y6p6zkCA', 'Low Sun')} by ${out('https://x.com/brandongalang', '@brandongalang')}. No code or pictures of it are used here.</dd></div>
        <div><dt>Faces</dt><dd>Photographed heads from ${out('https://github.com/microsoft/Microsoft-Rocketbox', 'Microsoft Rocketbox')}, Copyright 2020 Microsoft, ${out('/models/people/LICENSE-rocketbox.txt', 'MIT license')}.</dd></div>
        <div><dt>Bodies and clothes</dt><dd>CC0 models from ${out('https://static.makehumancommunity.org/', 'MakeHuman')} and its community.</dd></div>
        <div><dt>Skies, surfaces and street props</dt><dd>CC0 photographs and scans from ${out('https://polyhaven.com', 'Poly Haven')}.</dd></div>
        <div><dt>Lettering</dt><dd>Be Vietnam Pro by the Be Vietnam Pro authors, SIL Open Font License.</dd></div>
        <div><dt>Rolling counter</dt><dd>Ported from ${out('https://rareui.com', 'Rare UI')} by Swami Malode.</dd></div>
        <div><dt>Engine</dt><dd>${out('https://threejs.org', 'three.js')} with its WebGPU renderer.</dd></div>
        <div><dt>Music and sound</dt><dd>Every source and license is in ${out('https://github.com/KartikLabhshetwar/honk-saigon/blob/main/CREDITS.md', 'CREDITS.md')}.</dd></div>
      </dl>`,
  );
