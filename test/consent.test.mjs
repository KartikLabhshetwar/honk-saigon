import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const TRACKERS = /googletagmanager|clarity\.ms|databull-analytics/;

/** Runs consent.js in a page that has these cookies and this saved answer. */
function visit({ saved = null, signal = false, cookies = '' } = {}) {
  const page = { loaded: [], wiped: new Set(), saved, reloads: 0 };
  let click;
  const document = {
    head: { appendChild: (script) => page.loaded.push(script.src) },
    createElement: () => ({ setAttribute() {} }),
    querySelectorAll: () => [],
    querySelector: () => null,
    addEventListener: (_, listener) => (click = listener),
    get cookie() {
      return cookies;
    },
    set cookie(value) {
      assert.match(value, /max-age=0/);
      page.wiped.add(value.split('=')[0]);
    },
  };
  const window = {};
  const localStorage = { getItem: () => page.saved, setItem: (_, value) => (page.saved = value) };
  runInNewContext(read('public/consent.js'), { window, document, localStorage, navigator: { globalPrivacyControl: signal }, location: { hostname: 'honksaigon.fun', reload: () => page.reloads++ } });
  page.answer = (choice) => click({ target: { closest: () => ({ getAttribute: () => choice }) } });
  page.question = window.consent.question;
  return page;
}

test('no page loads a tracker by itself', () => {
  const pages = ['index.html', ...readdirSync(new URL('public/', root), { recursive: true }).filter((name) => name.endsWith('.html')).map((name) => `public/${name}`)];
  for (const path of pages) {
    assert.doesNotMatch(read(path), TRACKERS, path);
    assert.match(read(path), /<script defer src="\/consent\.js"><\/script>/, path);
  }
});

test('trackers wait for a yes, and cookies from before are wiped', () => {
  const page = visit({ cookies: '_ga=1; _clck=2; datacheap_visitor_id=3' });
  assert.deepEqual(page.loaded, []);
  assert.deepEqual([...page.wiped], ['_ga', '_clck', 'datacheap_visitor_id']);
  assert.match(page.question(), /data-consent="no"[\s\S]*data-consent="yes"/);
  page.answer('yes');
  assert.equal(page.loaded.length, 3);
  assert.ok(page.loaded.every((src) => TRACKERS.test(src)));
  page.answer('yes');
  assert.equal(page.loaded.length, 3);
  assert.equal(page.question(), '');
});

test('a no is kept, and taking a yes back wipes and reloads', () => {
  const page = visit();
  page.answer('no');
  assert.deepEqual([page.saved, page.loaded.length, page.reloads], ['no', 0, 0]);
  assert.equal(visit({ saved: 'no' }).question(), '');
  const back = visit({ saved: 'yes', cookies: '_ga=1' });
  assert.equal(back.loaded.length, 3);
  back.answer('no');
  assert.deepEqual([back.saved, back.reloads, [...back.wiped]], ['no', 1, ['_ga']]);
});

test('Global Privacy Control means no until somebody says yes', () => {
  assert.deepEqual([visit({ signal: true }).loaded.length, visit({ signal: true }).question()], [0, '']);
  assert.equal(visit({ signal: true, saved: 'yes' }).loaded.length, 3);
});
