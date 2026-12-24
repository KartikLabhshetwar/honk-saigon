import { keep, recall } from './saved';

export interface User {
  /** Empty for somebody who rides under a name only, without an X account. */
  handle: string;
  name: string;
  avatar: string;
}

export interface Row extends User {
  rank: number;
  score: number;
  rides: number;
}

export interface Board {
  rows: Row[];
  total: number;
  me: Row | null;
}

export interface Account {
  online: boolean;
  /** Whether a name is enough to save scores, and whether X can be connected. */
  names: boolean;
  signIn: boolean;
  user: User | null;
}

export type Kept = { kind: 'saved'; board: string; rank: number; total: number; best: number; improved: boolean };
export type Saved = Kept | { kind: 'ticket'; rank: number; total: number; ticket: string } | { kind: 'offline' };
/** Finished shifts that wait for a driver with a name: for every board the best one, and of a day the first one. */
type Waiting = Record<string, { ticket: string; score: number; at: number }>;

const WAITING_KEY = 'honk-saigon-waiting';
const TICKET_MS = 86400000;
const TIMEOUT_MS = 7000;
const OFFLINE: Account = { online: false, names: false, signIn: false, user: null };

/** What the server answered, with its complaint when it refused, or nothing when it is out of reach. */
async function ask<T>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST'): Promise<T | { error: string } | null> {
  try {
    const res = await fetch(path, {
      method,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
    return res.headers.get('Content-Type')?.includes('json') ? await res.json() : null;
  } catch {
    return null;
  }
}

const refused = (answer: object): answer is { error: string } => 'error' in answer;

async function call<T extends object>(path: string, body?: unknown, method?: string): Promise<T | null> {
  const answer = await ask<T>(path, body, method);
  return answer && !refused(answer) ? answer : null;
}

function readWaiting(): Waiting {
  try {
    const all = JSON.parse(recall(WAITING_KEY) ?? '{}') as Waiting;
    return Object.fromEntries(Object.entries(all).filter(([, { at }]) => Date.now() - at < TICKET_MS));
  } catch {
    return {};
  }
}

/** Client for the leaderboard API. Every call resolves, so the game keeps working offline. */
export class Net {
  account = OFFLINE;
  private run: Promise<{ run: string } | null> = Promise.resolve(null);
  private riding = '';

  async refresh() {
    const me = await call<Omit<Account, 'online'>>('/api/me');
    this.account = me ? { online: true, ...me } : OFFLINE;
    return this.account;
  }

  /** The board of the last finished shift that waits for a name, or nothing. */
  get waiting() {
    return this.account.user || !this.account.names ? '' : (Object.keys(readWaiting()).pop() ?? '');
  }

  board(id: string) {
    return call<Board>(`/api/board?id=${encodeURIComponent(id)}`);
  }

  startRun(board: string) {
    this.riding = board;
    this.run = this.account.names ? call<{ run: string }>('/api/run', { board }) : Promise.resolve(null);
  }

  async finishRun(score: number, rides: number): Promise<Saved> {
    const started = await this.run;
    this.run = Promise.resolve(null);
    if (!started || score <= 0) return { kind: 'offline' };
    const saved = (await call<Saved>('/api/score', { run: started.run, score, rides })) ?? { kind: 'offline' };
    if (saved.kind === 'ticket') this.wait(this.riding, saved.ticket, score);
    return saved;
  }

  private wait(board: string, ticket: string, score: number) {
    const { [board]: before, ...others } = readWaiting();
    const stays = before && (board.startsWith('d') || before.score >= score);
    keep(WAITING_KEY, JSON.stringify({ ...others, [board]: stays ? before : { ticket, score, at: Date.now() } }));
  }

  /** Goes to X. The finished shifts wait on this device for the way back. */
  signIn() {
    location.href = '/auth/x';
  }

  /** Signs up under a name with the shifts that wait, the last one first. Answers with what the server had against it. */
  async join(name: string): Promise<Kept | string> {
    const [, last] = Object.entries(readWaiting()).pop() ?? [];
    const answer = await ask<Kept>('/api/claim', { ticket: last?.ticket, name });
    if (!answer) return 'The server did not answer. Try again.';
    if (refused(answer)) return answer.error;
    await this.refresh();
    await this.claim();
    return answer;
  }

  /** Saves the shifts that were waiting for a driver, and tells how the last one did. */
  async claim() {
    if (!this.account.user) return null;
    const waiting = Object.entries(readWaiting());
    const answers = await Promise.all(waiting.map(([, { ticket }]) => ask<Kept>('/api/claim', { ticket })));
    keep(WAITING_KEY, JSON.stringify(Object.fromEntries(waiting.filter((_, i) => !answers[i]))));
    const last = answers.pop();
    return last && !refused(last) ? last : null;
  }

  async signOut() {
    await call('/auth/logout', {});
    return this.refresh();
  }

  async forget() {
    await call('/api/me', {}, 'DELETE');
    return this.refresh();
  }
}
