/** Photographs the street behind the start screen of every shift for the first moment of a visit, wide and upright. Usage: npx vite, then node tools/brand/stills.mjs http://localhost:5173/ [shifts, for example 0 7 10] */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const [url, ...only] = process.argv.slice(2);
const SHIFTS = only.length ? only.map(Number) : Array.from({ length: 11 }, (_, i) => i);
const SHAPES = [
  { suffix: '', port: 9334, view: { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false } },
  { suffix: '_tall', port: 9335, view: { width: 390, height: 844, deviceScaleFactor: 1.6, mobile: true } },
];
const OUT = new URL('../../public/art/still/', import.meta.url);
const QUALITY = 58;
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

mkdirSync(OUT, { recursive: true });
for (const { suffix, port, view } of SHAPES) {
  const profile = mkdtempSync(join(tmpdir(), 'honk-stills-'));
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--hide-scrollbars', '--mute-audio', 'about:blank']);
  try {
    const send = await connect(port);
    const run = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
    await send('Network.enable');
    await send('Network.setBlockedURLs', { urls: ['*clarity.ms*', '*googletagmanager.com*', '*databull-analytics*'] });
    if (view.mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await send('Emulation.setDeviceMetricsOverride', view);
    await send('Page.navigate', { url });
    for (let tries = 0; !(await run('!!window.game && !document.querySelector("#boot")')); tries++) {
      if (tries > 240) throw new Error('The game did not start');
      await sleep(250);
    }
    await run('document.querySelector("#overlay").style.visibility = "hidden"');
    for (const shift of SHIFTS) {
      await run(`game.choose(${shift})`);
      await sleep(2400);
      const { data } = await send('Page.captureScreenshot', { format: 'webp', quality: QUALITY });
      const picture = Buffer.from(data, 'base64');
      writeFileSync(new URL(`${shift}${suffix}.webp`, OUT), picture);
      console.log(`${shift}${suffix}.webp ${(picture.length / 1024).toFixed(0)} kB`);
    }
  } finally {
    chrome.kill();
    await sleep(300);
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}
process.exit(0);
