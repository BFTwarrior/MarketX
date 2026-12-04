-- Phase 1 of the alert model v2 work: expiry, message and per-alert channels.
-- Additive only: the legacy alert_condition / alert_status enums are untouched
-- because PostgreSQL cannot drop enum values (see 0021 down migration).

BEGIN;

ALTER TABLE alerts
  ADD COLUMN expiry_kind text NOT NULL DEFAULT 'never',
  ADD COLUMN expires_at timestamptz,
  ADD COLUMN expired_at timestamptz,
  ADD COLUMN message text,
  ADD COLUMN message_custom boolean NOT NULL DEFAULT false,
  ADD COLUMN notification_schedule jsonb NOT NULL DEFAULT '{"mode":"24/7"}'::jsonb,
  ADD COLUMN toast boolean NOT NULL DEFAULT true,
  ADD COLUMN email boolean NOT NULL DEFAULT false,
  ADD COLUMN email_plain boolean NOT NULL DEFAULT false,
  ADD COLUMN webhook boolean NOT NULL DEFAULT false;

ALTER TABLE alerts
  ADD CONSTRAINT alerts_expiry_kind_check
    CHECK (expiry_kind IN ('never', 'endOfDay', 'oneWeek', 'oneMonth', 'custom')),
  ADD CONSTRAINT alerts_expiry_consistency_check
    CHECK (
      (expiry_kind = 'never' AND expires_at IS NULL)
      OR (expiry_kind <> 'never' AND expires_at IS NOT NULL)
    ),
  ADD CONSTRAINT alerts_expires_after_created_check
    CHECK (expires_at IS NULL OR expires_at > created_at),
  ADD CONSTRAINT alerts_message_len_check
    CHECK (message IS NULL OR char_length(message) <= 500);

CREATE INDEX idx_alerts_due_expiry
  ON alerts (expires_at)
  WHERE status = 'active' AND enabled AND expires_at IS NOT NULL;

COMMIT;
