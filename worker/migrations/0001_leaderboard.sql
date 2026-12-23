CREATE TABLE players (
  id TEXT PRIMARY KEY,
  handle TEXT NOT NULL,
  name TEXT NOT NULL,
  avatar TEXT NOT NULL,
  joined INTEGER NOT NULL
);

CREATE TABLE scores (
  board TEXT NOT NULL,
  player TEXT NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  score INTEGER NOT NULL,
  rides INTEGER NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (board, player)
);

CREATE INDEX scores_by_rank ON scores (board, score DESC, at);

CREATE TABLE runs (
  nonce TEXT PRIMARY KEY,
  player TEXT NOT NULL,
  expires INTEGER NOT NULL
);

CREATE INDEX runs_by_expiry ON runs (expires);
