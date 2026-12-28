CREATE TABLE cv_profiles (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL,
 UNIQUE(user_id,id), UNIQUE(user_id,name)
);
CREATE TABLE cv_versions (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL, profile_id TEXT NOT NULL,
 version INTEGER NOT NULL, snapshot TEXT NOT NULL, created INTEGER NOT NULL,
 FOREIGN KEY(user_id,profile_id) REFERENCES cv_profiles(user_id,id),
 UNIQUE(user_id,id), UNIQUE(profile_id,version)
);
CREATE TABLE cv_selected (
 user_id TEXT PRIMARY KEY, version_id TEXT NOT NULL,
 FOREIGN KEY(user_id,version_id) REFERENCES cv_versions(user_id,id)
);
CREATE TABLE cv_files (
 version_id TEXT PRIMARY KEY REFERENCES cv_versions(id),
 checksum TEXT NOT NULL, data BLOB NOT NULL CHECK(length(data) BETWEEN 1 AND 1500000)
);
CREATE TABLE applications (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL, job_id TEXT NOT NULL, title TEXT NOT NULL,
 company TEXT NOT NULL, cv_version_id TEXT, method TEXT NOT NULL, recipient TEXT NOT NULL,
 status TEXT NOT NULL, applied_at TEXT, notes TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 1, updated INTEGER NOT NULL,
 FOREIGN KEY(user_id,cv_version_id) REFERENCES cv_versions(user_id,id)
);
CREATE INDEX applications_job ON applications(user_id,job_id);
CREATE INDEX applications_cv ON applications(user_id,cv_version_id,status);
CREATE INDEX applications_status ON applications(user_id,status,updated);
CREATE TABLE application_events (
 application_id TEXT NOT NULL REFERENCES applications(id), revision INTEGER NOT NULL,
 from_status TEXT, to_status TEXT NOT NULL, notes TEXT NOT NULL, created INTEGER NOT NULL,
 PRIMARY KEY(application_id,revision)
);
CREATE TRIGGER record_application AFTER INSERT ON applications BEGIN
 INSERT INTO application_events VALUES(NEW.id,NEW.revision,NULL,NEW.status,NEW.notes,NEW.updated);
END;
CREATE TRIGGER record_change AFTER UPDATE ON applications BEGIN
 INSERT INTO application_events VALUES(NEW.id,NEW.revision,OLD.status,NEW.status,NEW.notes,NEW.updated);
END;
