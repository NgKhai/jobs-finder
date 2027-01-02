-- Decisions are reversible. No application, job state or job is moved or deleted.
CREATE TABLE merge_history (
 user_id TEXT NOT NULL, snapshot TEXT NOT NULL, left_id TEXT NOT NULL, right_id TEXT NOT NULL,
 revision INTEGER NOT NULL, action TEXT NOT NULL CHECK(action IN ('merge','separate','undo')),
 reason TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(user_id,snapshot,left_id,right_id,revision),
 CHECK(left_id<right_id),
 FOREIGN KEY(snapshot,left_id) REFERENCES jobs(snapshot,id) ON DELETE CASCADE,
 FOREIGN KEY(snapshot,right_id) REFERENCES jobs(snapshot,id) ON DELETE CASCADE
);
CREATE VIEW job_source_links AS
 SELECT js.snapshot,js.job_id,p.external_id,p.content_hash,p.source,p.url,p.first_seen_at
 FROM job_sources js JOIN posts p ON p.snapshot=js.snapshot AND p.content_hash=js.content_hash
 LEFT JOIN board_roles r ON r.snapshot=js.snapshot AND r.job_id=js.job_id
 WHERE (r.external_id=p.external_id OR (r.external_id IS NULL AND instr(p.external_id,':')=0));
