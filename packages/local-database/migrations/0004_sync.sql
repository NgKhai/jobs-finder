CREATE TABLE sync_outbox(device TEXT,generation INTEGER,version INTEGER,event_id TEXT,payload TEXT NOT NULL,acked INTEGER DEFAULT 0,PRIMARY KEY(device,generation,version,event_id));
CREATE INDEX sync_pending ON sync_outbox(device,generation,version,acked);
CREATE TABLE processed_commands(device TEXT,id TEXT,result TEXT NOT NULL,PRIMARY KEY(device,id));
CREATE TABLE sync_cursors(device TEXT PRIMARY KEY,version INTEGER NOT NULL,config TEXT NOT NULL);
CREATE TABLE run_posts(run_id TEXT,post_id TEXT,PRIMARY KEY(run_id,post_id));
CREATE TABLE run_sources(run_id TEXT,source TEXT,record TEXT,PRIMARY KEY(run_id,source));
