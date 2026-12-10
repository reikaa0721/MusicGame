CREATE TABLE IF NOT EXISTS players (
 id uuid PRIMARY KEY, email text UNIQUE NOT NULL, name text NOT NULL, password text NOT NULL,
 role text NOT NULL DEFAULT 'player' CHECK(role IN ('player','admin')), xp int NOT NULL DEFAULT 0, plays int NOT NULL DEFAULT 0,
 achievements text[] NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS sessions (
 token text PRIMARY KEY, player uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE, expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires_at);
CREATE TABLE IF NOT EXISTS charts (
 track text NOT NULL, difficulty int NOT NULL CHECK(difficulty BETWEEN 0 AND 2), content jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(track,difficulty)
);
CREATE TABLE IF NOT EXISTS runs (
 id uuid PRIMARY KEY, player uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 track text NOT NULL, difficulty int NOT NULL, chart jsonb NOT NULL,
 started_at timestamptz NOT NULL DEFAULT now(), consumed_at timestamptz
);
CREATE INDEX IF NOT EXISTS runs_expiry ON runs(started_at);
CREATE TABLE IF NOT EXISTS scores (
 player uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE, track text NOT NULL, difficulty int NOT NULL,
 result jsonb NOT NULL, score int NOT NULL, achieved_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(player,track,difficulty)
);
CREATE INDEX IF NOT EXISTS leaderboard ON scores(track,difficulty,score DESC,achieved_at);
CREATE TABLE IF NOT EXISTS score_receipts (
 run uuid PRIMARY KEY REFERENCES runs(id) ON DELETE CASCADE, result jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS throttle (
 key text NOT NULL, minute_slot bigint NOT NULL, hits int NOT NULL, PRIMARY KEY(key,minute_slot)
);
