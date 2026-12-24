import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { extname } from 'node:path';
import { test } from 'node:test';
import { LEVELS } from '../src/levels.ts';
import { renderMarkdown } from '../tools/blog/build.mjs';

registerHooks({ resolve: (name, context, next) => next(name.startsWith('./') && !extname(name) ? `${name}.ts` : name, context) });
const { CHALLENGES } = await import('../src/goals.ts');

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const files = (dir, ending) => readdirSync(new URL(dir, root), { recursive: true }).filter((name) => name.endsWith(ending)).map((name) => dir + name);

const HOME = 'index.html';
const TWIN = 'public/index.md';
const STARS = 'content/blog/honk-saigon-three-star-guide.md';
const GUIDE = 'content/blog/honk-saigon-levels.md';
const TEXTS = [HOME, TWIN, 'README.md', ...files('content/blog/', '.md')];
const SERVED = [HOME, TWIN, 'public/llms.txt', 'worker/index.js', ...files('public/blog/', '.html'), ...files('public/blog/', '.md')];

const vnd = (n) => `${n.toLocaleString('en-US')} VND`;
const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
const COLUMNS = {
  Level: ({ name }) => name,
  Time: ({ time }) => clock(time),
  Goal: ({ goal }) => vnd(goal),
  '1 star': ({ goal }) => vnd(goal),
  '2 stars': ({ goal }) => vnd(goal * 1.5),
  '3 stars': ({ goal }) => vnd(goal * 2),
};

/** Reads a page as HTML, also when it is written in Markdown. */
const html = (path) => (path.endsWith('.md') ? renderMarkdown(read(path).replace(/^---\n[\s\S]*?\n---\n/, '').replace(/^# /, '## ')) : read(path));

/** Finds the tables of a page whose rows are levels, as rows of cells. */
const levelTables = (path) =>
  [...html(path).matchAll(/<table>[\s\S]*?<\/table>/g)]
    .map(([table]) => [...table.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(([, row]) => [...row.matchAll(/<t[hd]>([\s\S]*?)<\/t[hd]>/g)].map(([, cell]) => cell.trim())))
    .filter(([head]) => head[0] === 'Level');

/** Reduces HTML to the lines of text that a reader sees. */
const lines = (source) =>
  source
    .replace(/<figure>[\s\S]*?<\/figure>/g, '')
    .replace(/<\/(h\d|p|li|tr)>/g, '\n')
    .replace(/<\/t[hd]>/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&(quot|#39|amp|lt|gt);/g, (_, name) => ({ quot: '"', '#39': "'", amp: '&', lt: '<', gt: '>' })[name])
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

/** Lists every address on this website that a page mentions. */
const addresses = (path) => [...read(path).matchAll(/(?:"|\]\()(?:https:\/\/honksaigon\.fun)?(\/[\w./#-]*)[")]/g)].map(([, to]) => to).filter((to) => !to.startsWith('/src/'));

/** Names the file that the website answers an address with. */
const fileOf = (to) => (to === '/' ? HOME : `public${to}${to.endsWith('/') ? 'index.html' : ''}`);
const isPicture = (to) => /\.(jpg|png|svg|ico)$/.test(to);

test('every level table says what src/levels.ts says', () => {
  for (const page of [HOME, TWIN, STARS, GUIDE]) assert.ok(levelTables(page).length, `${page} has no table of the levels`);
  for (const page of TEXTS) {
    for (const [head, ...rows] of levelTables(page)) {
      assert.ok(head.includes('Time') && (head.includes('Goal') || head.includes('1 star')), `${page}: a level table needs a "Time" column and a "Goal" or "1 star" column`);
      assert.deepEqual(rows.map(([name]) => name), LEVELS.map(({ name }) => name), `${page}: the table names other levels than the game`);
      rows.forEach((row, i) =>
        head.forEach((title, column) => {
          if (COLUMNS[title]) assert.equal(row[column], COLUMNS[title](LEVELS[i]), `${page}: "${title}" of ${row[0]} is out of date`);
        }),
      );
    }
  }
});

test('the times named in running text still hold', () => {
  const times = LEVELS.map(({ time }) => time);
  assert.ok(read('public/llms.txt').includes(`${Math.min(...times)} to ${Math.max(...times)} seconds`), 'public/llms.txt names other shift lengths than the game');
  assert.ok(Math.max(...times) < 180, 'the pages say that every shift starts with less than three minutes on the clock');
});

test('the level guide lists the challenges of every level under its heading', () => {
  const sections = read(GUIDE).split(/^#{2,3} /m);
  LEVELS.forEach(({ name }, i) => {
    const section = sections.find((text) => text.split('\n', 1)[0].includes(name)) ?? '';
    for (const { text } of CHALLENGES[i]) assert.ok(section.includes(text), `${GUIDE}: "${text}" is missing under ${name}`);
  });
});

test('the Markdown twin says the same as the homepage', () => {
  assert.deepEqual(lines(html(TWIN)), lines(read(HOME).match(/<main class="about">([\s\S]*?)<\/main>/)[1]));
});

test('every link on the pages leads to a page and an anchor that exist', () => {
  for (const page of SERVED) {
    for (const to of addresses(page).filter((address) => !isPicture(address))) {
      const [path, anchor] = to.split('#');
      assert.ok(existsSync(new URL(fileOf(path), root)), `${page} links to ${to}, which does not exist`);
      if (anchor) assert.ok(read(fileOf(path)).includes(`id="${anchor}"`), `${page} links to ${to}, but the page has no such anchor`);
    }
  }
});

test('every picture on the pages exists', { todo: 'five new screenshots are still to come, remove this note then' }, () => {
  const missing = SERVED.flatMap((page) => [...new Set(addresses(page))].filter((to) => isPicture(to) && !existsSync(new URL(`public${to}`, root))).map((to) => `${to} on ${page}`));
  assert.deepEqual(missing.sort(), []);
});
