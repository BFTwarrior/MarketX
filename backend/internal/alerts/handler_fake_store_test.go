package alerts

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gofiber/fiber/v3"

	"github.com/marketx/backend/internal/auth"
)

type fakeStore struct {
	alerts   map[string][]Alert
	events   map[string][]Event
	tokens   map[string]PushToken
	devices  map[string]PushDevice
	seq      int
	lastUser string
}

func newFakeStore() *fakeStore {
	return &fakeStore{
		alerts:  map[string][]Alert{},
		events:  map[string][]Event{},
		tokens:  map[string]PushToken{},
		devices: map[string]PushDevice{},
	}
}

func (f *fakeStore) List(_ context.Context, userID, status string) ([]Alert, error) {
	f.lastUser = userID
	out := []Alert{}
	for _, item := range f.alerts[userID] {
		if status == "" || item.Status == status {
			out = append(out, item)
		}
	}
	return out, nil
}

func (f *fakeStore) Create(_ context.Context, userID string, input CreateInput) (Alert, error) {
	f.lastUser = userID
	normalized, err := normalizeCreate(input)
	if err != nil {
		return Alert{}, err
	}
	for i := range f.alerts[userID] {
		if normalized.ClientID != "" && f.alerts[userID][i].ClientID == normalized.ClientID {
			return f.alerts[userID][i], nil
		}
	}
	f.seq++
	now := time.Unix(int64(f.seq), 0).UTC()
	item := Alert{
		ID:              fmt.Sprintf("server-%d", f.seq),
		ClientID:        normalized.ClientID,
		Symbol:          normalized.Symbol,
		Condition:       normalized.Condition,
		Price:           normalized.Price,
		Note:            normalized.Note,
		Status:          "active",
		Enabled:         *normalized.Enabled,
		Locked:          normalized.Locked,
		Recurring:       normalized.Recurring,
		Channels:        *normalized.Channels,
		Source:          normalized.Source,
		TechnicalTarget: normalized.TechnicalTarget,
		ArmingRevision:  1,
		CreatedAt:       now,
		UpdatedAt:       now,
	}
	f.alerts[userID] = append([]Alert{item}, f.alerts[userID]...)
	return item, nil
}

func (f *fakeStore) Patch(_ context.Context, userID, ref string, input PatchInput) (Alert, error) {
	f.lastUser = userID
	normalized, err := normalizePatch(input)
	if err != nil {
		return Alert{}, err
	}
	for i := range f.alerts[userID] {
		item := &f.alerts[userID][i]
		if item.ID != ref && item.ClientID != ref {
			continue
		}
		if normalized.Price != nil {
			if item.Price != *normalized.Price {
				item.ArmingRevision++
			}
			item.Price = *normalized.Price
		}
		if normalized.Enabled != nil {
			item.Enabled = *normalized.Enabled
		}
		if normalized.TechnicalTarget != nil {
			item.ArmingRevision++
			item.TechnicalTarget = normalized.TechnicalTarget
		}
		if normalized.Status != nil {
			if *normalized.Status == "active" && item.Status != "active" {
				item.ArmingRevision++
			}
			item.Status = *normalized.Status
			item.TriggerPrice = nil
			item.TriggeredAt = nil
		}
		return *item, nil
	}
	return Alert{}, ErrNotFound
}

func (f *fakeStore) Delete(_ context.Context, userID, ref string) error {
	f.lastUser = userID
	for i, item := range f.alerts[userID] {
		if item.ID == ref || item.ClientID == ref {
			f.alerts[userID] = append(f.alerts[userID][:i], f.alerts[userID][i+1:]...)
			return nil
		}
	}
	return ErrNotFound
}

func (f *fakeStore) Trigger(_ context.Context, userID, ref string, input TriggerInput) (Alert, Event, error) {
	f.lastUser = userID
	normalized, err := normalizeTriggerInput(input)
	if err != nil {
		return Alert{}, Event{}, ErrBadRequest
	}
	for i := range f.alerts[userID] {
		item := &f.alerts[userID][i]
		if item.ID != ref && item.ClientID != ref {
			continue
		}
		if normalized.ArmingRevision != item.ArmingRevision {
			return Alert{}, Event{}, ErrBadRequest
		}
		if item.Status == "triggered" {
			for _, existing := range f.events[userID] {
				if existing.AlertID == externalRef(*item) &&
					existing.ArmingRevision == normalized.ArmingRevision {
					return Alert{}, existing, ErrAlreadyTriggered
				}
			}
			return Alert{}, Event{}, ErrBadRequest
		}
		target := item.TechnicalTarget
		if target == nil {
			target = fixedTechnicalTarget(item.Price)
		}
		evaluated := evaluateTechnicalAlert(item.Condition, target, normalized.Previous, *normalized.Current)
		if !evaluated.Active || !evaluated.Triggered ||
			(normalized.TriggerPrice != nil && !nearlyEqual(*normalized.TriggerPrice, normalized.Current.Price)) ||
			(normalized.TargetPrice != nil && !nearlyEqual(*normalized.TargetPrice, evaluated.TargetPrice)) {
			return Alert{}, Event{}, ErrBadRequest
		}
		now := evidenceTimestamp(normalized.Current.Timestamp)
		for _, existing := range f.events[userID] {
			if existing.AlertID == externalRef(*item) &&
				existing.ArmingRevision == normalized.ArmingRevision &&
				existing.TriggeredAt.Equal(now) {
				if !nearlyEqual(existing.TriggerPrice, normalized.Current.Price) ||
					!nearlyEqual(existing.TargetPrice, evaluated.TargetPrice) {
					return Alert{}, Event{}, ErrBadRequest
				}
				return Alert{}, existing, ErrAlreadyTriggered
			}
		}
		if !item.Enabled || item.Status != "active" {
			return Alert{}, Event{}, ErrBadRequest
		}
		item.TriggerPrice = &normalized.Current.Price
		item.TriggeredAt = &now
		if !item.Recurring {
			item.Status = "triggered"
		}
		f.seq++
		event := Event{
			ID:             fmt.Sprintf("event-%d", f.seq),
			AlertID:        externalRef(*item),
			Symbol:         item.Symbol,
			Condition:      item.Condition,
			TargetPrice:    evaluated.TargetPrice,
			TriggerPrice:   normalized.Current.Price,
			TriggeredAt:    now,
			ArmingRevision: normalized.ArmingRevision,
		}
		f.events[userID] = append([]Event{event}, f.events[userID]...)
		return *item, event, nil
	}
	return Alert{}, Event{}, ErrNotFound
}

func (f *fakeStore) ListEvents(_ context.Context, userID, ref string, _ int) ([]Event, error) {
	f.lastUser = userID
	out := []Event{}
	for _, event := range f.events[userID] {
		if event.AlertID == ref {
			out = append(out, event)
		}
	}
	return out, nil
}

func (f *fakeStore) ListHistory(_ context.Context, userID string, _ int) ([]Event, error) {
	f.lastUser = userID
	return append([]Event{}, f.events[userID]...), nil
}

func (f *fakeStore) ClearHistory(_ context.Context, userID string) error {
	f.lastUser = userID
	f.events[userID] = []Event{}
	return nil
}

func (f *fakeStore) Snapshot(ctx context.Context, userID string) (Snapshot, error) {
	items, _ := f.List(ctx, userID, "")
	snapshot := Snapshot{Alerts: []Alert{}, TriggeredAlerts: []Alert{}, ExpiredAlerts: []Alert{}, History: f.events[userID]}
	for _, item := range items {
		if item.Status == "triggered" {
			snapshot.TriggeredAlerts = append(snapshot.TriggeredAlerts, item)
		} else if item.Status == "expired" {
			snapshot.ExpiredAlerts = append(snapshot.ExpiredAlerts, item)
		} else {
			snapshot.Alerts = append(snapshot.Alerts, item)
		}
	}
	return snapshot, nil
}

func (f *fakeStore) UpsertPushToken(_ context.Context, userID string, input PushTokenInput) (PushToken, error) {
	f.lastUser = userID
	normalized, err := normalizePushToken(input)
	if err != nil {
		return PushToken{}, err
	}
	now := time.Unix(int64(len(f.tokens)+200), 0).UTC()
	item, ok := f.tokens[normalized.FCMToken]
	if !ok {
		item = PushToken{ID: fmt.Sprintf("token-%d", len(f.tokens)+1), CreatedAt: now}
	}
	item.FCMToken = normalized.FCMToken
	item.Platform = normalized.Platform
	item.Permission = normalized.Permission
	item.LastSeenAt = now
	f.tokens[normalized.FCMToken] = item
	return item, nil
}

func (f *fakeStore) DeletePushToken(_ context.Context, userID, token string) error {
	f.lastUser = userID
	if _, ok := f.tokens[token]; !ok {
		return ErrNotFound
	}
	delete(f.tokens, token)
	return nil
}

func (f *fakeStore) EnsurePushDevice(_ context.Context, firebaseUID, token string) (PushDevice, error) {
	f.lastUser = firebaseUID
	if item, ok := f.devices[token]; ok {
		return item, nil
	}
	now := time.Unix(int64(len(f.devices)+300), 0).UTC().UnixMilli()
	item := PushDevice{
		Token: token, UserID: "user-1", NotificationTimeZone: "UTC",
		Alerts: json.RawMessage(`[]`), LastPrices: json.RawMessage(`{}`),
		AlertState: json.RawMessage(`{}`), CreatedAt: now, UpdatedAt: now, Version: 1,
	}
	f.devices[token] = item
	return item, nil
}

func (f *fakeStore) GetPushDevice(_ context.Context, firebaseUID, token string) (PushDevice, error) {
	f.lastUser = firebaseUID
	item, ok := f.devices[token]
	if !ok {
		return PushDevice{}, ErrNotFound
	}
	return item, nil
}

func (f *fakeStore) ListPushDevices(_ context.Context) ([]PushDevice, error) {
	out := make([]PushDevice, 0, len(f.devices))
	for _, item := range f.devices {
		out = append(out, item)
	}
	return out, nil
}

func (f *fakeStore) PutPushDevice(_ context.Context, input PushDevicePutInput) (PushDevice, error) {
	current, ok := f.devices[input.Device.Token]
	if !ok {
		return PushDevice{}, ErrNotFound
	}
	if current.Version != input.ExpectedVersion {
		return PushDevice{}, ErrConflict
	}
	input.Device.Version++
	input.Device.UpdatedAt++
	f.devices[input.Device.Token] = input.Device
	return PushDevice{Token: input.Device.Token, Version: input.Device.Version}, nil
}

func (f *fakeStore) DeletePushDevice(_ context.Context, firebaseUID, token string) error {
	f.lastUser = firebaseUID
	if _, ok := f.devices[token]; !ok {
		return ErrNotFound
	}
	delete(f.devices, token)
	return nil
}

func newTestApp(store Store) *fiber.App {
	app := fiber.New()
	NewHandler(store, fakeRequireAuth).Register(app.Group("/api/v1"))
	return app
}

func doRequest(t *testing.T, app *fiber.App, method, path, body string) *http.Response {
	t.Helper()
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := app.Test(req)
	if err != nil {
		t.Fatalf("%s %s: %v", method, path, err)
	}
	return resp
}

func doWorkerRequest(t *testing.T, app *fiber.App, workerSecret, body string) *http.Response {
	t.Helper()
	return doWorkerPathRequest(
		t,
		app,
		"/api/v1/alerts/worker-trigger",
		workerSecret,
		body,
	)
}

func doWorkerPathRequest(
	t *testing.T,
	app *fiber.App,
	path string,
	workerSecret string,
	body string,
) *http.Response {
	t.Helper()
	req := httptest.NewRequest(
		http.MethodPost,
		path,
		strings.NewReader(body),
	)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("x-push-worker-secret", workerSecret)
	resp, err := app.Test(req)
	if err != nil {
		t.Fatalf("POST worker trigger: %v", err)
	}
	return resp
}

func fakeRequireAuth(c fiber.Ctx) error {
	c.Locals(auth.LocalUserID, "user-1")
	c.Locals(auth.LocalSessionID, "session-1")
	return c.Next()
}

func externalRef(item Alert) string {
	if item.ClientID != "" {
		return item.ClientID
	}
	return item.ID
}
