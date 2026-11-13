ALTER TABLE publication_jobs ADD COLUMN message_snapshot TEXT;
ALTER TABLE publication_jobs ADD COLUMN approved_by TEXT REFERENCES users(id);
ALTER TABLE publication_jobs ADD COLUMN approved_at TEXT;
ALTER TABLE publication_jobs ADD COLUMN completed_at TEXT;
CREATE INDEX idx_publication_jobs_approval ON publication_jobs(organization_id,status,created_at);
