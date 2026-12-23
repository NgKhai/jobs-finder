-- Synthetic, repeatable end-to-end example. Never load local workstation data.
INSERT OR IGNORE INTO snapshots VALUES(printf('%064x',1),'fixture','sample','{}',CURRENT_TIMESTAMP);
INSERT OR IGNORE INTO sources VALUES(printf('%064x',1),'https://example.org/teams/');
INSERT OR IGNORE INTO post_contents VALUES(printf('%064x',1),'sample','Sample vacancy. Build and test APIs for a small product team.');
INSERT OR IGNORE INTO posts VALUES(printf('%064x',1),'sample','sample','https://example.org/teams/sample','https://example.org/teams/','2026-01-01T00:00:00.000Z');
INSERT OR IGNORE INTO jobs VALUES(printf('%064x',1),printf('%064x',2),'Junior Backend Engineer','Remote','0–1 year','TypeScript','2026-01-01T00:00:00.000Z','junior backend engineer remote typescript',0);
INSERT OR IGNORE INTO job_sources VALUES(printf('%064x',1),printf('%064x',2),'sample');
INSERT OR IGNORE INTO job_matches VALUES(printf('%064x',1),printf('%064x',2),92,'strong','junior_backend',0,'Sample match for API development.');
INSERT INTO discover_heads VALUES('fixture',printf('%064x',1)) ON CONFLICT(scope) DO UPDATE SET snapshot=excluded.snapshot;
