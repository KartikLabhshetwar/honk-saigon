import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import worker, { negotiate } from '../worker/index.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const indexHtml = read('index.html');
const indexMd = read('public/index.md');

const env = {
  ASSETS: {
    async fetch(request) {
      const { pathname } = new URL(request.url);
      if (pathname === '/') return new Response(indexHtml, { headers: { 'Content-Type': 'text/html' } });
      if (pathname === '/index.md') return new Response(indexMd, { headers: { 'Content-Type': 'application/octet-stream' } });
      return new Response('missing', { status: 404 });
    },
  },
};

const get = (path, accept, method = 'GET') =>
  worker.fetch(new Request(`https://honksaigon.fun${path}`, { method, headers: accept ? { Accept: accept } : {} }), env);

const appText = () =>
  indexHtml
    .match(/<main class="about">([\s\S]*?)<\/main>/)[1]
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

test('negotiate follows the acceptmarkdown.com test vectors', () => {
  const vectors = [
    ['text/markdown', 'text/markdown'],
    ['text/markdown, text/html;q=0.8', 'text/markdown'],
    ['text/markdown, text/html, */*', 'text/markdown'],
    ['text/markdown, */*', 'text/markdown'],
    ['*/*, text/markdown', 'text/markdown'],
    ['*/*, text/html', 'text/html'],
    ['text/html, text/markdown', 'text/html'],
    ['text/html;q=1.0, text/markdown;q=0.5', 'text/html'],
    ['text/markdown;q=0, text/html', 'text/html'],
    ['text/markdown;q=0', null],
    [null, 'text/html'],
    ['*/*', 'text/html'],
    ['text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'text/html'],
  ];
  for (const [accept, expected] of vectors) assert.equal(negotiate(accept), expected, `Accept: ${accept}`);
});

test('homepage serves Markdown with Vary: Accept when asked', async () => {
  const res = await get('/', 'text/markdown');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Content-Type'), 'text/markdown; charset=utf-8');
  assert.equal(res.headers.get('Vary'), 'Accept');
  assert.match(await res.text(), /^# Honk Saigon/);
});

test('homepage keeps serving HTML to browsers, with Vary: Accept', async () => {
  for (const accept of ['text/html', null, '*/*']) {
    const res = await get('/', accept);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('Content-Type'), /^text\/html/);
    assert.equal(res.headers.get('Vary'), 'Accept');
    assert.match(await res.text(), /<div id="app">/);
  }
});

test('homepage returns 406 when neither HTML nor Markdown is acceptable', async () => {
  const res = await get('/', 'text/markdown;q=0');
  assert.equal(res.status, 406);
  assert.equal(res.headers.get('Vary'), 'Accept');
});

test('unknown paths return a real 404 with a Markdown body for agents', async () => {
  const res = await get('/some-path-that-does-not-exist', 'text/markdown');
  assert.equal(res.status, 404);
  assert.equal(res.headers.get('Content-Type'), 'text/markdown; charset=utf-8');
  const body = await res.text();
  assert.ok(body.length >= 20);
  assert.match(body, /\/llms\.txt/);
  assert.match(body, /\/sitemap\.xml/);
});

test('unknown paths return a 404 HTML page for browsers and other clients', async () => {
  for (const accept of ['text/html', null, 'application/json']) {
    const res = await get('/nope/deeper', accept);
    assert.equal(res.status, 404);
    assert.equal(res.headers.get('Content-Type'), 'text/html; charset=utf-8');
    assert.match(await res.text(), /404 Not Found/);
  }
  const head = await get('/nope', 'text/markdown', 'HEAD');
  assert.equal(head.status, 404);
  assert.equal(await head.text(), '');
});

test('homepage raw HTML carries meaningful content without JavaScript', () => {
  assert.match(indexHtml, /<div id="app"><\/div>/, 'main.ts empties #app, so the page text must live outside it to survive rendering');
  const text = appText();
  assert.ok(text.length >= 500, `only ${text.length} chars in #app`);
  const headings = [...indexHtml.matchAll(/<h([1-6])\b/g)].map((m) => Number(m[1]));
  assert.equal(headings.filter((h) => h === 1).length, 1);
  assert.equal(headings[0], 1);
  headings.slice(1).forEach((h, i) => assert.ok(h <= headings[i] + 1, `heading h${h} skips a level`));
});

test('homepage JSON-LD describes the game with terms that appear on the page', () => {
  const blocks = [...indexHtml.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  assert.equal(blocks.length, 1);
  const data = JSON.parse(blocks[0][1]);
  assert.equal(data['@context'], 'https://schema.org');
  assert.equal(data['@type'], 'VideoGame');
  assert.equal(data.name, 'Honk Saigon');
  assert.equal(data.url, 'https://honksaigon.fun/');
  assert.ok(data.description.length > 50);
  assert.equal(data.offers.price, '0');
  const page = appText().toLowerCase();
  for (const term of data.keywords.split(',').map((k) => k.trim().toLowerCase())) {
    assert.ok(page.includes(term), `keyword "${term}" is not on the page`);
  }
});

test('machine-readable files follow their formats', () => {
  const llms = read('public/llms.txt');
  assert.match(llms, /^# Honk Saigon\n\n> \S/);
  assert.match(llms, /^## Docs$/m);
  assert.match(llms, /^- \[.+\]\(https:\/\/honksaigon\.fun\/index\.md\)/m);
  assert.equal(llms.match(/^# /gm).length, 1);
  const lists = llms.slice(llms.indexOf('\n## '));
  for (const line of lists.split('\n').filter((l) => l && !l.startsWith('## '))) {
    assert.match(line, /^- \[[^\]]+\]\(https:\/\/[^)\s]+\)(: .+)?$/, `bad llms.txt list line: ${line}`);
  }
  assert.match(indexMd, /^# Honk Saigon/);
  assert.match(read('public/robots.txt'), /^Sitemap: https:\/\/honksaigon\.fun\/sitemap\.xml$/m);
  assert.match(read('public/sitemap.xml'), /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">\s*<url>\s*<loc>https:\/\/honksaigon\.fun\/<\/loc>\s*<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
});
