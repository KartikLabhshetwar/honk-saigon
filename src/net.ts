export interface User {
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
  signIn: boolean;
  user: User | null;
}

export type Saved = { kind: 'saved'; rank: number; total: number; best: number; improved: boolean } | { kind: 'ticket'; rank: number; total: number; ticket: string } | { kind: 'offline' };

const TICKET_KEY = 'honk-saigon-ticket';
const TIMEOUT_MS = 7000;

async function call<T>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST'): Promise<T | null> {
  try {
    const res = await fetch(path, {
      method,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
    return res.ok && res.headers.get('Content-Type')?.includes('json') ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

/** Client for the leaderboard API. Every call resolves, so the game keeps working offline. */
export class Net {
  account: Account = { online: false, signIn: false, user: null };
  private run: Promise<{ run: string } | null> = Promise.resolve(null);

  async refresh() {
    const me = await call<{ signIn: boolean; user: User | null }>('/api/me');
    this.account = me ? { online: true, ...me } : { online: false, signIn: false, user: null };
    return this.account;
  }

  board(id: string) {
    return call<Board>(`/api/board?id=${encodeURIComponent(id)}`);
  }

  startRun(board: string) {
    this.run = this.account.signIn ? call<{ run: string }>('/api/run', { board }) : Promise.resolve(null);
  }

  async finishRun(score: number, rides: number): Promise<Saved> {
    const started = await this.run;
    this.run = Promise.resolve(null);
    if (!started || score <= 0) return { kind: 'offline' };
    return (await call<Saved>('/api/score', { run: started.run, score, rides })) ?? { kind: 'offline' };
  }

  /** Keeps the finished shift through the trip to X and back, then starts the sign-in. */
  signIn(ticket?: string) {
    try {
      if (ticket) localStorage.setItem(TICKET_KEY, ticket);
    } catch {
      return void (location.href = '/auth/x');
    }
    location.href = '/auth/x';
  }

  /** Saves the shift that was waiting for a sign-in, if there is one. */
  async claim() {
    const ticket = localStorage.getItem(TICKET_KEY);
    if (!ticket || !this.account.user) return null;
    const saved = await call<Saved & { board: string }>('/api/claim', { ticket });
    if (saved) localStorage.removeItem(TICKET_KEY);
    return saved?.kind === 'saved' ? saved : null;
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
