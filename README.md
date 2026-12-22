# Honk Saigon

**Play it now: https://honk-saigon.kartik-labhshetwar.workers.dev**

A browser arcade game about driving a xe ôm (Vietnamese motorbike taxi) through rush-hour Saigon. Pick up customers waving from the sidewalk, weave through swarms of scooters and cyclos, and drop them off before their patience runs out. Clear five shifts across a day and night in the city, earning as many đồng as you can.

The city is procedural. Characters and bikes are modelled in Blender by a script in `tools/blender/` and exported as glTF; portraits are rendered by the same script. All sound and music come from the Web Audio API.

## Controls

| Keyboard | Touch | Action |
| --- | --- | --- |
| W / ↑ | GAS | Throttle |
| A / D or ← / → | ◀ ▶ | Steer |
| S / ↓ | | Brake, then reverse |
| Space | BRAKE | Brake |
| H | HONK | Honk (nearby scooters move aside) |
| Esc / P | II | Pause |
| M | Sound button | Mute |
| Enter | Tap | Confirm in menus |

The game plays in landscape or portrait on phones; touch controls appear automatically on touch screens.

## How it plays

- Five levels: Morning Commute, Lunch Rush, Monsoon Hour, Neon Night and Festival Eve. Each has its own time limit, earnings goal, traffic density, weather and music.
- Reach the goal to clear a level and unlock the next one. 1.5x the goal earns 2 stars, 2x earns 3 stars. Progress and best scores are saved in `localStorage`.
- Stop inside the orange ring next to a waving customer to pick them up. Follow the arrow, mini-map and green beacon to the destination, then stop inside the green ring.
- The meter grows with distance. Arrive early for a bigger tip. Crashes cut the tip and break your combo; clean rides in a row raise the combo multiplier.
- Pass close to traffic at speed for Near Miss cash.
- Six regular customers, each with a face, a personality and their own lines: Aunty Lan the street-food vendor, Minh the late student, Mr. Hoang the office manager, Grandma Tu, Priya the backpacker from Pune and Chef Bao with a pot of pho. Thrill seekers tip more for near misses and honks; nervous riders hate them.

## Music and sound

Music, sound effects, street ambience and passenger voices are CC0 (public domain) recordings from Freesound: guzheng and string pieces for each mood, lion dance drums for the festival level, a real scooter horn and engine, Saigon-style traffic and rain loops. Passenger reactions are short pitched gibberish grains, different per persona. Files are trimmed, looped and normalised by `tools/audio/build.py`. Every file, author and license is listed in [CREDITS.md](CREDITS.md).

## Development

```bash
npm install
npm run dev
npm run build
```

`npm run build` type-checks with `tsc` and writes a static bundle to `dist/`.

## Deploy to Cloudflare

The game is a static site, so it runs on Cloudflare Workers static assets (`wrangler.jsonc` points at `dist/`):

```bash
npm run deploy
```

That builds and runs `npx wrangler deploy` (you will be asked to log in to Cloudflare the first time). Cloudflare Pages also works: build command `npm run build`, output directory `dist`.

## Tech

- Vite + TypeScript
- Three.js `WebGPURenderer` from `three/webgpu`, which falls back to WebGL 2 automatically
- Instanced meshes for buildings, traffic, props and rain

## License

Apache-2.0. Copyright 2026 Kartik Labhshetwar.
