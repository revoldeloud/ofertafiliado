CREATE TABLE storefront_settings (
 organization_id TEXT PRIMARY KEY REFERENCES organizations(id),
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
 title TEXT NOT NULL DEFAULT 'Achadinhos',
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE storefront_content (
 organization_id TEXT NOT NULL REFERENCES organizations(id),
 offer_id TEXT NOT NULL REFERENCES offers(id),
 description TEXT NOT NULL DEFAULT '',
 video_url TEXT,
 PRIMARY KEY(organization_id,offer_id)
);
