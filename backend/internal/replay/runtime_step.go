package replay

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/marketx/backend/internal/db/gen"
)

const maxStepCount = 100

// resolveReplayStepTarget advances through provider-calendar gaps without
// inventing candles. The normal interval target remains authoritative whenever
// at least one track has a real row to reveal. Only an entirely empty interval
// jumps to the earliest next stored row, keeping synchronized tracks on one
// shared clock while making weekend/holiday playback responsive.
func resolveReplayStepTarget(
	ctx context.Context,
	q runtimeBarQueries,
	tracks []gen.ListReplayTracksForSessionForUpdateRow,
	targetTime time.Time,
	completionTime time.Time,
) ([]gen.ReplayDatasetBar, time.Time, error) {
	selectAtTarget := func(at time.Time) ([]gen.ReplayDatasetBar, bool, error) {
		selected := make([]gen.ReplayDatasetBar, len(tracks))
		advanced := false
		for i, track := range tracks {
			bar, err := q.FindReplayDatasetBarAtOrBefore(ctx, gen.FindReplayDatasetBarAtOrBeforeParams{
				DatasetID: track.DatasetID, OpenTime: timestamp(at),
			})
			if err != nil {
				if errors.Is(err, pgx.ErrNoRows) {
					return nil, false, &DataUnavailableError{
						FirstAvailable: track.FirstTime.Time, LastAvailable: track.LastTime.Time,
						Slot: int(track.Slot), Symbol: track.Symbol, ChartTimeframe: track.ChartTimeframe,
					}
				}
				return nil, false, err
			}
			selected[i] = bar
			advanced = advanced || bar.Seq > track.CursorSeq
		}
		return selected, advanced, nil
	}

	selected, advanced, err := selectAtTarget(targetTime)
	if err != nil || advanced || !targetTime.Before(completionTime) {
		return selected, targetTime, err
	}

	var nextTime time.Time
	for _, track := range tracks {
		if track.RowCount > 0 && track.CursorSeq+1 >= int64(track.RowCount) {
			continue
		}
		next, nextErr := q.GetReplayDatasetBarBySeq(ctx, gen.GetReplayDatasetBarBySeqParams{
			DatasetID: track.DatasetID, Seq: track.CursorSeq + 1,
		})
		if nextErr != nil {
			if errors.Is(nextErr, pgx.ErrNoRows) {
				continue
			}
			return nil, targetTime, nextErr
		}
		candidate := next.OpenTime.Time
		if !candidate.After(targetTime) || candidate.After(completionTime) {
			continue
		}
		if nextTime.IsZero() || candidate.Before(nextTime) {
			nextTime = candidate
		}
	}
	if nextTime.IsZero() {
		return selected, targetTime, nil
	}
	selected, _, err = selectAtTarget(nextTime)
	return selected, nextTime, err
}

func applySynchronizedStep(
	ctx context.Context,
	q runtimeBarQueries,
	session *gen.ReplaySession,
	tracks []gen.ListReplayTracksForSessionForUpdateRow,
	input CommandInput,
	ledger *ledgerRuntime,
) ([]eventDraft, bool, error) {
	commandType := strings.ToLower(strings.TrimSpace(input.Type))
	if commandType == "step" && session.Status != gen.ReplaySessionStatusPaused {
		return nil, false, fmt.Errorf("%w: step requires a paused session", ErrBadRequest)
	}
	if commandType == "__clock_step" && session.Status != gen.ReplaySessionStatusPlaying {
		return nil, false, nil
	}
	count, err := replayStepCount(input, commandType)
	if err != nil {
		return nil, false, err
	}
	oldStatus := session.Status
	oldSimulated := session.SimulatedTime.Time
	targetTime := oldSimulated.Add(time.Duration(int64(session.ReplayIntervalSeconds)*int64(count)) * time.Second)
	completionTime := tracks[0].LastTime.Time
	for i := 1; i < len(tracks); i++ {
		if tracks[i].LastTime.Time.Before(completionTime) {
			completionTime = tracks[i].LastTime.Time
		}
	}
	if session.EndTime.Valid && session.EndTime.Time.Before(completionTime) {
		completionTime = session.EndTime.Time
	}
	if targetTime.After(completionTime) {
		targetTime = completionTime
	}
	selectedRows, targetTime, err := resolveReplayStepTarget(ctx, q, tracks, targetTime, completionTime)
	if err != nil {
		return nil, false, err
	}

	drafts := make([]eventDraft, 0, len(tracks)*4)
	changedTracks := make([]int, 0, len(tracks))
	tradeChanged := false
	for i := range tracks {
		track := &tracks[i]
		selected := selectedRows[i]
		if selected.Seq <= track.CursorSeq {
			// Another synchronized track may own this shared clock boundary. Keep
			// this cursor unchanged rather than manufacturing a candle.
			continue
		}
		revealed, traded, revealErr := revealTrackRows(ctx, q, track, selected, commandType == "__clock_step" && count > 1, ledger)
		if revealErr != nil {
			return nil, false, revealErr
		}
		changedTracks = append(changedTracks, i)
		drafts = append(drafts, revealed...)
		tradeChanged = tradeChanged || traded
	}
	session.SimulatedTime = timestamp(targetTime)
	if !targetTime.Before(completionTime) {
		session.Status = gen.ReplaySessionStatusCompleted
		session.PauseReason = nil
	}
	for _, index := range changedTracks {
		track := &tracks[index]
		drafts = append(drafts, eventDraft{typ: "cursor.advanced", payload: map[string]any{
			"trackId": uuidString(track.ID), "cursorSeq": track.CursorSeq, "visibleThrough": track.VisibleThrough.Time,
		}})
	}
	if oldStatus != session.Status || len(changedTracks) == 0 {
		speed, _ := session.Speed.Float64Value()
		drafts = append(drafts, eventDraft{typ: "state.changed", payload: map[string]any{
			"status": string(session.Status), "speed": speed.Float64, "pauseReason": session.PauseReason,
			"replayIntervalSeconds": session.ReplayIntervalSeconds,
		}})
	}
	changed := oldStatus != session.Status || !oldSimulated.Equal(targetTime) || len(changedTracks) > 0 || tradeChanged
	return drafts, changed, nil
}

func replayStepCount(input CommandInput, commandType string) (int, error) {
	count := 1
	if commandType == "step" || commandType == "__clock_step" {
		var body struct {
			Count int `json:"count"`
		}
		if err := json.Unmarshal(normalizedPayload(input.Payload), &body); err != nil {
			return 0, fmt.Errorf("%w: invalid step payload", ErrBadRequest)
		}
		if body.Count != 0 {
			count = body.Count
		}
	}
	if count < 1 || count > maxStepCount {
		return 0, fmt.Errorf("%w: step.count must be between 1 and %d", ErrBadRequest, maxStepCount)
	}
	return count, nil
}

func appendReplayBarDrafts(drafts []eventDraft, trackID string, bars []ReplayBar, batch bool) []eventDraft {
	if batch && len(bars) > 1 {
		return append(drafts, eventDraft{typ: "track.bars.batch", payload: map[string]any{
			"trackId": trackID, "bars": bars,
		}})
	}
	for _, bar := range bars {
		drafts = append(drafts, eventDraft{typ: "track.bar.upsert", payload: map[string]any{
			"trackId": trackID, "bar": bar,
		}})
	}
	return drafts
}

func currentAggregateState(ctx context.Context, q runtimeBarQueries, track *gen.ListReplayTracksForSessionForUpdateRow) (aggregateState, error) {
	state, err := parseAggregateState(track.AggregateState)
	if err == nil && state.LastSourceSeq == track.CursorSeq {
		return state, nil
	}
	rows, err := q.ListReplayDatasetBarsThroughSeq(ctx, gen.ListReplayDatasetBarsThroughSeqParams{DatasetID: track.DatasetID, Seq: track.CursorSeq})
	if err != nil {
		return aggregateState{}, err
	}
	source := make([]sourceBar, 0, len(rows))
	for _, row := range rows {
		source = append(source, sourceBarFromRow(row))
	}
	_, state, err = aggregateRevealedBars(track.ChartTimeframe, source)
	return state, err
}

// applySingleTrackStep is the one-track shape of a step command. It shares
// revealTrackRows with the synchronized path so both advance cursors, aggregate
// state and trading projections through exactly the same statements.
func applySingleTrackStep(ctx context.Context, q runtimeBarQueries, session *gen.ReplaySession, track *gen.ListReplayTracksForSessionForUpdateRow, input CommandInput, commandType string, ledger *ledgerRuntime) ([]eventDraft, bool, error) {
	if commandType == "step" && session.Status != gen.ReplaySessionStatusPaused {
		return nil, false, fmt.Errorf("%w: step requires a paused session", ErrBadRequest)
	}
	if commandType == "__clock_step" && session.Status != gen.ReplaySessionStatusPlaying {
		return nil, false, nil
	}
	count, err := replayStepCount(input, commandType)
	if err != nil {
		return nil, false, err
	}
	targetTime := session.SimulatedTime.Time.Add(time.Duration(int64(session.ReplayIntervalSeconds)*int64(count)) * time.Second)
	completionTime := track.LastTime.Time
	if session.EndTime.Valid && session.EndTime.Time.Before(completionTime) {
		completionTime = session.EndTime.Time
	}
	if targetTime.After(completionTime) {
		targetTime = completionTime
	}
	selectedRows, resolvedTarget, err := resolveReplayStepTarget(
		ctx,
		q,
		[]gen.ListReplayTracksForSessionForUpdateRow{*track},
		targetTime,
		completionTime,
	)
	if err != nil {
		return nil, false, err
	}
	targetTime = resolvedTarget
	var drafts []eventDraft
	tradeChanged := false
	selected := selectedRows[0]
	if selected.Seq > track.CursorSeq {
		revealed, traded, revealErr := revealTrackRows(ctx, q, track, selected, commandType == "__clock_step" && count > 1, ledger)
		if revealErr != nil {
			return nil, false, revealErr
		}
		drafts = revealed
		tradeChanged = traded
	}
	session.SimulatedTime = timestamp(targetTime)
	if !targetTime.Before(completionTime) {
		session.Status = gen.ReplaySessionStatusCompleted
		session.PauseReason = nil
	}
	return drafts, tradeChanged, nil
}

// revealTrackRows advances one track from its cursor to the selected bar and
// returns the bar and trading drafts in emission order. It reports whether the
// trading projection produced events so callers keep their own changed flag
// semantics.
func revealTrackRows(ctx context.Context, q runtimeBarQueries, track *gen.ListReplayTracksForSessionForUpdateRow, selected gen.ReplayDatasetBar, batch bool, ledger *ledgerRuntime) ([]eventDraft, bool, error) {
	rows, err := q.ListReplayDatasetBarsBySeqRange(ctx, gen.ListReplayDatasetBarsBySeqRangeParams{
		DatasetID: track.DatasetID, Seq: track.CursorSeq, Seq_2: selected.Seq,
	})
	if err != nil {
		return nil, false, err
	}
	state, err := currentAggregateState(ctx, q, track)
	if err != nil {
		return nil, false, err
	}
	source := make([]sourceBar, 0, len(rows))
	for _, row := range rows {
		source = append(source, sourceBarFromRow(row))
	}
	state, upserts, err := aggregateSourceBars(state, track.ChartTimeframe, source)
	if err != nil {
		return nil, false, err
	}
	track.AggregateState = marshalAggregateState(state)
	track.CursorSeq = selected.Seq
	track.VisibleThrough = selected.OpenTime
	drafts := appendReplayBarDrafts(nil, uuidString(track.ID), coalesceBarUpserts(upserts), batch)
	tradeChanged := false
	if ledger != nil {
		trading, tradeErr := ledger.processRows(ctx, track, rows)
		if tradeErr != nil {
			return nil, false, tradeErr
		}
		if len(trading) > 0 {
			tradeChanged = true
			drafts = append(drafts, trading...)
		}
	}
	return drafts, tradeChanged, nil
}
