import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildSite, imageSizes, loadPosts, parsePost, renderMarkdown, updateLlms } from '../tools/blog/build.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (path) => readFileSync(join(root, path), 'utf8');
const indexHtml = read('index.html');
const llmsTxt = read('public/llms.txt');

const source = (fields, body = '## Hello\n\nText.') =>
  `---\n${Object.entries(fields).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n${body}\n`;

const fields = {
  title: 'Riding at night',
  description: 'Neon, rain and the late shift.',
  published: '2026-12-20',
  updated: '2026-12-22',
  image: '/screenshots/neon.jpg',
  imageAlt: 'A scooter under neon signs',
};

const older = parsePost('riding-at-night.md', source(fields, '## Lights\n\nWatch the **neon**.\n\n![Rain on the road](/screenshots/rain.jpg)'));
const newer = {
  ...parsePost('first-shift.md', source({ ...fields, title: 'Your first shift', published: '2026-12-23', updated: '2026-12-23' })),
  imageSizes: { '/screenshots/neon.jpg': { width: 1600, height: 900 } },
};
const privacy = parsePost('privacy.md', read('content/privacy.md'));
const site = buildSite([older, newer], indexHtml, llmsTxt, privacy);

const ldBlocks = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));

test('renderMarkdown renders headings with unique anchor ids', () => {
  assert.equal(
    renderMarkdown('## Why play?\n\n### Phở and **bikes**\n\n## Why play?'),
    '<h2 id="why-play">Why play?</h2>\n<h3 id="pho-and-bikes">Phở and <strong>bikes</strong></h3>\n<h2 id="why-play-2">Why play?</h2>',
  );
});

test('renderMarkdown joins paragraph lines and applies inline styles', () => {
  assert.equal(
    renderMarkdown('One **bold** and *soft*\nline with `a<b>` code.\n\nTwo.'),
    '<p>One <strong>bold</strong> and <em>soft</em> line with <code>a&lt;b&gt;</code> code.</p>\n<p>Two.</p>',
  );
});

test('renderMarkdown renders unordered and ordered lists', () => {
  assert.equal(renderMarkdown('- one\n- two\n  wrapped'), '<ul><li>one</li><li>two wrapped</li></ul>');
  assert.equal(renderMarkdown('1. first\n2. second'), '<ol><li>first</li><li>second</li></ol>');
});

test('renderMarkdown marks only external links with rel="noopener"', () => {
  assert.equal(
    renderMarkdown('[home](/) [site](https://honksaigon.fun/blog/) [x](https://x.com/a?b=1&c=2)'),
    '<p><a href="/">home</a> <a href="https://honksaigon.fun/blog/">site</a> <a href="https://x.com/a?b=1&amp;c=2" rel="noopener">x</a></p>',
  );
});

test('renderMarkdown renders lone images as figures and inline images in place, sized when known', () => {
  const sizes = { '/a.jpg': { width: 1600, height: 900 } };
  assert.equal(
    renderMarkdown('![A "rider"](/a.jpg)', sizes),
    '<figure><img loading="lazy" src="/a.jpg" alt="A &quot;rider&quot;" width="1600" height="900"><figcaption>A &quot;rider&quot;</figcaption></figure>',
  );
  assert.equal(renderMarkdown('See ![icon](/b.png) here'), '<p>See <img src="/b.png" alt="icon" loading="lazy"> here</p>');
});

test('renderMarkdown renders pipe tables and blockquotes', () => {
  assert.equal(
    renderMarkdown('| Level | Goal |\n| --- | :---: |\n| Lunch Rush | **50k** |\n| Neon Night | 90k |'),
    '<div class="table-scroll" tabindex="0"><table><thead><tr><th>Level</th><th>Goal</th></tr></thead><tbody><tr><td>Lunch Rush</td><td><strong>50k</strong></td></tr><tr><td>Neon Night</td><td>90k</td></tr></tbody></table></div>',
  );
  assert.equal(renderMarkdown('> Honk *twice*\n> then go.'), '<blockquote><p>Honk <em>twice</em> then go.</p></blockquote>');
});

test('renderMarkdown escapes raw HTML in text', () => {
  assert.equal(renderMarkdown('<script>alert("x")</script> & co'), '<p>&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; co</p>');
});

test('parsePost reads frontmatter and body', () => {
  assert.equal(older.slug, 'riding-at-night');
  assert.equal(older.title, 'Riding at night');
  assert.equal(older.updated, '2026-12-22');
  assert.match(older.body, /^## Lights/);
});

test('parsePost rejects a missing required key, naming the file and key', () => {
  const { imageAlt, ...rest } = fields;
  assert.throws(() => parsePost('broken.md', source(rest)), /broken\.md: missing required frontmatter key "imageAlt"/);
  assert.throws(() => parsePost('typo.md', source({ ...fields, imagealt: 'x' })), /typo\.md: unknown frontmatter key "imagealt"/);
  assert.throws(() => parsePost('Bad Name.md', source(fields)), /Bad Name\.md: slug/);
});

test('imageSizes reads JPEG and PNG dimensions and skips missing files', () => {
  const dir = mkdtempSync(join(tmpdir(), 'blog-'));
  mkdirSync(join(dir, 'screenshots'));
  const app0 = [0xff, 0xe0, 0x00, 0x04, 0x00, 0x00];
  const sof0 = [0xff, 0xc0, 0x00, 0x11, 0x08, 0x03, 0x84, 0x06, 0x40, 0x03];
  writeFileSync(join(dir, 'screenshots/neon.jpg'), Buffer.from([0xff, 0xd8, ...app0, ...sof0, ...Array(12).fill(0)]));
  const png = Buffer.alloc(33);
  png.write('\x89PNG\r\n\x1a\n', 0, 'latin1');
  png.write('IHDR', 12, 'latin1');
  png.writeUInt32BE(640, 16);
  png.writeUInt32BE(360, 20);
  writeFileSync(join(dir, 'screenshots/rain.jpg'), png);
  assert.deepEqual(imageSizes(older, dir), {
    '/screenshots/neon.jpg': { width: 1600, height: 900 },
    '/screenshots/rain.jpg': { width: 640, height: 360 },
  });
  assert.deepEqual(imageSizes(older, join(dir, 'nowhere')), {});
});

test('buildSite writes every page, Markdown twin, the sitemap and llms.txt', () => {
  assert.deepEqual([...site.keys()].sort(), [
    'public/blog/first-shift/index.html',
    'public/blog/first-shift/index.md',
    'public/blog/index.html',
    'public/blog/index.md',
    'public/blog/riding-at-night/index.html',
    'public/blog/riding-at-night/index.md',
    'public/llms.txt',
    'public/privacy/index.html',
    'public/privacy/index.md',
    'public/sitemap.xml',
  ]);
  assert.match(site.get('public/blog/riding-at-night/index.md'), /^# Riding at night\n\n## Lights[\s\S]*https:\/\/honksaigon\.fun\/blog\/riding-at-night\/[\s\S]*https:\/\/honksaigon\.fun\//);
});

test('post pages carry trailing-slash canonicals, valid JSON-LD and the question about cookies', () => {
  const html = site.get('public/blog/first-shift/index.html');
  assert.match(html, /<link rel="canonical" href="https:\/\/honksaigon\.fun\/blog\/first-shift\/">/);
  assert.match(html, /<title>Your first shift \| Honk Saigon<\/title>/);
  assert.match(html, /<meta property="article:published_time" content="2026-12-23">/);
  assert.match(html, /<img class="hero" src="\/screenshots\/neon\.jpg" alt="A scooter under neon signs" width="1600" height="900"/);
  assert.match(html, /<script defer src="\/consent\.js"><\/script>[\s\S]*<body data-asks>/);
  assert.ok(!html.includes("getElementById('boot')"), 'the game loader stays on the homepage');
  const blocks = ldBlocks(html);
  assert.equal(blocks.length, 1);
  const [posting, crumbs] = blocks[0]['@graph'];
  assert.equal(posting['@type'], 'BlogPosting');
  assert.equal(posting.mainEntityOfPage, 'https://honksaigon.fun/blog/first-shift/');
  assert.equal(posting.image, 'https://honksaigon.fun/screenshots/neon.jpg');
  assert.equal(posting.author.name, 'Kartik Labhshetwar');
  assert.equal(posting.about.url, 'https://honksaigon.fun/');
  assert.deepEqual(crumbs.itemListElement.map((c) => c.item), ['https://honksaigon.fun/', 'https://honksaigon.fun/blog/', 'https://honksaigon.fun/blog/first-shift/']);
  assert.match(site.get('public/blog/riding-at-night/index.html'), /Updated <time datetime="2026-12-22">22 December 2026<\/time>/);
  assert.doesNotMatch(html, /Updated <time/);
  assert.match(html, /More from the blog[\s\S]*href="\/blog\/riding-at-night\/"/);
});

test('blog index lists posts newest first with valid JSON-LD', () => {
  const html = site.get('public/blog/index.html');
  assert.match(html, /<link rel="canonical" href="https:\/\/honksaigon\.fun\/blog\/">/);
  assert.match(html, /<meta property="og:type" content="website">/);
  assert.ok(html.indexOf('/blog/first-shift/') < html.indexOf('/blog/riding-at-night/'));
  const blog = ldBlocks(html)[0]['@graph'][0];
  assert.equal(blog['@type'], 'Blog');
  assert.deepEqual(blog.blogPost.map((p) => p.url), ['https://honksaigon.fun/blog/first-shift/', 'https://honksaigon.fun/blog/riding-at-night/']);
  const md = site.get('public/blog/index.md');
  assert.ok(md.indexOf('first-shift') < md.indexOf('riding-at-night'));
});

test('sitemap lists the homepage first, then the blog and each post with lastmod', () => {
  const xml = site.get('public/sitemap.xml');
  const entries = [...xml.matchAll(/<loc>(.+?)<\/loc>\s*<lastmod>(.+?)<\/lastmod>/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(entries, [
    ['https://honksaigon.fun/', JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(indexHtml)[1]).dateModified],
    ['https://honksaigon.fun/blog/', '2026-12-23'],
    ['https://honksaigon.fun/blog/first-shift/', '2026-12-23'],
    ['https://honksaigon.fun/blog/riding-at-night/', '2026-12-22'],
    ['https://honksaigon.fun/privacy/', privacy.updated],
  ]);
});

test('llms.txt gains a Blog section after Docs and stays the same when applied twice', () => {
  const once = site.get('public/llms.txt');
  assert.equal(updateLlms(once, [newer, older]), once);
  assert.ok(once.indexOf('## Docs') < once.indexOf('## Blog') && once.indexOf('## Blog') < once.indexOf('## Optional'));
  assert.match(once, /^- \[Your first shift\]\(https:\/\/honksaigon\.fun\/blog\/first-shift\/index\.md\): Neon, rain and the late shift\.$/m);
  assert.match(once, /Accept: text\/markdown/);
  assert.doesNotMatch(once, /The whole game is one page/);
  for (const line of once.slice(once.indexOf('\n## ')).split('\n').filter((l) => l && !l.startsWith('## '))) {
    assert.match(line, /^- \[[^\]]+\]\(https:\/\/[^)\s]+\)(: .+)?$/, line);
  }
});

test('generated files on disk match content/blog (run npm run blog if this fails)', () => {
  const files = buildSite(loadPosts(join(root, 'content/blog'), join(root, 'public')), indexHtml, llmsTxt, privacy);
  for (const [path, contents] of files) assert.equal(read(path), contents, `${path} is stale`);
  const onDisk = readdirSync(join(root, 'public/blog'), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(root.length));
  const expected = [...files.keys()].filter((path) => path.startsWith('public/blog/'));
  assert.deepEqual(onDisk.sort(), [...expected, 'public/blog/blog.css'].sort());
});
