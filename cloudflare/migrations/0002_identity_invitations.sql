-- One-time, expiring invitations for operator/viewer membership. Never store
-- the invitation token or the invitee's raw email address.
CREATE TABLE identity_invitations (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  email_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('operator','viewer')),
  invited_by TEXT NOT NULL REFERENCES users(id),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_identity_invitations_expiry ON identity_invitations(expires_at);
