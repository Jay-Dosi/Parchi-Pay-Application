import type { DbAdapter } from './db';

export async function runMigrations(db: DbAdapter): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS farmers (
      id TEXT PRIMARY KEY,
      name_hi TEXT,
      name_en TEXT,
      aliases TEXT NOT NULL DEFAULT '[]',
      village TEXT,
      phone TEXT,
      upi_vpa TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rate_cards (
      id TEXT PRIMARY KEY,
      effective_from TEXT NOT NULL,
      json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS slip_counters (
      mandi_date TEXT PRIMARY KEY,
      last INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settlements (
      id TEXT PRIMARY KEY,
      slip_no TEXT UNIQUE NOT NULL,
      mandi_date TEXT NOT NULL,
      farmer_id TEXT NOT NULL REFERENCES farmers(id),
      commodity TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('confirmed','void')),
      grams INTEGER NOT NULL,
      bhav INTEGER NOT NULL,
      gross INTEGER NOT NULL,
      payable INTEGER NOT NULL,
      json TEXT NOT NULL,
      verify_code TEXT NOT NULL,
      supersedes TEXT,
      superseded_by TEXT,
      void_reason TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payout_chunks (
      id TEXT PRIMARY KEY,
      settlement_id TEXT NOT NULL REFERENCES settlements(id),
      seq INTEGER NOT NULL,
      amount INTEGER NOT NULL,
      channel TEXT NOT NULL CHECK (channel IN ('upi','bank','cash')),
      status TEXT NOT NULL CHECK (status IN ('pending','paid')),
      paid_at TEXT,
      utr TEXT,
      upi_link TEXT
    );

    CREATE TABLE IF NOT EXISTS ledger_entries (
      id TEXT PRIMARY KEY,
      at TEXT NOT NULL,
      mandi_date TEXT NOT NULL,
      settlement_id TEXT,
      book TEXT NOT NULL CHECK (book IN ('farmer','day')),
      account TEXT NOT NULL,
      dr INTEGER NOT NULL DEFAULT 0,
      cr INTEGER NOT NULL DEFAULT 0,
      memo TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS utterances (
      id TEXT PRIMARY KEY,
      at TEXT NOT NULL,
      mandi_date TEXT NOT NULL,
      text TEXT NOT NULL,
      settlement_id TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_settlements_date ON settlements(mandi_date, status);
    CREATE INDEX IF NOT EXISTS idx_settlements_farmer ON settlements(farmer_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_ledger_account ON ledger_entries(book, account, at);
    CREATE INDEX IF NOT EXISTS idx_chunks_settlement ON payout_chunks(settlement_id);

    CREATE TABLE IF NOT EXISTS audit_log (
      id TEXT PRIMARY KEY,
      at TEXT NOT NULL,
      actor TEXT NOT NULL,
      category TEXT NOT NULL,
      entity_id TEXT,
      action TEXT NOT NULL,
      detail_json TEXT NOT NULL DEFAULT '{}'
    );

    CREATE TABLE IF NOT EXISTS trader_accounts (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT UNIQUE NOT NULL,
      firm_name_hi TEXT NOT NULL,
      firm_name_en TEXT NOT NULL,
      mandi_name TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      workspace_db TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS trusted_issuer_keys (
      key_id TEXT PRIMARY KEY,
      firm_name_en TEXT NOT NULL,
      licence_no TEXT NOT NULL,
      public_key_b64u TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('active','rotated','revoked')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pakki_records (
      settlement_id TEXT PRIMARY KEY REFERENCES settlements(id),
      slip_no TEXT NOT NULL,
      key_id TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      signature_b64u TEXT NOT NULL,
      short_digest8 TEXT NOT NULL,
      qr_url TEXT NOT NULL,
      farmer_ack_status TEXT NOT NULL DEFAULT 'unacknowledged' CHECK (farmer_ack_status IN ('unacknowledged','acknowledged','discrepancy_reported')),
      farmer_ack_note TEXT,
      ack_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chunk_meta (
      chunk_id TEXT PRIMARY KEY REFERENCES payout_chunks(id),
      settlement_id TEXT NOT NULL REFERENCES settlements(id),
      detailed_status TEXT NOT NULL,
      extended_channel TEXT NOT NULL,
      operator TEXT,
      initiated_at TEXT,
      reconciled_at TEXT,
      failed_reason TEXT,
      bank_beneficiary_json TEXT,
      cash_receipt_json TEXT
    );

    CREATE TABLE IF NOT EXISTS custom_commodities (
      key TEXT PRIMARY KEY,
      label_hi TEXT NOT NULL,
      label_en TEXT NOT NULL,
      aliases TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rag_index (
      id TEXT PRIMARY KEY,
      chunk_type TEXT NOT NULL,
      ref_id TEXT NOT NULL,
      chunk_text TEXT NOT NULL,
      embedding TEXT,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      embedded_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_rag_ref ON rag_index(chunk_type, ref_id);
    CREATE INDEX IF NOT EXISTS idx_rag_embedded ON rag_index(embedded_at);
    CREATE INDEX IF NOT EXISTS idx_audit_at ON audit_log(at DESC);
    CREATE INDEX IF NOT EXISTS idx_pakki_slip ON pakki_records(slip_no);
    CREATE INDEX IF NOT EXISTS idx_chunk_meta_settlement ON chunk_meta(settlement_id);
  `);

  // Backward-compatible column migrations for existing on-device databases
  const acctCols = await db.all<{ name: string }>('PRAGMA table_info(trader_accounts)');
  if (!acctCols.some((c) => c.name === 'workspace_db')) {
    await db.exec('ALTER TABLE trader_accounts ADD COLUMN workspace_db TEXT;');
  }

  // Add embedding_dim to rag_index so stale embeddings (wrong dimension) can be detected and re-embedded
  const ragCols = await db.all<{ name: string }>('PRAGMA table_info(rag_index)');
  if (!ragCols.some((c) => c.name === 'embedding_dim')) {
    await db.exec('ALTER TABLE rag_index ADD COLUMN embedding_dim INTEGER;');
  }
}
