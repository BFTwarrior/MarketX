package mt5stream

import (
	"context"
	"fmt"
	"testing"
	"time"
)

func TestLateCanceledHistoryResponseCannotRegressCache(t *testing.T) {
	service := NewService(Config{Enabled: true, BridgeURL: "ws://localhost:8765"})
	service.applyHistory(HistoryMessage{
		Source: "mt5", Symbol: "EURUSD", Timeframe: "15m",
		Candles: []Candle{{Time: 100, Open: 1.20, High: 1.20, Low: 1.20, Close: 1.20}},
	})

	// The active request is still pending, so its newer value is accepted.
	service.pendingHistory["active"] = make(chan HistoryMessage, 1)
	service.applyHistory(HistoryMessage{
		RequestID: "active", Source: "mt5", Symbol: "EURUSD", Timeframe: "15m",
		Candles: []Candle{{Time: 100, Open: 1.25, High: 1.25, Low: 1.25, Close: 1.25}},
	})

	// A canceled background request has no pending waiter anymore. Even if the
	// bridge ignores history.cancel and sends its old response, it must not win.
	service.applyHistory(HistoryMessage{
		RequestID: "canceled", Source: "mt5", Symbol: "EURUSD", Timeframe: "15m",
		Candles: []Candle{{Time: 100, Open: 1.10, High: 1.10, Low: 1.10, Close: 1.10}},
	})

	result := service.cachedHistory("EURUSD", "15m", 10, 0)
	if len(result) != 1 || result[0].Close != 1.25 {
		t.Fatalf("late canceled response regressed cache: %+v", result)
	}
}

func TestCanceledCoalescedWaiterDoesNotCancelActiveWaiter(t *testing.T) {
	bridge := newHistoryBridgeHarness(t)
	service := NewService(Config{
		Enabled:     true,
		BridgeURL:   bridge.url,
		DialTimeout: time.Second,
	})
	serviceCtx, stopService := context.WithCancel(context.Background())
	defer stopService()
	service.Start(serviceCtx)
	waitForServiceConnection(t, service)

	firstCtx, cancelFirst := context.WithCancel(context.Background())
	firstDone := make(chan HistorySnapshot, 1)
	secondDone := make(chan HistorySnapshot, 1)
	go func() {
		firstDone <- service.History(firstCtx, "NZDJPY", "4H", 100, 0, false)
	}()
	go func() {
		secondDone <- service.History(context.Background(), "NZDJPY", "4H", 100, 0, false)
	}()

	request := <-bridge.requests
	waitForHistoryFlightWaiters(
		t,
		service,
		historyRequestKey("NZDJPY", "4H", 100, 0, 0, false),
		2,
	)
	cancelFirst()
	firstResult := <-firstDone
	if firstResult.LastError == "" {
		t.Fatalf("expected canceled waiter error, got %+v", firstResult)
	}

	select {
	case result := <-secondDone:
		t.Fatalf("active waiter completed before bridge response: %+v", result)
	case <-time.After(50 * time.Millisecond):
	}

	bridge.replies <- HistoryMessage{
		Type:      "history",
		Source:    "mt5",
		RequestID: fmt.Sprint(request["id"]),
		Symbol:    "NZDJPY",
		Timeframe: "4H",
		Candles: []Candle{
			{Time: 1800000000, Open: 93.1, High: 93.2, Low: 93.0, Close: 93.15, Volume: 10},
		},
	}
	var secondResult HistorySnapshot
	select {
	case secondResult = <-secondDone:
	case <-time.After(2 * time.Second):
		t.Fatal("active coalesced waiter did not receive the bridge response")
	}
	if secondResult.LastError != "" || len(secondResult.Candles) != 1 {
		t.Fatalf("unexpected active waiter result: %+v", secondResult)
	}

	select {
	case extra := <-bridge.requests:
		t.Fatalf("coalesced request sent more than once: %+v", extra)
	case <-time.After(50 * time.Millisecond):
	}
}

func TestCanceledQueuedHistoryRequestIsNotSentToBridge(t *testing.T) {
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

	firstDone := make(chan HistorySnapshot, 1)
	go func() {
		firstDone <- service.History(context.Background(), "EURUSD", "15m", 10, 0, false)
	}()

	firstRequest := <-bridge.requests
	if firstRequest["symbol"] != "EURUSD" {
		t.Fatalf("unexpected first request: %+v", firstRequest)
	}

	secondCtx, cancelSecond := context.WithCancel(context.Background())
	secondDone := make(chan HistorySnapshot, 1)
	go func() {
		secondDone <- service.History(secondCtx, "GBPUSD", "15m", 10, 0, false)
	}()
	time.Sleep(50 * time.Millisecond)
	cancelSecond()

	secondResult := <-secondDone
	if secondResult.LastError == "" {
		t.Fatalf("expected canceled second request error, got %+v", secondResult)
	}

	select {
	case extra := <-bridge.requests:
		t.Fatalf("canceled queued request reached bridge: %+v", extra)
	case <-time.After(100 * time.Millisecond):
	}

	bridge.replies <- HistoryMessage{
		Type:      "history",
		Source:    "mt5",
		RequestID: fmt.Sprint(firstRequest["id"]),
		Symbol:    "EURUSD",
		Timeframe: "15m",
		Candles: []Candle{
			{Time: 1800000000, Open: 1.1, High: 1.2, Low: 1.0, Close: 1.15, Volume: 10},
		},
	}
	firstResult := <-firstDone
	if firstResult.LastError != "" || len(firstResult.Candles) != 1 {
		t.Fatalf("unexpected first result: %+v", firstResult)
	}

	select {
	case extra := <-bridge.requests:
		t.Fatalf("canceled request was sent after first completed: %+v", extra)
	case <-time.After(100 * time.Millisecond):
	}
}

func TestCachedHistoryNeverStartsNativeHistoryWork(t *testing.T) {
	service := NewService(Config{})
	service.applyHistory(HistoryMessage{
		Source:    "mt5",
		Symbol:    "GBPUSD",
		Timeframe: "1H",
		Candles: []Candle{
			{Time: 100, Open: 1.30, High: 1.31, Low: 1.29, Close: 1.305},
			{Time: 200, Open: 1.305, High: 1.32, Low: 1.30, Close: 1.315},
		},
	})

	snapshot := service.CachedHistory("gbpusd", "1h", 5_000, 0)
	if len(snapshot.Candles) != 2 || snapshot.Symbol != "GBPUSD" || snapshot.Timeframe != "1H" {
		t.Fatalf("unexpected cached snapshot: %+v", snapshot)
	}
	service.mu.RLock()
	pending := len(service.pendingHistory)
	flights := len(service.historyFlights)
	refreshes := len(service.backgroundRefresh)
	service.mu.RUnlock()
	if pending != 0 || flights != 0 || refreshes != 0 {
		t.Fatalf("cache-only read scheduled native work: pending=%d flights=%d refreshes=%d", pending, flights, refreshes)
	}
}

// MT5's copy_rates_* output reaches Go without any OHLC sanity check: the
// Python bridge forwards float(row["high"]) verbatim (mt5_server.py), and this
// package only sorts and de-duplicates by time. A degenerate bar (inverted
// high/low, a book value outside its own range, a NaN float, or a zero bar
// time) therefore travelled all the way to lightweight-charts, which renders
// inverted wicks and poisons the candle cache for the whole series.
//
// These bars carry no usable price information, so they must be dropped at the
// Go boundary instead of being re-served on every subsequent read.

// A dropped bar must not be written back into the cache either, otherwise the
// next read serves it again even though the bridge has already been fixed.
func TestHistoryDoesNotCacheBarsWithInvalidOHLC(t *testing.T) {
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
			{Time: 100, Open: 1.10, High: 1.20, Low: 1.00, Close: 1.15, Volume: 10},
			{Time: 200, Open: 1.15, High: 1.10, Low: 1.20, Close: 1.12, Volume: 10},
		},
	}
	result := <-done
	if len(result.Candles) != 1 || result.Candles[0].Time != 100 {
		t.Fatalf("inverted bar leaked into the response: %+v", result.Candles)
	}
	cached := service.cachedHistory("EURUSD", "30m", 10, 0)
	for _, candle := range cached {
		if candle.Time == 200 {
			t.Fatalf("inverted bar leaked into the cache: %+v", cached)
		}
	}
}
