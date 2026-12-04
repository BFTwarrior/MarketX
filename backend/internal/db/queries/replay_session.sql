-- name: CreateReplaySession :one
INSERT INTO replay_sessions (
  user_id, status, mode, speed, replay_interval_seconds,
  start_time, simulated_time, end_time, pause_reason, config
) VALUES ($1, 'paused', $2, $3, $4, $5, $5, $6, 'created', $7)
RETURNING *;

-- name: CreateReplayTrack :one
INSERT INTO replay_tracks (
  session_id, dataset_id, slot, symbol, provider, chart_timeframe,
  cursor_seq, visible_through, aggregate_state
) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
RETURNING *;

-- name: GetReplaySessionForUser :one
SELECT * FROM replay_sessions WHERE id = $1 AND user_id = $2;

-- name: ListReplayTracksForSession :many
SELECT t.*, d.data_kind, d.source_timeframe, d.base_interval_seconds,
       d.first_time, d.last_time, d.snapshot_at, d.row_count,
       d.checksum_sha256, d.status AS dataset_status
FROM replay_tracks t
JOIN replay_datasets d ON d.id = t.dataset_id
WHERE t.session_id = $1
ORDER BY t.slot;

-- name: CloseReplaySessionForUser :one
UPDATE replay_sessions SET
  status = 'closed', pause_reason = 'closed', closed_at = now(), version = version + 1
WHERE id = $1 AND user_id = $2 AND status <> 'closed'
RETURNING *;

-- name: DeleteExpiredReplaySessions :execrows
DELETE FROM replay_sessions
WHERE id IN (
  SELECT candidate.id FROM replay_sessions candidate
  WHERE candidate.status IN ('closed', 'failed')
    AND COALESCE(candidate.closed_at, candidate.updated_at) < $1
  ORDER BY COALESCE(candidate.closed_at, candidate.updated_at)
  LIMIT $2
);

-- name: GetReplayTrackForUser :one
SELECT t.*, d.data_kind, d.source_timeframe, d.base_interval_seconds,
       d.first_time, d.last_time, d.snapshot_at, d.row_count,
       d.checksum_sha256, d.status AS dataset_status
FROM replay_tracks t
JOIN replay_sessions s ON s.id = t.session_id
JOIN replay_datasets d ON d.id = t.dataset_id
WHERE t.id = $1 AND t.session_id = $2 AND s.user_id = $3;

-- name: ListPlayingReplaySessions :many
SELECT id, user_id FROM replay_sessions WHERE status = 'playing' ORDER BY updated_at;

-- name: GetReplaySessionForUserForUpdate :one
SELECT * FROM replay_sessions WHERE id = $1 AND user_id = $2 FOR UPDATE;

-- name: ListReplayTracksForSessionForUpdate :many
SELECT t.*, d.data_kind, d.source_timeframe, d.base_interval_seconds,
       d.first_time, d.last_time, d.snapshot_at, d.row_count,
       d.checksum_sha256, d.status AS dataset_status
FROM replay_tracks t
JOIN replay_datasets d ON d.id = t.dataset_id
WHERE t.session_id = $1
ORDER BY t.slot
FOR UPDATE OF t;
