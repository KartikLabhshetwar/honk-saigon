# Honk Saigon

![Honk Saigon: a motorbike taxi rider in a green jacket heads up a Saigon street into the low sun](public/og.jpg)

**Play it now: https://honksaigon.fun**

A browser arcade game about driving a motorbike taxi (called a "xe om" in Vietnam) through rush-hour Saigon. Pick up customers waving from the sidewalk, weave through swarms of scooters and cyclos, and drop them off before their patience runs out. Clear ten shifts, from a quiet morning commute to a blackout, earning as much Vietnamese dong (VND) as you can. Money is shown as "12,000 VND"; 1,000 VND is roughly 3 Indian rupees.

The city is procedural. People, motorbikes, houses, shops and street life are 3D models that the scripts in `tools/models/` build from openly licensed sources: photographed heads from Microsoft Rocketbox, MakeHuman bodies and clothes, and photo scans, photo surfaces and photo skies from Poly Haven. The portraits are stills of those models. Sounds and music are recordings, mixed live with the Web Audio API.

## Controls

| Keyboard | Touch | Action |
| --- | --- | --- |
| W / ↑ | Gas (right thumb) | Throttle |
| A / D or ← / → | Left / Right (left thumb) | Steer |
| S / ↓ | | Brake, then reverse |
| Space | Brake, hold to reverse (right thumb) | Brake hard |
| Shift | Boost (right thumb) | Boost, once it is full |
| H | Honk (right thumb) | Honk (scooters ahead move aside) |
| Esc / P | Pause button | Pause |
| M | Sound button | Mute |
| Enter | Tap | Confirm in menus |

The game plays in landscape or portrait on phones. Touch controls with icons and labels appear automatically on touch screens, and a controls legend shows at the start of a shift (keyboard keys on desktop, thumb hints on touch). How to play lists every control for both.

## How it plays

Ten levels, each with its own time limit, earnings goal, traffic density, weather, sky and street sounds. The last five also have a rule that no other level has.

| Level | Time | Goal | What is special |
| --- | --- | --- | --- |
| Morning Commute | 1:45 | 75,000 VND | Light traffic and patient customers |
| Lunch Rush | 2:10 | 145,000 VND | Dense midday traffic |
| Monsoon Hour | 2:10 | 140,000 VND | Rain, slippery roads and a flooded street |
| Neon Night | 2:35 | 210,000 VND | Wet roads at night and a police checkpoint |
| Festival Eve | 2:35 | 255,000 VND | A lion dance and a storm in the middle of the shift |
| Golden Hour | 2:30 | 230,000 VND | Khoa, a rival, rides for the same customers. Be there first for a bounty |
| Flower Market | 2:30 | 270,000 VND | Red envelopes with lucky money hang along your way, five in a row pay extra |
| Typhoon Warning | 2:30 | 220,000 VND | Gusts push everybody across the street, holding your line pays. Streets flood |
| Football Night | 2:40 | 330,000 VND | Fans pay for your honk, and fares pay double for a while after a goal |
| Blackout | 2:45 | 280,000 VND | No street lamps or shop lights until you reach the goal |

- Reach the goal to clear a level and unlock the next one. 1.5x the goal earns 2 stars, 2x earns 3 stars. The game celebrates every star during the ride, with confetti and by night with fireworks. Progress and best scores are saved in `localStorage`.
- A road sign at the top of the screen says where to turn, into which street and how far it is: amber on the way to a customer, blue on the way to a regular who called you, green on the way to the drop-off. White arrows on the road mark the lane before each corner. Stop inside the ring to pick up or drop off. A stop right in the middle is a perfect stop and pays 3,000 VND.
- The whole city is open. It has no walls and no edge. Take any street, cut through parks, squares and alleys, and reach a customer or a drop-off from any side. The road sign plans the way again from wherever you are.
- Your driver waits while a customer climbs on or off. The shift clock stands still for that moment.
- The meter grows with distance. Arrive early for a bigger tip. Crashes cut the tip and break your combo; clean rides in a row raise the combo multiplier.
- Pass close to traffic at speed for Near Miss cash. Near misses within about 2 seconds chain up to x5 into a pot that pays out when the chain ends; a crash loses the pot.
- Near misses, perfect stops, jumps and drop-offs fill the boost. A full boost gives almost 3 seconds of extra speed.
- Ramps stand in the middle of some streets, in the same places on every level. A jump pays cash, and more for every rider you fly over.
- Early drop-offs add 5 to 15 seconds to the shift clock.
- Riders you crash into swerve out of your way and drive on, so even a pile-up never leaves you stuck. The crash still cuts your tip.
- Six regular customers, each with a face, a personality and their own lines: Aunty Lan the street-food vendor, Minh the late student, Mr. Hoang the office manager, Grandma Tu, Priya the backpacker from Pune and Chef Bao with a pot of pho. Thrill seekers tip more for near misses and honks; nervous riders hate them.
- Contacts book: each regular has a 5-chapter story told one chapter per ride, sometimes calls you for a ride with a bigger tip, and gives a perk once you reach their top stage.
- About two rides in five come with a wish: Rush (about half the time, double tip), Fragile (a crash ruins the tip), Two stops, Thrill (three near misses or jumps for a double tip) or Quiet (no honking, for a bigger tip).
- Each level has three challenges. The result screen shows how close you were to the next star, and during play the HUD shows your pace against your best run.
- Night Shift: an endless mode unlocked by clearing Festival Eve. Traffic and impatience keep rising; beat your best.
- Daily Shift: one seeded shift per day, the same for every player. It takes turns through the ten levels, with a goal 20% higher. Your first run counts, retries are practice, and a Share button copies your result and streak.
- Free Ride: the second button on every level you have opened. The street, weather, traffic and rule of that level stay, but there is no clock and no goal. The cash goes into your savings, and nothing counts for stars, challenges, best scores or the leaderboard.
- Leaderboard: one board for each level, the Night Shift and each Daily Shift. Anyone can read it. After a shift, type a name to put your score on it. There is no email and no password, and connecting an X account instead is optional. Before the first ride of a visit the game asks players without an account to connect X, and they can ride without it.
- Garage: every shift's earnings go into savings. Spend them on a louder horn, rain tires, a comfy seat, a tuned engine and paint colours.

## Sound

You hear the street, with quiet music under it. The sound effects, street recordings and voices come from Freesound and the Versilian Community Sample Library. They are CC0 (public domain), and one is CC BY 4.0. The music is by independent artists under CC BY 4.0 or CC0. It is not part of the Apache-2.0 code.

- Your engine is built from six loops of real single-cylinder engines at different revs. A small gearbox model turns speed and throttle into revs and load, so you hear three gears, coasting, the kick start and the idle.
- The nearest scooters, seven on a computer and four on a phone, each have an engine that you hear on its side and at its distance, with a slight Doppler shift. Five horns and a cyclo bell answer now and then.
- Every level has its own mix of long street recordings, most of them from Vietnam: a busy crossing, a morning market, birds, an evening crowd, people under an awning in the rain, insects after a storm, supporters after a match. Each one plays twice at the same time, with other seconds on the left than on the right, which makes it wide.
- People are heard from where they are beside the road: sellers with their calls, neighbours, children, a market, a café, a radio, football fans and, in a blackout, a generator. Up to three of them speak at a time, two on a phone, with pauses. `src/sound/voices.ts` takes a list of places with their kinds, and `placesAround` in `src/sound/places.ts` makes up that list until the city has its own.
- The lion dance drums and the police whistle come from where they happen, and rain, thunder, wind, spray and the flood come with the weather.
- The countdown, pick-ups, tips, near-miss chains, stars and results are played on a Vietnamese zither (đàn tranh).
- Every passenger has the voice of a real person: laughs, gasps, sighs and a few words, three to six takes for each mood and never the same one twice in a row. Aunty Lan speaks Vietnamese. A voice is fetched when its owner is the next customer.
- Six pieces of music share the start screen and the levels. The table in `src/sound/pieces.ts` holds each file, the length of its loop, a loudness trim and the key that the zither follows. To exchange a piece, put its MP3 into `public/audio/music`, change its line and its credit in CREDITS.md. The file has to go on for at least a third of a second after its loop.
- The game fetches only the piece it needs, about 1 MB, and only after the first click. The file stays packed in memory. The player unpacks nine seconds at a time and joins them on the exact sample. Two audio elements that take turns would be simpler, but Safari starts an element up to half a second late, so every loop would stumble. Music has a switch of its own beside the one for all sound, and it starts switched off if the browser asks to save data.
- The street and the music step back for voices, crashes and results. For a voice they mostly lose the tones that carry words, so the street does not pump. Passengers speak up in the rain. A limiter keeps the mix from clipping. The pause screen silences everything but its buttons.

`python3 tools/audio/build.py <raw_dir>` trims, loops and levels the files, all of them or only those whose names you add. It needs numpy, scipy and `ffmpeg` (set `FFMPEG` to use another one). Every file, author and license is listed in [CREDITS.md](CREDITS.md).

## UI

There is no UI framework. `src/hud.ts` draws the HUD, and every page is a small module in `src/ui/` that returns its HTML as a template string. Buttons carry `data-action`, and `onAction` in `src/main.ts` handles them. All of it is written for this game.

- **Pages.** `page()` in `src/ui/parts.ts` gives a page its back button, its title and one section that scrolls below them.
- **Garage and Contacts.** The bike, or the chosen regular, stands in the live street. `src/studio.ts` finds a free spot there and moves the camera to it. `npm run check` fails when something stands between the camera and them.
- **Keyboard.** Escape goes back. A row of buttons with `data-keys` also answers the arrow keys (`arrow()` in `src/hud.ts`). Every other key stays with the browser while a page is open (`holds()`), so Space presses a button and the arrows scroll. When a page is drawn again, the focus stays on the same control.
- **Credits.** `npm run check` fails when the author of a sound is in `CREDITS.md` but not on the Credits page.
- **Contrast.** Text on the street needs 4.5:1 against the real picture. Look at new text in Morning Commute, Golden Hour and Flower Market, the brightest levels.

## Development

```bash
npm install
npm run dev
npm run build
```

`npm run build` type-checks with `tsc` and writes a static bundle to `dist/`. `npm run check` runs the game's own checks without a browser: a pile-up never traps the bike, the rules for money, challenges, regulars and the Daily Shift hold, street events behave, jumps and boosts are the same on every frame rate, the rules of the last five levels work, routes keep to the roads, dust and spray settle, the engine goes through its gears without hunting, and every packed model has the parts the game needs. It also checks the motion code: hands stay on the bars, planted feet do not slide, nobody does the splits, and customers climb on and off without jumping.
`npm test` checks the leaderboard API and X sign-in against an in-memory database, the Worker's content negotiation and 404s, the no-JavaScript homepage text, the JSON-LD, the agent files (`llms.txt`, `robots.txt`, `sitemap.xml`), that every level table, star target and challenge in the texts matches `src/levels.ts` and `src/goals.ts`, that no page loads a tracker before a yes, how visits are counted, that every link and picture on the pages exists, and that every sound is shipped, credited and looped at its exact length.

### Art

`npm run assets` rebuilds everything in `public/models` and the pictures the game uses from `public/art`. It needs Python 3 with numpy, Pillow and SciPy, plus [Blender](https://www.blender.org) at `/Applications/Blender.app` (set `BLENDER` to use another one). It runs these scripts in order:

| Script | What it does |
| --- | --- |
| `tools/models/fetch.py` | Downloads the openly licensed sources into `tools/models/source` (about 900 MB, not committed) and takes the photographed heads apart in Blender |
| `tools/models/people.py` | The driver, the six regulars, traffic riders, pedestrians, the police and the festival band. `cast.py` says who wears what and whose face they have, `heads.py` sews the heads on |
| `tools/models/vehicles.py` | The motorbikes, the scooter and the cyclo |
| `tools/models/street.py` | House fronts and side walls, shops, trees, cables, street furniture and what `market.py` puts out for the New Year and for football nights |
| `tools/models/events.py` | The lions with their band, and the police checkpoint |
| `tools/models/first.py` | `first.glb.gz`, the simple shapes of all models in one small file. Run it again after you change any model |
| `tools/art/skies.py` | The skies and where their sun stands |
| `tools/art/surfaces.py` | Road, pavement and wall surfaces |
| `tools/art/small.py` | Half-size copies of all pictures in `public/art/small`. Run it again after you change any picture |

The portraits in `public/portraits` are stills taken from the game. Take them again after you change a face.

`tools/art/generate.py` and `tools/art/build.py` made the earlier painted art with Gemini. The game no longer uses that art. `build.py` also writes to `public/portraits`, so running it replaces the stills with the painted faces.

### Start

The loading page in `index.html` plays a four-second film of the first level, or shows a still of your own level when you come back. The small rider on the road below the name shows how much has loaded. When the street is ready, the name flies to the start screen and the film turns into the live street. After eight seconds the start screen comes anyway, and the rest loads behind it.

The first ride needs about 5 MB: the film, `first.glb.gz`, the half-size pictures and one sky. After that `src/later.ts` loads the detailed shapes and the full pictures and puts them in place one per frame. Phones keep the half-size pictures. `npm run check` fails when the simple files no longer match the full ones.

The film and the stills in `public/art/still` are taken from the running game. Take them again after you change how the street looks: run `npx vite`, then `node tools/brand/stills.mjs http://127.0.0.1:5173/`. The film needs an `ffmpeg` with libx264 (set `FFMPEG` to use another one).

### Motion

Every character is one skinned mesh on a 17-bone skeleton. `src/rig.ts` places hands and feet with two-bone IK. `src/motion.ts` moves bodies with damped springs, so hips follow the bike first, then the chest, head and arms. Traffic riders and pedestrians near the player are animated; those further away are drawn as instanced copies of the same people in a fixed pose.

### Look

`src/look.ts` holds the film look: low sun, haze, sky light from a photo, wet roads that mirror the houses, soft contact shadows, motion blur, bloom, colour grade and grain.
`src/quality.ts` is a ladder of ten steps, from the whole film look down to a plain picture that even a processor can draw. The game picks a first step for the machine, measures how long frames take and moves along the ladder while you play. It needs Chrome or Edge 94, Firefox 100, Safari 15.4 or anything newer, with WebGPU or WebGL 2. Where that is missing, a page says why the game cannot start and what helps.

Both the motion and the look were inspired by [Low Sun](https://claude.ai/artifact/Ad1AgixsAzWAp4y6p6zkCA) by @brandongalang. The code, models and pictures here are our own.

### Leaderboard

The Worker answers `/api/*` and `/auth/*` (`worker/api.js`) and stores players and scores in a Cloudflare D1 database (`worker/migrations`). To run it locally, build once, then use two terminals:

```bash
npx wrangler d1 migrations apply DB --local
npx wrangler dev
npm run dev
```

Vite sends `/api` and `/auth` to `wrangler dev` on port 8787. Without it, the game still plays and hides the online parts.

Players sign up with a name after a shift (`worker/names.js` holds the rules for names). The name belongs to the browser that saved it. One network can open ten accounts a minute (`ratelimits` in `wrangler.jsonc`). The game hides the leaderboard until `SESSION_SECRET` is set, and "Connect X" until both X secrets are set too. Put them in `.dev.vars` for local work (not committed). For X, add `ORIGIN=http://127.0.0.1:5173` there so X returns to the dev server, and open the game at that address, because X does not accept `localhost` callbacks:

- `SESSION_SECRET`: any long random string, for example from `openssl rand -hex 32`. Changing it signs everyone out.
- `X_CLIENT_ID` and `X_CLIENT_SECRET` (optional): from an app in the [X Developer Console](https://console.x.com) with OAuth 2.0 turned on, type "Web App", and the callback URLs `https://honksaigon.fun/auth/x/callback` and `http://127.0.0.1:5173/auth/x/callback`. X bills each profile read to the app, so the account needs credits.

The game asks X only for `tweet.read` and `users.read`, reads the player's name, handle and picture once, and does not keep the X access token. A player who connects X later keeps the scores saved under the name. Every player can delete their account and scores from the account screen. To take a name off the boards yourself, delete the player, and the scores go with it:

```bash
npx wrangler d1 execute DB --remote --command "DELETE FROM players WHERE name = 'the name'"
```

The server signs the start of every shift, checks that enough time has passed, caps the score for that time and accepts each shift once. This stops casual cheating. It does not stop someone who edits the game and waits out the clock.

### Privacy and play time

`public/consent.js` is the only place that loads Google Analytics (through Tag Manager), Microsoft Clarity and Databull. It does so after somebody says yes on the start screen, on the blog or on `/privacy/`. The answer stays in `localStorage`. Without a yes it wipes their cookies. The text of the privacy page is `content/privacy.md`. Change it whenever you change what the website stores or loads.

The game counts play time itself, without cookies and without knowing who plays. `src/visit.ts` adds up the seconds of a visit and the seconds of riding, and sends them to `POST /api/visit` when the page is hidden and after each shift. To see the last 14 days:

```bash
npm run plays
```

`npm run plays -- 30` shows 30 days. Look at the middle value first: one tab that stays open for hours moves the average but not the middle.

### Blog

Posts live in `content/blog/<slug>.md`, one Markdown file each, with a frontmatter block (`title`, `description`, `published`, optional `updated`, `image`, `imageAlt`). The body starts at `##`; the template renders the title as the H1. `npm run blog` (also run by `dev` and `build`) turns them into `public/blog/<slug>/index.html` and `index.md`, the blog index, `public/sitemap.xml` and the Blog section of `public/llms.txt`. Commit the generated files: `npm test` fails when they are stale. The stylesheet is `public/blog/blog.css`, and the 404 page in `worker/index.js` uses it too.

The logo is the driver of the game on the bike in front of a low sun (`public/favicon.svg`), and the name with a sun for its first "o" (`tools/brand/name.svg`). `tools/brand/build.sh` makes the share picture (`og.jpg`), both parts side by side (`logo.png`), the Apple touch icon and `favicon.ico` from them with headless Chrome, `rsvg-convert` and Pillow. `tools/brand/screenshots.mjs` drives the built game in headless Chrome over the DevTools protocol and saves gameplay shots to `public/screenshots/`: run `npx vite preview --port 4180`, then pass the shots as a `SCENARIOS` JSON list of key taps, holds, waits and `localStorage` seeds.

## Deploy to Cloudflare

The game runs on Cloudflare Workers static assets, with a D1 database for the leaderboard. Set the secrets once (the two for X are optional), then deploy:

```bash
npx wrangler secret put SESSION_SECRET
npx wrangler secret put X_CLIENT_ID
npx wrangler secret put X_CLIENT_SECRET
npm run deploy
```

The first deploy creates the `honk-saigon` D1 database and links it to the Worker. Every deploy applies new database migrations.

That builds and deploys two Workers with Wrangler (you will be asked to log in to Cloudflare the first time):

- `honk-saigon` (`wrangler.jsonc`) serves `dist/` on the `honksaigon.fun` custom domain and on workers.dev. Its Worker (`worker/index.js`) runs first on `/`, `/api/*` and `/auth/*`. On the homepage, a request with `Accept: text/markdown` gets `public/index.md` as `text/markdown`, everything else gets the game. Unknown paths return a real 404, in Markdown for agents that ask for it.
- `honk-saigon-www` (`redirect/wrangler.jsonc`) runs on `www.honksaigon.fun` and sends every request to the same path on `https://honksaigon.fun` with a 301.

Any static host also works for the game without the leaderboard: build command `npm run build`, output directory `dist`.

## Tech

- Vite + TypeScript
- Three.js `WebGPURenderer` from `three/webgpu`, which falls back to WebGL 2 automatically
- Instanced meshes for buildings, traffic, props and rain

## License

Apache-2.0. Copyright 2026 Kartik Labhshetwar ([X @code_kartik](https://x.com/code_kartik)). The sounds, music, models and pictures keep the licenses of their authors, which [CREDITS.md](CREDITS.md) lists.
