package mt5stream

import (
	"math"
	"testing"
)

func TestNormalizeCandlesDropsBarsWithoutUsableOHLC(t *testing.T) {
	nan := math.NaN()
	candles := []Candle{
		{Time: 100, Open: 1.10, High: 1.20, Low: 1.00, Close: 1.15, Volume: 10}, // valid
		{Time: 200, Open: 1.15, High: 1.10, Low: 1.20, Close: 1.12},             // high < low
		{Time: 300, Open: 1.50, High: 1.20, Low: 1.00, Close: 1.10},             // open above high
		{Time: 400, Open: 1.10, High: 1.20, Low: 1.00, Close: 0.50},             // close below low
		{Time: 500, Open: 1.10, High: nan, Low: 1.00, Close: 1.05},              // NaN price
		// A valid price range with an unusable volume is still a drawable bar;
		// only the volume is coerced, the bar is kept.
		{Time: 600, Open: 1.10, High: 1.20, Low: 1.00, Close: 1.05, Volume: nan},
		{Time: 0, Open: 1.10, High: 1.20, Low: 1.00, Close: 1.05}, // unusable bar time
		{Time: -900, Open: 1.10, High: 1.20, Low: 1.00, Close: 1.05},
	}

	normalized := normalizeCandles(candles)
	if len(normalized) != 2 {
		t.Fatalf("expected only usable bars to survive, got %d: %+v", len(normalized), normalized)
	}
	if normalized[0].Time != 100 || normalized[0].Volume != 10 {
		t.Fatalf("expected the valid bar at t=100 with volume 10, got %+v", normalized[0])
	}
	if normalized[1].Time != 600 || normalized[1].Volume != 0 {
		t.Fatalf("expected the NaN-volume bar at t=600 coerced to volume 0, got %+v", normalized[1])
	}
}
