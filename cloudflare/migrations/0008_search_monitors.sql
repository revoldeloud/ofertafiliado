-- Busca monitorada é independente de campanhas e nunca publica automaticamente.
CREATE TABLE search_monitors (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  marketplace TEXT NOT NULL CHECK (marketplace IN ('shopee','mercado_livre')),
  keyword TEXT NOT NULL,
  category_id TEXT,
  interval_minutes INTEGER NOT NULL CHECK (interval_minutes BETWEEN 60 AND 1440),
  min_price REAL,
  max_price REAL,
  min_discount REAL,
  min_rating REAL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused')),
  last_run_at TEXT,
  next_run_at TEXT NOT NULL,
  last_run_status TEXT,
  last_run_error TEXT,
  locked_at TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_search_monitors_due ON search_monitors(status,next_run_at,locked_at);
CREATE INDEX idx_search_monitors_org ON search_monitors(organization_id,status,created_at);

CREATE TABLE search_monitor_items (
  monitor_id TEXT NOT NULL REFERENCES search_monitors(id) ON DELETE CASCADE,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  marketplace TEXT NOT NULL,
  external_id TEXT NOT NULL,
  offer_id TEXT NOT NULL REFERENCES offers(id),
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  last_price_amount REAL NOT NULL,
  PRIMARY KEY (monitor_id,external_id)
);
CREATE INDEX idx_search_monitor_items_org ON search_monitor_items(organization_id,monitor_id,last_seen_at);

CREATE TABLE search_monitor_events (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  monitor_id TEXT NOT NULL REFERENCES search_monitors(id) ON DELETE CASCADE,
  offer_id TEXT NOT NULL REFERENCES offers(id),
  event_type TEXT NOT NULL CHECK (event_type IN ('new_offer','price_drop')),
  previous_price_amount REAL,
  new_price_amount REAL NOT NULL,
  observed_at TEXT NOT NULL
);
CREATE INDEX idx_search_monitor_events_org ON search_monitor_events(organization_id,monitor_id,observed_at DESC);
