package replay

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/marketx/backend/internal/db/gen"
)

func commandTrack(tracks []gen.ListReplayTracksForSessionForUpdateRow, payload json.RawMessage) (*gen.ListReplayTracksForSessionForUpdateRow, error) {
	var body struct {
		TrackID string `json:"trackId"`
	}
	if err := json.Unmarshal(normalizedPayload(payload), &body); err != nil {
		return nil, fmt.Errorf("%w: invalid track payload", ErrBadRequest)
	}
	if body.TrackID == "" {
		return nil, fmt.Errorf("%w: trackId is required for synchronized replay trading", ErrBadRequest)
	}
	for i := range tracks {
		if uuidString(tracks[i].ID) == body.TrackID {
			return &tracks[i], nil
		}
	}
	return nil, fmt.Errorf("%w: order track does not belong to the session", ErrBadRequest)
}

// applyTradingCommand runs the ledger mutations for the trading commands and
// returns their drafts. The caller owns the shared event emission.
func applyTradingCommand(ctx context.Context, q runtimeBarQueries, session *gen.ReplaySession, track *gen.ListReplayTracksForSessionForUpdateRow, input CommandInput, commandType string, ledger *ledgerRuntime) ([]eventDraft, bool, error) {
	if ledger == nil {
		return nil, false, fmt.Errorf("%w: replay trading is unavailable", ErrBadRequest)
	}
	enabled, err := ledger.enabled(ctx)
	if err != nil {
		return nil, false, err
	}
	if !enabled {
		return nil, false, fmt.Errorf("%w: replay trading is disabled for this session", ErrBadRequest)
	}
	var tradeEvents []eventDraft
	switch commandType {
	case "place_order":
		bar, err := q.GetReplayDatasetBarBySeq(ctx, gen.GetReplayDatasetBarBySeqParams{DatasetID: track.DatasetID, Seq: track.CursorSeq})
		if err != nil {
			return nil, false, err
		}
		tradeEvents, err = ledger.place(ctx, track, session, bar, input.Payload)
	case "cancel_order":
		tradeEvents, err = ledger.cancel(ctx, input.Payload, session.SimulatedTime.Time)
	case "close_position":
		bar, barErr := q.GetReplayDatasetBarBySeq(ctx, gen.GetReplayDatasetBarBySeqParams{DatasetID: track.DatasetID, Seq: track.CursorSeq})
		if barErr != nil {
			return nil, false, barErr
		}
		tradeEvents, err = ledger.closePosition(ctx, track, session, bar, input.Payload)
	case "update_order":
		tradeEvents, err = ledger.updateBracket(ctx, input.Payload, session.SimulatedTime.Time)
	case "reset_trading":
		tradeEvents, err = ledger.reset(ctx, session.SimulatedTime.Time)
	}
	if err != nil {
		return nil, false, err
	}
	return tradeEvents, true, nil
}
