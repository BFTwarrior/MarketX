package replay

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/marketx/backend/internal/db/gen"
)

// Pause is an idempotent safety control. The playback clock can advance the
// version while a pause request is in flight, but that must never prevent the
// latest session state from being paused.
func allowsStaleExpectedVersion(commandType string) bool {
	return strings.EqualFold(strings.TrimSpace(commandType), "pause")
}

func tradeChangedInDrafts(drafts []eventDraft) bool {
	for _, draft := range drafts {
		if strings.HasPrefix(draft.typ, "order.") || draft.typ == "fill.created" ||
			draft.typ == "position.updated" || draft.typ == "account.updated" || draft.typ == "trading.reset" {
			return true
		}
	}
	return false
}

func canReuseIdleTradingProjection(input CommandInput) bool {
	commandType := strings.ToLower(strings.TrimSpace(input.Type))
	if commandType != "step" && commandType != "__clock_step" {
		return false
	}
	trading := input.RuntimeTrading
	if trading == nil {
		return false
	}
	for _, order := range trading.Orders {
		if order.Status == "pending" || order.Status == "partially_filled" {
			return false
		}
	}
	for _, position := range trading.Positions {
		if math.Abs(position.NetQuantity) > 1e-12 {
			return false
		}
	}
	return true
}

func claimRuntimeActor(session *gen.ReplaySession, input CommandInput) (bool, error) {
	commandType := strings.ToLower(strings.TrimSpace(input.Type))
	requiresActor := session.Status == gen.ReplaySessionStatusPlaying || commandType == "play" || commandType == "__clock_step"
	if !requiresActor {
		return false, nil
	}
	now := time.Now().UTC()
	activeOtherOwner := session.ActorOwner != nil && *session.ActorOwner != input.ActorOwner &&
		session.ActorLeaseUntil.Valid && session.ActorLeaseUntil.Time.After(now)
	if input.ActorOwner == "" {
		if commandType == "__pause_server_restart" && !activeOtherOwner {
			return false, nil
		}
		return false, ErrSessionBusy
	}
	if activeOtherOwner {
		return false, ErrSessionBusy
	}
	leaseUntil := input.ActorLeaseUntil.UTC()
	if leaseUntil.IsZero() || !leaseUntil.After(now) {
		leaseUntil = now.Add(5 * time.Second)
	}
	owner := input.ActorOwner
	changed := session.ActorOwner == nil || *session.ActorOwner != owner ||
		!session.ActorLeaseUntil.Valid || !session.ActorLeaseUntil.Time.Equal(leaseUntil)
	session.ActorOwner = &owner
	session.ActorLeaseUntil = timestamp(leaseUntil)
	return changed, nil
}

func (r *Repo) RenewActorLease(ctx context.Context, owner, sessionID string, leaseUntil time.Time) (bool, error) {
	tag, err := r.pool.Exec(ctx, `UPDATE replay_sessions
SET actor_lease_until = $3
WHERE id = $1 AND status = 'playing' AND actor_owner = $2`, sessionID, owner, leaseUntil.UTC())
	return tag.RowsAffected() == 1, err
}

func (r *Repo) ReleaseActorLease(ctx context.Context, owner, sessionID string) error {
	_, err := r.pool.Exec(ctx, `UPDATE replay_sessions
SET actor_owner = NULL, actor_lease_until = NULL
WHERE id = $1 AND actor_owner = $2`, sessionID, owner)
	return err
}

func applyPlayCommand(session *gen.ReplaySession) error {
	if session.Status == gen.ReplaySessionStatusCompleted {
		return fmt.Errorf("%w: restart or seek before playing a completed session", ErrBadRequest)
	}
	if session.Status == gen.ReplaySessionStatusPaused {
		session.Status = gen.ReplaySessionStatusPlaying
		session.PauseReason = nil
	}
	return nil
}

func applyPauseCommand(session *gen.ReplaySession, commandType string) {
	if session.Status != gen.ReplaySessionStatusPlaying {
		return
	}
	session.Status = gen.ReplaySessionStatusPaused
	reason := "manual"
	if commandType == "__pause_no_subscribers" {
		reason = "no_subscribers"
	} else if commandType == "__pause_server_restart" {
		reason = "server_restart"
	}
	session.PauseReason = &reason
}

func applyCloseCommand(session *gen.ReplaySession) {
	session.Status = gen.ReplaySessionStatusClosed
	reason := "closed"
	session.PauseReason = &reason
	session.ClosedAt = timestamp(time.Now().UTC())
}

func applySetSpeedCommand(session *gen.ReplaySession, input CommandInput) error {
	var body struct {
		Speed float64 `json:"speed"`
	}
	if err := json.Unmarshal(normalizedPayload(input.Payload), &body); err != nil || !finite(body.Speed) || body.Speed <= 0 || body.Speed > 100 {
		return fmt.Errorf("%w: speed must be between 0 and 100", ErrBadRequest)
	}
	session.Speed = numeric(body.Speed)
	return nil
}

func applySetReplayIntervalCommand(session *gen.ReplaySession, track *gen.ListReplayTracksForSessionForUpdateRow, input CommandInput) error {
	var body struct {
		ReplayInterval string `json:"replayInterval"`
	}
	if err := json.Unmarshal(normalizedPayload(input.Payload), &body); err != nil {
		return fmt.Errorf("%w: invalid replay interval payload", ErrBadRequest)
	}
	_, chartSeconds, _ := normalizeTimeframe(track.ChartTimeframe)
	interval, err := resolveReplayInterval(body.ReplayInterval, track.ChartTimeframe, chartSeconds, int(track.BaseIntervalSeconds))
	if err != nil {
		return err
	}
	session.ReplayIntervalSeconds = int32(interval)
	return nil
}
