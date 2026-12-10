ALTER TABLE scores ADD COLUMN IF NOT EXISTS chart_version text NOT NULL DEFAULT '';
ALTER TABLE scores DROP CONSTRAINT IF EXISTS scores_pkey;
ALTER TABLE scores ADD CONSTRAINT scores_pkey PRIMARY KEY(player,track,difficulty,chart_version);
CREATE INDEX IF NOT EXISTS leaderboard_chart_version
  ON scores(track,difficulty,chart_version,score DESC,achieved_at);
