package alerts

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/gofiber/fiber/v3"
)

func TestWorkerTriggerPersistsLifecycleBeforeDeliveryAndRetriesIdempotently(t *testing.T) {
	store := newFakeStore()
	created, err := store.Create(context.Background(), "user-1", CreateInput{
		ClientID:  "worker-alert-1",
		Symbol:    "BTCUSD",
		Condition: "below",
		Price:     64_000,
	})
	if err != nil {
		t.Fatalf("seed alert: %v", err)
	}

	verifyToken := func(token string) (string, error) {
		switch token {
		case "token-user-1":
			return "user-1", nil
		case "token-user-2":
			return "user-2", nil
		default:
			return "", errors.New("invalid delivery token")
		}
	}
	app := fiber.New()
	NewHandler(store, fakeRequireAuth).
		WithWorkerTrigger("worker-secret", verifyToken).
		Register(app.Group("/api/v1"))

	body := fmt.Sprintf(`{
		"deliveryToken":"token-user-1","alertId":"%s",
		"triggerPrice":63965.72,"targetPrice":64000,
		"current":{"price":63965.72,"timestamp":1752836830.125},
		"armingRevision":%d
	}`, created.ClientID, created.ArmingRevision)

	resp := doWorkerRequest(t, app, "wrong-secret", body)
	if resp.StatusCode != fiber.StatusUnauthorized {
		t.Fatalf("wrong worker secret status = %d, want 401", resp.StatusCode)
	}
	resp = doWorkerRequest(t, app, "worker-secret", strings.Replace(body, "token-user-1", "invalid-token", 1))
	if resp.StatusCode != fiber.StatusUnauthorized {
		t.Fatalf("invalid delivery token status = %d, want 401", resp.StatusCode)
	}
	resp = doWorkerRequest(t, app, "worker-secret", strings.Replace(body, "token-user-1", "token-user-2", 1))
	if resp.StatusCode != fiber.StatusNotFound {
		t.Fatalf("cross-user trigger status = %d, want 404", resp.StatusCode)
	}
	if len(store.events["user-1"]) != 0 || store.alerts["user-1"][0].Status != "active" {
		t.Fatalf("unauthorized attempts mutated alert state")
	}

	resp = doWorkerRequest(t, app, "worker-secret", body)
	if resp.StatusCode != fiber.StatusOK {
		t.Fatalf("worker trigger status = %d, want 200", resp.StatusCode)
	}
	if store.alerts["user-1"][0].Status != "triggered" || len(store.events["user-1"]) != 1 {
		t.Fatalf("worker trigger did not atomically persist lifecycle and history")
	}

	resp = doWorkerRequest(t, app, "worker-secret", body)
	if resp.StatusCode != fiber.StatusOK {
		t.Fatalf("idempotent retry status = %d, want 200", resp.StatusCode)
	}
	var retry struct {
		OK               bool `json:"ok"`
		AlreadyTriggered bool `json:"alreadyTriggered"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&retry); err != nil {
		t.Fatalf("decode retry response: %v", err)
	}
	if !retry.OK || !retry.AlreadyTriggered || len(store.events["user-1"]) != 1 {
		t.Fatalf("retry was not idempotent: response=%+v events=%d", retry, len(store.events["user-1"]))
	}

	// An open browser can observe the same one-time crossing on the next tick
	// after the worker has already committed it. That losing request is also an
	// idempotent acknowledgement, not a user-visible 400.
	resp = doRequest(
		t,
		app,
		http.MethodPost,
		"/api/v1/alerts/worker-alert-1/trigger",
		fmt.Sprintf(`{
			"triggerPrice":63900,"targetPrice":64000,
			"current":{"price":63900,"timestamp":1752836831.125},
			"armingRevision":%d
		}`, created.ArmingRevision),
	)
	if resp.StatusCode != fiber.StatusOK {
		t.Fatalf("competing browser trigger status = %d, want 200", resp.StatusCode)
	}
	var competing struct {
		AlreadyTriggered bool  `json:"alreadyTriggered"`
		Event            Event `json:"event"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&competing); err != nil {
		t.Fatalf("decode competing trigger response: %v", err)
	}
	if !competing.AlreadyTriggered || competing.Event.ID == "" ||
		len(store.events["user-1"]) != 1 {
		t.Fatalf(
			"competing trigger was not idempotent: response=%+v events=%d",
			competing,
			len(store.events["user-1"]),
		)
	}

	// Reopening the browser hydrates from this snapshot. A one-time alert that
	// the closed-browser worker already triggered must not return to the active
	// collection (and therefore must not recreate its chart alert line).
	snapshot, err := store.Snapshot(context.Background(), "user-1")
	if err != nil {
		t.Fatalf("snapshot after worker trigger: %v", err)
	}
	if len(snapshot.Alerts) != 0 || len(snapshot.TriggeredAlerts) != 1 || len(snapshot.History) != 1 {
		t.Fatalf(
			"reopen snapshot = active:%d triggered:%d history:%d, want 0/1/1",
			len(snapshot.Alerts),
			len(snapshot.TriggeredAlerts),
			len(snapshot.History),
		)
	}
	if snapshot.TriggeredAlerts[0].ClientID != created.ClientID ||
		snapshot.History[0].AlertID != created.ClientID {
		t.Fatalf("snapshot did not retain the triggered alert identity: %+v", snapshot)
	}
}

func TestWorkerTriggerAcceptsDynamicTrendlineCrossEvidence(t *testing.T) {
	store := newFakeStore()
	created, err := store.Create(context.Background(), "user-1", CreateInput{
		ClientID:  "worker-trendline-1",
		Symbol:    "EURUSD",
		Condition: "crossUp",
		Price:     1.125,
		TechnicalTarget: &TechnicalAlertTarget{
			Version:       1,
			Kind:          "dynamic-line",
			A:             &TechnicalAlertPoint{Time: 1_750_000_000, Price: 1.12},
			B:             &TechnicalAlertPoint{Time: 1_750_003_600, Price: 1.13},
			Domain:        "ray",
			Interpolation: "linear",
		},
	})
	if err != nil {
		t.Fatalf("seed dynamic trendline alert: %v", err)
	}

	app := fiber.New()
	NewHandler(store, fakeRequireAuth).
		WithWorkerTrigger("worker-secret", func(token string) (string, error) {
			if token != "token-user-1" {
				return "", errors.New("invalid delivery token")
			}
			return "user-1", nil
		}).
		Register(app.Group("/api/v1"))

	body := fmt.Sprintf(`{
		"deliveryToken":"token-user-1","alertId":"%s",
		"triggerPrice":1.141,"targetPrice":1.14,
		"previous":{"price":1.139,"timestamp":1750007100},
		"current":{"price":1.141,"timestamp":1750007200},
		"armingRevision":%d
	}`, created.ClientID, created.ArmingRevision)
	resp := doWorkerRequest(t, app, "worker-secret", body)
	if resp.StatusCode != fiber.StatusOK {
		t.Fatalf("dynamic worker trigger status = %d, want 200", resp.StatusCode)
	}
	var result struct {
		OK               bool  `json:"ok"`
		AlreadyTriggered bool  `json:"alreadyTriggered"`
		Alert            Alert `json:"alert"`
		Event            Event `json:"event"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		t.Fatalf("decode dynamic worker trigger: %v", err)
	}
	if !result.OK || result.AlreadyTriggered || result.Alert.Status != "triggered" {
		t.Fatalf("unexpected dynamic worker trigger response: %+v", result)
	}
	if result.Alert.TechnicalTarget == nil || result.Alert.TechnicalTarget.Kind != "dynamic-line" ||
		!nearlyEqual(result.Event.TargetPrice, 1.14) ||
		!nearlyEqual(result.Event.TriggerPrice, 1.141) ||
		result.Event.ArmingRevision != created.ArmingRevision {
		t.Fatalf("worker did not persist verified trendline evidence: %+v", result)
	}
	if !result.Event.TriggeredAt.Equal(time.Unix(1_750_007_200, 0).UTC()) {
		t.Fatalf("dynamic worker event time = %v, want evidence time", result.Event.TriggeredAt)
	}
}

func TestWorkerSnapshotReturnsCanonicalEnabledActiveAlerts(t *testing.T) {
	store := newFakeStore()
	active, err := store.Create(context.Background(), "user-1", CreateInput{
		ClientID:  "worker-snapshot-trendline",
		Symbol:    "BTCUSD",
		Condition: "crossUp",
		Price:     64_900,
		Channels: &Channels{
			Telegram: true,
			Discord:  true,
		},
		TechnicalTarget: &TechnicalAlertTarget{
			Version:       1,
			Kind:          "dynamic-line",
			A:             &TechnicalAlertPoint{Time: 1_750_000_000, Price: 64_800},
			B:             &TechnicalAlertPoint{Time: 1_750_000_060, Price: 64_900},
			Domain:        "ray",
			Interpolation: "linear",
		},
	})
	if err != nil {
		t.Fatalf("seed active alert: %v", err)
	}
	disabled, err := store.Create(context.Background(), "user-1", CreateInput{
		ClientID:  "worker-snapshot-disabled",
		Symbol:    "EURUSD",
		Condition: "above",
		Price:     1.2,
	})
	if err != nil {
		t.Fatalf("seed disabled alert: %v", err)
	}
	for i := range store.alerts["user-1"] {
		if store.alerts["user-1"][i].ClientID == disabled.ClientID {
			store.alerts["user-1"][i].Enabled = false
		}
	}
	if disabled.ClientID == active.ClientID {
		t.Fatal("test alerts unexpectedly share an id")
	}

	app := fiber.New()
	NewHandler(store, fakeRequireAuth).
		WithWorkerTrigger("worker-secret", func(token string) (string, error) {
			if token != "token-user-1" {
				return "", errors.New("invalid delivery token")
			}
			return "user-1", nil
		}).
		Register(app.Group("/api/v1"))

	resp := doWorkerPathRequest(
		t,
		app,
		"/api/v1/alerts/worker-snapshot",
		"worker-secret",
		`{"deliveryToken":"token-user-1"}`,
	)
	if resp.StatusCode != fiber.StatusOK {
		t.Fatalf("worker snapshot status = %d, want 200", resp.StatusCode)
	}
	var body struct {
		OK     bool    `json:"ok"`
		Alerts []Alert `json:"alerts"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&body); err != nil {
		t.Fatalf("decode worker snapshot: %v", err)
	}
	if !body.OK || len(body.Alerts) != 1 {
		t.Fatalf("worker snapshot = %+v, want one enabled active alert", body)
	}
	got := body.Alerts[0]
	if got.ClientID != active.ClientID ||
		got.TechnicalTarget == nil ||
		got.TechnicalTarget.Kind != "dynamic-line" ||
		!got.Channels.Telegram ||
		!got.Channels.Discord {
		t.Fatalf("worker snapshot lost canonical alert fields: %+v", got)
	}

	unauthorized := doWorkerPathRequest(
		t,
		app,
		"/api/v1/alerts/worker-snapshot",
		"wrong-secret",
		`{"deliveryToken":"token-user-1"}`,
	)
	if unauthorized.StatusCode != fiber.StatusUnauthorized {
		t.Fatalf("worker snapshot wrong secret status = %d, want 401", unauthorized.StatusCode)
	}
}

func TestWorkerTriggerFailsClosedWithoutServerSecret(t *testing.T) {
	app := fiber.New()
	NewHandler(newFakeStore(), fakeRequireAuth).
		WithWorkerTrigger("", func(string) (string, error) { return "user-1", nil }).
		Register(app.Group("/api/v1"))

	resp := doWorkerRequest(t, app, "", `{"deliveryToken":"token","alertId":"alert-1"}`)
	if resp.StatusCode != fiber.StatusUnauthorized {
		t.Fatalf("blank worker configuration status = %d, want 401", resp.StatusCode)
	}
}
