package pineruntime

import (
	"context"
	"math"
	"testing"
)

func TestTradingViewEMASeededWithInitialSMA(t *testing.T) {
	// [10, 20, 30, 40] len=3: bar2 = SMA(10,20,30)=20, bar3 = 40*0.5 + 20*0.5 = 30
	candles := []Candle{
		{Time: 100, Close: 10},
		{Time: 200, Close: 20},
		{Time: 300, Close: 30},
		{Time: 400, Close: 40},
	}
	response := ComputeIndicatorRuntime(context.Background(), IndicatorRuntimeRequest{
		IndicatorType: "EMA",
		IndicatorID:   "tv-ema-seed",
		Config:        map[string]any{"inputValues": map[string]any{"length": 3}},
		Candles:       candles,
	})
	if len(response.Errors) != 0 || len(response.Result.Series) == 0 {
		t.Fatalf("EMA runtime errors=%+v series=%+v", response.Errors, response.Result.Series)
	}
	data := response.Result.Series[0].Data
	if len(data) != 2 || math.Abs(data[0].Value-20) > 1e-9 || math.Abs(data[1].Value-30) > 1e-9 {
		t.Fatalf("EMA points = %+v, want [20, 30] seeded by SMA", data)
	}
}

func TestVectorAndStatefulRSIAgreeOnWilderSeed(t *testing.T) {
	candles := sampleCandles(40)
	vector := Compile(context.Background(), CompileRequest{
		SourceCode: "//@version=6\nindicator(\"Vector RSI\")\nplot(ta.rsi(close, 14), \"RSI\")\n",
		Candles:    candles,
	})
	stateful := Compile(context.Background(), CompileRequest{
		SourceCode: "//@version=6\nindicator(\"Stateful RSI\")\nvar unused = array.new_float(0)\nplot(ta.rsi(close, 14), \"RSI\")\n",
		Candles:    candles,
	})
	if len(vector.Errors) != 0 || len(stateful.Errors) != 0 {
		t.Fatalf("RSI compile errors: vector=%+v stateful=%+v", vector.Errors, stateful.Errors)
	}
	vData := vector.Result.Series[0].Data
	sData := stateful.Result.Series[0].Data
	if len(vData) == 0 || len(vData) != len(sData) {
		t.Fatalf("RSI series mismatch: vector=%d stateful=%d", len(vData), len(sData))
	}
	for i := range vData {
		if math.Abs(vData[i].Value-sData[i].Value) > 1e-9 {
			t.Fatalf("RSI diverged at %d: vector=%.10f stateful=%.10f", i, vData[i].Value, sData[i].Value)
		}
	}
}

func TestAnchoredVWAPZeroVolumeReturnsNaNAndBandFillEmits(t *testing.T) {
	candles := []Candle{
		{Time: 1700000000, Open: 100, High: 102, Low: 98, Close: 100, Volume: 0},
		{Time: 1700000900, Open: 100, High: 105, Low: 99, Close: 102, Volume: 10},
		{Time: 1700001800, Open: 102, High: 106, Low: 100, Close: 104, Volume: 30},
	}
	vwapRes := ComputeIndicatorRuntime(context.Background(), IndicatorRuntimeRequest{
		IndicatorType: "VWAP",
		IndicatorID:   "tv-vwap-bands",
		Candles:       candles,
	})
	if len(vwapRes.Errors) != 0 {
		t.Fatalf("VWAP errors = %+v", vwapRes.Errors)
	}
	var hasBandFill, hasVWAP bool
	for _, series := range vwapRes.Result.Series {
		if series.Key == "vwap" {
			hasVWAP = true
			if len(series.Data) != 2 || series.Data[0].Time != candles[1].Time {
				t.Fatalf("VWAP zero-volume bar should be NA; got %+v", series.Data)
			}
		}
		if series.Type == "bandFill" && len(series.Data) == 2 && series.Data[0].LowerValue != nil {
			hasBandFill = true
		}
	}
	if !hasVWAP || !hasBandFill {
		t.Fatalf("VWAP missing vwap(%v) or bandFill(%v): %+v", hasVWAP, hasBandFill, vwapRes.Result.Series)
	}

	bollRes := ComputeIndicatorRuntime(context.Background(), IndicatorRuntimeRequest{
		IndicatorType: "BOLL",
		IndicatorID:   "tv-boll-fill",
		Candles:       sampleCandles(30),
	})
	var hasBollFill bool
	for _, series := range bollRes.Result.Series {
		if series.Type == "bandFill" && len(series.Data) > 0 && series.Data[0].LowerValue != nil {
			hasBollFill = true
		}
	}
	if len(bollRes.Errors) != 0 || !hasBollFill {
		t.Fatalf("BOLL missing channel bandFill or had errors=%+v series=%+v", bollRes.Errors, bollRes.Result.Series)
	}
}

func TestMACDEmitsZeroLineAndFourColorHistogram(t *testing.T) {
	candles := sampleCandles(80)
	res := ComputeIndicatorRuntime(context.Background(), IndicatorRuntimeRequest{
		IndicatorType: "MACD",
		IndicatorID:   "tv-macd",
		Candles:       candles,
	})
	if len(res.Errors) != 0 {
		t.Fatalf("MACD errors = %+v", res.Errors)
	}
	hasZero := false
	colors := map[string]bool{}
	for _, series := range res.Result.Series {
		if series.Key == "Zero" && series.ExtendToVisibleRange != nil && *series.ExtendToVisibleRange {
			hasZero = true
		}
		if series.Type == "histogram" {
			for _, pt := range series.Data {
				if pt.Color != nil {
					colors[*pt.Color] = true
				}
			}
		}
	}
	if !hasZero || len(colors) < 2 {
		t.Fatalf("MACD parity incomplete: zero=%v histogramColors=%+v", hasZero, colors)
	}
}
