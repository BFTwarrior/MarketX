package replay

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/marketx/backend/internal/db/gen"
)

// runtimeTransitionState holds the pre-command values that decide whether the
// command changed anything. Every field is read once at entry, before any
// command handler runs, so a new handler cannot move the observation point.
type runtimeTransitionState struct {
	status         gen.ReplaySessionStatus
	speed          float64
	cursor         int64
	simulated      time.Time
	replayInterval int32
	aggregate      string
}

func captureRuntimeTransitionState(session *gen.ReplaySession, track *gen.ListReplayTracksForSessionForUpdateRow) runtimeTransitionState {
	speed, _ := session.Speed.Float64Value()
	return runtimeTransitionState{
		status:         session.Status,
		speed:          speed.Float64,
		cursor:         track.CursorSeq,
		simulated:      session.SimulatedTime.Time,
		replayInterval: session.ReplayIntervalSeconds,
		aggregate:      string(track.AggregateState),
	}
}

// runtimeTransitionChanged reports whether the command changed any persisted
// session or track field. The operands match the original inline expression,
// including the command-type override for close.
func runtimeTransitionChanged(before runtimeTransitionState, session *gen.ReplaySession, track *gen.ListReplayTracksForSessionForUpdateRow, commandType string, tradeChanged bool) bool {
	newSpeed, _ := session.Speed.Float64Value()
	return before.status != session.Status || before.cursor != track.CursorSeq || before.speed != newSpeed.Float64 ||
		before.replayInterval != session.ReplayIntervalSeconds || !before.simulated.Equal(session.SimulatedTime.Time) ||
		before.aggregate != string(track.AggregateState) || commandType == "close" || tradeChanged
}

// dispatchRuntimeTransition runs the command-specific mutation and returns the
// drafts produced by that branch plus whether the trading projection changed.
// The caller owns the pre-command snapshot and the shared cursor/state events
// that every branch emits afterwards.
func dispatchRuntimeTransition(ctx context.Context, q runtimeBarQueries, session *gen.ReplaySession, track *gen.ListReplayTracksForSessionForUpdateRow, input CommandInput, commandType string, ledger *ledgerRuntime) ([]eventDraft, bool, error) {
	switch commandType {
	case "play":
		return nil, false, applyPlayCommand(session)
	case "pause", "__pause_no_subscribers", "__pause_server_restart":
		applyPauseCommand(session, commandType)
		return nil, false, nil
	case "step", "__clock_step":
		return applySingleTrackStep(ctx, q, session, track, input, commandType, ledger)
	case "set_speed":
		return nil, false, applySetSpeedCommand(session, input)
	case "set_replay_interval":
		return nil, false, applySetReplayIntervalCommand(session, track, input)
	case "seek", "restart":
		return applySingleTrackSeek(ctx, q, session, track, input, commandType, ledger)
	case "place_order", "cancel_order", "close_position", "update_order", "reset_trading":
		return applyTradingCommand(ctx, q, session, track, input, commandType, ledger)
	case "close":
		applyCloseCommand(session)
		return nil, false, nil
	default:
		return nil, false, fmt.Errorf("%w: unsupported Phase 3 command %q", ErrBadRequest, input.Type)
	}
}

func applyRuntimeTransition(ctx context.Context, q runtimeBarQueries, session *gen.ReplaySession, track *gen.ListReplayTracksForSessionForUpdateRow, input CommandInput, ledgers ...*ledgerRuntime) ([]eventDraft, bool, error) {
	before := captureRuntimeTransitionState(session, track)
	commandType := strings.ToLower(strings.TrimSpace(input.Type))
	var ledger *ledgerRuntime
	if len(ledgers) > 0 {
		ledger = ledgers[0]
	}
	drafts, tradeChanged, err := dispatchRuntimeTransition(ctx, q, session, track, input, commandType, ledger)
	if err != nil {
		return nil, false, err
	}
	newSpeed, _ := session.Speed.Float64Value()
	if !runtimeTransitionChanged(before, session, track, commandType, tradeChanged) {
		return nil, false, nil
	}
	if before.cursor != track.CursorSeq {
		drafts = append(drafts, eventDraft{typ: "cursor.advanced", payload: map[string]any{
			"trackId": uuidString(track.ID), "cursorSeq": track.CursorSeq, "visibleThrough": track.VisibleThrough.Time,
		}})
	}
	timeChangedWithoutCursor := before.cursor == track.CursorSeq && !before.simulated.Equal(session.SimulatedTime.Time)
	if before.status != session.Status || before.speed != newSpeed.Float64 || before.replayInterval != session.ReplayIntervalSeconds || timeChangedWithoutCursor || commandType == "close" {
		drafts = append(drafts, eventDraft{typ: "state.changed", payload: map[string]any{
			"status": string(session.Status), "speed": newSpeed.Float64, "pauseReason": session.PauseReason,
			"replayIntervalSeconds": session.ReplayIntervalSeconds,
		}})
	}
	return drafts, true, nil
}
