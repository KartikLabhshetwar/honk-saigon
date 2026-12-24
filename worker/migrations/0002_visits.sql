CREATE TABLE visits (
  id TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  seen INTEGER NOT NULL,
  rode INTEGER NOT NULL,
  shifts INTEGER NOT NULL
);

CREATE INDEX visits_by_day ON visits (day);
