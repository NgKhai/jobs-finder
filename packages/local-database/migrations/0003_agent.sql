-- Live data evolves independently of immutable M2 imports.
CREATE TABLE runs (
  id TEXT PRIMARY KEY, started INTEGER NOT NULL, finished INTEGER, status TEXT NOT NULL, summary TEXT
);
CREATE TABLE source_checkpoints (
  source TEXT PRIMARY KEY, last_success INTEGER, run_id TEXT REFERENCES runs, reason TEXT, last_post TEXT
);
CREATE TABLE agent_contents (
  hash TEXT PRIMARY KEY, content TEXT NOT NULL, cache_key TEXT NOT NULL
);
CREATE TABLE agent_posts (
  id TEXT PRIMARY KEY, url TEXT NOT NULL, source TEXT NOT NULL, raw_text TEXT NOT NULL,
  first_seen TEXT NOT NULL, last_seen TEXT NOT NULL, hash TEXT NOT NULL REFERENCES agent_contents
);
CREATE INDEX agent_post_hash ON agent_posts(hash);
CREATE TABLE agent_cache (cache_key TEXT PRIMARY KEY, result TEXT NOT NULL CHECK(json_valid(result)));
CREATE TABLE pending_analysis (
  cache_key TEXT PRIMARY KEY, attempts INTEGER DEFAULT 0 NOT NULL
);
CREATE TABLE ai_usage (
  run_id TEXT REFERENCES runs, recorded INTEGER NOT NULL, model TEXT NOT NULL, size INTEGER NOT NULL, usage TEXT
);
