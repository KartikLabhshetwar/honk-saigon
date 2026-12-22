# Honk Saigon

A browser arcade game about driving a xe ôm (Vietnamese motorbike taxi) through rush-hour Saigon. Pick up customers waving from the sidewalk, weave through swarms of scooters and cyclos, and drop them off before their patience runs out. Your shift lasts three minutes; earn as many đồng as you can.

Everything is procedural: the city, bikes, people, power lines and lanterns are built from Three.js primitives, and all sound comes from the Web Audio API. No external art or audio files.

## Controls

| Key | Action |
| --- | --- |
| W / ↑ | Throttle |
| A / D or ← / → | Steer |
| S / ↓ | Brake, then reverse |
| Space | Brake |
| H | Honk (nearby scooters move aside) |
| Enter | Start / restart |

Touch devices get on-screen buttons.

## How it plays

- Stop inside the orange ring next to a waving customer to pick them up.
- Follow the arrow, mini-map and green beacon to the destination, then stop inside the green ring.
- The meter (đồng hồ) grows with distance. Arrive early for a bigger tip.
- Crashes halve the tip and break your combo. Clean rides in a row raise the combo multiplier.
- Partway through the shift a tropical downpour hits: darker sky and a slick road.
- Your best shift is saved in `localStorage`.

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
