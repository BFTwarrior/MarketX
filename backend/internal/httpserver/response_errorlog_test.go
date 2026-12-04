package httpserver

import (
	"bytes"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gofiber/fiber/v3"
	"github.com/gofiber/fiber/v3/middleware/requestid"
	"github.com/rs/zerolog"
	"github.com/rs/zerolog/log"
)

// captureLogs redirects the global zerolog logger for the duration of the test.
func captureLogs(t *testing.T) *bytes.Buffer {
	t.Helper()
	var buf bytes.Buffer
	previous := log.Logger
	log.Logger = zerolog.New(&buf)
	t.Cleanup(func() { log.Logger = previous })
	return &buf
}

// TestErrorHandlerLogs5xxOriginalError locks BE-13: a 500 caused by an arbitrary
// error must be recorded server-side with the original error and request id,
// while the response body stays sanitised.
func TestErrorHandlerLogs5xxOriginalError(t *testing.T) {
	logs := captureLogs(t)

	app := fiber.New(fiber.Config{ErrorHandler: errorHandler})
	app.Use(requestid.New())
	app.Get("/boom", func(fiber.Ctx) error {
		return errors.New("db exploded: dsn=postgres://secret")
	})

	response, err := app.Test(httptest.NewRequest(http.MethodGet, "/boom", nil))
	if err != nil {
		t.Fatalf("request failed: %v", err)
	}
	defer response.Body.Close()
	body, err := io.ReadAll(response.Body)
	if err != nil {
		t.Fatalf("read body: %v", err)
	}

	if response.StatusCode != http.StatusInternalServerError {
		t.Fatalf("status = %d, want %d", response.StatusCode, http.StatusInternalServerError)
	}

	// The response must keep the standard envelope and must not leak the cause.
	if !strings.Contains(string(body), `"error"`) || !strings.Contains(string(body), "internal server error") {
		t.Fatalf("response body lost the standard sanitised envelope: %s", body)
	}
	for _, leaked := range []string{"db exploded", "postgres://secret"} {
		if strings.Contains(string(body), leaked) {
			t.Fatalf("response body leaked original error detail %q: %s", leaked, body)
		}
	}

	// The log must contain the original error plus the request correlation data.
	entries := logs.String()
	for _, want := range []string{
		`"level":"error"`,
		`"message":"request failed"`,
		"db exploded: dsn=postgres://secret",
		`"request_id":"`,
		`"method":"GET"`,
		`"path":"/boom"`,
		`"status":500`,
	} {
		if !strings.Contains(entries, want) {
			t.Fatalf("5xx log missing %q: %s", want, entries)
		}
	}
}

// TestErrorHandlerLogsTyped5xxError locks that transport-typed 5xx errors are
// logged too (the errorHandler branch is status based, not *fiber.Error based).
func TestErrorHandlerLogsTyped5xxError(t *testing.T) {
	logs := captureLogs(t)

	app := fiber.New(fiber.Config{ErrorHandler: errorHandler})
	app.Use(requestid.New())
	app.Get("/unavailable", func(fiber.Ctx) error {
		return fiber.NewError(fiber.StatusServiceUnavailable, "upstream gateway exploded")
	})

	response, err := app.Test(httptest.NewRequest(http.MethodGet, "/unavailable", nil))
	if err != nil {
		t.Fatalf("request failed: %v", err)
	}
	defer response.Body.Close()

	if response.StatusCode != http.StatusServiceUnavailable {
		t.Fatalf("status = %d, want %d", response.StatusCode, http.StatusServiceUnavailable)
	}
	entries := logs.String()
	if !strings.Contains(entries, `"level":"error"`) ||
		!strings.Contains(entries, "upstream gateway exploded") {
		t.Fatalf("5xx log missing original error: %s", entries)
	}
}

// TestErrorHandlerDoesNotLog4xx locks the BE-13 boundary: client errors keep
// their existing behaviour and must not produce an error-level log entry.
func TestErrorHandlerDoesNotLog4xx(t *testing.T) {
	logs := captureLogs(t)

	app := fiber.New(fiber.Config{ErrorHandler: errorHandler})
	app.Get("/bad", func(fiber.Ctx) error {
		return fiber.NewError(fiber.StatusBadRequest, "bad input")
	})
	app.Get("/missing", func(fiber.Ctx) error {
		return fiber.NewError(fiber.StatusNotFound, "not here")
	})

	for _, path := range []string{"/bad", "/missing"} {
		response, err := app.Test(httptest.NewRequest(http.MethodGet, path, nil))
		if err != nil {
			t.Fatalf("request %s failed: %v", path, err)
		}
		response.Body.Close()
		if response.StatusCode < 400 || response.StatusCode >= 500 {
			t.Fatalf("%s status = %d, want a 4xx", path, response.StatusCode)
		}
	}

	entries := logs.String()
	if strings.Contains(entries, "request failed") {
		t.Fatalf("4xx errors must not be logged by the error handler: %s", entries)
	}
	if strings.Contains(entries, `"level":"error"`) {
		t.Fatalf("4xx errors must not produce error-level logs: %s", entries)
	}
}
