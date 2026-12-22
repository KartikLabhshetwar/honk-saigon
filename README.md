# Honk Saigon

**Play it now: https://honksaigon.fun**

A browser arcade game about driving a motorbike taxi (called a "xe om" in Vietnam) through rush-hour Saigon. Pick up customers waving from the sidewalk, weave through swarms of scooters and cyclos, and drop them off before their patience runs out. Clear five shifts across a day and night in the city, earning as much Vietnamese dong (VND) as you can. Money is shown as "12,000 VND"; 1,000 VND is roughly 3 Indian rupees.

The city is procedural. Characters and bikes are modelled in Blender by a script in `tools/blender/` and exported as glTF; portraits are rendered by the same script. All sound and music come from the Web Audio API.

## Controls

| Keyboard | Touch | Action |
| --- | --- | --- |
| W / ↑ | Gas (right thumb) | Throttle |
| A / D or ← / → | Left / Right (left thumb) | Steer |
| S / ↓ | Brake (hold) | Brake, then reverse |
| Space | Brake | Brake |
| H | Honk | Honk (nearby scooters move aside) |
| Esc / P | Pause button | Pause |
| M | Sound button | Mute |
| Enter | Tap | Confirm in menus |

The game plays in landscape or portrait on phones. Touch controls with icons and labels appear automatically on touch screens, and a controls legend shows during the countdown (keyboard keys on desktop, thumb hints on touch). How to play has a Keyboard and Touch switch with every control.

## How it plays

- Five levels: Morning Commute, Lunch Rush, Monsoon Hour, Neon Night and Festival Eve. Each has its own time limit, earnings goal, traffic density, weather and music.
- Reach the goal to clear a level and unlock the next one. 1.5x the goal earns 2 stars, 2x earns 3 stars. Progress and best scores are saved in `localStorage`.
- A 3D chevron floats ahead of your bike and points at the target: orange for the next customer, green for the drop-off. When the target is off screen, a pin on the screen edge points at it with the distance. Stop inside the orange ring to pick up, then follow the green arrow, mini-map and beacon and stop inside the green ring.
- The meter grows with distance. Arrive early for a bigger tip. Crashes cut the tip and break your combo; clean rides in a row raise the combo multiplier.
- Pass close to traffic at speed for Near Miss cash.
- Riders you crash into swerve out of your way and drive on, so even a pile-up never leaves you stuck. The crash still costs you the tip.
- Six regular customers, each with a face, a personality and their own lines: Aunty Lan the street-food vendor, Minh the late student, Mr. Hoang the office manager, Grandma Tu, Priya the backpacker from Pune and Chef Bao with a pot of pho. Thrill seekers tip more for near misses and honks; nervous riders hate them.

## Music and sound

Music, sound effects, street ambience and passenger voices are CC0 (public domain) recordings from Freesound: guzheng and string pieces for each mood, lion dance drums for the festival level, a real scooter horn and engine, Saigon-style traffic and rain loops. Passenger reactions are short pitched gibberish grains, different per persona. Files are trimmed, looped and normalised by `tools/audio/build.py`. Every file, author and license is listed in [CREDITS.md](CREDITS.md).

## UI

The rolling money counter, the toast status icons and the gooey Keyboard/Touch switch are vanilla TypeScript ports of components from [Rare UI](https://rareui.com) by Swami Malode (MIT + Commons Clause + Attribution, see `src/ui/LICENSE-rareui.txt`). Rare UI ships React + Tailwind + Motion components; the game has no UI framework, so the look and behaviour were ported to plain DOM and CSS to keep the bundle lean.

## Development

```bash
npm install
npm run dev
npm run build
```

`npm run build` type-checks with `tsc` and writes a static bundle to `dist/`. `npm run check` runs a headless traffic self-check: it boxes the bike in with riders and asserts it can drive out.
`npm test` checks the Worker's content negotiation and 404s, the no-JavaScript homepage text, the JSON-LD and the agent files (`llms.txt`, `robots.txt`, `sitemap.xml`).

The logo mark is `public/favicon.svg`. `tools/brand/build.sh` renders the share image (`og.png`), the logo lockup (`logo.png`), the Apple touch icon and `favicon.ico` from it with headless Chrome, `rsvg-convert` and Pillow.

## Deploy to Cloudflare

The game is a static site, so it runs on Cloudflare Workers static assets:

```bash
npm run deploy
```

That builds and deploys two Workers with Wrangler (you will be asked to log in to Cloudflare the first time):

- `honk-saigon` (`wrangler.jsonc`) serves `dist/` on the `honksaigon.fun` custom domain and on workers.dev. Its Worker (`worker/index.js`) runs first on `/`: a request with `Accept: text/markdown` gets `public/index.md` as `text/markdown`, everything else gets the game. Unknown paths return a real 404, in Markdown for agents that ask for it.
- `honk-saigon-www` (`redirect/wrangler.jsonc`) runs on `www.honksaigon.fun` and sends every request to the same path on `https://honksaigon.fun` with a 301.

Cloudflare Pages also works: build command `npm run build`, output directory `dist`.

## Tech

- Vite + TypeScript
- Three.js `WebGPURenderer` from `three/webgpu`, which falls back to WebGL 2 automatically
- Instanced meshes for buildings, traffic, props and rain

## License

Apache-2.0. Copyright 2026 Kartik Labhshetwar ([X @code_kartik](https://x.com/code_kartik)
