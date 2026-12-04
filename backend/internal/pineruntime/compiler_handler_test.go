package pineruntime

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gofiber/fiber/v3"
)

func TestHandlerCompileUsesHTTPContract(t *testing.T) {
	app := fiber.New()
	NewHandler().Register(app.Group("/api/v1"))
	body := `{"scriptId":"vsa","sourceCode":` + quoteJSON(vsaSource) + `,"candles":` + candlesJSON(sampleCandles(80)) + `}`
	req := httptest.NewRequest(http.MethodPost, "/api/v1/pine-runtime/compile", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	resp, err := app.Test(req)
	if err != nil {
		t.Fatalf("compile route: %v", err)
	}
	if resp.StatusCode != fiber.StatusOK {
		t.Fatalf("status = %d", resp.StatusCode)
	}
	var decoded CompileResponse
	if err := json.NewDecoder(resp.Body).Decode(&decoded); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if decoded.Result.ID != "vsa" || len(decoded.Result.Series) == 0 {
		t.Fatalf("bad response: %+v", decoded)
	}
}

func TestHandlerExposesPineV6Capabilities(t *testing.T) {
	app := fiber.New()
	NewHandler().Register(app.Group("/api/v1"))
	req := httptest.NewRequest(http.MethodGet, "/api/v1/pine-runtime/capabilities", nil)
	resp, err := app.Test(req)
	if err != nil {
		t.Fatalf("capabilities route: %v", err)
	}
	if resp.StatusCode != fiber.StatusOK {
		t.Fatalf("capabilities status = %d", resp.StatusCode)
	}
	var decoded PineRuntimeCapabilities
	if err := json.NewDecoder(resp.Body).Decode(&decoded); err != nil {
		t.Fatalf("decode capabilities: %v", err)
	}
	if decoded.LanguageVersion != 6 || decoded.ExecutionMode != "closed-bar" ||
		len(decoded.Supported) == 0 || len(decoded.EngineRequired) == 0 {
		t.Fatalf("capabilities response: %+v", decoded)
	}
}

func TestHandlerCompileAppliesReplayCutoffBeforeSavedSourceExecution(t *testing.T) {
	app := fiber.New()
	NewHandler().Register(app.Group("/api/v1"))
	source := `//@version=5
indicator("Replay-safe source")
plot(close)`
	candles := []Candle{
		{Time: 60, Close: 1},
		{Time: 120, Close: 2},
		{Time: 180, Close: 99},
	}
	body := `{"scriptId":"replay-source","sourceCode":` + quoteJSON(source) + `,"replayCutoff":120,"candles":` + candlesJSON(candles) + `}`
	req := httptest.NewRequest(http.MethodPost, "/api/v1/pine-runtime/compile", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	resp, err := app.Test(req)
	if err != nil {
		t.Fatalf("compile route: %v", err)
	}
	var decoded CompileResponse
	if err := json.NewDecoder(resp.Body).Decode(&decoded); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if resp.StatusCode != fiber.StatusOK || len(decoded.Errors) != 0 || len(decoded.Result.Series) != 1 {
		t.Fatalf("replay compile response: status=%d body=%+v", resp.StatusCode, decoded)
	}
	points := decoded.Result.Series[0].Data
	if len(points) != 2 || points[len(points)-1].Time != 120 || points[len(points)-1].Value != 2 {
		t.Fatalf("future candle reached saved-source execution: %+v", points)
	}
}

func TestHandlerCompileRebindsSharedSavedScriptResultToEachInstance(t *testing.T) {
	app := fiber.New()
	NewHandler().Register(app.Group("/api/v1"))
	makeRequest := func(scriptID string) CompileResponse {
		body := `{"scriptId":` + quoteJSON(scriptID) + `,"sourceCode":` + quoteJSON(vsaSource) + `,"candles":` + candlesJSON(sampleCandles(80)) + `}`
		req := httptest.NewRequest(http.MethodPost, "/api/v1/pine-runtime/compile", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		resp, err := app.Test(req)
		if err != nil {
			t.Fatalf("compile route for %s: %v", scriptID, err)
		}
		if resp.StatusCode != fiber.StatusOK {
			t.Fatalf("status for %s = %d", scriptID, resp.StatusCode)
		}
		var decoded CompileResponse
		if err := json.NewDecoder(resp.Body).Decode(&decoded); err != nil {
			t.Fatalf("decode %s: %v", scriptID, err)
		}
		return decoded
	}
	first := makeRequest("saved-by-user-a")
	second := makeRequest("saved-by-user-b")
	if first.Result.ID != "saved-by-user-a" || second.Result.ID != "saved-by-user-b" {
		t.Fatalf("shared compile result IDs were not rebound: first=%q second=%q", first.Result.ID, second.Result.ID)
	}
	if len(first.Result.Series) == 0 || len(second.Result.Series) == 0 {
		t.Fatal("saved scripts should retain compiled series on cache hits")
	}
}

func TestCompilerFailsClosedForUnsupportedPineFeatures(t *testing.T) {
	for name, source := range map[string]string{
		"strategy": `//@version=5
strategy("Orders")
strategy.entry("L", strategy.long)`,
		"bar-visual": `//@version=5
indicator("Custom candles")
plotcandle(open, high, low, close)`,
		"multi-symbol": `//@version=5
indicator("Other symbol")
plot(request.security("NASDAQ:AAPL", "D", close))`,
	} {
		t.Run(name, func(t *testing.T) {
			response := Compile(context.Background(), CompileRequest{SourceCode: source, Candles: sampleCandles(20)})
			if len(response.Errors) == 0 || len(response.UnsupportedFeatures) == 0 {
				t.Fatalf("unsupported source compiled silently: %+v", response)
			}
		})
	}
}

func TestAlertConditionIsReportedWithoutBlockingHistoricalPlots(t *testing.T) {
	response := Compile(context.Background(), CompileRequest{
		SourceCode: `//@version=5
indicator("Alerted line")
plot(close)
alertcondition(close > open, "Up", "Up bar")`,
		Candles: sampleCandles(20),
	})
	if len(response.Errors) != 0 || len(response.Result.Series) != 1 {
		t.Fatalf("historical plot was blocked: %+v", response)
	}
	if len(response.UnsupportedFeatures) != 1 || response.UnsupportedFeatures[0] != "alert event delivery" {
		t.Fatalf("unsupported alerts = %+v", response.UnsupportedFeatures)
	}
}

func quoteJSON(value string) string {
	data, _ := json.Marshal(value)
	return string(data)
}

func candlesJSON(value []Candle) string {
	data, _ := json.Marshal(value)
	return string(data)
}
