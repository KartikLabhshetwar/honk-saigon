import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { LEVELS } from '../src/levels.ts';
import worker from '../worker/index.js';

const SITE = 'https://honksaigon.fun';
const MIGRATIONS = new URL('../worker/migrations/', import.meta.url);
const SCHEMA = readdirSync(MIGRATIONS).sort().map((name) => readFileSync(new URL(name, MIGRATIONS), 'utf8')).join('\n');
const NOON = Date.UTC(2026, 11, 25, 12);
const realFetch = globalThis.fetch;

function fakeD1() {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  const statement = (sql, args = []) => ({
    bind: (...next) => statement(sql, next),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
  });
  return { prepare: (sql) => statement(sql), batch: async (list) => Promise.all(list.map((s) => s.run())) };
}

let env;

beforeEach(() => {
  env = { DB: fakeD1(), SIGN_UPS: { limit: async () => ({ success: true }) }, VISITS: { limit: async () => ({ success: true }) }, SESSION_SECRET: 'test-secret', X_CLIENT_ID: 'client', X_CLIENT_SECRET: 'hush' };
  mock.timers.enable({ apis: ['Date'], now: NOON });
});

afterEach(() => {
  mock.timers.reset();
  globalThis.fetch = realFetch;
});

const wait = (seconds) => mock.timers.setTime(Date.now() + seconds * 1000);

async function call(method, path, { body, cookie = '', headers = {} } = {}) {
  const res = await worker.fetch(
    new Request(SITE + path, {
      method,
      headers: { Cookie: cookie, 'Sec-Fetch-Site': 'same-origin', ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }), ...headers },
      ...(method === 'GET' ? {} : { body: JSON.stringify(body ?? {}) }),
    }),
    env,
  );
  return { status: res.status, location: res.headers.get('Location'), cookies: res.headers.getSetCookie(), data: res.headers.get('Content-Type')?.includes('json') ? await res.json() : null };
}

const cookieFrom = (res, name) => res.cookies.find((c) => c.startsWith(`${name}=`) && !c.includes('Max-Age=0'))?.split(';')[0];

function stubX(user) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return String(url).includes('/oauth2/token') ? Response.json({ access_token: 'x-token' }) : Response.json({ data: user });
  };
  return calls;
}

async function signIn(id, extra = {}) {
  const calls = stubX({ id, username: `rider${id}`, name: `Rider ${id}`, profile_image_url: `https://pbs.twimg.com/${id}.jpg`, ...extra });
  const start = await call('GET', '/auth/x');
  const target = new URL(start.location);
  const back = await call('GET', `/auth/x/callback?code=abc&state=${target.searchParams.get('state')}`, { cookie: cookieFrom(start, '__Host-honk-x') });
  return { cookie: cookieFrom(back, '__Host-honk'), target, back, calls };
}

async function ride(board, score, { cookie, seconds = 160, rides = 5 } = {}) {
  const { data } = await call('POST', '/api/run', { body: { board } });
  wait(seconds);
  return call('POST', '/api/score', { cookie, body: { run: data.run, score, rides } });
}

/** Rides a shift without an account and puts a name under it. */
async function signUp(name, { board = 'l0', score = 90000, ticket } = {}) {
  const waiting = ticket ?? (await ride(board, score)).data.ticket;
  const res = await call('POST', '/api/claim', { body: { ticket: waiting, name } });
  return { ...res, cookie: cookieFrom(res, '__Host-honk') };
}

test('signing in follows PKCE and returns the X profile', async () => {
  const { cookie, target, back, calls } = await signIn('7');
  assert.equal(target.origin + target.pathname, 'https://x.com/i/oauth2/authorize');
  assert.equal(target.searchParams.get('redirect_uri'), `${SITE}/auth/x/callback`);
  assert.equal(target.searchParams.get('scope'), 'tweet.read users.read');
  const verifier = calls[0].init.body.get('code_verifier');
  assert.equal(createHash('sha256').update(verifier).digest('base64url'), target.searchParams.get('code_challenge'));
  assert.equal(back.location, '/?x=ok');
  for (const c of back.cookies) assert.match(c, /HttpOnly; Secure; SameSite=Lax/);
  const { data } = await call('GET', '/api/me', { cookie });
  assert.deepEqual(data, { names: true, signIn: true, user: { handle: 'rider7', name: 'Rider 7', avatar: 'https://pbs.twimg.com/7.jpg' } });
});

test('a callback with the wrong state or without its cookie signs nobody in', async () => {
  const calls = stubX({ id: '1', username: 'a', name: 'A' });
  const start = await call('GET', '/auth/x');
  const state = new URL(start.location).searchParams.get('state');
  for (const [query, cookie] of [
    ['code=abc&state=forged', cookieFrom(start, '__Host-honk-x')],
    [`code=abc&state=${state}`, ''],
    [`error=access_denied&state=${state}`, cookieFrom(start, '__Host-honk-x')],
  ]) {
    const res = await call('GET', `/auth/x/callback?${query}`, { cookie });
    assert.equal(res.location, '/?x=denied');
    assert.equal(cookieFrom(res, '__Host-honk'), undefined);
  }
  assert.equal(calls.length, 0);
});

test('an avatar that is not hosted by X is dropped', async () => {
  const { cookie } = await signIn('3', { profile_image_url: 'https://evil.example/track.gif' });
  assert.equal((await call('GET', '/api/me', { cookie })).data.user.avatar, '');
});

test('without X keys a name is the only way onto the board, and without any key there is none', async () => {
  delete env.X_CLIENT_SECRET;
  assert.deepEqual((await call('GET', '/api/me')).data, { names: true, signIn: false, user: null });
  assert.equal((await signUp('Tuan')).status, 200);
  delete env.SESSION_SECRET;
  assert.deepEqual((await call('GET', '/api/me')).data, { names: false, signIn: false, user: null });
  assert.equal((await call('POST', '/api/claim', { body: { ticket: 'x', name: 'Lan' } })).status, 400);
  assert.deepEqual((await call('GET', '/api/board?id=l1')).data, { rows: [], total: 0, me: null });
  assert.equal((await call('GET', '/auth/x')).location, '/?x=denied');
});

test('level boards rank by best score, first to reach it wins a tie', async () => {
  const [a, b, c] = [await signIn('1'), await signIn('2'), await signIn('3')];
  await ride('l1', 200000, { cookie: a.cookie });
  assert.deepEqual((await ride('l1', 300000, { cookie: b.cookie })).data, { kind: 'saved', board: 'l1', rank: 1, total: 2, best: 300000, improved: true });
  assert.equal((await ride('l1', 200000, { cookie: c.cookie })).data.rank, 3);
  const worse = await ride('l1', 100000, { cookie: b.cookie });
  assert.equal(worse.data.improved, false);
  assert.equal(worse.data.best, 300000);
  const { data } = await call('GET', '/api/board?id=l1', { cookie: c.cookie });
  assert.deepEqual(
    data.rows.map((r) => [r.rank, r.handle, r.score]),
    [
      [1, 'rider2', 300000],
      [2, 'rider1', 200000],
      [3, 'rider3', 200000],
    ],
  );
  assert.equal(data.me.rank, 3);
  assert.equal((await call('GET', '/api/board?id=l2')).data.total, 0);
});

test('a daily board keeps the first score and only opens for today and yesterday', async () => {
  const { cookie } = await signIn('1');
  await ride('d4', 150000, { cookie });
  const again = await ride('d4', 400000, { cookie });
  assert.equal(again.data.best, 150000);
  assert.equal(again.data.improved, false);
  assert.equal((await call('POST', '/api/run', { body: { board: 'd3' } })).status, 200);
  for (const board of ['d2', 'd5', 'd0', `l${LEVELS.length}`, 'x', '']) assert.equal((await call('POST', '/api/run', { body: { board } })).status, 400, board);
});

test('a signed-out shift becomes a ticket that one player can claim, once', async () => {
  const offer = await ride('night', 250000);
  assert.equal(offer.data.kind, 'ticket');
  assert.equal(offer.data.rank, 1);
  assert.equal((await call('GET', '/api/board?id=night')).data.total, 0);
  assert.equal((await call('POST', '/api/claim', { body: { ticket: offer.data.ticket } })).status, 401);
  const [a, b] = [await signIn('1'), await signIn('2')];
  const body = { ticket: offer.data.ticket };
  assert.equal((await call('POST', '/api/claim', { cookie: a.cookie, body })).data.board, 'night');
  assert.equal((await call('POST', '/api/claim', { cookie: a.cookie, body })).data.kind, 'saved');
  assert.equal((await call('POST', '/api/claim', { cookie: b.cookie, body })).status, 409);
  assert.equal((await call('GET', '/api/board?id=night')).data.total, 1);
});

test('a finished shift and a name open an account that its browser stays signed in to', async () => {
  const { data, cookie } = await signUp('  Tuấn   Anh ', { score: 90000 });
  assert.deepEqual(data, { kind: 'saved', board: 'l0', rank: 1, total: 1, best: 90000, improved: true });
  const me = await call('GET', '/api/me', { cookie });
  assert.deepEqual(me.data.user, { handle: '', name: 'Tuấn Anh', avatar: '' });
  assert.match(me.cookies[0], /HttpOnly; Secure; SameSite=Lax/);
  assert.equal((await ride('l3', 220000, { cookie })).data.kind, 'saved');
  wait(364 * 86400);
  const later = cookieFrom(await call('GET', '/api/me', { cookie }), '__Host-honk');
  wait(2 * 86400);
  assert.equal((await call('GET', '/api/me', { cookie })).data.user, null);
  assert.equal((await call('GET', '/api/me', { cookie: later })).data.user.name, 'Tuấn Anh');
  assert.equal((await call('GET', '/api/board?id=l3', { cookie: later })).data.me.name, 'Tuấn Anh');
});

test('nobody gets an account without a shift, or two for one', async () => {
  assert.equal((await call('POST', '/api/claim', { body: { name: 'Lan' } })).status, 400);
  const { data } = await ride('l0', 90000);
  assert.equal((await signUp('Lan', { ticket: data.ticket })).status, 200);
  const second = await signUp('Minh', { ticket: data.ticket });
  assert.equal(second.status, 409);
  assert.equal(second.cookie, undefined);
  assert.equal((await signUp('Minh')).status, 200);
});

test('a name is there once, however it is spelled, and free again after its account is deleted', async () => {
  const { cookie } = await signUp('Chef Bao');
  for (const name of ['chef bao', 'Chef.Bao', 'CHEF_BAO', 'ChefBao']) assert.equal((await signUp(name)).data.error, 'Somebody already rides under this name.', name);
  await call('DELETE', '/api/me', { cookie });
  assert.equal((await signUp('chef bao')).status, 200);
});

test('a cookie from a deleted account does not open the next one under its name', async () => {
  const before = await signUp('Lan');
  await call('DELETE', '/api/me', { cookie: before.cookie });
  const after = await signUp('Lan');
  assert.equal((await call('GET', '/api/me', { cookie: before.cookie })).data.user, null);
  assert.equal((await call('GET', '/api/me', { cookie: after.cookie })).data.user.name, 'Lan');
});

test('one network opens only so many accounts at once, and saving more shifts is not held up', async () => {
  const { cookie } = await signUp('Lan');
  const { ticket } = (await ride('l0', 90000)).data;
  const later = (await ride('l3', 220000)).data.ticket;
  const asked = [];
  env.SIGN_UPS.limit = async ({ key }) => ({ success: asked.push(key) < 1 });
  const refused = await call('POST', '/api/claim', { body: { ticket, name: 'Minh' }, headers: { 'CF-Connecting-IP': '192.0.2.7' } });
  assert.equal(refused.status, 429);
  assert.deepEqual(asked, ['192.0.2.7']);
  assert.equal((await call('POST', '/api/claim', { cookie, body: { ticket: later } })).status, 200);
});

test('a name stays free when the database fails in the middle of a sign-up', async () => {
  const { ticket } = (await ride('l0', 90000)).data;
  const { batch } = env.DB;
  env.DB.batch = async () => {
    throw new Error('D1 is away');
  };
  assert.equal((await signUp('Lan', { ticket })).status, 500);
  env.DB.batch = batch;
  assert.equal((await signUp('Lan', { ticket })).status, 200);
});

test('names that say nothing or insult are refused, and real names that only look like it are not', async () => {
  for (const name of ['', 'a', '12345', '<b>Lan</b>', 'a'.repeat(21), '-Lan', 'Lan\u202eevil', 'a\u0301\u0301\u0301\u0301\u0301', { a: 1 }, null]) assert.equal((await signUp(name)).status, 422, String(name));
  for (const name of ['5hit', 'F.u.c.k you', 'Admin', 'Honk Saigon', 'địt mẹ']) assert.equal((await signUp(name)).data.error, 'Please pick another name.', name);
  for (const name of ['Harshit', 'Nazim', 'Siriporn', 'Hancock', 'Nguyễn Thị Ánh', 'मोहित', 'José', '小明', 'Speedy_99']) assert.equal((await signUp(name)).status, 200, name);
});

test('connecting X takes along what somebody rode under a name', async () => {
  const x = await signIn('5');
  await ride('l0', 80000, { cookie: x.cookie });
  await ride('l1', 300000, { cookie: x.cookie });
  await ride('d4', 100000, { cookie: x.cookie });
  const { cookie } = await signUp('Priya', { score: 120000 });
  for (const [board, score] of [['l1', 200000], ['l2', 150000], ['d4', 400000]]) await ride(board, score, { cookie });
  const start = await call('GET', '/auth/x', { cookie });
  stubX({ id: '5', username: 'rider5', name: 'Rider 5' });
  const back = await call('GET', `/auth/x/callback?code=abc&state=${new URL(start.location).searchParams.get('state')}`, { cookie: `${cookie}; ${cookieFrom(start, '__Host-honk-x')}` });
  const mine = cookieFrom(back, '__Host-honk');
  for (const [board, score] of [['l0', 120000], ['l1', 300000], ['l2', 150000], ['d4', 100000]]) {
    const { data } = await call('GET', `/api/board?id=${board}`, { cookie: mine });
    assert.deepEqual([data.total, data.me.handle, data.me.score], [1, 'rider5', score], board);
  }
  assert.equal((await call('GET', '/api/me', { cookie })).data.user, null);
  assert.equal((await signUp('Priya')).status, 200);
});

test('an expired ticket is refused', async () => {
  const offer = await ride('l0', 90000);
  const { cookie } = await signIn('1');
  wait(86401);
  assert.equal((await call('POST', '/api/claim', { cookie, body: { ticket: offer.data.ticket } })).status, 400);
});

test('impossible scores and forged tokens are refused', async () => {
  const { cookie } = await signIn('1');
  assert.equal((await ride('l0', 90000, { cookie, seconds: 20 })).status, 422);
  assert.equal((await ride('l0', 90000000, { cookie })).status, 422);
  assert.equal((await ride('l0', 90000, { cookie, rides: 900 })).status, 422);
  for (const score of [-5, 0, 1.5, '90000', null]) assert.equal((await ride('l0', score, { cookie })).status, 422, String(score));
  const { data } = await call('POST', '/api/run', { body: { board: ['l0'] } });
  wait(LEVELS[0].time);
  const [body, signature] = data.run.split('.');
  const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url')), board: 'l4' })).toString('base64url');
  for (const run of [`${forged}.${signature}`, cookie.split('=')[1], 'nonsense', undefined]) assert.equal((await call('POST', '/api/score', { cookie, body: { run, score: 90000, rides: 4 } })).status, 400);
  assert.equal((await call('POST', '/api/score', { cookie, body: { run: data.run, score: 90000, rides: 4 } })).status, 200);
});

test('writes from another site are refused', async () => {
  const { cookie } = await signIn('1');
  assert.equal((await call('DELETE', '/api/me', { cookie, headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
  assert.equal((await call('POST', '/api/run', { body: { board: 'l0' }, headers: { 'Content-Type': 'text/plain' } })).status, 403);
  assert.ok((await call('GET', '/api/me', { cookie })).data.user);
});

test('signing out clears the cookie, deleting removes the player and every score', async () => {
  const { cookie } = await signIn('1');
  await ride('l0', 90000, { cookie });
  assert.match((await call('POST', '/auth/logout', { cookie })).cookies[0], /^__Host-honk=; .*Max-Age=0/);
  assert.equal((await call('GET', '/api/board?id=l0')).data.total, 1);
  await call('DELETE', '/api/me', { cookie });
  assert.equal((await call('GET', '/api/board?id=l0')).data.total, 0);
  assert.equal((await call('GET', '/api/me', { cookie })).data.user, null);
});

test('without a database the API says so and the homepage keeps working', async () => {
  env = { ASSETS: { fetch: async () => new Response('<div id="app">', { headers: { 'Content-Type': 'text/html' } }) } };
  assert.equal((await call('GET', '/api/me')).status, 503);
  assert.equal((await call('GET', '/')).status, 200);
});
