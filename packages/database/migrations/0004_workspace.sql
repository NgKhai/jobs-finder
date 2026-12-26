-- Personal data survives immutable snapshot replacement. Local scopes use separate actor IDs.
CREATE TABLE job_states (
 user_id TEXT NOT NULL, job_id TEXT NOT NULL, revision INTEGER NOT NULL,
 saved INTEGER NOT NULL DEFAULT 0 CHECK(saved IN (0,1)),
 hidden INTEGER NOT NULL DEFAULT 0 CHECK(hidden IN (0,1)),
 is_read INTEGER NOT NULL DEFAULT 0 CHECK(is_read IN (0,1)),
 notes TEXT NOT NULL DEFAULT '', updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(user_id,job_id)
);
CREATE TABLE feedback (
 id INTEGER PRIMARY KEY, user_id TEXT NOT NULL, job_id TEXT NOT NULL, reason TEXT NOT NULL,
 comment TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX feedback_user ON feedback(user_id,job_id);
CREATE TABLE preferences (
 user_id TEXT NOT NULL, revision INTEGER NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload)),
 created_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(user_id,revision)
);
CREATE TABLE user_settings (
 user_id TEXT PRIMARY KEY, revision INTEGER NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload))
);
CREATE TABLE job_imports (
 user_id TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL, url TEXT, notes TEXT NOT NULL,
 created_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(user_id,id)
);
CREATE TABLE job_revisions (
 user_id TEXT NOT NULL, job_id TEXT NOT NULL, revision INTEGER NOT NULL, body TEXT NOT NULL,
 created_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(user_id,job_id,revision)
);
CREATE TABLE import_batches (
 snapshot TEXT PRIMARY KEY REFERENCES snapshots(id), user_id TEXT NOT NULL REFERENCES users(id)
);
