package alerts

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gofiber/fiber/v3"
)

func TestPushTokenRoutesUpsertAndDelete(t *testing.T) {
	store := newFakeStore()
	app := newTestApp(store)

	resp := doRequest(t, app, http.MethodPost, "/api/v1/push/tokens", `{"fcmToken":"abc/123","platform":"web","permission":"granted"}`)
	if resp.StatusCode != fiber.StatusOK {
		t.Fatalf("register token status = %d, want 200", resp.StatusCode)
	}
	resp = doRequest(t, app, http.MethodPost, "/api/v1/push/tokens", `{"fcmToken":"abc/123","platform":"web","permission":"default"}`)
	if resp.StatusCode != fiber.StatusOK || len(store.tokens) != 1 {
		t.Fatalf("token upsert should not duplicate: status=%d count=%d", resp.StatusCode, len(store.tokens))
	}
	resp = doRequest(t, app, http.MethodDelete, "/api/v1/push/tokens/abc%2F123", "")
	if resp.StatusCode != fiber.StatusOK || len(store.tokens) != 0 {
		t.Fatalf("delete token failed: status=%d count=%d", resp.StatusCode, len(store.tokens))
	}
}

func TestPostgresPushDeviceWorkerRoutesAndOptimisticWrites(t *testing.T) {
	store := newFakeStore()
	app := fiber.New()
	NewHandler(store, fakeRequireAuth).
		WithWorkerTrigger("worker-secret", func(string) (string, error) {
			return "user-1", nil
		}).
		Register(app.Group("/api/v1"))

	ensure := doWorkerPathRequest(
		t,
		app,
		"/api/v1/push/worker-devices/ensure",
		"worker-secret",
		`{"firebaseUid":"firebase-user-1","token":"fcm-token-1"}`,
	)
	if ensure.StatusCode != fiber.StatusOK {
		t.Fatalf("ensure push device status = %d, want 200", ensure.StatusCode)
	}
	var ensured struct {
		OK     bool       `json:"ok"`
		Device PushDevice `json:"device"`
	}
	if err := json.NewDecoder(ensure.Body).Decode(&ensured); err != nil {
		t.Fatalf("decode ensured push device: %v", err)
	}
	if !ensured.OK || ensured.Device.Version != 1 {
		t.Fatalf("ensured push device = %+v", ensured)
	}

	ensured.Device.SettingsPush = true
	ensured.Device.Alerts = json.RawMessage(`[{"id":"alert-1"}]`)
	putBody, err := json.Marshal(PushDevicePutInput{
		FirebaseUID:     "firebase-user-1",
		ExpectedVersion: ensured.Device.Version,
		Device:          ensured.Device,
	})
	if err != nil {
		t.Fatal(err)
	}
	put := doWorkerPathRequest(
		t,
		app,
		"/api/v1/push/worker-devices/put",
		"worker-secret",
		string(putBody),
	)
	if put.StatusCode != fiber.StatusOK {
		t.Fatalf("put push device status = %d, want 200", put.StatusCode)
	}
	var updated struct {
		Device PushDevice `json:"device"`
	}
	if err := json.NewDecoder(put.Body).Decode(&updated); err != nil {
		t.Fatalf("decode updated push device: %v", err)
	}
	if updated.Device.Token != "fcm-token-1" || updated.Device.Version != 2 {
		t.Fatalf("updated push device = %+v", updated.Device)
	}
	if updated.Device.Alerts != nil || updated.Device.AlertState != nil {
		t.Fatalf("updated push device response includes wide state: %+v", updated.Device)
	}
	if stored := store.devices["fcm-token-1"]; !stored.SettingsPush {
		t.Fatalf("stored push device = %+v", stored)
	}

	stale := doWorkerPathRequest(
		t,
		app,
		"/api/v1/push/worker-devices/put",
		"worker-secret",
		string(putBody),
	)
	if stale.StatusCode != fiber.StatusConflict {
		t.Fatalf("stale push device write status = %d, want 409", stale.StatusCode)
	}

	listReq := httptest.NewRequest(http.MethodGet, "/api/v1/push/worker-devices", nil)
	listReq.Header.Set("x-push-worker-secret", "worker-secret")
	listResp, err := app.Test(listReq)
	if err != nil {
		t.Fatal(err)
	}
	var listed struct {
		Devices []PushDevice `json:"devices"`
	}
	if listResp.StatusCode != fiber.StatusOK ||
		json.NewDecoder(listResp.Body).Decode(&listed) != nil ||
		len(listed.Devices) != 1 {
		t.Fatalf("listed push devices status=%d body=%+v", listResp.StatusCode, listed)
	}

	deleted := doWorkerPathRequest(
		t,
		app,
		"/api/v1/push/worker-devices/delete",
		"worker-secret",
		`{"firebaseUid":"firebase-user-1","token":"fcm-token-1"}`,
	)
	if deleted.StatusCode != fiber.StatusOK || len(store.devices) != 0 {
		t.Fatalf("delete push device status=%d count=%d", deleted.StatusCode, len(store.devices))
	}

	unauthorized := doWorkerPathRequest(
		t,
		app,
		"/api/v1/push/worker-devices/ensure",
		"wrong-secret",
		`{"firebaseUid":"firebase-user-1","token":"fcm-token-2"}`,
	)
	if unauthorized.StatusCode != fiber.StatusUnauthorized {
		t.Fatalf("wrong worker secret status = %d, want 401", unauthorized.StatusCode)
	}
}
