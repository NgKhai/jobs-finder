CREATE TABLE device_pairings(code TEXT PRIMARY KEY, secret TEXT UNIQUE NOT NULL, name TEXT NOT NULL, expires INTEGER NOT NULL, user_id TEXT);
CREATE TABLE pairing_attempts(bucket TEXT PRIMARY KEY, attempts INTEGER NOT NULL);
CREATE TABLE devices(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,name TEXT NOT NULL,token TEXT UNIQUE NOT NULL,seen INTEGER NOT NULL DEFAULT 0,revoked INTEGER, status TEXT);
CREATE INDEX devices_user ON devices(user_id);
CREATE TABLE agent_ownership(user_id TEXT PRIMARY KEY, primary_id TEXT, generation INTEGER NOT NULL, until_ms INTEGER DEFAULT 0, snapshot TEXT UNIQUE NOT NULL REFERENCES snapshots(id), version INTEGER NOT NULL DEFAULT 1, profile TEXT, threshold INTEGER NOT NULL DEFAULT 95);
CREATE TABLE agent_sources(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,url TEXT NOT NULL,label TEXT NOT NULL,enabled INTEGER DEFAULT 1,removed INTEGER DEFAULT 0,UNIQUE(user_id,url));
CREATE TRIGGER source_insert AFTER INSERT ON agent_sources BEGIN UPDATE agent_ownership SET version=version+1 WHERE user_id=NEW.user_id; END;
CREATE TRIGGER source_change AFTER UPDATE ON agent_sources BEGIN UPDATE agent_ownership SET version=version+1 WHERE user_id=NEW.user_id; END;
CREATE TRIGGER preference_change AFTER INSERT ON preferences BEGIN UPDATE agent_ownership SET version=version+1 WHERE user_id=NEW.user_id; END;
CREATE TABLE commands(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,device TEXT NOT NULL,generation INTEGER NOT NULL,kind TEXT NOT NULL,target TEXT NOT NULL,request_key TEXT NOT NULL,version INTEGER NOT NULL,jd INTEGER NOT NULL,status TEXT NOT NULL,created INTEGER NOT NULL,expires INTEGER NOT NULL,lease TEXT,until_ms INTEGER,result TEXT,UNIQUE(user_id,request_key));
CREATE INDEX commands_queue ON commands(device,status,created);
CREATE UNIQUE INDEX commands_one ON commands(user_id,kind,target) WHERE status IN ('queued','leased','running');
CREATE TABLE sync_receipts(device TEXT,event_id TEXT,generation INTEGER,hash TEXT NOT NULL,version INTEGER NOT NULL,PRIMARY KEY(device,event_id));
CREATE TRIGGER fence BEFORE INSERT ON sync_receipts WHEN NOT EXISTS(
 SELECT 1 FROM devices d JOIN agent_ownership a ON a.primary_id=d.id WHERE d.id=NEW.device AND d.revoked IS NULL AND a.generation=NEW.generation AND a.version=NEW.version
) BEGIN SELECT RAISE(ABORT,'STALE_GENERATION'); END;
CREATE TABLE worker_runs(user_id TEXT,id TEXT,device TEXT,record TEXT NOT NULL,started INTEGER,PRIMARY KEY(user_id,id));
CREATE TABLE source_runs(user_id TEXT,run_id TEXT,source_id TEXT,record TEXT,PRIMARY KEY(user_id,run_id,source_id));
CREATE TABLE run_jobs(user_id TEXT,run_id TEXT,job_id TEXT,PRIMARY KEY(user_id,run_id,job_id));
CREATE TABLE ai_usage(user_id TEXT,device TEXT,id TEXT,record TEXT,PRIMARY KEY(user_id,device,id));
CREATE TABLE quota_snapshots(user_id TEXT,device TEXT,record TEXT,PRIMARY KEY(user_id,device));
CREATE TABLE notifications(user_id TEXT,event_key TEXT,message TEXT,job_id TEXT,created INTEGER,seen INTEGER DEFAULT 0,PRIMARY KEY(user_id,event_key));
CREATE TABLE analyses(user_id TEXT,job_id TEXT,version INTEGER,jd INTEGER,record TEXT,created INTEGER,PRIMARY KEY(user_id,job_id,version,jd));
CREATE TRIGGER revoke_devices AFTER UPDATE OF revoked_at ON invitations WHEN NEW.revoked_at IS NOT NULL BEGIN
 UPDATE devices SET revoked=NEW.revoked_at WHERE user_id IN (SELECT id FROM users WHERE email=NEW.email);
 DELETE FROM device_pairings WHERE user_id IN (SELECT id FROM users WHERE email=NEW.email);
END;
