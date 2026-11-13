CREATE TABLE search_rules (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  marketplace TEXT NOT NULL CHECK(marketplace IN ('shopee','mercado_livre')),
  niche TEXT NOT NULL,
  keywords_json TEXT NOT NULL,
  min_price REAL CHECK(min_price IS NULL OR min_price>=0),
  max_price REAL CHECK(max_price IS NULL OR max_price>=0),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK(min_price IS NULL OR max_price IS NULL OR min_price<=max_price)
);
CREATE INDEX idx_search_rules_org_enabled ON search_rules(organization_id,enabled,created_at);
