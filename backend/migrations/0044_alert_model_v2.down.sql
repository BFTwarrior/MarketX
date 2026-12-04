-- Refuse to drop v2 columns while any row still carries v2 data. This makes
-- the down migration safe: only a database whose v2 columns are all at their
-- legacy defaults may roll back.
DO $$
DECLARE
  v2_rows bigint;
BEGIN
  SELECT count(*) INTO v2_rows
  FROM alerts
  WHERE expiry_kind <> 'never'
     OR expires_at IS NOT NULL
     OR expired_at IS NOT NULL
     OR (message IS NOT NULL AND btrim(message) <> '')
     OR message_custom
     OR notification_schedule IS DISTINCT FROM '{"mode":"24/7"}'::jsonb
     OR toast IS DISTINCT FROM true
     OR email
     OR email_plain
     OR webhook;

  IF v2_rows > 0 THEN
    RAISE EXCEPTION
      'refusing to drop alert model v2 columns: % alert(s) contain v2 data; export or downgrade them first',
      v2_rows;
  END IF;
END $$;

DROP INDEX IF EXISTS idx_alerts_due_expiry;

ALTER TABLE alerts
  DROP CONSTRAINT IF EXISTS alerts_message_len_check,
  DROP CONSTRAINT IF EXISTS alerts_expires_after_created_check,
  DROP CONSTRAINT IF EXISTS alerts_expiry_consistency_check,
  DROP CONSTRAINT IF EXISTS alerts_expiry_kind_check;

ALTER TABLE alerts
  DROP COLUMN IF EXISTS webhook,
  DROP COLUMN IF EXISTS email_plain,
  DROP COLUMN IF EXISTS email,
  DROP COLUMN IF EXISTS toast,
  DROP COLUMN IF EXISTS notification_schedule,
  DROP COLUMN IF EXISTS message_custom,
  DROP COLUMN IF EXISTS message,
  DROP COLUMN IF EXISTS expired_at,
  DROP COLUMN IF EXISTS expires_at,
  DROP COLUMN IF EXISTS expiry_kind;
