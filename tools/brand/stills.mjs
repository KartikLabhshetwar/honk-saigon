/** Photographs the street behind the start screen of every shift for the loading page, wide and upright, and films the first one with an ffmpeg that has libx264. Keeps one frame of the film for the share picture. Usage: npx vite, then node tools/brand/stills.mjs http://localhost:5173/ [shifts, for example 0 7 10] */
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const FFMPEG = process.env.FFMPEG ?? 'ffmpeg';
const [url, ...only] = process.argv.slice(2);
const SHIFTS = only.length ? only.map(Number) : Array.from({ length: 11 }, (_, i) => i);
const SHAPES = [
  { suffix: '', port: 9334, film: '960:540', view: { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false } },
  { suffix: '_tall', port: 9335, film: '480:1040', view: { width: 390, height: 844, deviceScaleFactor: 1.6, mobile: true } },
];
const OUT = new URL('../../public/art/still/', import.meta.url);
const QUALITY = 58;
/** The film: frames per second, frames before the first one, frames taken, and how many of them melt the end into the start. */
const [FPS, RUN_UP, FRAMES, BLEND] = [24, 30, 118, 14];
/** Lets the game run one frame at a time, however long it takes to draw one. */
const CLOCK = `(() => {
  let now = 0, held = false;
  const calls = [], frame = requestAnimationFrame.bind(window), time = performance.now.bind(performance);
  window.requestAnimationFrame = (f) => held ? calls.push(f) : frame((t) => held ? calls.push(f) : f(t));
  performance.now = () => held ? now : time();
  window.hold = () => { now = time(); held = true; };
  window.tick = async (ms) => { now += ms; for (const f of calls.splice(0)) f(now); await game.renderer.backend.device?.queue.onSubmittedWorkDone(); };
})()`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function page(port) {
  for (let attempt = 0; attempt < 50; attempt++) {
    const targets = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json(), () => []);
    const found = targets.find((t) => t.type === 'page');
    if (found) return found.webSocketDebuggerUrl;
    await sleep(200);
  }
  throw new Error('Chrome did not come up');
}

async function connect(port) {
  const ws = new WebSocket(await page(port));
  await new Promise((resolve) => ws.addEventListener('open', resolve, { once: true }));
  let id = 0;
  const waiting = new Map();
  ws.addEventListener('message', ({ data }) => {
    const { id: of, result, error } = JSON.parse(data);
    waiting.get(of)?.(result ?? Promise.reject(new Error(error.message)));
    waiting.delete(of);
  });
  return (method, params = {}) => new Promise((resolve) => {
    waiting.set(++id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });
}

/** Films the start of the first shift as a loop, and photographs the frame that it starts with. */
async function film(run, shoot, name, size) {
  const folder = mkdtempSync(join(tmpdir(), 'honk-film-'));
  const last = FRAMES - BLEND;
  await run('hold(); 0');
  await sleep(300);
  await run('game.view.grain.value = 0; game.strollOut(); 0');
  for (let i = -RUN_UP; i < FRAMES; i++) {
    await run(`tick(${1000 / FPS})`);
    if (i >= 0) writeFileSync(join(folder, `${i}.png`), await shoot('png'));
    if (i !== last) continue;
    writeFileSync(new URL(`${name}.webp`, OUT), await shoot('webp', QUALITY));
    if (name === '0') writeFileSync(new URL('street.jpg', import.meta.url), await shoot('jpeg', 90));
  }
  const loop = `[0]trim=end_frame=${BLEND}[end];[1]split[a][b];[a]trim=end_frame=${BLEND}[start];[b]trim=start_frame=${BLEND}:end_frame=${last},setpts=PTS-STARTPTS[rest];[end][start]blend=all_expr='A+(B-A)*(N+0.5)/${BLEND}'[melt];[melt][rest]concat,scale=${size}:flags=lanczos,format=yuv420p`;
  const from = (first) => ['-framerate', FPS, '-start_number', first, '-i', join(folder, '%d.png')];
  execFileSync(FFMPEG, ['-loglevel', 'error', '-y', ...from(last), ...from(0), '-filter_complex', loop, '-c:v', 'libx264', '-preset', 'veryslow', '-crf', '33', '-tune', 'film', '-movflags', '+faststart', new URL(`${name}.mp4`, OUT).pathname].map(String));
  rmSync(folder, { recursive: true });
}

mkdirSync(OUT, { recursive: true });
for (const { suffix, port, view, film: size } of SHAPES) {
  const profile = mkdtempSync(join(tmpdir(), 'honk-stills-'));
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--hide-scrollbars', '--mute-audio', 'about:blank']);
  try {
    const send = await connect(port);
    const run = async (expression) => {
      const { result, exceptionDetails: fault } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (fault) throw new Error(fault.exception?.description ?? fault.text);
      return result.value;
    };
    const shoot = async (format, quality) => Buffer.from((await send('Page.captureScreenshot', { format, quality })).data, 'base64');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setBlockedURLs', { urls: ['*clarity.ms*', '*googletagmanager.com*', '*databull-analytics*'] });
    if (view.mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await send('Emulation.setDeviceMetricsOverride', view);
    await send('Page.addScriptToEvaluateOnNewDocument', { source: CLOCK });
    await send('Page.navigate', { url });
    for (let tries = 0; !(await run('!!window.game && !document.querySelector("#boot")')); tries++) {
      if (tries > 240) throw new Error('The game did not start');
      await sleep(250);
    }
    await run('document.querySelector("#overlay").style.visibility = "hidden"');
    await sleep(9000);
    for (const shift of [...SHIFTS].sort((a, b) => b - a)) {
      const name = `${shift}${suffix}`;
      await run(`game.choose(${shift}); 0`);
      await sleep(2400);
      if (shift) writeFileSync(new URL(`${name}.webp`, OUT), await shoot('webp', QUALITY));
      else await film(run, shoot, name, size);
      console.log(shift ? name : `${name} and its film`);
    }
  } finally {
    chrome.kill();
    await sleep(300);
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}
process.exit(0);
