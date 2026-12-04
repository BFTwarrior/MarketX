package alerts

import (
	"context"
	"errors"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Run with ALERTS_INTEGRATION_DATABASE_URL set to a migrated disposable/dev
// database. The explicit variable prevents ordinary unit tests from mutating a
// configured production DATABASE_URL by accident.
func TestRepoIntegrationAlertLifecycleAndPushToken(t *testing.T) {
	databaseURL := os.Getenv("ALERTS_INTEGRATION_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("ALERTS_INTEGRATION_DATABASE_URL is not set")
	}

	harness := newAlertLifecycleHarness(t, databaseURL)
	t.Run("create upserts the same row and advances the arming revision", harness.createIdempotentAlert)
	stopOnFailure(t)
	t.Run("disabled alert rejects trigger until re-enabled", harness.patchToggleAndRejectDisabledTrigger)
	stopOnFailure(t)
	t.Run("one-time trigger records an event and rejects duplicates", harness.triggerOneTimeAlert)
	stopOnFailure(t)
	t.Run("recurring trigger stays active and deduplicates history", harness.triggerRecurringAlert)
	stopOnFailure(t)
	t.Run("delete keeps the alert history", harness.deleteKeepsHistory)
	stopOnFailure(t)
	t.Run("dynamic target round trips and patch preserves the revision", harness.dynamicTargetLifecycle)
	stopOnFailure(t)
	t.Run("expired alert transitions and re-arms", harness.expiredAlertLifecycle)
	stopOnFailure(t)
	t.Run("push token upserts in place and deletes", harness.pushTokenLifecycle)
}

// alertLifecycleHarness carries the state shared by the ordered lifecycle
// subtests: the pooled connection, the throwaway user, the repository under
// test and the alert revisions produced by earlier stages.
type alertLifecycleHarness struct {
	ctx    context.Context
	repo   *Repo
	userID string

	created  Alert
	patched  Alert
	evidence TriggerInput
}

// newAlertLifecycleHarness connects to the integration database and creates a
// throwaway user that is removed once every lifecycle subtest has finished.
func newAlertLifecycleHarness(t *testing.T, databaseURL string) *alertLifecycleHarness {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	t.Cleanup(cancel)
	pool, err := pgxpool.New(ctx, databaseURL)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	t.Cleanup(pool.Close)

	email := fmt.Sprintf("alerts-integration-%d@example.test", time.Now().UnixNano())
	var userID string
	if err := pool.QueryRow(ctx, `INSERT INTO users (email) VALUES ($1) RETURNING id`, email).Scan(&userID); err != nil {
		t.Fatalf("create test user: %v", err)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM users WHERE id = $1`, userID)
	})
	return &alertLifecycleHarness{ctx: ctx, repo: NewRepo(pool), userID: userID}
}

// stopOnFailure keeps the split lifecycle equivalent to the original straight
// line test: the first failing assertion aborts the remaining stages.
func stopOnFailure(t *testing.T) {
	t.Helper()
	if t.Failed() {
		t.FailNow()
	}
}

// createIdempotentAlert covers the first stage: a repeated client id upserts the
// same row and a price change advances the arming revision.
func (h *alertLifecycleHarness) createIdempotentAlert(t *testing.T) {
	created, err := h.repo.Create(h.ctx, h.userID, CreateInput{
		ClientID:  "alert-integration-1",
		Symbol:    "EURUSD",
		Condition: "crossUp",
		Price:     1.12,
		Channels:  &Channels{Sound: true, Push: true},
	})
	if err != nil {
		t.Fatalf("create alert: %v", err)
	}
	duplicate, err := h.repo.Create(h.ctx, h.userID, CreateInput{
		ClientID:  "alert-integration-1",
		Symbol:    "EURUSD",
		Condition: "crossUp",
		Price:     1.125,
	})
	if err != nil {
		t.Fatalf("idempotent create: %v", err)
	}
	if duplicate.ID != created.ID || duplicate.Price != 1.125 {
		t.Fatalf("create should upsert same row: created=%+v duplicate=%+v", created, duplicate)
	}
	if duplicate.ArmingRevision != created.ArmingRevision+1 {
		t.Fatalf("arming revision should advance on price change: created=%d duplicate=%d", created.ArmingRevision, duplicate.ArmingRevision)
	}
	h.created = created
}

// patchToggleAndRejectDisabledTrigger disables the alert, verifies a trigger is
// rejected while disabled and leaves it enabled again for later stages.
func (h *alertLifecycleHarness) patchToggleAndRejectDisabledTrigger(t *testing.T) {
	enabled := false
	price := 1.13
	patched, err := h.repo.Patch(h.ctx, h.userID, h.created.ClientID, PatchInput{
		Price:   &price,
		Enabled: &enabled,
	})
	if err != nil {
		t.Fatalf("patch alert: %v", err)
	}
	if patched.Enabled || patched.Price != price {
		t.Fatalf("unexpected patch result: %+v", patched)
	}

	h.evidence = TriggerInput{
		ArmingRevision: patched.ArmingRevision,
		Previous:       &TechnicalEvidencePoint{Price: 1.129, Timestamp: 1_750_000_000},
		Current:        &TechnicalEvidencePoint{Price: 1.131, Timestamp: 1_750_000_001},
	}
	_, _, err = h.repo.Trigger(h.ctx, h.userID, h.created.ClientID, h.evidence)
	if !errors.Is(err, ErrBadRequest) {
		t.Fatalf("disabled trigger error = %v, want ErrBadRequest", err)
	}
	enabled = true
	patched, err = h.repo.Patch(h.ctx, h.userID, h.created.ClientID, PatchInput{Enabled: &enabled})
	if err != nil {
		t.Fatalf("enable alert: %v", err)
	}
	h.patched = patched
}

// triggerOneTimeAlert triggers the enabled one-time alert and depends on the
// revision produced by the disabled-until-re-enabled stage.
func (h *alertLifecycleHarness) triggerOneTimeAlert(t *testing.T) {
	triggered, event, err := h.repo.Trigger(h.ctx, h.userID, h.created.ClientID, h.evidence)
	if err != nil {
		t.Fatalf("trigger alert: %v", err)
	}
	if triggered.Status != "triggered" || event.AlertID != h.created.ClientID {
		t.Fatalf("unexpected trigger: alert=%+v event=%+v", triggered, event)
	}
	if triggered.ArmingRevision != h.patched.ArmingRevision {
		t.Fatalf("trigger changed arming revision: before=%d after=%d", h.patched.ArmingRevision, triggered.ArmingRevision)
	}
	if !event.TriggeredAt.Equal(evidenceTimestamp(h.evidence.Current.Timestamp)) {
		t.Fatalf("event triggeredAt = %v, want evidence time", event.TriggeredAt)
	}
	_, _, err = h.repo.Trigger(h.ctx, h.userID, h.created.ClientID, h.evidence)
	if !errors.Is(err, ErrAlreadyTriggered) {
		t.Fatalf("duplicate one-time trigger error = %v, want ErrAlreadyTriggered", err)
	}
}

// triggerRecurringAlert keeps a recurring alert active, rejects duplicate
// evidence without inserting history and accepts a later observation.
func (h *alertLifecycleHarness) triggerRecurringAlert(t *testing.T) {
	recurring, err := h.repo.Create(h.ctx, h.userID, CreateInput{
		ClientID:  "repo-recurring-idempotency",
		Symbol:    "EURUSD",
		Condition: "above",
		Price:     1.14,
		Recurring: true,
	})
	if err != nil {
		t.Fatalf("create recurring alert: %v", err)
	}
	recurringEvidence := TriggerInput{
		ArmingRevision: recurring.ArmingRevision,
		Current:        &TechnicalEvidencePoint{Price: 1.141, Timestamp: 1_750_000_100.25},
	}
	triggeredRecurring, _, err := h.repo.Trigger(h.ctx, h.userID, recurring.ClientID, recurringEvidence)
	if err != nil || triggeredRecurring.Status != "active" {
		t.Fatalf("trigger recurring alert: alert=%+v err=%v", triggeredRecurring, err)
	}
	_, _, err = h.repo.Trigger(h.ctx, h.userID, recurring.ClientID, recurringEvidence)
	if !errors.Is(err, ErrAlreadyTriggered) {
		t.Fatalf("duplicate recurring trigger error = %v, want ErrAlreadyTriggered", err)
	}
	recurringEvents, err := h.repo.ListEvents(h.ctx, h.userID, recurring.ClientID, MaxHistory)
	if err != nil || len(recurringEvents) != 1 {
		t.Fatalf("duplicate recurring trigger inserted history: events=%+v err=%v", recurringEvents, err)
	}
	recurringEvidence.Current.Timestamp++
	if _, _, err = h.repo.Trigger(h.ctx, h.userID, recurring.ClientID, recurringEvidence); err != nil {
		t.Fatalf("later recurring observation should create a new event: %v", err)
	}
}

// deleteKeepsHistory deletes the one-time alert and verifies that its trigger
// history survives the delete.
func (h *alertLifecycleHarness) deleteKeepsHistory(t *testing.T) {
	if err := h.repo.Delete(h.ctx, h.userID, h.created.ClientID); err != nil {
		t.Fatalf("delete alert: %v", err)
	}
	history, err := h.repo.ListHistory(h.ctx, h.userID, MaxHistory)
	if err != nil {
		t.Fatalf("list retained history: %v", err)
	}
	foundDeletedAlertEvent := false
	for _, historyEvent := range history {
		if historyEvent.AlertID == h.created.ClientID {
			foundDeletedAlertEvent = true
			break
		}
	}
	if !foundDeletedAlertEvent {
		t.Fatalf("history should survive alert delete: %+v", history)
	}
}

// dynamicTargetLifecycle covers a dynamic line target end to end: create round
// trip, notification-only edit, idempotent upsert, list projection, target
// patch, evidence validation and a successful trigger with a target price.
func (h *alertLifecycleHarness) dynamicTargetLifecycle(t *testing.T) {
	dynamicTarget := &TechnicalAlertTarget{
		Version:       1,
		Kind:          "dynamic-line",
		A:             &TechnicalAlertPoint{Time: 1_750_000_000, Price: 1.12},
		B:             &TechnicalAlertPoint{Time: 1_750_003_600, Price: 1.13},
		Domain:        "ray",
		Interpolation: "linear",
	}
	dynamic, err := h.repo.Create(h.ctx, h.userID, CreateInput{
		ClientID:        "alert-dynamic-integration-1",
		Symbol:          "EURUSD",
		Condition:       "crossUp",
		Price:           1.125,
		TechnicalTarget: dynamicTarget,
	})
	if err != nil {
		t.Fatalf("create dynamic alert: %v", err)
	}
	if dynamic.TechnicalTarget == nil || dynamic.TechnicalTarget.Domain != "ray" {
		t.Fatalf("dynamic target did not round trip on create: %+v", dynamic)
	}
	note := "notification-only edit"
	notificationEdit, err := h.repo.Patch(h.ctx, h.userID, dynamic.ClientID, PatchInput{Note: &note})
	if err != nil {
		t.Fatalf("patch dynamic notification metadata: %v", err)
	}
	if notificationEdit.ArmingRevision != dynamic.ArmingRevision {
		t.Fatalf("notification edit re-armed alert: before=%d after=%d", dynamic.ArmingRevision, notificationEdit.ArmingRevision)
	}
	dynamic = notificationEdit
	dynamicRetry, err := h.repo.Create(h.ctx, h.userID, CreateInput{
		ClientID: "alert-dynamic-integration-1", Symbol: "EURUSD", Condition: "crossUp", Price: 1.126,
	})
	if err != nil {
		t.Fatalf("retry dynamic alert without target: %v", err)
	}
	if dynamicRetry.ID != dynamic.ID || dynamicRetry.TechnicalTarget == nil {
		t.Fatalf("idempotent upsert should preserve technical target: %+v", dynamicRetry)
	}
	items, err := h.repo.List(h.ctx, h.userID, "active")
	if err != nil {
		t.Fatalf("list dynamic alerts: %v", err)
	}
	foundDynamic := false
	for _, item := range items {
		if item.ClientID == dynamic.ClientID {
			foundDynamic = item.TechnicalTarget != nil && item.TechnicalTarget.Kind == "dynamic-line"
		}
	}
	if !foundDynamic {
		t.Fatalf("list did not preserve dynamic technical target: %+v", items)
	}
	patchedTarget := *dynamicTarget
	patchedTarget.Domain = "infinite"
	dynamic, err = h.repo.Patch(h.ctx, h.userID, dynamic.ClientID, PatchInput{
		TechnicalTarget: &patchedTarget,
	})
	if err != nil {
		t.Fatalf("patch dynamic technical target: %v", err)
	}
	if dynamic.TechnicalTarget == nil || dynamic.TechnicalTarget.Domain != "infinite" {
		t.Fatalf("patched dynamic target did not round trip: %+v", dynamic.TechnicalTarget)
	}
	_, _, err = h.repo.Trigger(h.ctx, h.userID, dynamic.ClientID, TriggerInput{
		ArmingRevision: dynamic.ArmingRevision,
		Current:        &TechnicalEvidencePoint{Price: 1.141, Timestamp: 1_750_007_200},
	})
	if !errors.Is(err, ErrBadRequest) {
		t.Fatalf("dynamic cross trigger without previous evidence error = %v, want ErrBadRequest", err)
	}
	evaluatedTarget := 1.14
	triggerPrice := 1.141
	_, dynamicEvent, err := h.repo.Trigger(h.ctx, h.userID, dynamic.ClientID, TriggerInput{
		TriggerPrice:   &triggerPrice,
		TargetPrice:    &evaluatedTarget,
		ArmingRevision: dynamic.ArmingRevision,
		Previous:       &TechnicalEvidencePoint{Price: 1.139, Timestamp: 1_750_007_100},
		Current:        &TechnicalEvidencePoint{Price: triggerPrice, Timestamp: 1_750_007_200},
	})
	if err != nil {
		t.Fatalf("trigger dynamic alert: %v", err)
	}
	if dynamicEvent.TargetPrice != evaluatedTarget {
		t.Fatalf("dynamic event target price = %v, want %v", dynamicEvent.TargetPrice, evaluatedTarget)
	}
	if err := h.repo.Delete(h.ctx, h.userID, dynamic.ClientID); err != nil {
		t.Fatalf("delete dynamic alert: %v", err)
	}
}

// expiredAlertLifecycle expires an alert, checks the expired list and snapshot
// projections, re-arms it and deletes it.
func (h *alertLifecycleHarness) expiredAlertLifecycle(t *testing.T) {
	expiring, err := h.repo.Create(h.ctx, h.userID, CreateInput{
		ClientID: "alert-expiration-integration-1", Symbol: "EURUSD", Condition: "above", Price: 1.2,
	})
	if err != nil {
		t.Fatalf("create expiring alert: %v", err)
	}
	expiredStatus := "expired"
	expired, err := h.repo.Patch(h.ctx, h.userID, expiring.ClientID, PatchInput{Status: &expiredStatus})
	if err != nil {
		t.Fatalf("expire alert: %v", err)
	}
	if expired.Status != "expired" || expired.ArmingRevision != expiring.ArmingRevision {
		t.Fatalf("unexpected expired alert: %+v", expired)
	}
	expiredItems, err := h.repo.List(h.ctx, h.userID, "expired")
	if err != nil || len(expiredItems) != 1 || expiredItems[0].ID != expiring.ID {
		t.Fatalf("expired list = %+v, err=%v", expiredItems, err)
	}
	snapshot, err := h.repo.Snapshot(h.ctx, h.userID)
	if err != nil || len(snapshot.ExpiredAlerts) != 1 || snapshot.ExpiredAlerts[0].ID != expiring.ID {
		t.Fatalf("expired snapshot = %+v, err=%v", snapshot.ExpiredAlerts, err)
	}
	activeStatus := "active"
	rearmed, err := h.repo.Patch(h.ctx, h.userID, expiring.ClientID, PatchInput{Status: &activeStatus})
	if err != nil || rearmed.ArmingRevision != expired.ArmingRevision+1 {
		t.Fatalf("rearm expired alert = %+v, err=%v", rearmed, err)
	}
	if err := h.repo.Delete(h.ctx, h.userID, expiring.ClientID); err != nil {
		t.Fatalf("delete expiring alert: %v", err)
	}
}

// pushTokenLifecycle upserts a push token, verifies the refresh updates it in
// place and deletes it again.
func (h *alertLifecycleHarness) pushTokenLifecycle(t *testing.T) {
	token, err := h.repo.UpsertPushToken(h.ctx, h.userID, PushTokenInput{
		FCMToken:   "integration-token",
		Platform:   "web",
		Permission: "granted",
	})
	if err != nil {
		t.Fatalf("upsert token: %v", err)
	}
	updatedToken, err := h.repo.UpsertPushToken(h.ctx, h.userID, PushTokenInput{
		FCMToken:   "integration-token",
		Platform:   "web",
		Permission: "default",
	})
	if err != nil {
		t.Fatalf("refresh token: %v", err)
	}
	if updatedToken.ID != token.ID || updatedToken.Permission != "default" {
		t.Fatalf("token should update in place: before=%+v after=%+v", token, updatedToken)
	}
	if err := h.repo.DeletePushToken(h.ctx, h.userID, "integration-token"); err != nil {
		t.Fatalf("delete token: %v", err)
	}
}
