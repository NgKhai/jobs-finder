CREATE TABLE board_listings (
 snapshot TEXT NOT NULL, external_id TEXT NOT NULL, provider TEXT NOT NULL,
 metadata TEXT NOT NULL CHECK(json_valid(metadata)), observed INTEGER NOT NULL,
 PRIMARY KEY(snapshot,external_id),
 FOREIGN KEY(snapshot,external_id) REFERENCES posts(snapshot,external_id) ON DELETE CASCADE
);
