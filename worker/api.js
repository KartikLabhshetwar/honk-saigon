import { LEVELS, NIGHT_SHIFT } from '../src/levels.ts';
import { faultOf, keyOf, tidy } from './names.js';
import { challengeFor, open, randomToken, seal } from './tokens.js';

const LAUNCH = Date.UTC(2026, 11, 22);
const DAY_MS = 86400000;
const DAY_S = 86400;
const TOP = 50;
const SESSION = '__Host-honk';
const HANDSHAKE = '__Host-honk-x';
const SESSION_S = 365 * 86400;
const HANDSHAKE_S = 600;
const RUN_S = 3 * 3600;
const TICKET_S = 86400;
const EARLY = 0.9;
const CASH_PER_SECOND = 12000;
const CASH_SPARE = 100000;
const SECONDS_PER_RIDE = 3;
const AVATARS = 'https://pbs.twimg.com/';

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });
const refuse = (status, error) => json({ error }, status);
const cookie = (name, value, seconds) => `${name}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Lax`;

function redirect(location, cookies = []) {
  const res = new Response(null, { status: 302, headers: { Location: location, 'Cache-Control': 'no-store' } });
  for (const c of cookies) res.headers.append('Set-Cookie', c);
  return res;
}

function readCookie(request, name) {
  const pair = (request.headers.get('Cookie') ?? '').split('; ').find((c) => c.startsWith(`${name}=`));
  return pair ? pair.slice(name.length + 1) : '';
}

/** Seconds a shift on this board lasts at least, or 0 when the board is not open for scores. */
export function shiftSeconds(board) {
  if (board === 'night') return NIGHT_SHIFT.time;
  const [, kind, digits] = /^([ld])(\d{1,6})$/.exec(board) ?? [];
  const n = Number(digits);
  if (kind === 'l') return LEVELS[n]?.time ?? 0;
  const today = Math.floor((Date.now() - LAUNCH) / DAY_MS) + 1;
  return kind === 'd' && n >= 1 && (n === today || n === today - 1) ? LEVELS[n % LEVELS.length].time : 0;
}

const canSignIn = (env) => Boolean(env.X_CLIENT_ID && env.X_CLIENT_SECRET && env.SESSION_SECRET);
const sessionOf = async (env, player) => cookie(SESSION, await seal(env.SESSION_SECRET, 'session', { player }, SESSION_S), SESSION_S);

/** Who a request comes from. A session from before the account was opened belongs to whoever had its name earlier. */
async function playerOf(request, env) {
  const session = env.SESSION_SECRET && (await open(env.SESSION_SECRET, 'session', readCookie(request, SESSION)));
  return session ? env.DB.prepare('SELECT id, handle, name, avatar FROM players WHERE id = ? AND joined <= ?').bind(session.player, session.expires - SESSION_S * 1000).first() : null;
}

async function placeOf(env, board, player) {
  const mine = await env.DB.prepare('SELECT score, rides, at FROM scores WHERE board = ? AND player = ?').bind(board, player).first();
  if (!mine) return null;
  const { ahead } = await env.DB.prepare('SELECT COUNT(*) AS ahead FROM scores WHERE board = ?1 AND (score > ?2 OR (score = ?2 AND at < ?3))').bind(board, mine.score, mine.at).first();
  return { rank: ahead + 1, score: mine.score, rides: mine.rides };
}

const totalOf = async (env, board) => (await env.DB.prepare('SELECT COUNT(*) AS total FROM scores WHERE board = ?').bind(board).first()).total;

/** Records a finished shift once, keeping the best score, or the first one on a daily board. */
async function save(env, player, { board, nonce, score, rides }) {
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM runs WHERE expires < ?').bind(now),
    env.DB.prepare('INSERT INTO runs (nonce, player, expires) VALUES (?, ?, ?) ON CONFLICT DO NOTHING').bind(nonce, player.id, now + (RUN_S + TICKET_S) * 1000),
  ]);
  const owner = await env.DB.prepare('SELECT player FROM runs WHERE nonce = ?').bind(nonce).first();
  if (owner?.player !== player.id) return refuse(409, 'This shift is already saved.');
  const write = await env.DB.prepare(
    `INSERT INTO scores (board, player, score, rides, at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (board, player) DO UPDATE SET score = excluded.score, rides = excluded.rides, at = excluded.at
     WHERE excluded.score > scores.score AND excluded.board NOT LIKE 'd%'`,
  )
    .bind(board, player.id, score, rides, now)
    .run();
  const place = await placeOf(env, board, player.id);
  return json({ kind: 'saved', board, rank: place.rank, total: await totalOf(env, board), best: place.score, improved: write.meta.changes > 0 });
}

/** Opens an account under a free name, with a finished shift as its first score. The browser that asked is its only key. */
async function join(env, name, shift) {
  const fault = faultOf(name);
  if (fault) return refuse(422, fault);
  const id = `n:${keyOf(name)}`;
  const { meta } = await env.DB.prepare("INSERT INTO players (id, handle, name, avatar, joined) VALUES (?, '', ?, '', ?) ON CONFLICT DO NOTHING").bind(id, name, Date.now()).run();
  if (!meta.changes) return refuse(409, 'Somebody already rides under this name.');
  const saved = await save(env, { id }, shift).catch(() => refuse(500, 'The leaderboard failed. Try again.'));
  if (saved.ok) saved.headers.append('Set-Cookie', await sessionOf(env, id));
  else await env.DB.prepare('DELETE FROM players WHERE id = ?').bind(id).run();
  return saved;
}

/** Hands what somebody rode under a name over to the X account they sign in with. */
const moveScores = (env, from, to) =>
  env.DB.batch([
    env.DB.prepare(
      `INSERT INTO scores (board, player, score, rides, at) SELECT board, ?1, score, rides, at FROM scores WHERE player = ?2
       ON CONFLICT (board, player) DO UPDATE SET score = excluded.score, rides = excluded.rides, at = excluded.at
       WHERE excluded.score > scores.score AND excluded.board NOT LIKE 'd%'`,
    ).bind(to, from),
    env.DB.prepare('UPDATE runs SET player = ?1 WHERE player = ?2').bind(to, from),
    env.DB.prepare('DELETE FROM scores WHERE player = ?').bind(from),
    env.DB.prepare('DELETE FROM players WHERE id = ?').bind(from),
  ]);

async function me(request, env) {
  const player = await playerOf(request, env);
  const user = player && { handle: player.handle, name: player.name, avatar: player.avatar };
  return json({ names: Boolean(env.SESSION_SECRET), signIn: canSignIn(env), user }, 200, player ? { 'Set-Cookie': await sessionOf(env, player.id) } : {});
}

async function board(request, env, url) {
  const id = url.searchParams.get('id') ?? '';
  if (!/^(night|l\d|d\d{1,6})$/.test(id)) return refuse(400, 'Unknown board.');
  const player = await playerOf(request, env);
  const { results } = await env.DB.prepare(
    'SELECT p.handle, p.name, p.avatar, s.score, s.rides FROM scores s JOIN players p ON p.id = s.player WHERE s.board = ? ORDER BY s.score DESC, s.at LIMIT ?',
  )
    .bind(id, TOP)
    .all();
  const place = player && (await placeOf(env, id, player.id));
  return json({
    rows: results.map((r, i) => ({ rank: i + 1, ...r })),
    total: await totalOf(env, id),
    me: place && { ...place, handle: player.handle, name: player.name, avatar: player.avatar },
  });
}

async function startRun(_request, env, _url, body) {
  if (!env.SESSION_SECRET) return refuse(503, 'The leaderboard is not set up.');
  const id = String(body.board);
  if (!shiftSeconds(id)) return refuse(400, 'Unknown board.');
  return json({ run: await seal(env.SESSION_SECRET, 'run', { board: id, nonce: randomToken(), started: Date.now() }, RUN_S) });
}

async function score(request, env, _url, body) {
  const run = env.SESSION_SECRET && (await open(env.SESSION_SECRET, 'run', String(body.run)));
  if (!run) return refuse(400, 'This shift has expired.');
  const elapsed = (Date.now() - run.started) / 1000;
  const { score: cash, rides } = body;
  const plausible =
    Number.isSafeInteger(cash) &&
    Number.isSafeInteger(rides) &&
    cash > 0 &&
    rides >= 0 &&
    elapsed >= shiftSeconds(run.board) * EARLY &&
    shiftSeconds(run.board) > 0 &&
    cash <= elapsed * CASH_PER_SECOND + CASH_SPARE &&
    rides <= elapsed / SECONDS_PER_RIDE;
  if (!plausible) return refuse(422, 'This score does not fit the shift.');
  const shift = { board: run.board, nonce: run.nonce, score: cash, rides };
  const player = await playerOf(request, env);
  if (player) return save(env, player, shift);
  const { ahead } = await env.DB.prepare('SELECT COUNT(*) AS ahead FROM scores WHERE board = ? AND score >= ?').bind(run.board, cash).first();
  return json({ kind: 'ticket', rank: ahead + 1, total: (await totalOf(env, run.board)) + 1, ticket: await seal(env.SESSION_SECRET, 'ticket', shift, TICKET_S) });
}

async function claim(request, env, _url, { ticket, name }) {
  const player = await playerOf(request, env);
  if (!player && name === undefined) return refuse(401, 'Sign in first.');
  const shift = env.SESSION_SECRET && (await open(env.SESSION_SECRET, 'ticket', String(ticket)));
  if (!shift) return refuse(400, 'This shift is too old to save. Ride another one.');
  if (player) return save(env, player, shift);
  const { success } = await env.SIGN_UPS.limit({ key: request.headers.get('CF-Connecting-IP') ?? '' });
  return success ? join(env, tidy(name), shift) : refuse(429, 'Too many new names at once. Try again in a minute.');
}

const count = (value, most) => (Number.isSafeInteger(value) && value >= 0 && value <= most ? value : null);

/** Keeps how long a visit has lasted so far. The number of the visit comes from the page and is never linked to a player or an address. */
async function visit(request, env, _url, sums) {
  const seen = count(sums.seen, DAY_S);
  const rode = count(sums.rode, DAY_S);
  const shifts = count(sums.shifts, 1000);
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(sums.id) || seen === null || rode === null || shifts === null || rode > seen) return refuse(400, 'This is not a visit.');
  const { success } = await env.VISITS.limit({ key: request.headers.get('CF-Connecting-IP') ?? '' });
  if (!success) return refuse(429, 'Too many visits at once.');
  await env.DB.prepare(
    `INSERT INTO visits (id, day, seen, rode, shifts) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET seen = MAX(seen, excluded.seen), rode = MAX(rode, excluded.rode), shifts = MAX(shifts, excluded.shifts)`,
  )
    .bind(sums.id, new Date().toISOString().slice(0, 10), seen, rode, shifts)
    .run();
  return json({ ok: true });
}

const signedOut = () => json({ ok: true }, 200, { 'Set-Cookie': cookie(SESSION, '', 0) });

async function forget(request, env) {
  const player = await playerOf(request, env);
  if (player)
    await env.DB.batch([
      env.DB.prepare('DELETE FROM scores WHERE player = ?').bind(player.id),
      env.DB.prepare('DELETE FROM runs WHERE player = ?').bind(player.id),
      env.DB.prepare('DELETE FROM players WHERE id = ?').bind(player.id),
    ]);
  return signedOut();
}

const callbackUrl = (env, url) => `${env.ORIGIN ?? url.origin}/auth/x/callback`;

async function authorize(_request, env, url) {
  if (!canSignIn(env)) return redirect('/?x=denied');
  const state = randomToken();
  const verifier = randomToken();
  const target = new URL('https://x.com/i/oauth2/authorize');
  target.search = new URLSearchParams({
    response_type: 'code',
    client_id: env.X_CLIENT_ID,
    redirect_uri: callbackUrl(env, url),
    scope: 'tweet.read users.read',
    state,
    code_challenge: await challengeFor(verifier),
    code_challenge_method: 'S256',
  });
  return redirect(target.href, [cookie(HANDSHAKE, await seal(env.SESSION_SECRET, 'handshake', { state, verifier }, HANDSHAKE_S), HANDSHAKE_S)]);
}

async function fetchProfile(env, code, verifier, redirectUri) {
  const token = await fetch('https://api.x.com/2/oauth2/token', {
    method: 'POST',
    headers: { Authorization: `Basic ${btoa(`${encodeURIComponent(env.X_CLIENT_ID)}:${encodeURIComponent(env.X_CLIENT_SECRET)}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: verifier }),
  });
  if (!token.ok) throw new Error(`X token exchange answered ${token.status}`);
  const { access_token: accessToken } = await token.json();
  const profile = await fetch('https://api.x.com/2/users/me?user.fields=profile_image_url', { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!profile.ok) throw new Error(`X profile answered ${profile.status}`);
  return (await profile.json()).data;
}

async function finishSignIn(request, env, url) {
  const clear = cookie(HANDSHAKE, '', 0);
  const handshake = canSignIn(env) && (await open(env.SESSION_SECRET, 'handshake', readCookie(request, HANDSHAKE)));
  const code = url.searchParams.get('code');
  if (!handshake || !code || url.searchParams.get('state') !== handshake.state) return redirect('/?x=denied', [clear]);
  try {
    const user = await fetchProfile(env, code, handshake.verifier, callbackUrl(env, url));
    const avatar = String(user.profile_image_url ?? '');
    await env.DB.prepare(
      `INSERT INTO players (id, handle, name, avatar, joined) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET handle = excluded.handle, name = excluded.name, avatar = excluded.avatar`,
    )
      .bind(String(user.id), String(user.username), String(user.name), avatar.startsWith(AVATARS) ? avatar : '', Date.now())
      .run();
    const before = await playerOf(request, env);
    if (before && !before.handle) await moveScores(env, before.id, String(user.id));
    return redirect('/?x=ok', [clear, await sessionOf(env, String(user.id))]);
  } catch (error) {
    console.error('X sign-in failed', error);
    return redirect('/?x=denied', [clear]);
  }
}

const ROUTES = {
  'GET /api/me': me,
  'DELETE /api/me': forget,
  'GET /api/board': board,
  'POST /api/run': startRun,
  'POST /api/score': score,
  'POST /api/claim': claim,
  'POST /api/visit': visit,
  'GET /auth/x': authorize,
  'GET /auth/x/callback': finishSignIn,
  'POST /auth/logout': signedOut,
};

const sameSite = (request) => (request.headers.get('Sec-Fetch-Site') ?? 'same-origin') === 'same-origin' && (request.headers.get('Content-Type') ?? '').startsWith('application/json');

/** Answers the leaderboard and sign-in routes. */
export async function api(request, env, url) {
  const route = ROUTES[`${request.method} ${url.pathname}`];
  if (!route) return refuse(404, 'No such route.');
  if (!env.DB) return refuse(503, 'The leaderboard is not set up.');
  const writes = request.method !== 'GET';
  if (writes && !sameSite(request)) return refuse(403, 'Call this from the game.');
  const body = writes ? await request.json().catch(() => null) : {};
  if (!body || typeof body !== 'object') return refuse(400, 'Send JSON.');
  try {
    return await route(request, env, url, body);
  } catch (error) {
    console.error(url.pathname, error);
    return refuse(500, 'The leaderboard failed.');
  }
}
