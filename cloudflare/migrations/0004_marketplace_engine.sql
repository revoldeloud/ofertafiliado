ALTER TABLE campaigns ADD COLUMN search_page INTEGER NOT NULL DEFAULT 1;
ALTER TABLE campaigns ADD COLUMN category_id TEXT;
ALTER TABLE campaigns ADD COLUMN min_discount REAL;
ALTER TABLE campaigns ADD COLUMN min_commission REAL;
ALTER TABLE campaigns ADD COLUMN min_rating REAL;
ALTER TABLE campaigns ADD COLUMN last_run_status TEXT;
ALTER TABLE campaigns ADD COLUMN last_run_error TEXT;
CREATE TABLE message_templates (organization_id TEXT PRIMARY KEY REFERENCES organizations(id), body TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE token_refresh_locks (organization_id TEXT PRIMARY KEY REFERENCES organizations(id), claim_id TEXT NOT NULL, expires_at TEXT NOT NULL);
