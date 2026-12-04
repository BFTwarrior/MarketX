package replay

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/marketx/backend/internal/db/gen"
)

type eventDraft struct {
	typ     string
	payload any
}

type runtimeBarQueries interface {
	GetReplayDatasetBarBySeq(context.Context, gen.GetReplayDatasetBarBySeqParams) (gen.ReplayDatasetBar, error)
	FindReplayDatasetBarAtOrBefore(context.Context, gen.FindReplayDatasetBarAtOrBeforeParams) (gen.ReplayDatasetBar, error)
	ListReplayDatasetBarsThroughSeq(context.Context, gen.ListReplayDatasetBarsThroughSeqParams) ([]gen.ReplayDatasetBar, error)
	ListReplayDatasetBarsBySeqRange(context.Context, gen.ListReplayDatasetBarsBySeqRangeParams) ([]gen.ReplayDatasetBar, error)
}

type commandRejection struct {
	Code           string `json:"code"`
	CurrentVersion int64  `json:"currentVersion,omitempty"`
}

func (r *Repo) ApplyCommand(ctx context.Context, userID, sessionID string, input CommandInput) (CommandResult, []EventEnvelope, error) {
	return r.applyCommand(ctx, r.pool, userID, sessionID, input)
}

func (r *Repo) applyCommand(ctx context.Context, beginner commandBeginner, userID, sessionID string, input CommandInput) (CommandResult, []EventEnvelope, error) {
	uid, err := parseUUID(userID)
	if err != nil {
		return CommandResult{}, nil, err
	}
	sid, err := parseUUID(sessionID)
	if err != nil {
		return CommandResult{}, nil, ErrNotFound
	}
	tx, err := beginner.Begin(ctx)
	if err != nil {
		return CommandResult{}, nil, err
	}
	defer tx.Rollback(ctx)
	q := r.queries.WithTx(tx)

	session, command, claim, err := claimReplayCommand(ctx, q, sessionID, sid, uid, input)
	if err != nil {
		return CommandResult{}, nil, err
	}
	if claim != nil {
		if claim.commit {
			if err := tx.Commit(ctx); err != nil {
				return CommandResult{}, nil, err
			}
		}
		return claim.result, claim.events, claim.err
	}

	leaseChanged, err := claimRuntimeActor(&session, input)
	if err != nil {
		return CommandResult{}, nil, err
	}
	tracks, err := q.ListReplayTracksForSessionForUpdate(ctx, sid)
	if err != nil {
		return CommandResult{}, nil, err
	}
	if len(tracks) < 1 || len(tracks) > 4 {
		return CommandResult{}, nil, fmt.Errorf("replay: expected between one and four tracks, got %d", len(tracks))
	}
	var ledger *ledgerRuntime
	if !canReuseIdleTradingProjection(input) {
		ledger = &ledgerRuntime{db: tx, sessionID: sid}
	}
	drafts, changed, err := applyRuntimeTransitionTracks(ctx, q, &session, tracks, input, ledger)
	if err != nil {
		return CommandResult{}, nil, err
	}
	session, err = persistCommandTransition(ctx, q, session, tracks, changed, leaseChanged, len(drafts))
	if err != nil {
		return CommandResult{}, nil, err
	}
	events, err := createRuntimeEventDrafts(ctx, q, tx, sid, session, drafts)
	if err != nil {
		return CommandResult{}, nil, err
	}
	result, err := buildCommandResult(ctx, q, tx, sid, session, tracks, command, input, drafts, changed)
	if err != nil {
		return CommandResult{}, nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return CommandResult{}, nil, err
	}
	return result, events, nil
}

type commandBeginner interface {
	Begin(context.Context) (pgx.Tx, error)
}

func applyRuntimeTransitionTracks(
	ctx context.Context,
	q runtimeBarQueries,
	session *gen.ReplaySession,
	tracks []gen.ListReplayTracksForSessionForUpdateRow,
	input CommandInput,
	ledger *ledgerRuntime,
) ([]eventDraft, bool, error) {
	if len(tracks) == 1 {
		return applyRuntimeTransition(ctx, q, session, &tracks[0], input, ledger)
	}
	commandType := strings.ToLower(strings.TrimSpace(input.Type))
	switch commandType {
	case "step", "__clock_step":
		return applySynchronizedStep(ctx, q, session, tracks, input, ledger)
	case "seek", "restart":
		return applySynchronizedSeek(ctx, q, session, tracks, input, ledger)
	case "set_replay_interval":
		return applySynchronizedReplayInterval(session, tracks, input)
	case "place_order", "close_position":
		track, err := commandTrack(tracks, input.Payload)
		if err != nil {
			return nil, false, err
		}
		return applyRuntimeTransition(ctx, q, session, track, input, ledger)
	default:
		// Session-wide commands and trade commands that do not read a market bar
		// can use any track while retaining the single version/event transaction.
		return applyRuntimeTransition(ctx, q, session, &tracks[0], input, ledger)
	}
}

func duplicateCommandResult(command gen.ReplayCommand) (CommandResult, []EventEnvelope, error) {
	if command.Status == gen.ReplayCommandStatusRejected {
		var rejection commandRejection
		_ = json.Unmarshal(command.Result, &rejection)
		if rejection.Code == "version_conflict" {
			return CommandResult{}, nil, &VersionConflictError{CurrentVersion: rejection.CurrentVersion}
		}
		if rejection.Code == "session_closed" {
			return CommandResult{}, nil, ErrSessionClosed
		}
	}
	var result CommandResult
	if err := json.Unmarshal(command.Result, &result); err != nil {
		return CommandResult{}, nil, err
	}
	result.Duplicate = true
	return result, nil, nil
}

// commandClaimOutcome tells the applyCommand shell how to finish a command that
// was resolved before the runtime transition ran: a duplicate replays its stored
// result, while a rejection commits the rejection marker and returns the typed
// error. The shell owns Commit so the transaction boundary stays in one place.
type commandClaimOutcome struct {
	result CommandResult
	events []EventEnvelope
	err    error
	commit bool
}

// claimReplayCommand locks the session, resolves command idempotency, allocates
// the command sequence and records the command row. It takes the query wrapper
// built from the command transaction; the caller keeps ownership of the tx.
func claimReplayCommand(ctx context.Context, q *gen.Queries, sessionID string, sid, uid pgtype.UUID, input CommandInput) (gen.ReplaySession, gen.ReplayCommand, *commandClaimOutcome, error) {
	var (
		session gen.ReplaySession
		command gen.ReplayCommand
	)
	locked, err := q.TryLockReplaySession(ctx, sessionID)
	if err != nil {
		return session, command, nil, err
	}
	if !locked {
		return session, command, nil, ErrSessionBusy
	}
	session, err = q.GetReplaySessionForUserForUpdate(ctx, gen.GetReplaySessionForUserForUpdateParams{ID: sid, UserID: uid})
	if errors.Is(err, pgx.ErrNoRows) {
		return session, command, nil, ErrNotFound
	}
	if err != nil {
		return session, command, nil, err
	}
	existing, err := q.GetReplayCommandByIdempotency(ctx, gen.GetReplayCommandByIdempotencyParams{
		SessionID: sid, UserID: uid, IdempotencyKey: input.IdempotencyKey,
	})
	if err == nil {
		result, events, duplicateErr := duplicateCommandResult(existing)
		return session, command, &commandClaimOutcome{result: result, events: events, err: duplicateErr}, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return session, command, nil, err
	}
	commandSeq, err := q.NextReplayCommandSeq(ctx, sid)
	if err != nil {
		return session, command, nil, err
	}
	payload := normalizedPayload(input.Payload)
	command, err = q.CreateReplayCommand(ctx, gen.CreateReplayCommandParams{
		SessionID: sid, CommandSeq: int64(commandSeq), IdempotencyKey: input.IdempotencyKey,
		ExpectedVersion: input.ExpectedVersion, CommandType: input.Type, Payload: payload,
	})
	if err != nil {
		return session, command, nil, err
	}
	if input.ExpectedVersion != nil && *input.ExpectedVersion != session.Version &&
		!allowsStaleExpectedVersion(input.Type) {
		rejection, _ := json.Marshal(commandRejection{Code: "version_conflict", CurrentVersion: session.Version})
		if _, err := q.MarkReplayCommandRejected(ctx, gen.MarkReplayCommandRejectedParams{ID: command.ID, Result: rejection}); err != nil {
			return session, command, nil, err
		}
		return session, command, &commandClaimOutcome{err: &VersionConflictError{CurrentVersion: session.Version}, commit: true}, nil
	}
	if session.Status == gen.ReplaySessionStatusClosed {
		rejection, _ := json.Marshal(commandRejection{Code: "session_closed"})
		if _, err := q.MarkReplayCommandRejected(ctx, gen.MarkReplayCommandRejectedParams{ID: command.ID, Result: rejection}); err != nil {
			return session, command, nil, err
		}
		return session, command, &commandClaimOutcome{err: ErrSessionClosed, commit: true}, nil
	}
	return session, command, nil, nil
}

// persistCommandTransition writes the mutated session row and track cursors
// through the command transaction's query wrapper. It never opens its own
// connection, so the version bump and event sequence stay inside the transaction.
func persistCommandTransition(ctx context.Context, q *gen.Queries, session gen.ReplaySession, tracks []gen.ListReplayTracksForSessionForUpdateRow, changed, leaseChanged bool, draftCount int) (gen.ReplaySession, error) {
	if session.Status != gen.ReplaySessionStatusPlaying && session.ActorOwner != nil {
		session.ActorOwner = nil
		session.ActorLeaseUntil = pgtype.Timestamptz{}
		leaseChanged = true
	}
	if changed {
		session.Version++
		session.NextEventSeq += int64(draftCount)
	}
	if changed || leaseChanged {
		updated, err := q.UpdateReplayRuntimeSession(ctx, gen.UpdateReplayRuntimeSessionParams{
			ID: session.ID, Status: session.Status, Version: session.Version, NextEventSeq: session.NextEventSeq,
			Speed: session.Speed, SimulatedTime: session.SimulatedTime, PauseReason: session.PauseReason, ClosedAt: session.ClosedAt,
			ActorOwner: session.ActorOwner, ActorLeaseUntil: session.ActorLeaseUntil, ReplayIntervalSeconds: session.ReplayIntervalSeconds,
		})
		if err != nil {
			return session, err
		}
		session = updated
	}
	if changed {
		for _, track := range tracks {
			if _, err := q.UpdateReplayTrackCursor(ctx, gen.UpdateReplayTrackCursorParams{
				ID: track.ID, CursorSeq: track.CursorSeq, VisibleThrough: track.VisibleThrough, AggregateState: track.AggregateState,
			}); err != nil {
				return session, err
			}
		}
	}
	return session, nil
}

// createRuntimeEventDrafts inserts the replay events in draft order and, for
// trading drafts, the derived equity point. It runs on the command transaction
// so a market/event write cannot commit without the session update.
func createRuntimeEventDrafts(ctx context.Context, q *gen.Queries, tx pgx.Tx, sid pgtype.UUID, session gen.ReplaySession, drafts []eventDraft) ([]EventEnvelope, error) {
	events := make([]EventEnvelope, 0, len(drafts))
	firstSeq := session.NextEventSeq - int64(len(drafts))
	for i, draft := range drafts {
		payload, err := json.Marshal(draft.payload)
		if err != nil {
			return nil, err
		}
		row, err := q.CreateReplayEvent(ctx, gen.CreateReplayEventParams{
			SessionID: sid, EventSeq: firstSeq + int64(i), Version: session.Version,
			EventType: draft.typ, SimulatedAt: session.SimulatedTime, Payload: payload,
		})
		if err != nil {
			return nil, err
		}
		events = append(events, eventEnvelope(row))
	}
	if tradeChangedInDrafts(drafts) && len(events) > 0 {
		lastEventSeq := events[len(events)-1].EventSeq
		_, err := tx.Exec(ctx, `INSERT INTO replay_equity_points(session_id,event_seq,simulated_at,balance,equity,drawdown)
      SELECT a.session_id,$2,$3,a.balance,a.equity,
        GREATEST(0, COALESCE((SELECT max(ep.equity) FROM replay_equity_points ep WHERE ep.session_id=a.session_id),a.starting_equity)-a.equity)
      FROM replay_accounts a WHERE a.session_id=$1
      ON CONFLICT(session_id,event_seq) DO NOTHING`, sid, lastEventSeq, session.SimulatedTime.Time)
		if err != nil {
			return nil, err
		}
	}
	return events, nil
}
