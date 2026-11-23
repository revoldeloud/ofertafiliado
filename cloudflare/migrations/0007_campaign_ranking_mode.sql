ALTER TABLE campaigns ADD COLUMN ranking_mode TEXT NOT NULL DEFAULT 'best_deal'
  CHECK (ranking_mode IN ('best_deal','lowest_price'));
