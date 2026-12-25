-- Private snapshots are assigned explicitly. Never infer ownership from a local head.
CREATE TABLE invitations (
 email TEXT PRIMARY KEY COLLATE NOCASE,
 accepted_at INTEGER, revoked_at INTEGER
);
CREATE TABLE users (
 id TEXT PRIMARY KEY,
 google_sub TEXT NOT NULL UNIQUE,
 email TEXT NOT NULL UNIQUE REFERENCES invitations(email),
 created_at INTEGER NOT NULL
);
CREATE TABLE sessions (
 token_hash TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE INDEX sessions_expiry ON sessions(expires_at);
CREATE TRIGGER revoke_access AFTER UPDATE OF revoked_at ON invitations
WHEN NEW.revoked_at IS NOT NULL BEGIN
 DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE email=NEW.email);
END;
CREATE TABLE oauth_flows (
 state_hash TEXT PRIMARY KEY, browser_hash TEXT NOT NULL,
 nonce TEXT NOT NULL, verifier TEXT NOT NULL, expires_at INTEGER NOT NULL
);
CREATE INDEX oauth_expiry ON oauth_flows(expires_at);
CREATE TABLE user_snapshots (
 snapshot TEXT PRIMARY KEY REFERENCES snapshots(id),
 user_id TEXT NOT NULL REFERENCES users(id),
 active INTEGER NOT NULL CHECK(active IN (0,1))
);
CREATE UNIQUE INDEX current_snapshot ON user_snapshots(user_id) WHERE active=1;
