CREATE TABLE email_accounts(account TEXT PRIMARY KEY, first_seen INTEGER NOT NULL);
CREATE TABLE email_checkpoints(account TEXT NOT NULL REFERENCES email_accounts,provider TEXT NOT NULL,
 since INTEGER NOT NULL, until_time INTEGER, page TEXT, PRIMARY KEY(account,provider));
CREATE TABLE email_messages(account TEXT NOT NULL REFERENCES email_accounts, provider TEXT NOT NULL,
 message TEXT NOT NULL, processed INTEGER NOT NULL, found INTEGER NOT NULL, PRIMARY KEY(account,provider,message));
CREATE TABLE email_listings(account TEXT NOT NULL,provider TEXT NOT NULL,message TEXT NOT NULL,
 external_id TEXT NOT NULL,PRIMARY KEY(account,provider,message,external_id),
 FOREIGN KEY(account,provider,message) REFERENCES email_messages(account,provider,message));
CREATE TABLE enrichment_queue(provider TEXT NOT NULL,external_id TEXT NOT NULL,title TEXT,level TEXT NOT NULL CHECK(level IN ('link','snippet')),
 PRIMARY KEY(provider,external_id),FOREIGN KEY(provider,external_id) REFERENCES board_queue(provider,external_id));
