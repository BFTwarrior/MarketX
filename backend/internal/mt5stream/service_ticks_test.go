package mt5stream

import (
	"testing"
)

func TestTicksSinceReturnsOrderedRetainedTicks(t *testing.T) {
	service := NewService(Config{Enabled: true, BridgeURL: "ws://localhost:8765"})
	service.applyTick(Tick{Symbol: "EURUSD", Bid: 1.14380, Ask: 1.14382, TimeMSC: 9000, ReceivedAt: 1000})
	service.applyTick(Tick{Symbol: "EURUSD", Bid: 1.14393, Ask: 1.14395, TimeMSC: 7000, ReceivedAt: 3000})
	service.applyTick(Tick{Symbol: "EURUSD", Bid: 1.14388, Ask: 1.14390, TimeMSC: 8000, ReceivedAt: 2000})

	snapshot := service.TicksSince([]string{"EURUSD"}, 1000)
	if len(snapshot.Ticks) != 2 {
		t.Fatalf("ticks since = %d, want 2", len(snapshot.Ticks))
	}
	if snapshot.Ticks[0].ReceivedAt != 2000 || snapshot.Ticks[1].ReceivedAt != 3000 {
		t.Fatalf("ticks not ordered: %+v", snapshot.Ticks)
	}
}

func TestTicksSinceRetainsMoreThanOneShortSchedulerGap(t *testing.T) {
	service := NewService(Config{Enabled: true, BridgeURL: "ws://localhost:8765"})
	const count = 1024
	for i := 0; i < count; i++ {
		service.applyTick(Tick{
			Symbol:     "BTCUSD",
			Bid:        64_000 + float64(i)/100,
			Ask:        64_001 + float64(i)/100,
			TimeMSC:    int64(1_700_000_000_000 + i),
			ReceivedAt: int64(1_700_000_000_000 + i),
		})
	}

	snapshot := service.TicksSince([]string{"BTCUSD"}, 0)
	if len(snapshot.Ticks) != count {
		t.Fatalf("retained ticks = %d, want %d", len(snapshot.Ticks), count)
	}
}

func TestTicksResolveLegacySymbolAliasesAgainstCatalog(t *testing.T) {
	service := NewService(Config{Enabled: true, BridgeURL: "ws://localhost:8765"})
	service.symbols = []Symbol{{Name: "BTCUSD"}}
	service.applyTick(Tick{
		Symbol:     "BTCUSD",
		Bid:        64_000,
		Ask:        64_001,
		TimeMSC:    1_700_000_000_000,
		ReceivedAt: 1_700_000_000_100,
	})

	snapshot := service.Ticks([]string{"BTCUSDT"})
	if len(snapshot.Ticks) != 1 || snapshot.Ticks[0].Symbol != "BTCUSD" {
		t.Fatalf("legacy alias did not resolve: %+v", snapshot.Ticks)
	}
}

func TestTicksResolveLegacySymbolAliasesFromCachedTicksWithoutCatalog(t *testing.T) {
	service := NewService(Config{Enabled: true, BridgeURL: "ws://localhost:8765"})
	service.applyTick(Tick{
		Symbol:     "BTCUSD",
		Bid:        64_000,
		Ask:        64_001,
		TimeMSC:    1_700_000_000_000,
		ReceivedAt: 1_700_000_000_100,
	})

	snapshot := service.Ticks([]string{"BTCUSDT"})
	if len(snapshot.Ticks) != 1 || snapshot.Ticks[0].Symbol != "BTCUSD" {
		t.Fatalf("cached legacy alias did not resolve without catalog: %+v", snapshot.Ticks)
	}
}

func TestTicksResolveUniqueBrokerSuffixFromCatalogMetadata(t *testing.T) {
	service := NewService(Config{Enabled: true, BridgeURL: "ws://localhost:8765"})
	service.symbols = []Symbol{{
		Name:           "BTCUSD.r",
		CurrencyBase:   "BTC",
		CurrencyProfit: "USD",
	}}
	service.applyTick(Tick{
		Symbol:     "BTCUSD.R",
		Bid:        64_000,
		Ask:        64_001,
		TimeMSC:    1_700_000_000_000,
		ReceivedAt: 1_700_000_000_100,
	})

	snapshot := service.Ticks([]string{"BTCUSDT"})
	if len(snapshot.Ticks) != 1 || snapshot.Ticks[0].Symbol != "BTCUSD.R" {
		t.Fatalf("broker suffix did not resolve: %+v", snapshot.Ticks)
	}
}

func TestTicksResolveBrokerSuffixFromCatalogNameWhenCurrencyMetadataIsMissing(t *testing.T) {
	service := NewService(Config{Enabled: true, BridgeURL: "ws://localhost:8765"})
	service.symbols = []Symbol{{Name: "EURUSDm"}}
	service.applyTick(Tick{Symbol: "EURUSDM", Bid: 1.1, Ask: 1.2})

	snapshot := service.Ticks([]string{"EURUSD"})
	if len(snapshot.Ticks) != 1 || snapshot.Ticks[0].Symbol != "EURUSDM" {
		t.Fatalf("inferred broker suffix did not resolve: %+v", snapshot.Ticks)
	}
}

func TestTicksResolveUniqueBrokerSuffixFromCachedTicksWithoutCatalog(t *testing.T) {
	service := NewService(Config{Enabled: true, BridgeURL: "ws://localhost:8765"})
	service.applyTick(Tick{Symbol: "US30.CASH", Bid: 40_000, Ask: 40_001})

	snapshot := service.Ticks([]string{"US30"})
	if len(snapshot.Ticks) != 1 || snapshot.Ticks[0].Symbol != "US30.CASH" {
		t.Fatalf("cached non-currency suffix did not resolve: %+v", snapshot.Ticks)
	}
}

func TestTicksDoNotGuessBetweenAmbiguousBrokerVariants(t *testing.T) {
	service := NewService(Config{Enabled: true, BridgeURL: "ws://localhost:8765"})
	service.symbols = []Symbol{
		{Name: "EURUSDm", CurrencyBase: "EUR", CurrencyProfit: "USD"},
		{Name: "EURUSD.raw", CurrencyBase: "EUR", CurrencyProfit: "USD"},
	}
	service.applyTick(Tick{Symbol: "EURUSDM", Bid: 1.1, Ask: 1.2})
	service.applyTick(Tick{Symbol: "EURUSD.RAW", Bid: 1.1, Ask: 1.2})

	snapshot := service.Ticks([]string{"EURUSD"})
	if len(snapshot.Ticks) != 0 {
		t.Fatalf("ambiguous broker variants must fail closed: %+v", snapshot.Ticks)
	}
}

func TestTicksResolveUniqueNonCurrencyBrokerSuffixFromCatalog(t *testing.T) {
	service := NewService(Config{Enabled: true, BridgeURL: "ws://localhost:8765"})
	service.symbols = []Symbol{
		{Name: "US30.cash"},
		{Name: "AAPL.r"},
	}
	service.applyTick(Tick{Symbol: "US30.CASH", Bid: 40_000, Ask: 40_001})
	service.applyTick(Tick{Symbol: "AAPL.R", Bid: 190, Ask: 190.1})

	snapshot := service.Ticks([]string{"US30"})
	if len(snapshot.Ticks) != 1 || snapshot.Ticks[0].Symbol != "US30.CASH" {
		t.Fatalf("non-currency broker suffix did not resolve: %+v", snapshot.Ticks)
	}
}

func TestTicksDoNotGuessBetweenAmbiguousNonCurrencyBrokerVariants(t *testing.T) {
	service := NewService(Config{Enabled: true, BridgeURL: "ws://localhost:8765"})
	service.symbols = []Symbol{
		{Name: "US30.cash"},
		{Name: "US30.raw"},
	}
	service.applyTick(Tick{Symbol: "US30.CASH", Bid: 40_000, Ask: 40_001})
	service.applyTick(Tick{Symbol: "US30.RAW", Bid: 40_000, Ask: 40_001})

	snapshot := service.Ticks([]string{"US30"})
	if len(snapshot.Ticks) != 0 {
		t.Fatalf("ambiguous non-currency variants must fail closed: %+v", snapshot.Ticks)
	}
}

func TestTicksSinceUnknownRequestedSymbolDoesNotReturnEveryCachedSymbol(t *testing.T) {
	service := NewService(Config{Enabled: true, BridgeURL: "ws://localhost:8765"})
	service.applyTick(Tick{
		Symbol:     "EURUSD",
		Bid:        1.1,
		Ask:        1.2,
		TimeMSC:    1_700_000_000_000,
		ReceivedAt: 1_700_000_000_100,
	})

	snapshot := service.TicksSince([]string{"USDJPY"}, 0)
	if len(snapshot.Ticks) != 0 {
		t.Fatalf("unknown symbol returned unrelated ticks: %+v", snapshot.Ticks)
	}
}
