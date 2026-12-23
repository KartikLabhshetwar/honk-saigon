/** Captures gameplay screenshots into public/screenshots/ by driving the built game in headless Chrome over CDP. Usage: npm run build && npx vite preview --port 4180, then node tools/brand/screenshots.mjs */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = process.env.BASE ?? 'http://localhost:4180/';
const PORT = 9333;
const OUT = new URL(process.env.OUT ?? '../../public/screenshots/', import.meta.url);
const WIDTH = Number(process.env.WIDTH ?? 1600);
const HEIGHT = Number(process.env.HEIGHT ?? 900);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function connect() {
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = targets.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(200);
  }
  throw new Error('Chrome DevTools endpoint did not come up');
}

function client(url) {
  const ws = new WebSocket(url);
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
    }
  });
  const ready = new Promise((resolve) => ws.addEventListener('open', resolve, { once: true }));
  const send = async (method, params = {}) => {
    await ready;
    return new Promise((resolve, reject) => {
      pending.set(++id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  };
  return { send, close: () => ws.close() };
}

const KEYS = {
  Enter: { code: 'Enter', keyCode: 13 },
  ArrowUp: { code: 'ArrowUp', keyCode: 38 },
  ArrowLeft: { code: 'ArrowLeft', keyCode: 37 },
  ArrowRight: { code: 'ArrowRight', keyCode: 39 },
  ArrowDown: { code: 'ArrowDown', keyCode: 40 },
  h: { code: 'KeyH', keyCode: 72 },
};

const key = (cdp, type, name) =>
  cdp.send('Input.dispatchKeyEvent', { type, key: name, code: KEYS[name].code, windowsVirtualKeyCode: KEYS[name].keyCode });

async function tap(cdp, name) {
  await key(cdp, 'keyDown', name);
  await sleep(60);
  await key(cdp, 'keyUp', name);
}

async function hold(cdp, name, ms) {
  await key(cdp, 'keyDown', name);
  await sleep(ms);
  await key(cdp, 'keyUp', name);
}

async function shoot(cdp, name) {
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: Boolean(process.env.FULL) });
  writeFileSync(new URL(`${name}.png`, OUT), Buffer.from(data, 'base64'));
  console.log(`wrote ${new URL(`${name}.png`, OUT).pathname}`);
}

const scenarios = JSON.parse(process.env.SCENARIOS ?? '[]');

mkdirSync(OUT, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), 'honk-shots-'));
const chrome = spawn(CHROME, [
  '--headless=new',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`,
  `--window-size=${WIDTH},${HEIGHT}`,
  '--enable-unsafe-webgpu',
  '--autoplay-policy=no-user-gesture-required',
  '--hide-scrollbars',
  'about:blank',
]);
try {
  const cdp = client(await connect());
  await cdp.send('Page.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: WIDTH < 600 });
  for (const scenario of scenarios) {
    await cdp.send('Runtime.evaluate', { expression: `localStorage.clear(); ${scenario.storage ?? ''}` }).catch(() => {});
    await cdp.send('Page.navigate', { url: BASE + (scenario.query ?? '') });
    await sleep(scenario.load ?? 4000);
    await cdp.send('Runtime.evaluate', { expression: scenario.storage ?? '' });
    if (scenario.storage) {
      await cdp.send('Page.reload');
      await sleep(scenario.load ?? 4000);
    }
    for (const step of scenario.steps) {
      if (step.tap) await tap(cdp, step.tap);
      if (step.hold) await hold(cdp, step.hold, step.ms);
      if (step.wait) await sleep(step.wait);
      if (step.eval) await cdp.send('Runtime.evaluate', { expression: step.eval });
    }
    await shoot(cdp, scenario.name);
  }
  cdp.close();
} finally {
  chrome.kill();
}
