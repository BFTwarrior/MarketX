-- name: LockReplayDatasetChecksum :exec
SELECT pg_advisory_xact_lock(hashtextextended($1, 0));

-- name: GetReadyReplayDatasetByChecksum :one
SELECT * FROM replay_datasets
WHERE checksum_sha256 = $1 AND status = 'ready'
LIMIT 1;

-- name: CreateReplayDataset :one
INSERT INTO replay_datasets (
  provider, symbol, data_kind, source_timeframe, base_interval_seconds,
  snapshot_at, source_meta
) VALUES ($1, $2, 'bars', $3, $4, $5, $6)
RETURNING *;

-- name: CreateReplayDatasetBar :exec
INSERT INTO replay_dataset_bars (
  dataset_id, seq, open_time, interval_seconds, open, high, low, close, volume, complete
) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10);

-- name: MarkReplayDatasetReady :one
UPDATE replay_datasets SET
  first_time = $2, last_time = $3, row_count = $4,
  checksum_sha256 = $5, status = 'ready', last_error = NULL, ready_at = now()
WHERE id = $1
RETURNING *;

-- name: DeleteUnusedReplayDatasets :execrows
DELETE FROM replay_datasets d
WHERE d.id IN (
  SELECT candidate.id FROM replay_datasets candidate
  WHERE candidate.updated_at < $1
    AND NOT EXISTS (SELECT 1 FROM replay_tracks t WHERE t.dataset_id = candidate.id)
  ORDER BY candidate.updated_at
  LIMIT $2
);

-- name: GetReplayDatasetBarBySeq :one
SELECT * FROM replay_dataset_bars WHERE dataset_id = $1 AND seq = $2;

-- name: ListReplayDatasetBarsThroughSeq :many
SELECT * FROM replay_dataset_bars
WHERE dataset_id = $1 AND seq <= $2
ORDER BY seq;

-- name: ListReplayDatasetBarsBySeqRange :many
SELECT * FROM replay_dataset_bars
WHERE dataset_id = $1 AND seq > $2 AND seq <= $3
ORDER BY seq;

-- name: FindReplayDatasetBarAtOrBefore :one
SELECT * FROM replay_dataset_bars
WHERE dataset_id = $1 AND open_time <= $2
ORDER BY open_time DESC
LIMIT 1;
