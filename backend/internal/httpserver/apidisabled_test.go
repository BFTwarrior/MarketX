package httpserver

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/marketx/backend/internal/config"
	"github.com/marketx/backend/internal/mt5stream"
	"github.com/marketx/backend/internal/pineruntime"
)

// newAPIDisabledServer builds the smallest server that still mounts the
// database-free route groups (health, chart time navigation, MT5 stream, Pine
// runtime) plus, optionally, the disabled-API fallback. This mirrors
// cmd/api/main.go when DATABASE_URL is unset: every database-backed handler is
// nil and therefore not mounted.
func newAPIDisabledServer(t *testing.T, disabled bool) *Server {
	t.Helper()
	cfg := config.Config{
		CORSAllowedOrigins: []string{"http://localhost:3000"},
		ChartTimeZone:      "UTC",
	}
	mt5Handler := mt5stream.NewHandler(mt5stream.NewService(mt5stream.Config{}))
	pineRuntimeHandler := pineruntime.NewHandler()

	var options []Option
	if disabled {
		options = append(options, WithAPIDisabled("no database configured"))
	}

	return New(
		cfg,
		nil, // database pool
		nil, // auth
		nil, // settings
		nil, // watchlists
		nil, // drawings
		nil, // indicators
		nil, // Pine scripts
		nil, // alerts
		nil, // layouts
		nil, // workspace
		nil, // journal
		nil, // simulated trading
		nil, // execution
		nil, // trade authorization
		nil, // replay
		mt5Handler,
		pineRuntimeHandler,
		options...,
	)
}

func get(t *testing.T, server *Server, method, path string) (*http.Response, string) {
	t.Helper()
	request := httptest.NewRequest(method, path, nil)
	response, err := server.app.Test(request)
	if err != nil {
		t.Fatalf("%s %s: %v", method, path, err)
	}
	defer response.Body.Close()
	body, err := io.ReadAll(response.Body)
	if err != nil {
		t.Fatalf("%s %s: read body: %v", method, path, err)
	}
	return response, string(body)
}

// TestAPIDisabledFallbackReturns503 locks LD-02: every database-backed /api/v1
// prefix must answer 503 api_disabled with the standard envelope instead of
// falling through to a misleading 404.
func TestAPIDisabledFallbackReturns503(t *testing.T) {
	logs := captureLogs(t) // keep the 5xx request log out of test output
	server := newAPIDisabledServer(t, true)

	if len(apiDisabledPrefixes) == 0 {
		t.Fatal("apiDisabledPrefixes is empty; the fallback would cover nothing")
	}

	for _, prefix := range apiDisabledPrefixes {
		path := "/api/v1" + prefix
		response, body := get(t, server, http.MethodGet, path)

		if response.StatusCode != http.StatusServiceUnavailable {
			t.Fatalf("%s status = %d, want %d; body=%s", path, response.StatusCode, http.StatusServiceUnavailable, body)
		}
		if !strings.Contains(body, `"code":"api_disabled"`) {
			t.Fatalf("%s body missing api_disabled code: %s", path, body)
		}
		if !strings.Contains(body, "no database configured") {
			t.Fatalf("%s body missing the configuration reason: %s", path, body)
		}
		if !strings.Contains(body, `"error"`) {
			t.Fatalf("%s body missing the standard error envelope: %s", path, body)
		}
	}

	// The wildcard must also cover nested paths and mutations.
	for _, probe := range []struct {
		method string
		path   string
	}{
		{http.MethodPost, "/api/v1/settings"},
		{http.MethodPatch, "/api/v1/settings/chart/favorite-timeframes"},
		{http.MethodDelete, "/api/v1/alerts/abc"},
		{http.MethodGet, "/api/v1/replay/sessions/abc/events"},
	} {
		response, body := get(t, server, probe.method, probe.path)
		if response.StatusCode != http.StatusServiceUnavailable || !strings.Contains(body, `"code":"api_disabled"`) {
			t.Fatalf("%s %s status = %d body=%s, want 503 api_disabled", probe.method, probe.path, response.StatusCode, body)
		}
	}

	if got := logs.String(); !strings.Contains(got, `"status":503`) {
		t.Fatalf("disabled-API requests should be logged as 5xx, got: %s", got)
	}
}

// TestAPIDisabledLeavesNonDatabaseRoutesUntouched locks the other half of LD-02:
// routes that do not need a database must keep their existing behaviour.
func TestAPIDisabledLeavesNonDatabaseRoutesUntouched(t *testing.T) {
	_ = captureLogs(t)
	server := newAPIDisabledServer(t, true)

	tests := []struct {
		method string
		path   string
		want   int
	}{
		{http.MethodGet, "/health", http.StatusOK},
		{http.MethodGet, "/api/v1/mt5/symbols", http.StatusOK},
		{http.MethodGet, "/api/v1/chart/time-navigation/shortcuts", http.StatusOK},
		{http.MethodGet, "/api/v1/indicator-runtime/catalog", http.StatusOK},
		{http.MethodGet, "/api/v1/pine-runtime/capabilities", http.StatusOK},
		{http.MethodPost, "/api/v1/chart/time-navigation/shortcuts", http.StatusMethodNotAllowed},
		{http.MethodGet, "/api/v1/not-a-real-route", http.StatusNotFound},
	}
	for _, test := range tests {
		response, body := get(t, server, test.method, test.path)
		if response.StatusCode != test.want {
			t.Fatalf("%s %s status = %d, want %d; body=%s", test.method, test.path, response.StatusCode, test.want, body)
		}
		if strings.Contains(body, "api_disabled") {
			t.Fatalf("%s %s must not be served by the disabled-API fallback: %s", test.method, test.path, body)
		}
	}
}

// TestAPIDisabledFallbackIsOptIn locks that the fallback never changes a healthy
// deployment: without the option the same protected path still 404s as before.
func TestAPIDisabledFallbackIsOptIn(t *testing.T) {
	_ = captureLogs(t)
	server := newAPIDisabledServer(t, false)

	response, body := get(t, server, http.MethodGet, "/api/v1/settings")
	if response.StatusCode != http.StatusNotFound {
		t.Fatalf("status = %d, want %d without WithAPIDisabled; body=%s", response.StatusCode, http.StatusNotFound, body)
	}
	if strings.Contains(body, "api_disabled") {
		t.Fatalf("fallback must be opt-in, body=%s", body)
	}
}
