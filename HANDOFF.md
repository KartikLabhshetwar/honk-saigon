# Honk Saigon (working title: Xe Ôm Rush): handoff

**This is the plan from the first day, 22 December 2026, kept as a record.** [README.md](README.md) describes the game as it is now. The rules on originality and on code below still hold. These parts of the plan do not:

- The game uses pictures, models and recordings from outside. All of them are openly licensed and listed in [CREDITS.md](CREDITS.md).
- Players find their way with a road sign that names the streets and with rings on the road. The floating marker and the on-screen arrow are gone.
- The single shift became ten levels, each with its own clock and goal, plus Night Shift, Daily Shift and Free Ride.
- Every stretch goal is in the game: rain, a small map, sound and touch controls. The sounds are recordings, not oscillators.
- `src/` has grown far beyond the layout below.

Goal: ship a playable browser game in about one hour. Repo: https://github.com/KartikLabhshetwar/honk-saigon (Apache-2.0).

## Ground rules (read first)

- This is an **original** game. The owner pointed at Meter Down (meterdown.dhaiwat.com) as genre inspiration. Do **not** copy its code, bundle, assets, art, UI layout, text, name, or look. Do not scrape or decompile it. Design only from this document.
- Genre and mechanics (city driving, picking up and dropping off fares, a fare meter) are fair game. Everything you write and draw must be new.
- No external art or audio files. Build all geometry procedurally in Three.js and any sound with the Web Audio API.

## Concept

You ride a **xe ôm** (Vietnamese motorbike taxi) through a dense, Saigon-style street grid. Customers wave from the sidewalk. Pick them up, ride them to their destination before the timer runs out, and earn đồng. Thread through swarms of scooters, cyclo, street-food carts and crossings. Honk. Survive the rush hour.

Theme cues: Honda Cub-style bike, conical nón lá hats on some pedestrians, tangled overhead power lines, shophouse fronts in pastel yellow/teal/pink, red lanterns, plastic stools at street-food stalls, tropical rain that makes the road slick, motorbike swarms at intersections. Currency in VND (for example 35.000₫).

## Core loop (MVP, must ship)

1. Title screen: name, "Press Enter / Tap to start", controls.
2. Ride: third-person camera behind the bike. Arrow keys/WASD to steer and throttle, Space to brake, H to honk. Arcade handling with a small lean on turns.
3. City: procedural grid of blocks with roads, sidewalks and boxy shophouses. Ground plane plus instanced buildings so it stays fast.
4. Traffic: 40 to 80 AI scooters on lane paths (simple waypoint following on the grid), using InstancedMesh. Honking nudges nearby scooters aside.
5. Fares: one waiting customer at a time, marked with a floating marker. Stop near them to pick up. Show a destination marker plus an on-screen arrow pointing to it. Drop off by stopping inside the zone.
6. Meter and timer: HUD shows fare meter (grows with distance), time left, cash, and a combo for clean rides. Crashes cut the tip.
7. Game over when the shift clock (for example 3 minutes) ends: total earnings plus best score in localStorage. Restart.

## Stretch (only if MVP is done and verified)

- Rain event: darker sky, particles, lower grip.
- Mini-map.
- Engine and honk sounds through Web Audio oscillators.
- Mobile touch controls.

## Tech stack

- Vite + TypeScript, `three` from npm.
- Renderer: `WebGPURenderer` from `three/webgpu`. It falls back to WebGL2 by itself when WebGPU is missing. Check the current API with Context7 (`/mrdoob/three.js`) before writing renderer, material (`MeshStandardNodeMaterial` or plain materials) or `renderer.setAnimationLoop` / `await renderer.init()` code.
- No physics engine: use simple circle or AABB collision against cars and building blocks.
- HUD in plain HTML/CSS overlay above the canvas.

Suggested layout (keep it small):

```
index.html
src/main.ts        boot, renderer, loop, state machine (title/play/over)
src/city.ts        grid generation, buildings, props
src/bike.ts        player controller and camera
src/traffic.ts     AI scooters
src/fares.ts       customers, destinations, meter
src/hud.ts         DOM overlay
src/style.css
```

## Steps

1. `npm create vite@latest . -- --template vanilla-ts`, `npm i three`, `npm i -D @types/three`. Remove the Vite demo files.
2. Renderer, camera, light, ground and city grid on screen. Commit.
3. Player bike and controls plus camera follow. Commit.
4. Traffic. Commit.
5. Fares, meter, timer, HUD, game over. Commit.
6. Polish theme (colors, lanterns, wires, fog), then stretch items if time remains.
7. `README.md`: what the game is, controls, `npm run dev`, `npm run build`.
8. Verify: `npm run build` passes with no type errors; run `npm run dev` and play it in the browser preview (open, start, pick up a fare, drop it off, reach game over). Report what was and was not exercised.
9. Push to `main`.

## Code rules (from the owner)

- No code comments. One-line docstrings only when needed.
- Top-level imports only.
- No em-dashes in code or prose.
