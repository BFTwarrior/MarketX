package replay

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/marketx/backend/internal/db/gen"
)

func snapshotFromRuntimeRows(
	session gen.ReplaySession,
	tracks []gen.ListReplayTracksForSessionForUpdateRow,
	trading *TradingSnapshot,
) SessionSnapshot {
	out := sessionSnapshot(session)
	out.Tracks = make([]TrackSnapshot, 0, len(tracks))
	for _, track := range tracks {
		checksum := ""
		if track.ChecksumSha256 != nil {
			checksum = *track.ChecksumSha256
		}
		out.Tracks = append(out.Tracks, TrackSnapshot{
			ID:             uuidString(track.ID),
			Slot:           int(track.Slot),
			Symbol:         track.Symbol,
			Provider:       track.Provider,
			MarketCalendar: marketCalendarFor(track.Provider, track.Symbol),
			ChartTimeframe: track.ChartTimeframe,
			CursorSeq:      track.CursorSeq,
			VisibleThrough: track.VisibleThrough.Time,
			Dataset: DatasetSnapshot{
				ID:                  uuidString(track.DatasetID),
				DataKind:            string(track.DataKind),
				SourceTimeframe:     track.SourceTimeframe,
				BaseIntervalSeconds: int(track.BaseIntervalSeconds),
				FirstAvailableTime:  track.FirstTime.Time,
				LastAvailableTime:   track.LastTime.Time,
				SnapshotAt:          track.SnapshotAt.Time,
				RowCount:            int(track.RowCount),
				ChecksumSHA256:      checksum,
				Status:              string(track.DatasetStatus),
			},
		})
	}
	out.Trading = trading
	return out
}

func snapshotWithQueries(ctx context.Context, q *gen.Queries, db tradingDB, uid, sid pgtype.UUID) (SessionSnapshot, error) {
	session, err := q.GetReplaySessionForUser(ctx, gen.GetReplaySessionForUserParams{ID: sid, UserID: uid})
	if err != nil {
		return SessionSnapshot{}, err
	}
	tracks, err := q.ListReplayTracksForSession(ctx, sid)
	if err != nil {
		return SessionSnapshot{}, err
	}
	out := sessionSnapshot(session)
	out.Tracks = make([]TrackSnapshot, 0, len(tracks))
	for _, track := range tracks {
		out.Tracks = append(out.Tracks, snapshotTrack(track))
	}
	out.Trading, err = loadTradingSnapshot(ctx, db, sid)
	if err != nil {
		return SessionSnapshot{}, err
	}
	return out, nil
}

func (r *Repo) Events(ctx context.Context, userID, sessionID string, afterSeq int64, limit int32) ([]EventEnvelope, error) {
	uid, err := parseUUID(userID)
	if err != nil {
		return nil, err
	}
	sid, err := parseUUID(sessionID)
	if err != nil {
		return nil, ErrNotFound
	}
	if _, err := r.queries.GetReplaySessionForUser(ctx, gen.GetReplaySessionForUserParams{ID: sid, UserID: uid}); errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	} else if err != nil {
		return nil, err
	}
	if afterSeq < 0 {
		afterSeq = 0
	}
	if limit <= 0 || limit > 1000 {
		limit = 1000
	}
	rows, err := r.queries.ListReplayEventsForUser(ctx, gen.ListReplayEventsForUserParams{SessionID: sid, UserID: uid, EventSeq: afterSeq, Limit: limit})
	if err != nil {
		return nil, err
	}
	out := make([]EventEnvelope, 0, len(rows))
	for _, row := range rows {
		out = append(out, eventEnvelope(row))
	}
	return out, nil
}

func (r *Repo) VerifyLatestCheckpoint(ctx context.Context, userID, sessionID string) error {
	uid, err := parseUUID(userID)
	if err != nil {
		return err
	}
	sid, err := parseUUID(sessionID)
	if err != nil {
		return ErrNotFound
	}
	checkpoint, err := r.queries.GetLatestReplayCheckpoint(ctx, gen.GetLatestReplayCheckpointParams{SessionID: sid, UserID: uid})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	var snapshot SessionSnapshot
	if err := json.Unmarshal(checkpoint.Snapshot, &snapshot); err != nil {
		return ErrCheckpointCorrupt
	}
	sum := sha256.Sum256(resultJSONForCheckpoint(snapshot))
	if hex.EncodeToString(sum[:]) != checkpoint.ChecksumSha256 {
		return ErrCheckpointCorrupt
	}
	return nil
}

func (r *Repo) PlayingSessions(ctx context.Context) ([][2]string, error) {
	rows, err := r.queries.ListPlayingReplaySessions(ctx)
	if err != nil {
		return nil, err
	}
	out := make([][2]string, 0, len(rows))
	for _, row := range rows {
		out = append(out, [2]string{uuidString(row.UserID), uuidString(row.ID)})
	}
	return out, nil
}

func eventEnvelope(row gen.ReplayEvent) EventEnvelope {
	return EventEnvelope{SessionID: uuidString(row.SessionID), EventSeq: row.EventSeq, Version: row.Version,
		SimulatedTime: row.SimulatedAt.Time, Type: row.EventType, Payload: json.RawMessage(row.Payload)}
}

func normalizedPayload(payload json.RawMessage) []byte {
	if len(payload) == 0 || string(payload) == "null" {
		return []byte("{}")
	}
	return payload
}

func resultJSONForCheckpoint(snapshot SessionSnapshot) []byte {
	payload, _ := json.Marshal(snapshot)
	return payload
}

// buildCommandResult assembles the command response and persists the checkpoint
// and applied marker through the command transaction. It takes the transaction
// handle rather than a Repo so it cannot escape the transaction.
func buildCommandResult(ctx context.Context, q *gen.Queries, tx pgx.Tx, sid pgtype.UUID, session gen.ReplaySession, tracks []gen.ListReplayTracksForSessionForUpdateRow, command gen.ReplayCommand, input CommandInput, drafts []eventDraft, changed bool) (CommandResult, error) {
	trading := input.RuntimeTrading
	if trading == nil || tradeChangedInDrafts(drafts) {
		snapshotTrading, err := loadTradingSnapshot(ctx, tx, sid)
		if err != nil {
			return CommandResult{}, err
		}
		trading = snapshotTrading
	}
	snapshot := snapshotFromRuntimeRows(session, tracks, trading)
	result := CommandResult{CommandID: uuidString(command.ID), Status: "applied", Snapshot: snapshot}
	resultJSON, err := json.Marshal(result)
	if err != nil {
		return CommandResult{}, err
	}
	if changed {
		checksum := sha256.Sum256(resultJSONForCheckpoint(snapshot))
		if _, err := q.CreateReplayCheckpoint(ctx, gen.CreateReplayCheckpointParams{
			SessionID: sid, Generation: session.Generation, EventSeq: snapshot.LastEventSeq,
			SimulatedTime: session.SimulatedTime, Snapshot: resultJSONForCheckpoint(snapshot), ChecksumSha256: hex.EncodeToString(checksum[:]),
		}); err != nil {
			return CommandResult{}, err
		}
	}
	if _, err := q.MarkReplayCommandApplied(ctx, gen.MarkReplayCommandAppliedParams{ID: command.ID, Result: resultJSON}); err != nil {
		return CommandResult{}, err
	}
	return result, nil
}
