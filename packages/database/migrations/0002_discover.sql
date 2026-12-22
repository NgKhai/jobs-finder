-- Immutable local read model. Switching the head never changes an older snapshot.
CREATE TABLE snapshots (
  id TEXT PRIMARY KEY, scope TEXT NOT NULL CHECK(scope IN ('fixture','local')),
  model TEXT NOT NULL, summary TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(scope,id)
);
CREATE TABLE discover_heads (
  scope TEXT PRIMARY KEY, snapshot TEXT NOT NULL,
  FOREIGN KEY(scope,snapshot) REFERENCES snapshots(scope,id)
);
CREATE TABLE sources (
  snapshot TEXT NOT NULL REFERENCES snapshots(id) ON DELETE CASCADE, url TEXT NOT NULL,
  PRIMARY KEY(snapshot,url)
);
CREATE TABLE post_contents (
  snapshot TEXT NOT NULL REFERENCES snapshots(id) ON DELETE CASCADE, hash TEXT NOT NULL,
  body TEXT NOT NULL, PRIMARY KEY(snapshot,hash)
);
CREATE TABLE posts (
  snapshot TEXT NOT NULL, external_id TEXT NOT NULL, content_hash TEXT NOT NULL,
  url TEXT NOT NULL, source TEXT NOT NULL, first_seen_at TEXT NOT NULL,
  PRIMARY KEY(snapshot,external_id), UNIQUE(snapshot,url),
  FOREIGN KEY(snapshot,source) REFERENCES sources(snapshot,url),
  FOREIGN KEY(snapshot,content_hash) REFERENCES post_contents(snapshot,hash)
);
CREATE INDEX posts_content ON posts(snapshot,content_hash,first_seen_at);
CREATE TABLE jobs (
  snapshot TEXT NOT NULL REFERENCES snapshots(id) ON DELETE CASCADE, id TEXT NOT NULL,
  title TEXT NOT NULL, location TEXT, experience TEXT, skills TEXT, first_seen_at TEXT NOT NULL,
  search_text TEXT NOT NULL, needs_info INTEGER NOT NULL CHECK(needs_info IN (0,1)),
  PRIMARY KEY(snapshot,id)
);
CREATE TABLE job_sources (
  snapshot TEXT NOT NULL, job_id TEXT NOT NULL, content_hash TEXT NOT NULL,
  PRIMARY KEY(snapshot,job_id,content_hash),
  FOREIGN KEY(snapshot,job_id) REFERENCES jobs(snapshot,id),
  FOREIGN KEY(snapshot,content_hash) REFERENCES post_contents(snapshot,hash)
);
CREATE INDEX related_jobs ON job_sources(snapshot,content_hash);
CREATE TABLE job_matches (
  snapshot TEXT NOT NULL, job_id TEXT NOT NULL, score INTEGER NOT NULL CHECK(score BETWEEN 0 AND 100),
  fit TEXT NOT NULL CHECK(fit IN ('strong','review','low')), priority TEXT NOT NULL,
  rank INTEGER NOT NULL, reason TEXT NOT NULL,
  PRIMARY KEY(snapshot,job_id), FOREIGN KEY(snapshot,job_id) REFERENCES jobs(snapshot,id)
);
CREATE INDEX match_ranking ON job_matches(snapshot,rank,score DESC,job_id);
