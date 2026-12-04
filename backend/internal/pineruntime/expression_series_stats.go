package pineruntime

import (
	"math"
)

// rollingVarianceSeries computes the population variance over the trailing window.
func rollingVarianceSeries(values []float64, length int) []float64 {
	return rollingStatisticSeries(values, length, func(window []float64, windowLength int) (float64, bool) {
		if windowLength <= 0 || len(window) < windowLength {
			return math.NaN(), false
		}
		_, deviation, ok := statefulMeanAndDeviation(window[len(window)-windowLength:])
		if !ok {
			return math.NaN(), false
		}
		return deviation * deviation, true
	})
}

// rollingDeviationSeries computes the mean absolute deviation over the window.
func rollingDeviationSeries(values []float64, length int) []float64 {
	return rollingStatisticSeries(values, length, func(window []float64, windowLength int) (float64, bool) {
		if windowLength <= 0 || len(window) < windowLength {
			return math.NaN(), false
		}
		sample := window[len(window)-windowLength:]
		mean, _, ok := statefulMeanAndDeviation(sample)
		if !ok {
			return math.NaN(), false
		}
		total := 0.0
		for _, value := range sample {
			total += math.Abs(value - mean)
		}
		return total / float64(len(sample)), true
	})
}

// rollingRangeSeries computes the highest minus lowest sample of the window.
func rollingRangeSeries(values []float64, length int) []float64 {
	return rollingStatisticSeries(values, length, func(window []float64, windowLength int) (float64, bool) {
		if windowLength <= 0 || len(window) < windowLength {
			return math.NaN(), false
		}
		sample := window[len(window)-windowLength:]
		low, high := sample[0], sample[0]
		for _, value := range sample {
			low = math.Min(low, value)
			high = math.Max(high, value)
		}
		return high - low, true
	})
}

// rollingMomentumSeries computes the difference from the sample length bars back.
func rollingMomentumSeries(values []float64, length int) []float64 {
	result := make([]float64, len(values))
	for index := range result {
		result[index] = math.NaN()
		if index >= length {
			result[index] = values[index] - values[index-length]
		}
	}
	return result
}

// rollingRateOfChangeSeries computes the percentage change over length bars.
func rollingRateOfChangeSeries(values []float64, length int) []float64 {
	result := make([]float64, len(values))
	for index := range result {
		result[index] = math.NaN()
		if index >= length && values[index-length] != 0 {
			result[index] = (values[index]/values[index-length] - 1) * 100
		}
	}
	return result
}

// rollingDirectionSeries reports 1 while the series rose (or fell) on each of
// the last length bars, and 0 otherwise.
func rollingDirectionSeries(values []float64, length int, rising bool) []float64 {
	result := make([]float64, len(values))
	for index := range result {
		result[index] = math.NaN()
		if index < length {
			continue
		}
		monotonic := true
		for step := 0; step < length; step++ {
			previous, current := values[index-step-1], values[index-step]
			if rising && current <= previous {
				monotonic = false
				break
			}
			if !rising && current >= previous {
				monotonic = false
				break
			}
		}
		if monotonic {
			result[index] = 1
		} else {
			result[index] = 0
		}
	}
	return result
}

// trueRangeSeries computes Wilder's true range for every bar.
func trueRangeSeries(candles []Candle) []float64 {
	result := make([]float64, len(candles))
	for index := range candles {
		if index == 0 {
			result[index] = candles[index].High - candles[index].Low
			continue
		}
		previousClose := candles[index-1].Close
		result[index] = math.Max(candles[index].High-candles[index].Low,
			math.Max(math.Abs(candles[index].High-previousClose), math.Abs(candles[index].Low-previousClose)))
	}
	return result
}

// valueWhenSeries returns the source sample at the occurrence-th most recent bar
// where the condition held.
func valueWhenSeries(condition, source []float64, occurrence int) []float64 {
	count := len(condition)
	if len(source) < count {
		count = len(source)
	}
	result := make([]float64, count)
	matches := []float64{}
	for index := 0; index < count; index++ {
		result[index] = math.NaN()
		if condition[index] != 0 {
			matches = append(matches, source[index])
		}
		if position := len(matches) - 1 - occurrence; position >= 0 {
			result[index] = matches[position]
		}
	}
	return result
}

// barsSinceSeries reports how many bars have passed since the condition last held.
func barsSinceSeries(condition []float64) []float64 {
	result := make([]float64, len(condition))
	last := -1
	for index := range condition {
		result[index] = math.NaN()
		if condition[index] != 0 {
			last = index
		}
		if last >= 0 {
			result[index] = float64(index - last)
		}
	}
	return result
}

// roundHalfAwayFromZero matches Pine's math.round tie handling.
func roundHalfAwayFromZero(value float64) float64 {
	if value < 0 {
		return -math.Floor(-value + 0.5)
	}
	return math.Floor(value + 0.5)
}

// signValue matches Pine's math.sign.
func signValue(value float64) float64 {
	switch {
	case value > 0:
		return 1
	case value < 0:
		return -1
	default:
		return 0
	}
}

// pineTextOf renders a value as text for the string builtins.
func pineTextOf(value pineValue, context *evalContext) string {
	if value.kind == kindString {
		return value.text
	}
	length := 0
	if context != nil {
		length = len(context.candles) - 1
	}
	return formatPineTextValue(value, pineValue{}, length, context)
}

// substringText applies Pine's half-open str.substring range to text.
func substringText(text string, begin, end int) string {
	runes := []rune(text)
	if begin < 0 {
		begin = 0
	}
	if end < 0 || end > len(runes) {
		end = len(runes)
	}
	if begin > end {
		begin = end
	}
	return string(runes[begin:end])
}
