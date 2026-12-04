package alerts

import (
	"encoding/json"
	"net/http"
	"testing"
	"time"

	"github.com/gofiber/fiber/v3"
)

func TestAlertRoutesCRUDTriggerAndHistory(t *testing.T) {
	store := newFakeStore()
	app := newTestApp(store)

	resp := doRequest(t, app, http.MethodPost, "/api/v1/alerts", `{
		"clientId":"alert-1","symbol":"EURUSD","condition":"crossUp","price":1.12,
		"recurring":false,"channels":{"sound":true,"push":true}
	}`)
	if resp.StatusCode != fiber.StatusCreated {
		t.Fatalf("create status = %d, want 201", resp.StatusCode)
	}

	resp = doRequest(t, app, http.MethodPatch, "/api/v1/alerts/alert-1", `{"enabled":true,"price":1.13}`)
	if resp.StatusCode != fiber.StatusOK {
		t.Fatalf("patch status = %d, want 200", resp.StatusCode)
	}

	resp = doRequest(t, app, http.MethodPost, "/api/v1/alerts/alert-1/trigger", `{
		"triggerPrice":1.131,"targetPrice":1.13,"armingRevision":2,
		"previous":{"price":1.129,"timestamp":1750000000},
		"current":{"price":1.131,"timestamp":1750000001}
	}`)
	if resp.StatusCode != fiber.StatusOK {
		t.Fatalf("trigger status = %d, want 200", resp.StatusCode)
	}
	var triggerBody struct {
		Alert Alert `json:"alert"`
		Event Event `json:"event"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&triggerBody); err != nil {
		t.Fatalf("decode trigger: %v", err)
	}
	if triggerBody.Alert.Status != "triggered" || triggerBody.Event.AlertID != "alert-1" {
		t.Fatalf("unexpected trigger response: %+v", triggerBody)
	}
	resp = doRequest(t, app, http.MethodPost, "/api/v1/alerts/alert-1/trigger", `{
		"triggerPrice":1.131,"targetPrice":1.13,"armingRevision":2,
		"previous":{"price":1.129,"timestamp":1750000000},
		"current":{"price":1.131,"timestamp":1750000001}
	}`)
	if resp.StatusCode != fiber.StatusOK {
		t.Fatalf("idempotent authenticated trigger status = %d, want 200", resp.StatusCode)
	}
	var retryBody struct {
		AlreadyTriggered bool `json:"alreadyTriggered"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&retryBody); err != nil || !retryBody.AlreadyTriggered {
		t.Fatalf("authenticated trigger retry was not acknowledged: body=%+v err=%v", retryBody, err)
	}

	resp = doRequest(t, app, http.MethodGet, "/api/v1/alerts/history", "")
	var history []Event
	if err := json.NewDecoder(resp.Body).Decode(&history); err != nil {
		t.Fatalf("decode history: %v", err)
	}
	if len(history) != 1 || history[0].TriggerPrice != 1.131 {
		t.Fatalf("unexpected history: %+v", history)
	}

	resp = doRequest(t, app, http.MethodDelete, "/api/v1/alerts/history", "")
	if resp.StatusCode != fiber.StatusOK || len(store.events["user-1"]) != 0 {
		t.Fatalf("clear history failed: status=%d events=%d", resp.StatusCode, len(store.events["user-1"]))
	}
	if store.lastUser != "user-1" {
		t.Fatalf("routes should use auth user, got %q", store.lastUser)
	}
}

func TestAlertRoutesRejectInvalidInput(t *testing.T) {
	app := newTestApp(newFakeStore())
	resp := doRequest(t, app, http.MethodPost, "/api/v1/alerts", `{"symbol":"EURUSD","condition":"touch","price":0}`)
	if resp.StatusCode != fiber.StatusBadRequest {
		t.Fatalf("invalid alert status = %d, want 400", resp.StatusCode)
	}
	resp = doRequest(t, app, http.MethodPost, "/api/v1/push/tokens", `{"fcmToken":"token","permission":"maybe"}`)
	if resp.StatusCode != fiber.StatusBadRequest {
		t.Fatalf("invalid token status = %d, want 400", resp.StatusCode)
	}
}

func TestDynamicTechnicalTargetRoundTripAndTriggerPrice(t *testing.T) {
	store := newFakeStore()
	app := newTestApp(store)
	resp := doRequest(t, app, http.MethodPost, "/api/v1/alerts", `{
		"clientId":"dynamic-1","symbol":"EURUSD","condition":"crossUp","price":1.125,
		"technicalTarget":{
			"version":1,"kind":"dynamic-line",
			"a":{"time":1750000000,"price":1.12},
			"b":{"time":1750003600,"price":1.13},
			"domain":"ray","interpolation":"linear"
		}
	}`)
	if resp.StatusCode != fiber.StatusCreated {
		t.Fatalf("create dynamic alert status = %d, want 201", resp.StatusCode)
	}
	var created Alert
	if err := json.NewDecoder(resp.Body).Decode(&created); err != nil {
		t.Fatalf("decode dynamic alert: %v", err)
	}
	if created.TechnicalTarget == nil || created.TechnicalTarget.Kind != "dynamic-line" ||
		created.TechnicalTarget.Domain != "ray" {
		t.Fatalf("technical target did not round trip: %+v", created.TechnicalTarget)
	}

	resp = doRequest(t, app, http.MethodPost, "/api/v1/alerts/dynamic-1/trigger", `{"triggerPrice":1.141,"armingRevision":1}`)
	if resp.StatusCode != fiber.StatusBadRequest {
		t.Fatalf("dynamic trigger without evidence status = %d, want 400", resp.StatusCode)
	}
	for name, body := range map[string]string{
		"forged target": `{
			"targetPrice":9,"armingRevision":1,
			"previous":{"price":1.139,"timestamp":1750007100},
			"current":{"price":1.141,"timestamp":1750007200}
		}`,
		"forged trigger": `{
			"triggerPrice":9,"armingRevision":1,
			"previous":{"price":1.139,"timestamp":1750007100},
			"current":{"price":1.141,"timestamp":1750007200}
		}`,
		"non triggering evidence": `{
			"armingRevision":1,
			"previous":{"price":1.141,"timestamp":1750007100},
			"current":{"price":1.141,"timestamp":1750007200}
		}`,
		"stale revision": `{
			"armingRevision":2,
			"previous":{"price":1.139,"timestamp":1750007100},
			"current":{"price":1.141,"timestamp":1750007200}
		}`,
	} {
		resp = doRequest(t, app, http.MethodPost, "/api/v1/alerts/dynamic-1/trigger", body)
		if resp.StatusCode != fiber.StatusBadRequest {
			t.Fatalf("%s status = %d, want 400", name, resp.StatusCode)
		}
	}

	resp = doRequest(t, app, http.MethodPost, "/api/v1/alerts/dynamic-1/trigger", `{
		"triggerPrice":1.141,"targetPrice":1.14,"armingRevision":1,
		"previous":{"price":1.139,"timestamp":1750007100},
		"current":{"price":1.141,"timestamp":1750007200}
	}`)
	if resp.StatusCode != fiber.StatusOK {
		t.Fatalf("dynamic trigger status = %d, want 200", resp.StatusCode)
	}
	var result struct {
		Alert Alert `json:"alert"`
		Event Event `json:"event"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		t.Fatalf("decode dynamic trigger: %v", err)
	}
	if !nearlyEqual(result.Event.TargetPrice, 1.14) || result.Event.TriggerPrice != 1.141 ||
		result.Alert.TechnicalTarget == nil {
		t.Fatalf("dynamic trigger did not preserve evaluated target: %+v", result)
	}
	if !result.Event.TriggeredAt.Equal(time.Unix(1_750_007_200, 0).UTC()) {
		t.Fatalf("event trigger time = %v, want current evidence timestamp", result.Event.TriggeredAt)
	}
}

func TestExpiredAlertListAndRearmRevision(t *testing.T) {
	app := newTestApp(newFakeStore())
	resp := doRequest(t, app, http.MethodPost, "/api/v1/alerts", `{
		"clientId":"expires-1","symbol":"EURUSD","condition":"above","price":1.2
	}`)
	if resp.StatusCode != fiber.StatusCreated {
		t.Fatalf("create status = %d, want 201", resp.StatusCode)
	}
	resp = doRequest(t, app, http.MethodPatch, "/api/v1/alerts/expires-1", `{"status":"expired"}`)
	var expired Alert
	if resp.StatusCode != fiber.StatusOK || json.NewDecoder(resp.Body).Decode(&expired) != nil {
		t.Fatalf("expire status = %d", resp.StatusCode)
	}
	if expired.Status != "expired" || expired.ArmingRevision != 1 {
		t.Fatalf("expired alert = %+v", expired)
	}
	resp = doRequest(t, app, http.MethodGet, "/api/v1/alerts?status=expired", "")
	var rows []Alert
	if err := json.NewDecoder(resp.Body).Decode(&rows); err != nil || len(rows) != 1 {
		t.Fatalf("expired rows = %+v, err=%v", rows, err)
	}
	resp = doRequest(t, app, http.MethodPatch, "/api/v1/alerts/expires-1", `{"status":"active"}`)
	var active Alert
	if resp.StatusCode != fiber.StatusOK || json.NewDecoder(resp.Body).Decode(&active) != nil {
		t.Fatalf("rearm status = %d", resp.StatusCode)
	}
	if active.Status != "active" || active.ArmingRevision != 2 {
		t.Fatalf("rearmed alert = %+v", active)
	}
}

func TestAlertRouteRejectsInvalidTechnicalTarget(t *testing.T) {
	app := newTestApp(newFakeStore())
	resp := doRequest(t, app, http.MethodPost, "/api/v1/alerts", `{
		"symbol":"EURUSD","condition":"crossUp","price":1.125,
		"technicalTarget":{
			"version":1,"kind":"dynamic-line",
			"a":{"time":1750000000,"price":1.12},
			"b":{"time":1750000000,"price":1.13},
			"domain":"segment","interpolation":"linear"
		}
	}`)
	if resp.StatusCode != fiber.StatusBadRequest {
		t.Fatalf("invalid technical target status = %d, want 400", resp.StatusCode)
	}
}

func TestDynamicChannelPatchAndTrigger(t *testing.T) {
	app := newTestApp(newFakeStore())
	resp := doRequest(t, app, http.MethodPost, "/api/v1/alerts", `{
		"clientId":"channel-1","symbol":"EURUSD","condition":"crossUp","price":1.15,
		"technicalTarget":{
			"version":1,"kind":"dynamic-channel","operator":"inside",
			"boundaryA":{"version":1,"kind":"dynamic-line","a":{"time":1750000000,"price":1.10},"b":{"time":1750003600,"price":1.11},"domain":"ray","interpolation":"linear"},
			"boundaryB":{"version":1,"kind":"dynamic-line","a":{"time":1750000000,"price":1.20},"b":{"time":1750003600,"price":1.21},"domain":"ray","interpolation":"linear"}
		}
	}`)
	if resp.StatusCode != fiber.StatusCreated {
		t.Fatalf("create channel alert status = %d, want 201", resp.StatusCode)
	}

	resp = doRequest(t, app, http.MethodPatch, "/api/v1/alerts/channel-1", `{
		"technicalTarget":{
			"version":1,"kind":"dynamic-channel","operator":"outside",
			"boundaryA":{"version":1,"kind":"dynamic-line","a":{"time":1750000000,"price":1.10},"b":{"time":1750003600,"price":1.11},"domain":"ray","interpolation":"linear"},
			"boundaryB":{"version":1,"kind":"dynamic-line","a":{"time":1750000000,"price":1.20},"b":{"time":1750003600,"price":1.21},"domain":"ray","interpolation":"linear"}
		}
	}`)
	if resp.StatusCode != fiber.StatusOK {
		t.Fatalf("patch channel alert status = %d, want 200", resp.StatusCode)
	}
	var patched Alert
	if err := json.NewDecoder(resp.Body).Decode(&patched); err != nil {
		t.Fatalf("decode patched channel alert: %v", err)
	}
	if patched.TechnicalTarget == nil || patched.TechnicalTarget.Operator != "outside" {
		t.Fatalf("technical target patch did not round trip: %+v", patched.TechnicalTarget)
	}

	// `outside` is evaluated from channel state by the caller. Its trigger can
	// legitimately be below the representative boundary despite crossUp being
	// retained as the legacy alert condition.
	resp = doRequest(t, app, http.MethodPost, "/api/v1/alerts/channel-1/trigger", `{
		"triggerPrice":1.09,"targetPrice":1.11,"armingRevision":2,
		"current":{"price":1.09,"timestamp":1750003600}
	}`)
	if resp.StatusCode != fiber.StatusOK {
		t.Fatalf("trigger channel alert status = %d, want 200", resp.StatusCode)
	}
}
