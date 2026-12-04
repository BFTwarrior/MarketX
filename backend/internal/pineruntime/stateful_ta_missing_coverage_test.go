package pineruntime

import (
	"math"
	"testing"
)

// taMissingCoverageCandles builds candles with explicit OHLC so true-range and
// gap behaviour can be asserted precisely.
func taMissingCoverageCandles(closes, highs, lows []float64) []Candle {
	candles := make([]Candle, len(closes))
	for index := range closes {
		candles[index] = Candle{
			Time:   int64(100 + index*60),
			Open:   closes[index],
			High:   highs[index],
			Low:    lows[index],
			Close:  closes[index],
			Volume: 1,
		}
	}
	return candles
}

func taMissingCoverageAssert(t *testing.T, label, source string, candles []Candle, want float64) {
	t.Helper()
	got := taStatisticsFinal(t, source, candles)
	if math.Abs(got-want) > 1e-9 {
		t.Fatalf("%s = %v, want %v", label, got, want)
	}
}

func TestStatefulDeviationMatchesPine(t *testing.T) {
	source := `//@version=6
indicator("dev")
plot(ta.dev(close, 5))`
	taMissingCoverageAssert(t, "ta.dev length 5", source, taStatisticsCandles([]float64{1, 2, 3, 4, 5}), 1.2)

	short := `//@version=6
indicator("dev short")
plot(ta.dev(close, 3))`
	taMissingCoverageAssert(t, "ta.dev length 3", short, taStatisticsCandles([]float64{1, 2, 3, 4, 5}), 2.0/3.0)
}

func TestStatefulVarianceMatchesPine(t *testing.T) {
	source := `//@version=6
indicator("variance")
plot(ta.variance(close, 5))`
	taMissingCoverageAssert(t, "ta.variance length 5", source, taStatisticsCandles([]float64{1, 2, 3, 4, 5}), 2)

	short := `//@version=6
indicator("variance short")
plot(ta.variance(close, 3))`
	taMissingCoverageAssert(t, "ta.variance length 3", short, taStatisticsCandles([]float64{1, 2, 3, 4, 5}), 2.0/3.0)
}

func TestStatefulRisingAndFallingMatchPine(t *testing.T) {
	rising := `//@version=6
indicator("rising")
plot(ta.rising(close, 3) ? 1 : 0)`
	taMissingCoverageAssert(t, "ta.rising on ascending series", rising, taStatisticsCandles([]float64{1, 2, 3, 4, 5}), 1)
	taMissingCoverageAssert(t, "ta.rising on descending series", rising, taStatisticsCandles([]float64{5, 4, 3, 2, 1}), 0)

	falling := `//@version=6
indicator("falling")
plot(ta.falling(close, 3) ? 1 : 0)`
	taMissingCoverageAssert(t, "ta.falling on descending series", falling, taStatisticsCandles([]float64{5, 4, 3, 2, 1}), 1)
	taMissingCoverageAssert(t, "ta.falling on ascending series", falling, taStatisticsCandles([]float64{1, 2, 3, 4, 5}), 0)
}

func TestStatefulTrueRangeMatchesPine(t *testing.T) {
	source := `//@version=6
indicator("tr")
plot(ta.tr)`
	flat := taMissingCoverageCandles(
		[]float64{9, 9, 9},
		[]float64{10, 10, 10},
		[]float64{8, 8, 8},
	)
	taMissingCoverageAssert(t, "ta.tr without a gap", source, flat, 2)

	// The final bar gaps far above the previous close, so |high - previousClose|
	// becomes the true range instead of high - low.
	gapped := taMissingCoverageCandles(
		[]float64{9, 9, 15},
		[]float64{10, 10, 20},
		[]float64{8, 8, 8},
	)
	taMissingCoverageAssert(t, "ta.tr with a gap", source, gapped, 12)
}

func TestStatefulValueWhenMatchesPine(t *testing.T) {
	latest := `//@version=6
indicator("valuewhen latest")
plot(ta.valuewhen(close > 3, close, 0))`
	taMissingCoverageAssert(t, "ta.valuewhen occurrence 0", latest, taStatisticsCandles([]float64{1, 2, 3, 4, 5}), 5)

	previous := `//@version=6
indicator("valuewhen previous")
plot(ta.valuewhen(close > 3, close, 1))`
	taMissingCoverageAssert(t, "ta.valuewhen occurrence 1", previous, taStatisticsCandles([]float64{1, 2, 3, 4, 5}), 4)
}

func TestStatefulMathRoundingFunctionsMatchPine(t *testing.T) {
	round := `//@version=6
indicator("round")
plot(math.round(close / 2))`
	taMissingCoverageAssert(t, "math.round ties away from zero", round, taStatisticsCandles([]float64{5}), 3)
	taMissingCoverageAssert(t, "math.round negative tie", round, taStatisticsCandles([]float64{-5}), -3)

	floor := `//@version=6
indicator("floor")
plot(math.floor(close / 2))`
	taMissingCoverageAssert(t, "math.floor positive", floor, taStatisticsCandles([]float64{5}), 2)
	taMissingCoverageAssert(t, "math.floor negative", floor, taStatisticsCandles([]float64{-5}), -3)

	ceil := `//@version=6
indicator("ceil")
plot(math.ceil(close / 2))`
	taMissingCoverageAssert(t, "math.ceil positive", ceil, taStatisticsCandles([]float64{5}), 3)
	taMissingCoverageAssert(t, "math.ceil negative", ceil, taStatisticsCandles([]float64{-5}), -2)
}

func TestStatefulMathSignMatchesPine(t *testing.T) {
	source := `//@version=6
indicator("sign")
plot(math.sign(close))`
	taMissingCoverageAssert(t, "math.sign negative", source, taStatisticsCandles([]float64{-7}), -1)
	taMissingCoverageAssert(t, "math.sign zero", source, taStatisticsCandles([]float64{0}), 0)
	taMissingCoverageAssert(t, "math.sign positive", source, taStatisticsCandles([]float64{7}), 1)
}

func TestStatefulSubstringMatchesPine(t *testing.T) {
	// str.substring returns text, so assert its length to keep the plotted
	// series numeric.
	source := `//@version=6
indicator("substring")
plot(str.length(str.substring("abcdefg", 1, 3)))`
	taMissingCoverageAssert(t, "str.substring half-open range", source, taStatisticsCandles([]float64{1}), 2)

	whole := `//@version=6
indicator("substring whole")
plot(str.length(str.substring("abcdefg", 0, 7)))`
	taMissingCoverageAssert(t, "str.substring entire string", whole, taStatisticsCandles([]float64{1}), 7)
}