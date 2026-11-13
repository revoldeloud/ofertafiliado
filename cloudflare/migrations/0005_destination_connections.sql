-- Bind a verified destination to the bot credential that proved access.
-- Disconnecting that credential will invalidate these destinations.
ALTER TABLE destinations ADD COLUMN connection_id TEXT REFERENCES connections(id);
CREATE INDEX idx_destinations_connection ON destinations(organization_id,connection_id,enabled);
