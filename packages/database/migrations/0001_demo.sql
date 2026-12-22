CREATE TABLE demo_jobs (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  company TEXT NOT NULL,
  location TEXT NOT NULL,
  score INTEGER NOT NULL CHECK (score BETWEEN 0 AND 100),
  skills TEXT NOT NULL CHECK (json_valid(skills)),
  summary TEXT NOT NULL
);
CREATE INDEX demo_ranking ON demo_jobs(score DESC, id);
