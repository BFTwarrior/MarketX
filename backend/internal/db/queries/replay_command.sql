-- name: TryLockReplaySession :one
SELECT pg_try_advisory_xact_lock(hashtextextended($1, 0))::boolean;

-- name: GetReplayCommandByIdempotency :one
SELECT c.* FROM replay_commands c
JOIN replay_sessions s ON s.id = c.session_id
WHERE c.session_id = $1 AND s.user_id = $2 AND c.idempotency_key = $3;

-- name: NextReplayCommandSeq :one
SELECT COALESCE(MAX(command_seq), 0)::bigint + 1 FROM replay_commands WHERE session_id = $1;

-- name: CreateReplayCommand :one
INSERT INTO replay_commands (
  session_id, command_seq, idempotency_key, expected_version, command_type, payload
) VALUES ($1, $2, $3, $4, $5, $6)
RETURNING *;

-- name: MarkReplayCommandApplied :one
UPDATE replay_commands SET status = 'applied', result = $2, processed_at = now()
WHERE id = $1
RETURNING *;

-- name: MarkReplayCommandRejected :one
UPDATE replay_commands SET status = 'rejected', result = $2, processed_at = now()
WHERE id = $1
RETURNING *;

-- name: UpdateReplayRuntimeSession :one
UPDATE replay_sessions SET
  status = $2,
  version = $3,
  next_event_seq = $4,
  speed = $5,
  simulated_time = $6,
  pause_reason = $7,
  closed_at = $8,
  actor_owner = $9,
  actor_lease_until = $10,
  replay_interval_seconds = $11
WHERE id = $1
RETURNING *;

-- name: UpdateReplayTrackCursor :one
UPDATE replay_tracks SET cursor_seq = $2, visible_through = $3, aggregate_state = $4
WHERE id = $1
RETURNING *;
