ALTER TABLE board_state ADD COLUMN retry_reason TEXT NOT NULL DEFAULT 'HTTP 429';
ALTER TABLE board_queue ADD COLUMN via_mail INTEGER NOT NULL DEFAULT 0 CHECK(via_mail IN (0,1));
UPDATE board_queue SET via_mail=1 WHERE provider IN ('linkedin','itviec','careerviet','jobsgo');
