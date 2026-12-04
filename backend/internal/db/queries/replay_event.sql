-- name: ListReplayEventsForUser :many
SELECT e.* FROM replay_events e
JOIN replay_sessions s ON s.id = e.session_id
WHERE e.session_id = $1 AND s.user_id = $2 AND e.event_seq > $3
ORDER BY e.event_seq
LIMIT $4;

-- name: GetLatestReplayCheckpoint :one
SELECT c.* FROM replay_checkpoints c
JOIN replay_sessions s ON s.id = c.session_id
WHERE c.session_id = $1 AND s.user_id = $2
ORDER BY c.generation DESC, c.event_seq DESC
LIMIT 1;

-- name: CreateReplayEvent :one
INSERT INTO replay_events (
  session_id, event_seq, version, event_type, simulated_at, payload
) VALUES ($1, $2, $3, $4, $5, $6)
RETURNING *;

-- name: CreateReplayCheckpoint :one
INSERT INTO replay_checkpoints (
  session_id, generation, event_seq, simulated_time, snapshot, checksum_sha256
) VALUES ($1, $2, $3, $4, $5, $6)
RETURNING *;
