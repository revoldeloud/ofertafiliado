-- Observações de preço retornadas pela API oficial de afiliados.
-- Idempotente para implantações existentes com 0001/0002 já aplicadas manualmente.
-- priceMin é o menor preço do produto (pode variar entre SKUs); não representa preço de tabela.
CREATE TABLE IF NOT EXISTS offer_price_observations (
  offer_id TEXT NOT NULL REFERENCES offers(id),
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  observed_at TEXT NOT NULL,
  price_amount REAL NOT NULL CHECK (price_amount >= 0),
  PRIMARY KEY (offer_id, observed_at)
);
CREATE INDEX IF NOT EXISTS idx_offer_prices_recent ON offer_price_observations(offer_id, observed_at DESC);
