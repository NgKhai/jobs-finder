CREATE TABLE board_roles (
 snapshot TEXT NOT NULL, job_id TEXT NOT NULL, external_id TEXT NOT NULL, active INTEGER NOT NULL,
 PRIMARY KEY(snapshot,job_id),
 FOREIGN KEY(snapshot,external_id) REFERENCES board_listings(snapshot,external_id) ON DELETE CASCADE,
 FOREIGN KEY(snapshot,job_id) REFERENCES jobs(snapshot,id) ON DELETE CASCADE
);
CREATE INDEX board_roles_listing ON board_roles(snapshot,external_id);
