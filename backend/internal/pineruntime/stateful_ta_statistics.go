package pineruntime

import (
	"math"
	"sort"
)

// taPercentileWindow copies the newest length values and sorts them ascending.
// It reports false while the warm-up period is still incomplete, matching the
// NA behaviour of Pine's percentile and median families.
func taPercentileWindow(values []float64, length int) ([]float64, bool) {
	if length <= 0 || len(values) < length {
		return nil, false
	}
	window := make([]float64, length)
	copy(window, values[len(values)-length:])
	sort.Float64s(window)
	return window, true
}

// taPercentileLinearInterpolation implements Pine's
// ta.percentile_linear_interpolation: the fractional rank is placed inside the
// sorted window and the two neighbouring values are blended.
func taPercentileLinearInterpolation(values []float64, length int, percentage float64) (float64, bool) {
	window, ok := taPercentileWindow(values, length)
	if !ok {
		return math.NaN(), false
	}
	last := len(window) - 1
	if percentage <= 0 {
		return window[0], true
	}
	if percentage >= 100 {
		return window[last], true
	}
	position := percentage / 100 * float64(last)
	lower := int(math.Floor(position))
	upper := int(math.Ceil(position))
	if lower == upper {
		return window[lower], true
	}
	weight := position - float64(lower)
	return window[lower]*(1-weight) + window[upper]*weight, true
}

// taPercentileNearestRank implements Pine's ta.percentile_nearest_rank: the
// value sitting at the ceiling of the percentage rank inside the sorted window.
func taPercentileNearestRank(values []float64, length int, percentage float64) (float64, bool) {
	window, ok := taPercentileWindow(values, length)
	if !ok {
		return math.NaN(), false
	}
	last := len(window) - 1
	if percentage <= 0 {
		return window[0], true
	}
	if percentage >= 100 {
		return window[last], true
	}
	rank := int(math.Ceil(percentage / 100 * float64(len(window))))
	if rank < 1 {
		rank = 1
	}
	if rank > len(window) {
		rank = len(window)
	}
	return window[rank-1], true
}

// taLinearRegressionValue implements Pine's ta.linreg: a least squares fit over
// the window (oldest first) evaluated at the newest bar shifted by offset.
func taLinearRegressionValue(values []float64, length, offset int) (float64, bool) {
	if length <= 1 || len(values) < length {
		return math.NaN(), false
	}
	window := values[len(values)-length:]
	meanX := float64(length-1) / 2
	meanY := 0.0
	for _, value := range window {
		meanY += value
	}
	meanY /= float64(length)
	numerator, denominator := 0.0, 0.0
	for index, value := range window {
		deltaX := float64(index) - meanX
		numerator += deltaX * (value - meanY)
		denominator += deltaX * deltaX
	}
	if denominator == 0 {
		return math.NaN(), false
	}
	slope := numerator / denominator
	intercept := meanY - slope*meanX
	return intercept + slope*float64(length-1+offset), true
}

// taPearsonCorrelation implements Pine's ta.correlation over aligned windows.
func taPearsonCorrelation(left, right []float64) (float64, bool) {
	if len(left) == 0 || len(left) != len(right) {
		return math.NaN(), false
	}
	meanLeft, meanRight := 0.0, 0.0
	for index := range left {
		meanLeft += left[index]
		meanRight += right[index]
	}
	meanLeft /= float64(len(left))
	meanRight /= float64(len(right))
	covariance, varianceLeft, varianceRight := 0.0, 0.0, 0.0
	for index := range left {
		deltaLeft := left[index] - meanLeft
		deltaRight := right[index] - meanRight
		covariance += deltaLeft * deltaRight
		varianceLeft += deltaLeft * deltaLeft
		varianceRight += deltaRight * deltaRight
	}
	if varianceLeft == 0 || varianceRight == 0 {
		return math.NaN(), false
	}
	return covariance / math.Sqrt(varianceLeft*varianceRight), true
}
// taMedianValue returns the median of the newest length values, averaging the
// two middle samples for an even window.
func taMedianValue(values []float64, length int) (float64, bool) {
	window, ok := taPercentileWindow(values, length)
	if !ok {
		return math.NaN(), false
	}
	middle := len(window) / 2
	if len(window)%2 == 1 {
		return window[middle], true
	}
	return (window[middle-1] + window[middle]) / 2, true
}