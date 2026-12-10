CREATE TABLE IF NOT EXISTS track_catalog (
 track text PRIMARY KEY,
 name text NOT NULL,
 title text NOT NULL,
 genre text NOT NULL,
 visible boolean NOT NULL DEFAULT true,
 updated_at timestamptz NOT NULL DEFAULT now()
);
