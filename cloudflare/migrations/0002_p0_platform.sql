-- 0002_p0_platform.sql — evolução do esquema para o P0 (aplicar somente após 0001_baseline).
-- NÃO aplicar em produção sem autorização do usuário; ver docs/DEPLOY.md.

ALTER TABLE organizations ADD COLUMN publishing_enabled INTEGER NOT NULL DEFAULT 1;

ALTER TABLE campaigns ADD COLUMN destination_id TEXT REFERENCES destinations(id);
ALTER TABLE campaigns ADD COLUMN auto_approve INTEGER NOT NULL DEFAULT 0;
ALTER TABLE campaigns ADD COLUMN last_run_at TEXT;
ALTER TABLE campaigns ADD COLUMN min_price REAL;
ALTER TABLE campaigns ADD COLUMN max_price REAL;
ALTER TABLE campaigns ADD COLUMN exclude_keywords TEXT NOT NULL DEFAULT '';

ALTER TABLE destinations ADD COLUMN min_interval_minutes INTEGER NOT NULL DEFAULT 15;
ALTER TABLE destinations ADD COLUMN daily_limit INTEGER NOT NULL DEFAULT 20;
ALTER TABLE destinations ADD COLUMN title TEXT;
ALTER TABLE destinations ADD COLUMN last_error TEXT;

ALTER TABLE connections ADD COLUMN last_verified_at TEXT;
ALTER TABLE connections ADD COLUMN last_error TEXT;
CREATE UNIQUE INDEX idx_connections_org_provider ON connections(organization_id, provider);

ALTER TABLE offers ADD COLUMN image_url TEXT;
ALTER TABLE offers ADD COLUMN discount_rate REAL;
ALTER TABLE offers ADD COLUMN commission_rate REAL;
ALTER TABLE offers ADD COLUMN rating REAL;
ALTER TABLE offers ADD COLUMN source TEXT NOT NULL DEFAULT 'api';

ALTER TABLE publication_jobs ADD COLUMN attempt_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE publication_jobs ADD COLUMN last_error TEXT;
ALTER TABLE publication_jobs ADD COLUMN approved_by TEXT;
ALTER TABLE publication_jobs ADD COLUMN approved_at TEXT;
ALTER TABLE publication_jobs ADD COLUMN sent_at TEXT;
ALTER TABLE publication_jobs ADD COLUMN next_attempt_at TEXT;
ALTER TABLE publication_jobs ADD COLUMN claimed_at TEXT;
ALTER TABLE publication_jobs ADD COLUMN message_text TEXT NOT NULL DEFAULT '';
ALTER TABLE publication_jobs ADD COLUMN image_url TEXT;
ALTER TABLE publication_jobs ADD COLUMN offer_fetched_at TEXT;
CREATE INDEX idx_jobs_dispatch ON publication_jobs(status, next_attempt_at, scheduled_for);
CREATE INDEX idx_jobs_dest ON publication_jobs(destination_id, status, sent_at);
CREATE INDEX idx_jobs_dedupe ON publication_jobs(organization_id, destination_id, offer_id, created_at);

CREATE TABLE invitations (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('operator','viewer')),
  invited_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TEXT NOT NULL,
  accepted_at TEXT
);
CREATE UNIQUE INDEX idx_invitations_open ON invitations(organization_id, email) WHERE accepted_at IS NULL;
CREATE INDEX idx_invitations_email ON invitations(email, accepted_at);
