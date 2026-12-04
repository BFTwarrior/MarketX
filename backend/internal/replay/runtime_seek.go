package replay

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/marketx/backend/internal/db/gen"
)

func applySynchronizedSeek(
	ctx context.Context,
	q runtimeBarQueries,
	session *gen.ReplaySession,
	tracks []gen.ListReplayTracksForSessionForUpdateRow,
	input CommandInput,
	ledger *ledgerRuntime,
) ([]eventDraft, bool, error) {
	commandType := strings.ToLower(strings.TrimSpace(input.Type))
	target, resetTrading, err := parseSeekRequest(input, commandType, session.StartTime.Time)
	if err != nil {
		return nil, false, err
	}
	drafts := make([]eventDraft, 0, len(tracks)*2+2)
	resetDrafts, _, err := rewindTradingForSeek(ctx, session, ledger, target, resetTrading)
	if err != nil {
		return nil, false, err
	}
	drafts = append(drafts, resetDrafts...)
	for i := range tracks {
		track := &tracks[i]
		if _, seekErr := seekTrackTo(ctx, q, track, target); seekErr != nil {
			return nil, false, seekErr
		}
		drafts = append(drafts, eventDraft{typ: "track.reset", payload: map[string]any{
			"trackId": uuidString(track.ID), "cursorSeq": track.CursorSeq, "visibleThrough": track.VisibleThrough.Time,
		}})
		drafts = append(drafts, eventDraft{typ: "cursor.advanced", payload: map[string]any{
			"trackId": uuidString(track.ID), "cursorSeq": track.CursorSeq, "visibleThrough": track.VisibleThrough.Time,
		}})
	}
	session.SimulatedTime = timestamp(target)
	session.Status = gen.ReplaySessionStatusPaused
	reason := commandType
	session.PauseReason = &reason
	speed, _ := session.Speed.Float64Value()
	drafts = append(drafts, eventDraft{typ: "state.changed", payload: map[string]any{
		"status": string(session.Status), "speed": speed.Float64, "pauseReason": session.PauseReason,
		"replayIntervalSeconds": session.ReplayIntervalSeconds,
	}})
	return drafts, true, nil
}

func applySynchronizedReplayInterval(session *gen.ReplaySession, tracks []gen.ListReplayTracksForSessionForUpdateRow, input CommandInput) ([]eventDraft, bool, error) {
	var body struct {
		ReplayInterval string `json:"replayInterval"`
	}
	if err := json.Unmarshal(normalizedPayload(input.Payload), &body); err != nil {
		return nil, false, fmt.Errorf("%w: invalid replay interval payload", ErrBadRequest)
	}
	normalized := make([]normalizedTrackInput, 0, len(tracks))
	for _, track := range tracks {
		_, chartSeconds, _ := normalizeTimeframe(track.ChartTimeframe)
		normalized = append(normalized, normalizedTrackInput{
			input:        TrackInput{Slot: int(track.Slot), Symbol: track.Symbol, ChartTimeframe: track.ChartTimeframe},
			chartSeconds: chartSeconds, sourceTimeframe: track.SourceTimeframe, sourceSeconds: int(track.BaseIntervalSeconds),
		})
	}
	interval, err := resolveReplayIntervalForTracks(body.ReplayInterval, normalized)
	if err != nil {
		return nil, false, err
	}
	if int32(interval) == session.ReplayIntervalSeconds {
		return nil, false, nil
	}
	session.ReplayIntervalSeconds = int32(interval)
	speed, _ := session.Speed.Float64Value()
	return []eventDraft{{typ: "state.changed", payload: map[string]any{
		"status": string(session.Status), "speed": speed.Float64, "pauseReason": session.PauseReason,
		"replayIntervalSeconds": session.ReplayIntervalSeconds,
	}}}, true, nil
}

// applySingleTrackSeek is the one-track shape of a seek/restart command. It
// shares payload parsing, the trading rewind and the cursor rewind with the
// synchronized path; only the trailing draft differs because the shared
// finalizer in applyRuntimeTransition emits cursor.advanced.
func applySingleTrackSeek(ctx context.Context, q runtimeBarQueries, session *gen.ReplaySession, track *gen.ListReplayTracksForSessionForUpdateRow, input CommandInput, commandType string, ledger *ledgerRuntime) ([]eventDraft, bool, error) {
	target, resetTrading, err := parseSeekRequest(input, commandType, session.StartTime.Time)
	if err != nil {
		return nil, false, err
	}
	drafts, tradeChanged, err := rewindTradingForSeek(ctx, session, ledger, target, resetTrading)
	if err != nil {
		return nil, false, err
	}
	selectedTime, err := seekTrackTo(ctx, q, track, target)
	if err != nil {
		return nil, false, err
	}
	drafts = append(drafts, eventDraft{typ: "track.reset", payload: map[string]any{
		"trackId": uuidString(track.ID), "cursorSeq": track.CursorSeq, "visibleThrough": track.VisibleThrough.Time,
	}})
	session.SimulatedTime = selectedTime
	session.Status = gen.ReplaySessionStatusPaused
	reason := commandType
	session.PauseReason = &reason
	return drafts, tradeChanged, nil
}

// parseSeekRequest normalizes the seek and restart payloads. Restart ignores
// parse failures exactly as the original command branch did.
func parseSeekRequest(input CommandInput, commandType string, defaultTarget time.Time) (time.Time, bool, error) {
	if commandType != "seek" {
		var body struct {
			ResetTrading bool `json:"resetTrading"`
		}
		_ = json.Unmarshal(normalizedPayload(input.Payload), &body)
		return defaultTarget, body.ResetTrading, nil
	}
	var body struct {
		Time         time.Time `json:"time"`
		ResetTrading bool      `json:"resetTrading"`
	}
	if err := json.Unmarshal(normalizedPayload(input.Payload), &body); err != nil || body.Time.IsZero() {
		return time.Time{}, false, fmt.Errorf("%w: seek.time is required", ErrBadRequest)
	}
	return body.Time.UTC(), body.ResetTrading, nil
}

// rewindTradingForSeek resets the trading projection when a seek moves the clock
// backwards. It reports whether fills were reset so each seek path keeps its own
// changed-flag semantics: the synchronized path always reports changed, while
// the single-track path only reports it when a reset was emitted.
func rewindTradingForSeek(ctx context.Context, session *gen.ReplaySession, ledger *ledgerRuntime, target time.Time, resetTrading bool) ([]eventDraft, bool, error) {
	if ledger == nil || !target.Before(session.SimulatedTime.Time) {
		return nil, false, nil
	}
	hasFills, err := ledger.hasFills(ctx)
	if err != nil {
		return nil, false, err
	}
	if hasFills && !resetTrading {
		return nil, false, ErrRewindRequiresFork
	}
	if !hasFills {
		return nil, false, nil
	}
	resetEvents, err := ledger.reset(ctx, target)
	if err != nil {
		return nil, false, err
	}
	return resetEvents, true, nil
}

// seekTrackTo validates the target against the track bounds, rewinds the cursor
// through the stored rows and returns the bar open time the command publishes.
func seekTrackTo(ctx context.Context, q runtimeBarQueries, track *gen.ListReplayTracksForSessionForUpdateRow, target time.Time) (pgtype.Timestamptz, error) {
	lastAvailable := track.LastTime.Time.Add(time.Duration(track.BaseIntervalSeconds) * time.Second)
	if target.Before(track.FirstTime.Time) || !target.Before(lastAvailable) {
		return pgtype.Timestamptz{}, &DataUnavailableError{
			FirstAvailable: track.FirstTime.Time, LastAvailable: lastAvailable,
			Slot: int(track.Slot), Symbol: track.Symbol, ChartTimeframe: track.ChartTimeframe,
		}
	}
	selected, err := q.FindReplayDatasetBarAtOrBefore(ctx, gen.FindReplayDatasetBarAtOrBeforeParams{DatasetID: track.DatasetID, OpenTime: timestamp(target)})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return pgtype.Timestamptz{}, &DataUnavailableError{
				FirstAvailable: track.FirstTime.Time, LastAvailable: lastAvailable,
				Slot: int(track.Slot), Symbol: track.Symbol, ChartTimeframe: track.ChartTimeframe,
			}
		}
		return pgtype.Timestamptz{}, err
	}
	rows, err := q.ListReplayDatasetBarsThroughSeq(ctx, gen.ListReplayDatasetBarsThroughSeqParams{DatasetID: track.DatasetID, Seq: selected.Seq})
	if err != nil {
		return pgtype.Timestamptz{}, err
	}
	source := make([]sourceBar, 0, len(rows))
	for _, row := range rows {
		source = append(source, sourceBarFromRow(row))
	}
	_, state, err := aggregateRevealedBars(track.ChartTimeframe, source)
	if err != nil {
		return pgtype.Timestamptz{}, err
	}
	track.CursorSeq = selected.Seq
	track.VisibleThrough = selected.OpenTime
	track.AggregateState = marshalAggregateState(state)
	return selected.OpenTime, nil
}
