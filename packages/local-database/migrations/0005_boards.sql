CREATE TABLE board_queue (
 provider TEXT NOT NULL, external_id TEXT NOT NULL, url TEXT NOT NULL, stamp TEXT NOT NULL,
 checked INTEGER, accepted INTEGER NOT NULL DEFAULT 0, observed INTEGER NOT NULL, metadata TEXT, ai INTEGER NOT NULL DEFAULT 0, sync INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(provider,external_id)
);
CREATE INDEX board_pending ON board_queue(provider,checked,observed);
CREATE TABLE board_state(provider TEXT PRIMARY KEY, retry_after INTEGER NOT NULL DEFAULT 0, config TEXT);
