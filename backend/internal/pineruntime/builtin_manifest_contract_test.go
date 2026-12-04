package pineruntime

import "testing"

// The built-in catalog used to be a hand-written Go map. Moving it into
// per-indicator manifest.json files made the data loadable at runtime, which
// also means a typo in a manifest no longer breaks the build — it silently
// changes what the chart shows. This snapshot pins the externally visible
// contract of every shipped indicator so a manifest edit has to be deliberate
// rather than accidental.
//
// When an indicator is added on purpose, add a row here in the same commit.
// When one is renamed, reordered, or rebound on purpose, update its row. A
// failure here is the signal that a shareable folder changed shape.
type catalogContract struct {
	description      string
	shortcut         string
	configInputs     int
	inputAliases     int
	styleAliases     int
	styleColorInputs int
	styleFieldInputs int
	styleDefaults    int
	hiddenInputs     int
	styles           int
}

// expectedCatalogContract lists the shipped indicators in catalog order, so the
// slice index is also the manifest order. Binding counts are a shape check: they
// catch a dropped or duplicated map without pinning every key, which would make
// the snapshot unreadable and would duplicate what the behaviour tests already
// assert for MACD, FVG, and ADR.
var expectedCatalogContract = []struct {
	indicatorType string
	catalogContract
}{
	{"SMA", catalogContract{"Simple moving average", "primary", 2, 1, 1, 0, 0, 1, 1, 0}},
	{"EMA", catalogContract{"Exponential moving average", "", 2, 1, 1, 0, 0, 1, 1, 0}},
	{"WMA", catalogContract{"Weighted moving average that emphasizes recent prices", "", 2, 1, 1, 0, 0, 1, 1, 0}},
	{"VWAP", catalogContract{"Volume-weighted average price with anchor periods and volatility bands", "", 1, 0, 1, 0, 0, 1, 1, 0}},
	{"VSA", catalogContract{"Wyckoff volume classification with per-bar volume palette", "", 1, 1, 2, 0, 0, 0, 0, 0}},
	{"RSI", catalogContract{"Relative Strength Index with smoothing MA and 70/50/30 reference bands", "", 2, 1, 1, 0, 0, 1, 1, 0}},
	{"MACD", catalogContract{"Trend and momentum oscillator with 4-color histogram", "", 5, 3, 2, 0, 0, 2, 2, 0}},
	{"BOLL", catalogContract{"Bollinger Bands with configurable basis MA, StdDev multiplier, and channel fill", "", 4, 1, 0, 0, 0, 3, 3, 0}},
	{"KDJ", catalogContract{"Classic KDJ oscillator with RMA/SMA smoothing and J line", "", 4, 1, 0, 0, 0, 3, 3, 0}},
	{"ATR", catalogContract{"Average true range volatility measurement", "", 2, 1, 1, 0, 0, 1, 1, 0}},
	{"STOCH", catalogContract{"Stochastic oscillator with %K and %D lines", "", 3, 1, 0, 0, 0, 2, 2, 0}},
	{"CCI", catalogContract{"Commodity channel index with overbought and oversold bands", "", 2, 1, 1, 0, 0, 1, 1, 0}},
	{"WILLIAMSR", catalogContract{"Williams percent range oscillator", "", 2, 1, 1, 0, 0, 1, 1, 0}},
	{"OBV", catalogContract{"On balance volume cumulative flow", "", 1, 0, 2, 0, 0, 1, 1, 0}},
	{"MFI", catalogContract{"Money flow index combining price and volume", "", 2, 1, 1, 0, 0, 1, 1, 0}},
	{"ROC", catalogContract{"Rate of change momentum oscillator", "", 2, 1, 1, 0, 0, 1, 1, 0}},
	{"MOMENTUM", catalogContract{"Momentum as the price difference over a lookback", "", 2, 1, 1, 0, 0, 1, 1, 0}},
	{"DONCHIAN", catalogContract{"Donchian channel of highest high and lowest low", "", 1, 0, 0, 0, 0, 3, 3, 0}},
	{"KELTNER", catalogContract{"Keltner channel built from a moving average and ATR", "", 1, 1, 0, 0, 0, 3, 3, 0}},
	{"SUPERTREND", catalogContract{"SuperTrend trend-following overlay driven by ATR", "", 1, 1, 0, 0, 0, 1, 2, 0}},
	{"PSAR", catalogContract{"Parabolic stop and reverse trend overlay", "", 1, 0, 0, 0, 0, 1, 2, 0}},
	{"ICHIMOKU", catalogContract{"Ichimoku cloud with conversion, base, and leading spans", "", 1, 0, 0, 0, 0, 4, 4, 0}},
	{"DMI", catalogContract{"Directional movement index with +DI, -DI, and ADX", "", 1, 1, 0, 0, 0, 3, 3, 0}},
	{"ADR", catalogContract{"ADR 50 support/resistance levels, zones, labels, distances, and dashboard", "", 3, 1, 0, 2, 2, 0, 3, 2}},
	{"FVG", catalogContract{"Threshold, mitigation, dynamic fair-value-gap zones, and dashboard", "", 2, 1, 0, 2, 0, 0, 2, 2}},
}

// TestBuiltInCatalogContractIsPinned compares every loaded manifest against the
// snapshot. Catalog order comes from manifest.Order, so the snapshot also pins
// the menu order: a duplicated or missing Order value shows up as a mismatch
// rather than as a silently reshuffled indicator list.
func TestBuiltInCatalogContractIsPinned(t *testing.T) {
	order, err := builtInCatalogOrder()
	if err != nil {
		t.Fatalf("load built-in catalog: %v", err)
	}
	if len(order) != len(expectedCatalogContract) {
		t.Fatalf("catalog holds %d indicators, snapshot pins %d\norder: %v",
			len(order), len(expectedCatalogContract), order)
	}

	for index, want := range expectedCatalogContract {
		indicatorType := order[index]
		if indicatorType != want.indicatorType {
			t.Fatalf("catalog position %d is %q, snapshot pins %q", index, indicatorType, want.indicatorType)
		}
		definition, ok, err := builtInCatalogEntry(indicatorType)
		if err != nil {
			t.Fatalf("%s: %v", indicatorType, err)
		}
		if !ok {
			t.Fatalf("%s resolved as missing", indicatorType)
		}
		got := catalogContract{
			description:      definition.description,
			shortcut:         definition.shortcut,
			configInputs:     len(definition.configInputs),
			inputAliases:     len(definition.inputAliases),
			styleAliases:     len(definition.styleAliases),
			styleColorInputs: len(definition.styleColorInputs),
			styleFieldInputs: len(definition.styleFieldInputs),
			styleDefaults:    len(definition.styleDefaults),
			hiddenInputs:     len(definition.hiddenInputs),
			styles:           len(definition.styles),
		}
		if got != want.catalogContract {
			t.Fatalf("%s contract drifted\n got: %+v\nwant: %+v", indicatorType, got, want.catalogContract)
		}
	}
}
