-- Supabase cloud schema for Parchi-Pay sync
-- Run this in Supabase SQL editor to set up the cloud tables

-- Enable RLS on all tables
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Traders table (account-level, one per device sign-up)
CREATE TABLE IF NOT EXISTS traders (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  firm_name_hi TEXT NOT NULL DEFAULT '',
  firm_name_en TEXT NOT NULL DEFAULT '',
  mandi_name TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Farmers table (per-trader)
CREATE TABLE IF NOT EXISTS farmers (
  id TEXT NOT NULL,
  trader_id TEXT NOT NULL REFERENCES traders(id) ON DELETE CASCADE,
  name_hi TEXT,
  name_en TEXT,
  aliases JSONB NOT NULL DEFAULT '[]',
  village TEXT,
  phone TEXT,
  upi_vpa TEXT,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted BOOLEAN NOT NULL DEFAULT false,
  PRIMARY KEY (trader_id, id)
);
CREATE INDEX IF NOT EXISTS idx_farmers_trader ON farmers(trader_id);
CREATE INDEX IF NOT EXISTS idx_farmers_updated ON farmers(updated_at);

-- Rate cards (per-trader)
CREATE TABLE IF NOT EXISTS rate_cards (
  id TEXT NOT NULL,
  trader_id TEXT NOT NULL REFERENCES traders(id) ON DELETE CASCADE,
  effective_from TEXT NOT NULL,
  json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (trader_id, id)
);
CREATE INDEX IF NOT EXISTS idx_rate_cards_trader ON rate_cards(trader_id);

-- Settlements (per-trader)
CREATE TABLE IF NOT EXISTS settlements (
  id TEXT NOT NULL,
  trader_id TEXT NOT NULL REFERENCES traders(id) ON DELETE CASCADE,
  slip_no TEXT NOT NULL,
  mandi_date TEXT NOT NULL,
  farmer_id TEXT NOT NULL,
  commodity TEXT NOT NULL,
  status TEXT NOT NULL,
  grams INTEGER NOT NULL,
  bhav INTEGER NOT NULL,
  gross INTEGER NOT NULL,
  payable INTEGER NOT NULL,
  json JSONB NOT NULL,
  verify_code TEXT NOT NULL DEFAULT '',
  supersedes TEXT,
  superseded_by TEXT,
  void_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (trader_id, id)
);
CREATE INDEX IF NOT EXISTS idx_settlements_trader_date ON settlements(trader_id, mandi_date);

-- Ledger entries (per-trader)
CREATE TABLE IF NOT EXISTS ledger_entries (
  id TEXT NOT NULL,
  trader_id TEXT NOT NULL REFERENCES traders(id) ON DELETE CASCADE,
  at TIMESTAMPTZ NOT NULL,
  mandi_date TEXT NOT NULL,
  settlement_id TEXT,
  book TEXT NOT NULL,
  account TEXT NOT NULL,
  dr INTEGER NOT NULL DEFAULT 0,
  cr INTEGER NOT NULL DEFAULT 0,
  memo TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (trader_id, id)
);
CREATE INDEX IF NOT EXISTS idx_ledger_trader_date ON ledger_entries(trader_id, mandi_date);
CREATE INDEX IF NOT EXISTS idx_ledger_trader_account ON ledger_entries(trader_id, book, account);

-- Payout chunks (per-trader)
CREATE TABLE IF NOT EXISTS payout_chunks (
  id TEXT NOT NULL,
  trader_id TEXT NOT NULL REFERENCES traders(id) ON DELETE CASCADE,
  settlement_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  amount INTEGER NOT NULL,
  channel TEXT NOT NULL,
  status TEXT NOT NULL,
  paid_at TIMESTAMPTZ,
  utr TEXT,
  upi_link TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (trader_id, id)
);
CREATE INDEX IF NOT EXISTS idx_chunks_trader_settlement ON payout_chunks(trader_id, settlement_id);

-- Settings (per-trader, key-value like local)
CREATE TABLE IF NOT EXISTS settings (
  trader_id TEXT NOT NULL REFERENCES traders(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (trader_id, key)
);

-- Sync metadata: tracks last sync timestamp per table per trader
CREATE TABLE IF NOT EXISTS sync_metadata (
  trader_id TEXT NOT NULL REFERENCES traders(id) ON DELETE CASCADE,
  table_name TEXT NOT NULL,
  last_synced_at TIMESTAMPTZ NOT NULL DEFAULT '1970-01-01T00:00:00Z',
  PRIMARY KEY (trader_id, table_name)
);

-- Enable Row Level Security
ALTER TABLE traders ENABLE ROW LEVEL SECURITY;
ALTER TABLE farmers ENABLE ROW LEVEL SECURITY;
ALTER TABLE rate_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE payout_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE sync_metadata ENABLE ROW LEVEL SECURITY;

-- RLS policies: traders can only access their own data
CREATE POLICY "traders_own" ON traders FOR ALL USING (id = current_setting('app.trader_id', true));
CREATE POLICY "farmers_own" ON farmers FOR ALL USING (trader_id = current_setting('app.trader_id', true));
CREATE POLICY "rate_cards_own" ON rate_cards FOR ALL USING (trader_id = current_setting('app.trader_id', true));
CREATE POLICY "settlements_own" ON settlements FOR ALL USING (trader_id = current_setting('app.trader_id', true));
CREATE POLICY "ledger_own" ON ledger_entries FOR ALL USING (trader_id = current_setting('app.trader_id', true));
CREATE POLICY "chunks_own" ON payout_chunks FOR ALL USING (trader_id = current_setting('app.trader_id', true));
CREATE POLICY "settings_own" ON settings FOR ALL USING (trader_id = current_setting('app.trader_id', true));
CREATE POLICY "sync_meta_own" ON sync_metadata FOR ALL USING (trader_id = current_setting('app.trader_id', true));

-- Updated_at auto-trigger
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_farmers_updated BEFORE UPDATE ON farmers FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_rate_cards_updated BEFORE UPDATE ON rate_cards FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_settlements_updated BEFORE UPDATE ON settlements FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_ledger_updated BEFORE UPDATE ON ledger_entries FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_chunks_updated BEFORE UPDATE ON payout_chunks FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_settings_updated BEFORE UPDATE ON settings FOR EACH ROW EXECUTE FUNCTION set_updated_at();
