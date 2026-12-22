CREATE TABLE imports (
  id TEXT PRIMARY KEY, manifest TEXT NOT NULL, profile TEXT NOT NULL, preferences TEXT NOT NULL,
  sources TEXT NOT NULL, metrics TEXT NOT NULL, checkpoint TEXT NOT NULL CHECK(checkpoint IN ('local','published')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE contents (
  import_id TEXT NOT NULL REFERENCES imports(id) ON DELETE CASCADE,
  hash TEXT NOT NULL, category TEXT NOT NULL, content TEXT NOT NULL, analysis TEXT NOT NULL,
  PRIMARY KEY(import_id, hash)
);
CREATE TABLE collected_posts (
  import_id TEXT NOT NULL, platform TEXT NOT NULL, external_id TEXT NOT NULL,
  url TEXT NOT NULL, source TEXT NOT NULL, raw_text TEXT NOT NULL, first_seen_at TEXT NOT NULL, content_hash TEXT NOT NULL,
  PRIMARY KEY(import_id,platform,external_id),
  FOREIGN KEY(import_id,content_hash) REFERENCES contents(import_id,hash) ON DELETE CASCADE
);
CREATE TABLE analysis_cache (
  import_id TEXT NOT NULL REFERENCES imports(id) ON DELETE CASCADE, cache_key TEXT NOT NULL,
  result TEXT NOT NULL, PRIMARY KEY(import_id,cache_key)
);
CREATE TABLE worker_history (
  import_id TEXT NOT NULL REFERENCES imports(id) ON DELETE CASCADE, kind TEXT NOT NULL,
  line INTEGER NOT NULL, record TEXT NOT NULL, PRIMARY KEY(import_id,kind,line)
);
