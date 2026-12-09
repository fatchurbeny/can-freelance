-- Mode tanda tangan webhook designer AI (docs/knowledge/agent-webhook.md).
-- Aditif + idempoten: aman dijalankan ulang. Jalankan SEBELUM deploy kode (kode lama mengabaikan kolom ini).
ALTER TABLE agent_webhooks
  ADD COLUMN IF NOT EXISTS signing_scheme text NOT NULL DEFAULT 'portal';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_webhooks_signing_scheme_check') THEN
    ALTER TABLE agent_webhooks
      ADD CONSTRAINT agent_webhooks_signing_scheme_check CHECK (signing_scheme IN ('portal', 'standard'));
  END IF;
END $$;
