package pineruntime

import (
	"context"
	"math"
	"testing"
)

// taStatisticsCandles builds a flat candle series whose close matches values.
func taStatisticsCandles(values []float64) []Candle {
	candles := make([]Candle, len(values))
	for index, value := range values {
		candles[index] = Candle{
			Time:   int64(100 + index*60),
			Open:   value,
			High:   value,
			Low:    value,
			Close:  value,
			Volume: 1,
		}
	}
	return candles
}

// taStatisticsSeries compiles a single-plot script and returns the plotted
// points so call sites can assert both length and final value.
func taStatisticsSeries(t *testing.T, source string, candles []Candle) []LinePoint {
	t.Helper()
	response := Compile(context.Background(), CompileRequest{SourceCode: source, Candles: candles})
	if len(response.Errors) != 0 {
		t.Fatalf("compile errors: %+v", response.Errors)
	}
	if len(response.UnsupportedFeatures) != 0 {
		t.Fatalf("unsupported features: %+v", response.UnsupportedFeatures)
	}
	if len(response.Result.Series) != 1 {
		t.Fatalf("plotted series count = %d, want 1", len(response.Result.Series))
	}
	return response.Result.Series[0].Data
}

// taStatisticsFinal compiles a single-plot script and returns its last value.
func taStatisticsFinal(t *testing.T, source string, candles []Candle) float64 {
	t.Helper()
	data := taStatisticsSeries(t, source, candles)
	if len(data) == 0 {
		t.Fatalf("plotted series is empty")
	}
	return data[len(data)-1].Value
}

func TestStatefulMedianMatchesPineEvenAndOddWindows(t *testing.T) {
	odd := `//@version=6
indicator("median odd")
plot(ta.median(close, 5))`
	got := taStatisticsFinal(t, odd, taStatisticsCandles([]float64{1, 2, 3, 4, 5}))
	if math.Abs(got-3) > 1e-9 {
		t.Fatalf("ta.median odd window = %v, want 3", got)
	}

	even := `//@version=6
indicator("median even")
plot(ta.median(close, 4))`
	got = taStatisticsFinal(t, even, taStatisticsCandles([]float64{1, 2, 3, 4, 5}))
	if math.Abs(got-3.5) > 1e-9 {
		t.Fatalf("ta.median even window = %v, want 3.5", got)
	}
}

func TestStatefulPercentileLinearInterpolationMatchesPine(t *testing.T) {
	source := `//@version=6
indicator("percentile linear")
plot(ta.percentile_linear_interpolation(close, 5, 25))`
	got := taStatisticsFinal(t, source, taStatisticsCandles([]float64{1, 2, 3, 4, 5}))
	if math.Abs(got-2) > 1e-9 {
		t.Fatalf("ta.percentile_linear_interpolation p25 = %v, want 2", got)
	}

	full := `//@version=6
indicator("percentile linear hundred")
plot(ta.percentile_linear_interpolation(close, 5, 100))`
	got = taStatisticsFinal(t, full, taStatisticsCandles([]float64{1, 2, 3, 4, 5}))
	if math.Abs(got-5) > 1e-9 {
		t.Fatalf("ta.percentile_linear_interpolation p100 = %v, want 5", got)
	}
}

func TestStatefulPercentileNearestRankMatchesPine(t *testing.T) {
	source := `//@version=6
indicator("percentile nearest")
plot(ta.percentile_nearest_rank(close, 5, 50))`
	got := taStatisticsFinal(t, source, taStatisticsCandles([]float64{1, 2, 3, 4, 5}))
	if math.Abs(got-3) > 1e-9 {
		t.Fatalf("ta.percentile_nearest_rank p50 = %v, want 3", got)
	}

	low := `//@version=6
indicator("percentile nearest low")
plot(ta.percentile_nearest_rank(close, 5, 25))`
	got = taStatisticsFinal(t, low, taStatisticsCandles([]float64{1, 2, 3, 4, 5}))
	if math.Abs(got-2) > 1e-9 {
		t.Fatalf("ta.percentile_nearest_rank p25 = %v, want 2", got)
	}
}

func TestStatefulLinregMatchesPineWithOffset(t *testing.T) {
	source := `//@version=6
indicator("linreg")
plot(ta.linreg(close, 5, 0))`
	got := taStatisticsFinal(t, source, taStatisticsCandles([]float64{1, 2, 3, 4, 5}))
	if math.Abs(got-5) > 1e-9 {
		t.Fatalf("ta.linreg offset 0 = %v, want 5", got)
	}

	shifted := `//@version=6
indicator("linreg offset")
plot(ta.linreg(close, 5, 2))`
	got = taStatisticsFinal(t, shifted, taStatisticsCandles([]float64{1, 2, 3, 4, 5}))
	if math.Abs(got-7) > 1e-9 {
		t.Fatalf("ta.linreg offset 2 = %v, want 7", got)
	}
}

func TestStatefulCorrelationMatchesPine(t *testing.T) {
	closes := []float64{1, 2, 3, 4, 5}
	highs := []float64{3, 5, 7, 9, 11}
	candles := make([]Candle, len(closes))
	for index := range closes {
		candles[index] = Candle{
			Time:   int64(100 + index*60),
			Open:   closes[index],
			High:   highs[index],
			Low:    closes[index],
			Close:  closes[index],
			Volume: 1,
		}
	}
	source := `//@version=6
indicator("correlation")
plot(ta.correlation(close, high, 5))`
	got := taStatisticsFinal(t, source, candles)
	if math.Abs(got-1) > 1e-9 {
		t.Fatalf("ta.correlation of perfectly correlated series = %v, want 1", got)
	}

	inverted := make([]Candle, len(closes))
	for index := range closes {
		inverted[index] = Candle{
			Time:   int64(100 + index*60),
			Open:   closes[index],
			High:   float64(11 - 2*index),
			Low:    closes[index],
			Close:  closes[index],
			Volume: 1,
		}
	}
	got = taStatisticsFinal(t, source, inverted)
	if math.Abs(got+1) > 1e-9 {
		t.Fatalf("ta.correlation of inversely correlated series = %v, want -1", got)
	}
}

func TestStatefulStandardDeviationMatchesPine(t *testing.T) {
	source := `//@version=6
indicator("stdev")
plot(ta.stdev(close, 5))`
	got := taStatisticsFinal(t, source, taStatisticsCandles([]float64{1, 2, 3, 4, 5}))
	if math.Abs(got-math.Sqrt2) > 1e-9 {
		t.Fatalf("ta.stdev = %v, want sqrt(2)", got)
	}
}

func TestStatefulStatisticsWarmUpTrimsUnavailableBars(t *testing.T) {
	source := `//@version=6
indicator("median warm up")
plot(ta.median(close, 5))`
	data := taStatisticsSeries(t, source, taStatisticsCandles([]float64{1, 2, 3, 4, 5}))
	// The runtime emits points only once the five-bar warm-up completes, so a
	// five-candle series yields exactly one plotted point.
	if len(data) != 1 {
		t.Fatalf("plotted points = %d, want 1 after warm-up trimming", len(data))
	}
	if math.IsNaN(data[0].Value) || math.Abs(data[0].Value-3) > 1e-9 {
		t.Fatalf("median after warm-up = %v, want 3", data[0].Value)
	}
}