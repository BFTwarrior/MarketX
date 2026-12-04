-- Add an explicit principal kind for server-created anonymous sessions.
-- Existing registered users remain registered; no user or owner IDs change.
ALTER TABLE users
  ADD COLUMN is_guest boolean NOT NULL DEFAULT false;

ALTER TABLE users
  ADD CONSTRAINT users_guest_email_reserved CHECK (
    NOT is_guest OR email::text ~ '^guest[+][0-9a-f-]+@guest[.]marketlens[.]invalid$'
  );

CREATE INDEX idx_users_guest_created ON users (created_at)
  WHERE is_guest = true;
