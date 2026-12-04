DROP INDEX IF EXISTS idx_users_guest_created;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_guest_email_reserved;
ALTER TABLE users DROP COLUMN IF EXISTS is_guest;
