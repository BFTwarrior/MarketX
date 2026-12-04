package mt5stream

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

// historyBridgeHarness is a fake MT5 bridge that records the history requests
// it receives and lets a test answer them by hand.
type historyBridgeHarness struct {
	server   *httptest.Server
	url      string
	requests chan map[string]any
	replies  chan HistoryMessage
}

func TestHistoryFreshnessRequiresCurrentBarAcrossAllTimeframes(t *testing.T) {
	service := NewService(Config{Enabled: true, BridgeURL: "ws://localhost:8765"})
	tickTime := time.Date(2026, time.July, 22, 12, 0, 0, 0, time.UTC).Unix()
	service.applyTick(Tick{Symbol: "NZDJPY", Timestamp: tickTime})

	for _, timeframe := range []string{"1m", "3m", "5m", "15m", "30m", "1H", "2H", "4H", "1D", "1W"} {
		t.Run(timeframe, func(t *testing.T) {
			step := timeframeSeconds(timeframe)
			if !service.historyIsFresh("NZDJPY", timeframe, []Candle{{Time: tickTime - step/2}}) {
				t.Fatalf("current %s bar should be fresh", timeframe)
			}
			if service.historyIsFresh("NZDJPY", timeframe, []Candle{{Time: tickTime - step}}) {
				t.Fatalf("previous %s bar must be stale", timeframe)
			}
		})
	}

	monthStart := time.Date(2026, time.July, 1, 0, 0, 0, 0, time.UTC)
	if !service.historyIsFresh("NZDJPY", "1M", []Candle{{Time: monthStart.Add(-2 * time.Hour).Unix()}}) {
		t.Fatal("broker-offset current monthly bar should be fresh")
	}
	if service.historyIsFresh("NZDJPY", "1M", []Candle{{Time: time.Date(2026, time.June, 1, 0, 0, 0, 0, time.UTC).Unix()}}) {
		t.Fatal("previous monthly bar must be stale")
	}
}

func newHistoryBridgeHarness(t *testing.T) *historyBridgeHarness {
	t.Helper()

	h := &historyBridgeHarness{
		requests: make(chan map[string]any, 8),
		replies:  make(chan HistoryMessage, 8),
	}
	upgrader := websocket.Upgrader{}
	h.server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		conn, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			t.Errorf("upgrade websocket: %v", err)
			return
		}
		defer conn.Close()

		for {
			var payload map[string]any
			if err := conn.ReadJSON(&payload); err != nil {
				return
			}
			h.requests <- payload

			reply := <-h.replies
			if reply.RequestID == "" {
				reply.RequestID = fmt.Sprint(payload["id"])
			}
			if reply.Symbol == "" {
				reply.Symbol = fmt.Sprint(payload["symbol"])
			}
			if reply.Timeframe == "" {
				reply.Timeframe = fmt.Sprint(payload["timeframe"])
			}
			if reply.Type == "" {
				reply.Type = "history"
			}
			if err := conn.WriteJSON(reply); err != nil {
				return
			}
		}
	}))
	h.url = "ws" + strings.TrimPrefix(h.server.URL, "http")
	t.Cleanup(h.server.Close)
	return h
}

func waitForServiceConnection(t *testing.T, service *Service) {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		if service.Snapshot().Connected {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatalf("service did not connect to bridge")
}

func waitForHistoryFlightWaiters(t *testing.T, service *Service, key string, want int) {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		service.mu.RLock()
		flight := service.historyFlights[key]
		got := 0
		if flight != nil {
			got = flight.waiters
		}
		service.mu.RUnlock()
		if got == want {
			return
		}
		time.Sleep(time.Millisecond)
	}
	t.Fatalf("history flight %q did not reach %d waiters", key, want)
}

func TestHistoryRequestsAreCoalesced(t *testing.T) {
	bridge := newHistoryBridgeHarness(t)
	service := NewService(Config{
		Enabled:     true,
		BridgeURL:   bridge.url,
		DialTimeout: time.Second,
	})
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	service.Start(ctx)
	waitForServiceConnection(t, service)

	var wg sync.WaitGroup
	results := make(chan HistorySnapshot, 2)
	for i := 0; i < 2; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			results <- service.History(context.Background(), "EURUSD", "15m", 10, 0, false)
		}()
	}

	request := <-bridge.requests
	if request["symbol"] != "EURUSD" || request["timeframe"] != "15m" {
		t.Fatalf("unexpected bridge request: %+v", request)
	}
	select {
	case extra := <-bridge.requests:
		t.Fatalf("coalesced request sent twice: %+v", extra)
	case <-time.After(100 * time.Millisecond):
	}

	bridge.replies <- HistoryMessage{
		Type:      "history",
		Source:    "mt5",
		RequestID: fmt.Sprint(request["id"]),
		Symbol:    "EURUSD",
		Timeframe: "15m",
		Candles: []Candle{
			{Time: 1800000000, Open: 1.1, High: 1.2, Low: 1.0, Close: 1.15, Volume: 10},
		},
	}
	wg.Wait()
	close(results)

	for result := range results {
		if result.LastError != "" || len(result.Candles) != 1 || result.Candles[0].Close != 1.15 {
			t.Fatalf("unexpected coalesced result: %+v", result)
		}
	}
	select {
	case extra := <-bridge.requests:
		t.Fatalf("unexpected second bridge request after completion: %+v", extra)
	case <-time.After(100 * time.Millisecond):
	}
}

func TestHistoryAroundRequestsTargetAndResolvesFirstTradableCandle(t *testing.T) {
	bridge := newHistoryBridgeHarness(t)
	service := NewService(Config{
		Enabled:     true,
		BridgeURL:   bridge.url,
		DialTimeout: time.Second,
	})
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	service.Start(ctx)
	waitForServiceConnection(t, service)

	// Reproduces the UI bug: the selected date predates the first locally
	// loaded candle. HistoryAround must ask MT5 instead of clamping to that bar.
	const requestedTime int64 = 1782345600 // 2026-06-25 00:00:00 UTC
	service.applyHistory(HistoryMessage{
		Source:    "mt5",
		Symbol:    "EURUSD",
		Timeframe: "15m",
		Candles: []Candle{
			{Time: 1782608400, Open: 1.1, High: 1.2, Low: 1.0, Close: 1.15},
		},
	})

	resultDone := make(chan HistorySnapshot, 1)
	go func() {
		resultDone <- service.HistoryAround(
			context.Background(),
			"EURUSD",
			"15m",
			4,
			requestedTime,
		)
	}()

	request := <-bridge.requests
	if got := int64(request["around"].(float64)); got != requestedTime {
		t.Fatalf("around = %d, want %d", got, requestedTime)
	}
	if _, hasBefore := request["before"]; hasBefore {
		t.Fatalf("history-around request unexpectedly included before: %+v", request)
	}

	bridge.replies <- HistoryMessage{
		Type:          "history",
		Source:        "mt5",
		RequestID:     fmt.Sprint(request["id"]),
		Symbol:        "EURUSD",
		Timeframe:     "15m",
		RequestedTime: requestedTime,
		ResolvedTime:  requestedTime,
		Candles: []Candle{
			{Time: requestedTime - 900, Open: 1.0, High: 1.1, Low: 0.9, Close: 1.05},
			{Time: requestedTime, Open: 1.05, High: 1.2, Low: 1.0, Close: 1.15},
			{Time: requestedTime + 900, Open: 1.15, High: 1.25, Low: 1.1, Close: 1.2},
		},
	}

	result := <-resultDone
	if result.LastError != "" {
		t.Fatalf("unexpected history-around error: %s", result.LastError)
	}
	if result.RequestedTime != requestedTime || result.ResolvedTime != requestedTime {
		t.Fatalf("unexpected resolution: %+v", result)
	}
	if len(result.Candles) != 3 || result.Candles[1].Time != requestedTime {
		t.Fatalf("unexpected history-around candles: %+v", result.Candles)
	}
}

func TestLimitCandlesAroundDoesNotClampPastTheLoadedTail(t *testing.T) {
	candles, resolved := limitCandlesAround(
		[]Candle{{Time: 1000}, {Time: 1060}},
		10,
		2000,
	)
	if resolved != 0 || len(candles) != 0 {
		t.Fatalf("resolved=%d candles=%+v, want no resolution", resolved, candles)
	}
}

func TestHistoryRefreshesPaginatedCacheThatDoesNotReachBefore(t *testing.T) {
	bridge := newHistoryBridgeHarness(t)
	service := NewService(Config{
		Enabled:     true,
		BridgeURL:   bridge.url,
		DialTimeout: time.Second,
	})
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	service.Start(ctx)
	waitForServiceConnection(t, service)

	const staleTime int64 = 1_800_000_000
	const before int64 = staleTime + 6*60*60
	service.applyHistory(HistoryMessage{
		Source:    "mt5",
		Symbol:    "EURUSD",
		Timeframe: "1m",
		Candles: []Candle{
			{Time: staleTime, Open: 1.1, High: 1.2, Low: 1.0, Close: 1.15, Volume: 10},
		},
	})

	resultDone := make(chan HistorySnapshot, 1)
	go func() {
		resultDone <- service.History(context.Background(), "EURUSD", "1m", 5000, before, false)
	}()

	var request map[string]any
	select {
	case request = <-bridge.requests:
	case <-time.After(time.Second):
		t.Fatal("stale paginated cache was returned without refreshing the bridge")
	}
	if request["symbol"] != "EURUSD" || request["timeframe"] != "1m" {
		t.Fatalf("unexpected bridge request: %+v", request)
	}
	if got := int64(request["before"].(float64)); got != before {
		t.Fatalf("before = %d, want %d", got, before)
	}

	freshTime := before - 60
	bridge.replies <- HistoryMessage{
		Type:      "history",
		Source:    "mt5",
		RequestID: fmt.Sprint(request["id"]),
		Symbol:    "EURUSD",
		Timeframe: "1m",
		Candles: []Candle{
			{Time: freshTime, Open: 1.2, High: 1.3, Low: 1.1, Close: 1.25, Volume: 20},
		},
	}

	result := <-resultDone
	if result.LastError != "" || len(result.Candles) != 1 || result.Candles[0].Time != freshTime {
		t.Fatalf("unexpected refreshed result: %+v", result)
	}
}

func TestHistoryRefreshReadsThroughCacheSynchronously(t *testing.T) {
	bridge := newHistoryBridgeHarness(t)
	service := NewService(Config{
		Enabled:     true,
		BridgeURL:   bridge.url,
		DialTimeout: time.Second,
	})
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	service.Start(ctx)
	waitForServiceConnection(t, service)

	service.applyHistory(HistoryMessage{
		Source:    "mt5",
		Symbol:    "EURUSD",
		Timeframe: "15m",
		Candles: []Candle{
			{Time: 1_800_000_000, Open: 1.1, High: 1.2, Low: 1.0, Close: 1.15},
		},
	})

	resultDone := make(chan HistorySnapshot, 1)
	go func() {
		resultDone <- service.History(context.Background(), "EURUSD", "15m", 1500, 0, true)
	}()

	request := <-bridge.requests
	if request["symbol"] != "EURUSD" || request["timeframe"] != "15m" {
		t.Fatalf("unexpected refresh request: %+v", request)
	}
	if request["refresh"] != true {
		t.Fatalf("refresh flag = %v, want true", request["refresh"])
	}
	select {
	case result := <-resultDone:
		t.Fatalf("refresh returned cached data before bridge response: %+v", result)
	case <-time.After(50 * time.Millisecond):
	}

	freshTime := int64(1_800_000_900)
	hasMore := false
	fresh := false
	freshnessKnown := true
	bridge.replies <- HistoryMessage{
		Type:                "history",
		Source:              "mt5",
		RequestID:           fmt.Sprint(request["id"]),
		Symbol:              "EURUSD",
		Timeframe:           "15m",
		HasMore:             &hasMore,
		Stale:               &fresh,
		FreshnessKnown:      &freshnessKnown,
		LastBarTime:         freshTime,
		MinimumFreshBarTime: freshTime,
		Candles: []Candle{
			{Time: freshTime, Open: 1.2, High: 1.3, Low: 1.1, Close: 1.25},
		},
	}

	result := <-resultDone
	if result.LastError != "" || result.Stale || result.RefreshPending {
		t.Fatalf("unexpected refresh status: %+v", result)
	}
	if result.FreshnessKnown == nil || !*result.FreshnessKnown || result.LastBarTime != freshTime {
		t.Fatalf("missing freshness evidence: %+v", result)
	}
	if len(result.Candles) != 1 || result.Candles[0].Time != freshTime {
		t.Fatalf("refresh returned stale candles: %+v", result.Candles)
	}
	if result.HasMore == nil || *result.HasMore {
		t.Fatalf("hasMore = %v, want explicit false", result.HasMore)
	}
}

func TestColdMonthlyHistoryPaintsSeedThenBackfillsRequestedWindow(t *testing.T) {
	bridge := newHistoryBridgeHarness(t)
	service := NewService(Config{
		Enabled:     true,
		BridgeURL:   bridge.url,
		DialTimeout: time.Second,
	})
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	service.Start(ctx)
	waitForServiceConnection(t, service)
	service.applyTick(Tick{Symbol: "XRPUSD", Timestamp: 60, TimeMSC: 60_000})

	done := make(chan HistorySnapshot, 1)
	go func() {
		done <- service.History(context.Background(), "XRPUSD", "1M", 60, 0, false)
	}()

	seedRequest := <-bridge.requests
	if got := int(seedRequest["limit"].(float64)); got != 24 {
		t.Fatalf("cold 1M seed limit = %d, want 24", got)
	}
	fresh := false
	known := true
	seed := make([]Candle, 24)
	for i := range seed {
		seed[i] = Candle{Time: int64(i + 1), Open: float64(i + 1), High: float64(i + 1), Low: float64(i + 1), Close: float64(i + 1)}
	}
	bridge.replies <- HistoryMessage{
		Type: "history", Source: "mt5", RequestID: fmt.Sprint(seedRequest["id"]),
		Symbol: "XRPUSD", Timeframe: "1M", Candles: seed,
		Stale: &fresh, FreshnessKnown: &known, LastBarTime: 24, MinimumFreshBarTime: 24,
	}

	firstPaint := <-done
	if len(firstPaint.Candles) != 24 || !firstPaint.RefreshPending {
		t.Fatalf("cold first paint = %+v, want 24 candles with backfill pending", firstPaint)
	}

	var backfillRequest map[string]any
	select {
	case backfillRequest = <-bridge.requests:
	case <-time.After(time.Second):
		t.Fatal("full monthly backfill was not requested")
	}
	if got := int(backfillRequest["limit"].(float64)); got != 60 {
		t.Fatalf("monthly backfill limit = %d, want 60", got)
	}
	if backfillRequest["refresh"] != true {
		t.Fatalf("monthly backfill refresh = %v, want true", backfillRequest["refresh"])
	}

	full := make([]Candle, 60)
	for i := range full {
		full[i] = Candle{Time: int64(i + 1), Open: float64(i + 1), High: float64(i + 1), Low: float64(i + 1), Close: float64(i + 1)}
	}
	bridge.replies <- HistoryMessage{
		Type: "history", Source: "mt5", RequestID: fmt.Sprint(backfillRequest["id"]),
		Symbol: "XRPUSD", Timeframe: "1M", Candles: full,
		Stale: &fresh, FreshnessKnown: &known, LastBarTime: 60, MinimumFreshBarTime: 60,
	}

	deadline := time.Now().Add(time.Second)
	for time.Now().Before(deadline) {
		cached := service.History(context.Background(), "XRPUSD", "1M", 60, 0, false)
		if len(cached.Candles) == 60 && !cached.RefreshPending {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatal("full monthly backfill did not replace the first-paint seed")
}

func TestHistoryRefreshRetainsCacheWhenBridgeExhaustsStaleRates(t *testing.T) {
	bridge := newHistoryBridgeHarness(t)
	service := NewService(Config{Enabled: true, BridgeURL: bridge.url, DialTimeout: time.Second})
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	service.Start(ctx)
	waitForServiceConnection(t, service)

	const cachedTime int64 = 1_800_000_000
	service.applyHistory(HistoryMessage{
		Source: "mt5", Symbol: "EURUSD", Timeframe: "1H",
		Candles: []Candle{{Time: cachedTime, Open: 1.1, High: 1.2, Low: 1.0, Close: 1.15}},
	})

	done := make(chan HistorySnapshot, 1)
	go func() {
		done <- service.History(context.Background(), "EURUSD", "1H", 100, 0, true)
	}()
	request := <-bridge.requests
	stale := true
	known := true
	bridge.replies <- HistoryMessage{
		Type: "history", Source: "mt5", RequestID: fmt.Sprint(request["id"]),
		Symbol: "EURUSD", Timeframe: "1H", Stale: &stale, FreshnessKnown: &known,
		LastBarTime: cachedTime, MinimumFreshBarTime: cachedTime + 3600,
		RefreshExhausted: true,
		Candles:          []Candle{{Time: cachedTime, Open: 1.1, High: 1.2, Low: 1.0, Close: 0.95}},
	}

	result := <-done
	if !result.Stale || !result.RefreshExhausted || result.LastError == "" {
		t.Fatalf("stale refresh status not preserved: %+v", result)
	}
	if len(result.Candles) != 1 || result.Candles[0].Time != cachedTime {
		t.Fatalf("cached chart window was not retained: %+v", result.Candles)
	}
	if result.Candles[0].Close != 1.15 {
		t.Fatalf("stale response regressed cached OHLC: %+v", result.Candles[0])
	}
}

func TestHistoryRefreshRetainsCacheWhenBridgeReturnsEmptyLatestWindow(t *testing.T) {
	bridge := newHistoryBridgeHarness(t)
	service := NewService(Config{Enabled: true, BridgeURL: bridge.url, DialTimeout: time.Second})
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	service.Start(ctx)
	waitForServiceConnection(t, service)

	const cachedTime int64 = 1_800_000_000
	service.applyHistory(HistoryMessage{
		Source: "mt5", Symbol: "GBPUSD", Timeframe: "1D",
		Candles: []Candle{{Time: cachedTime, Open: 1.2, High: 1.3, Low: 1.1, Close: 1.25}},
	})
	done := make(chan HistorySnapshot, 1)
	go func() {
		done <- service.History(context.Background(), "GBPUSD", "1D", 100, 0, true)
	}()
	request := <-bridge.requests
	stale := true
	known := true
	bridge.replies <- HistoryMessage{
		Type: "history", Source: "mt5", RequestID: fmt.Sprint(request["id"]),
		Symbol: "GBPUSD", Timeframe: "1D", Candles: []Candle{},
		Stale: &stale, FreshnessKnown: &known, RefreshExhausted: true,
	}

	result := <-done
	if len(result.Candles) != 1 || result.Candles[0].Time != cachedTime || !result.Stale {
		t.Fatalf("empty refresh replaced usable cache: %+v", result)
	}
}

func TestHistoryRefreshRejectsExplicitlyUnknownFreshness(t *testing.T) {
	bridge := newHistoryBridgeHarness(t)
	service := NewService(Config{Enabled: true, BridgeURL: bridge.url, DialTimeout: time.Second})
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	service.Start(ctx)
	waitForServiceConnection(t, service)

	done := make(chan HistorySnapshot, 1)
	go func() {
		done <- service.History(context.Background(), "AUDUSD", "1W", 100, 0, true)
	}()
	request := <-bridge.requests
	unknown := false
	notStale := false
	bridge.replies <- HistoryMessage{
		Type: "history", Source: "mt5", RequestID: fmt.Sprint(request["id"]),
		Symbol: "AUDUSD", Timeframe: "1W", FreshnessKnown: &unknown, Stale: &notStale,
		Candles: []Candle{{Time: 1_800_000_000, Open: 0.7, High: 0.7, Low: 0.7, Close: 0.7}},
	}

	result := <-done
	if result.LastError == "" || result.Stale || result.RefreshExhausted {
		t.Fatalf("unknown freshness was treated as authoritative: %+v", result)
	}
	if result.FreshnessKnown == nil || *result.FreshnessKnown {
		t.Fatalf("unknown freshness evidence was lost: %+v", result)
	}
}

func TestPaginatedCacheRequiresExactLoadedCursorCoverage(t *testing.T) {
	bridge := newHistoryBridgeHarness(t)
	service := NewService(Config{Enabled: true, BridgeURL: bridge.url, DialTimeout: time.Second})
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	service.Start(ctx)
	waitForServiceConnection(t, service)

	// These two islands straddle the cursor but do not prove that the page
	// immediately to its left was ever loaded from MT5.
	service.applyHistory(HistoryMessage{
		Source: "mt5", Symbol: "USDCHF", Timeframe: "4H",
		Candles: []Candle{{Time: 100, Open: 0.8, High: 0.8, Low: 0.8, Close: 0.8}, {Time: 1000, Open: 0.9, High: 0.9, Low: 0.9, Close: 0.9}},
	})

	done := make(chan HistorySnapshot, 1)
	go func() {
		done <- service.History(context.Background(), "USDCHF", "4H", 10, 500, false)
	}()
	request := <-bridge.requests
	if got := int64(request["before"].(float64)); got != 500 {
		t.Fatalf("before = %d, want 500", got)
	}
	hasMore := false
	bridge.replies <- HistoryMessage{
		Type: "history", Source: "mt5", RequestID: fmt.Sprint(request["id"]),
		Symbol: "USDCHF", Timeframe: "4H",
		HasMore: &hasMore,
		Candles: []Candle{
			{Time: 300, Open: 0.83, High: 0.83, Low: 0.83, Close: 0.83},
			{Time: 350, Open: 0.84, High: 0.84, Low: 0.84, Close: 0.84},
			{Time: 400, Open: 0.85, High: 0.85, Low: 0.85, Close: 0.85},
		},
	}
	result := <-done
	if len(result.Candles) != 3 || result.Candles[0].Time != 300 || result.HasMore == nil || *result.HasMore {
		t.Fatalf("unrelated cache island was served: %+v", result.Candles)
	}
	cached := service.History(context.Background(), "USDCHF", "4H", 10, 500, false)
	if len(cached.Candles) != 3 || cached.Candles[0].Time != 300 || cached.HasMore == nil || *cached.HasMore {
		t.Fatalf("covered cursor leaked another cache island: %+v", cached.Candles)
	}
	smaller := service.History(context.Background(), "USDCHF", "4H", 2, 500, false)
	if len(smaller.Candles) != 2 || smaller.Candles[0].Time != 350 || smaller.Candles[1].Time != 400 {
		t.Fatalf("smaller cached page returned wrong rows: %+v", smaller.Candles)
	}
	if smaller.HasMore == nil || !*smaller.HasMore {
		t.Fatalf("trimmed cached page must expose remaining rows: %+v", smaller)
	}
	select {
	case extra := <-bridge.requests:
		t.Fatalf("exact covered cursor unexpectedly reloaded: %+v", extra)
	case <-time.After(50 * time.Millisecond):
	}
}

func TestHistoryResponseIsSortedAndDeduplicatedBeforeReturn(t *testing.T) {
	bridge := newHistoryBridgeHarness(t)
	service := NewService(Config{Enabled: true, BridgeURL: bridge.url, DialTimeout: time.Second})
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	service.Start(ctx)
	waitForServiceConnection(t, service)

	done := make(chan HistorySnapshot, 1)
	go func() {
		done <- service.History(context.Background(), "EURUSD", "30m", 10, 0, false)
	}()
	request := <-bridge.requests
	bridge.replies <- HistoryMessage{
		Type: "history", Source: "mt5", RequestID: fmt.Sprint(request["id"]),
		Symbol: "EURUSD", Timeframe: "30m",
		Candles: []Candle{
			{Time: 200, Open: 2.0, High: 2.0, Low: 2.0, Close: 2.0},
			{Time: 100, Open: 1.0, High: 1.0, Low: 1.0, Close: 1.0},
			{Time: 200, Open: 2.5, High: 2.5, Low: 2.5, Close: 2.5},
		},
	}
	result := <-done
	if len(result.Candles) != 2 || result.Candles[0].Time != 100 || result.Candles[1].Time != 200 {
		t.Fatalf("candles not normalized: %+v", result.Candles)
	}
	if result.Candles[1].Close != 2.5 {
		t.Fatalf("last duplicate did not win: %+v", result.Candles[1])
	}
}
