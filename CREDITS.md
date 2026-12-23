# Credits

Every audio file in `public/audio/` is derived from a Freesound recording released under Creative Commons 0 (CC0 1.0, public domain dedication). Each license was checked on its Freesound page. The files were trimmed, looped, level-normalised and re-encoded with `tools/audio/build.py`. No attribution is required, but we credit every author with thanks.

| File | Freesound ID | Title | Author | License | Source |
| --- | --- | --- | --- | --- | --- |
| `public/audio/sfx/horn.mp3` | 615566 | Kèn Xe Xưa Ngắn | SieuAmThanh | CC0 1.0 | https://freesound.org/people/SieuAmThanh/sounds/615566/ |
| `public/audio/sfx/engine.mp3` | 140384 | Gilera Runner 2007 revs backfire cold idle | lovretta | CC0 1.0 | https://freesound.org/people/lovretta/sounds/140384/ |
| `public/audio/sfx/crash-metal-1.mp3` | 151624 | Clank Car Crash Collision | qubodup | CC0 1.0 | https://freesound.org/people/qubodup/sounds/151624/ |
| `public/audio/sfx/crash-metal-2.mp3` | 545692 | crash | Feed_ | CC0 1.0 | https://freesound.org/people/Feed_/sounds/545692/ |
| `public/audio/sfx/crash-plastic-1.mp3` | 817951 | Gõ Thao Nhựa - Hit Plastic | SieuAmThanh | CC0 1.0 | https://freesound.org/people/SieuAmThanh/sounds/817951/ |
| `public/audio/sfx/crash-plastic-2.mp3` | 405655 | found trashbin plastic hit.wav | apinasaundi | CC0 1.0 | https://freesound.org/people/apinasaundi/sounds/405655/ |
| `public/audio/sfx/coins.mp3` | 223341 | 3_Coins.ogg | jalastram | CC0 1.0 | https://freesound.org/people/jalastram/sounds/223341/ |
| `public/audio/sfx/register.mp3` | 184438 | Cash Register Fake.wav | CapsLok | CC0 1.0 | https://freesound.org/people/CapsLok/sounds/184438/ |
| `public/audio/sfx/whoosh.mp3` | 423799 | Little Whoosh 2 | ch_ase | CC0 1.0 | https://freesound.org/people/ch_ase/sounds/423799/ |
| `public/audio/sfx/click.mp3` | 256116 | Click.wav | kwahmah_02 | CC0 1.0 | https://freesound.org/people/kwahmah_02/sounds/256116/ |
| `public/audio/sfx/beep.mp3` | 668985 | stopwatch beep.wav | vestibule-door | CC0 1.0 | https://freesound.org/people/vestibule-door/sounds/668985/ |
| `public/audio/sfx/pickup.mp3` | 611113 | bell ding 1.wav | 5ro4 | CC0 1.0 | https://freesound.org/people/5ro4/sounds/611113/ |
| `public/audio/sfx/fail-chime.mp3` | 660863 | Chime-Improper.flac | drooler | CC0 1.0 | https://freesound.org/people/drooler/sounds/660863/ |
| `public/audio/sfx/level-complete.mp3` | 779817 | success2 | Kenneth_Cooney | CC0 1.0 | https://freesound.org/people/Kenneth_Cooney/sounds/779817/ |
| `public/audio/sfx/level-fail.mp3` | 835112 | Fail Sound (Wa-Wa-Wah, with Staccato) | YoshikaMiyafuji | CC0 1.0 | https://freesound.org/people/YoshikaMiyafuji/sounds/835112/ |
| `public/audio/sfx/ambience-day.mp3` | 451498 | traffic heavy busy street deep tone throaty motorcycles rickshaws mopeds scooters cars horn honks and people movement steps no voices2 India.flac | kyles | CC0 1.0 | https://freesound.org/people/kyles/sounds/451498/ |
| `public/audio/sfx/ambience-night.mp3` | 846247 | Distant street traffic little honking | erosax | CC0 1.0 | https://freesound.org/people/erosax/sounds/846247/ |
| `public/audio/sfx/rain.mp3` | 856405 | 20260531 Raining in Bangkok 01 | kijjaz | CC0 1.0 | https://freesound.org/people/kijjaz/sounds/856405/ |
| `public/audio/music/menu.mp3` | 573972 | A ride through chinese valley | neolein | CC0 1.0 | https://freesound.org/people/neolein/sounds/573972/ |
| `public/audio/music/morning.mp3` | 521367 | blossom valley in paradise | neolein | CC0 1.0 | https://freesound.org/people/neolein/sounds/521367/ |
| `public/audio/music/noon.mp3` | 664200 | Karst mountains | neolein | CC0 1.0 | https://freesound.org/people/neolein/sounds/664200/ |
| `public/audio/music/monsoon.mp3` | 472707 | guzheng solo | neolein | CC0 1.0 | https://freesound.org/people/neolein/sounds/472707/ |
| `public/audio/music/night.mp3` | 840945 | Solemn Asian String Melody Loop (Wind, Water, Wood) | CVLTIV8R | CC0 1.0 | https://freesound.org/people/CVLTIV8R/sounds/840945/ |
| `public/audio/music/festival.mp3` | 846021 | Lion Dance Drum Rythm - Chinese New Year 2026 | ivolipa | CC0 1.0 | https://freesound.org/people/ivolipa/sounds/846021/ |
| `public/audio/voice/voice-female.mp3` | 800349 | Female Gibberish | cloyen | CC0 1.0 | https://freesound.org/people/cloyen/sounds/800349/ |
| `public/audio/voice/voice-male.mp3` | 817526 | Man going crazy. gibberish talk | Lancemartin | CC0 1.0 | https://freesound.org/people/Lancemartin/sounds/817526/ |

Music for each mood: `menu`, `morning`, `noon` and `monsoon` use guzheng pieces by neolein, `night` uses a string loop by CVLTIV8R, and `festival` uses a lion dance drum recording by ivolipa.

## UI components

The rolling money counter (`src/ui/counter.ts`), the toast status icons (`src/ui/toast.ts`) and the gooey Keyboard/Touch switch (`src/ui/gooey.ts`) are vanilla TypeScript ports of the AnimatedCounter, Toast and GooeyNav components from [Rare UI](https://rareui.com) by Swami Malode, used under the MIT + Commons Clause + Attribution license. The license and copyright notice are kept in `src/ui/LICENSE-rareui.txt`.

## Engine and tools

- [three.js](https://threejs.org) (MIT) for rendering.
- Characters and bikes are built by our own script in [Blender](https://www.blender.org).
- The cover, portraits, faces, shopfronts and level posters are original designs for this game, generated with Google Gemini from the prompts in `tools/art/generate.py`.

## Fonts

- [Bungee](https://fonts.google.com/specimen/Bungee) by David Jonathan Ross, SIL Open Font License 1.1 (`public/fonts/OFL-Bungee.txt`).
- [Be Vietnam Pro](https://fonts.google.com/specimen/Be+Vietnam+Pro) by Lâm Bảo, Tony Le and ViệtAnh Nguyễn, SIL Open Font License 1.1 (`public/fonts/OFL-BeVietnamPro.txt`).
