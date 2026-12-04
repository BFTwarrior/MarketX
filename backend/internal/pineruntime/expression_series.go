package pineruntime

import (
	"fmt"
	"math"
	"regexp"
	"strings"
	"time"
)

func resolvePineLocation(timezone string) *time.Location {
	trimmed := strings.TrimSpace(timezone)
	if trimmed == "" || strings.EqualFold(trimmed, "exchange") || strings.EqualFold(trimmed, "UTC") {
		return time.UTC
	}
	loc, err := time.LoadLocation(trimmed)
	if err != nil {
		return time.UTC
	}
	return loc
}

func vwapAnchorBucket(timestamp int64, anchor string, loc *time.Location) string {
	t := time.Unix(timestamp, 0).In(loc)
	switch strings.ToLower(strings.TrimSpace(anchor)) {
	case "week", "1w", "w":
		year, week := t.ISOWeek()
		return fmt.Sprintf("%04d-W%02d", year, week)
	case "month", "1m":
		return fmt.Sprintf("%04d-%02d", t.Year(), t.Month())
	case "quarter", "3m":
		quarter := (int(t.Month())-1)/3 + 1
		return fmt.Sprintf("%04d-Q%d", t.Year(), quarter)
	case "year", "12m", "1y", "y":
		return fmt.Sprintf("%04d", t.Year())
	default:
		// Session / 1D resets at midnight in the resolved exchange timezone.
		return fmt.Sprintf("%04d-%02d-%02d", t.Year(), t.Month(), t.Day())
	}
}

// anchoredVWAP computes cumulative VWAP and volume-weighted population standard
// deviation within each anchor period, returning NaN when cumulative volume is zero.
func anchoredVWAP(source []float64, candles []Candle, timezone string, anchor string) ([]float64, []float64) {
	vwapOut := make([]float64, len(candles))
	stdevOut := make([]float64, len(candles))
	loc := resolvePineLocation(timezone)
	currentBucket := ""
	priceVolume := 0.0
	priceSquaredVolume := 0.0
	volume := 0.0
	for index, candle := range candles {
		bucket := vwapAnchorBucket(candle.Time, anchor, loc)
		if bucket != currentBucket {
			currentBucket = bucket
			priceVolume = 0
			priceSquaredVolume = 0
			volume = 0
		}
		value := math.NaN()
		if index < len(source) {
			value = source[index]
		}
		if usable(value) && usable(candle.Volume) && candle.Volume > 0 {
			priceVolume += value * candle.Volume
			priceSquaredVolume += value * value * candle.Volume
			volume += candle.Volume
		}
		if volume > 0 {
			mean := priceVolume / volume
			variance := math.Max(priceSquaredVolume/volume-mean*mean, 0)
			vwapOut[index] = mean
			stdevOut[index] = math.Sqrt(variance)
		} else {
			vwapOut[index] = math.NaN()
			stdevOut[index] = math.NaN()
		}
	}
	return vwapOut, stdevOut
}

func sessionVWAP(source []float64, candles []Candle) []float64 {
	vwap, _ := anchoredVWAP(source, candles, "UTC", "Session")
	return vwap
}

// pivotCallInputs supports both Pine signatures:
//
//	ta.pivothigh(source, leftbars, rightbars)
//	ta.pivothigh(leftbars, rightbars)
//
// and their named-argument equivalents. The two-argument form defaults to
// high/low as Pine does, while an explicit source can be any numeric series.
func pivotCallInputs(args []callArg, context *evalContext, defaultSource string) ([]float64, int, int) {
	length := len(context.candles)
	source := sourceSeries(context.candles, defaultSource)
	leftValue := numberValue(1)
	rightValue := numberValue(1)

	for _, item := range args {
		switch item.name {
		case "source":
			source = item.value
		case "leftbars", "left":
			leftValue = item.value
		case "rightbars", "right":
			rightValue = item.value
		}
	}
	if len(args) >= 3 {
		if args[0].name == "" {
			source = args[0].value
		}
		if args[1].name == "" {
			leftValue = args[1].value
		}
		if args[2].name == "" {
			rightValue = args[2].value
		}
	} else if len(args) >= 2 {
		// Without a source the first two positional values are strengths.
		if args[0].name == "" {
			leftValue = args[0].value
		}
		if args[1].name == "" {
			rightValue = args[1].value
		}
	}
	return toSeries(source, length), period(leftValue), period(rightValue)
}

// pivotSeries emits a pivot on the confirmation bar (pivot index + right
// strength), never before all required right-side bars are available. The
// shared detector rejects flat plateaus because a qualifying neighbor must be
// strictly lower/higher on both sides.
func pivotSeries(values []float64, left, right int, kind string) []float64 {
	out := make([]float64, len(values))
	for i := range out {
		out[i] = math.NaN()
	}
	for _, pivot := range detectRuntimePivots(values, left, right, kind) {
		out[pivot.confirmation] = pivot.value
	}
	return out
}

func naValue(value pineValue, length int) pineValue {
	if value.kind == kindNumber {
		return boolValue(!usable(value.number))
	}
	if value.kind == kindSeries {
		out := make([]float64, length)
		for i := range out {
			if !usable(getAt(value, i, length)) {
				out[i] = 1
			}
		}
		return seriesValue(out)
	}
	return boolValue(false)
}

func nzValue(value pineValue, replacement pineValue, length int) pineValue {
	fallback := getAt(replacement, 0, length)
	if !usable(fallback) {
		fallback = 0
	}
	if value.kind == kindNumber {
		if usable(value.number) {
			return value
		}
		return numberValue(fallback)
	}
	out := make([]float64, length)
	for i := range out {
		point := getAt(value, i, length)
		localFallback := getAt(replacement, i, length)
		if !usable(localFallback) {
			localFallback = fallback
		}
		if usable(point) {
			out[i] = point
		} else {
			out[i] = localFallback
		}
	}
	return seriesValue(out)
}

func period(value pineValue) int {
	point := getAt(value, 0, 1)
	if !usable(point) {
		return 1
	}
	return int(math.Max(1, math.Round(point)))
}

func rollingAverage(values []float64, length int) []float64 {
	out := make([]float64, len(values))
	for i := range out {
		out[i] = math.NaN()
		if i < length-1 {
			continue
		}
		sum := float64(0)
		ok := true
		for j := i - length + 1; j <= i; j++ {
			if !usable(values[j]) {
				ok = false
				break
			}
			sum += values[j]
		}
		if ok {
			out[i] = sum / float64(length)
		}
	}
	return out
}

// rollingExtreme is Pine's ta.highest / ta.lowest: the window maximum or
// minimum, na until a full window of usable values exists.
func rollingExtreme(values []float64, length int, wantMax bool) []float64 {
	out := make([]float64, len(values))
	for i := range out {
		out[i] = math.NaN()
		if i < length-1 {
			continue
		}
		best := math.NaN()
		ok := true
		for j := i - length + 1; j <= i; j++ {
			if !usable(values[j]) {
				ok = false
				break
			}
			if !usable(best) || (wantMax && values[j] > best) || (!wantMax && values[j] < best) {
				best = values[j]
			}
		}
		if ok {
			out[i] = best
		}
	}
	return out
}

// rollingStandardDeviation is Pine's ta.stdev with its default biased=true,
// i.e. the population standard deviation TradingView's Bollinger Bands use.
func rollingStandardDeviation(values []float64, length int) []float64 {
	out := make([]float64, len(values))
	for i := range out {
		out[i] = math.NaN()
		if i < length-1 {
			continue
		}
		sum := 0.0
		ok := true
		for j := i - length + 1; j <= i; j++ {
			if !usable(values[j]) {
				ok = false
				break
			}
			sum += values[j]
		}
		if !ok {
			continue
		}
		mean := sum / float64(length)
		variance := 0.0
		for j := i - length + 1; j <= i; j++ {
			delta := values[j] - mean
			variance += delta * delta
		}
		out[i] = math.Sqrt(variance / float64(length))
	}
	return out
}

// exponentialAverage matches TradingView's ta.ema(): seed with the SMA of the
// first `length` usable samples, then iterate EMA with alpha = 2/(length+1).
func exponentialAverage(values []float64, length int) []float64 {
	out := make([]float64, len(values))
	for i := range out {
		out[i] = math.NaN()
	}
	if length <= 0 {
		return out
	}
	k := 2 / float64(length+1)
	prev := math.NaN()
	smaSum := 0.0
	seen := 0
	for i, value := range values {
		if !usable(value) {
			continue
		}
		seen++
		if seen < length {
			smaSum += value
			continue
		}
		if seen == length {
			prev = (smaSum + value) / float64(length)
		} else {
			prev = value*k + prev*(1-k)
		}
		out[i] = prev
	}
	return out
}

// runningMovingAverage matches TradingView's ta.rma(): seed with the SMA of the
// first `length` usable samples, then iterate Wilder smoothing with alpha = 1/length.
func runningMovingAverage(values []float64, length int) []float64 {
	out := make([]float64, len(values))
	for i := range out {
		out[i] = math.NaN()
	}
	if length <= 0 {
		return out
	}
	prev := math.NaN()
	smaSum := 0.0
	seen := 0
	for i, value := range values {
		if !usable(value) {
			continue
		}
		seen++
		if seen < length {
			smaSum += value
			continue
		}
		if seen == length {
			prev = (smaSum + value) / float64(length)
		} else {
			prev = (prev*float64(length-1) + value) / float64(length)
		}
		out[i] = prev
	}
	return out
}

func weightedMovingAverage(values []float64, length int) []float64 {
	out := make([]float64, len(values))
	for i := range out {
		out[i] = math.NaN()
		if i < length-1 {
			continue
		}
		sum := float64(0)
		weightSum := float64(0)
		ok := true
		for j := 0; j < length; j++ {
			index := i - j
			weight := float64(length - j)
			if !usable(values[index]) {
				ok = false
				break
			}
			sum += values[index] * weight
			weightSum += weight
		}
		if ok && weightSum != 0 {
			out[i] = sum / weightSum
		}
	}
	return out
}

func volumeWeightedMovingAverage(values []float64, volumes []float64, length int) []float64 {
	out := make([]float64, len(values))
	for i := range out {
		out[i] = math.NaN()
		if i < length-1 {
			continue
		}
		sum := float64(0)
		volumeSum := float64(0)
		ok := true
		for j := i - length + 1; j <= i; j++ {
			if j < 0 || j >= len(volumes) || !usable(values[j]) || !usable(volumes[j]) {
				ok = false
				break
			}
			sum += values[j] * volumes[j]
			volumeSum += volumes[j]
		}
		if ok && volumeSum != 0 {
			out[i] = sum / volumeSum
		}
	}
	return out
}

func hullMovingAverage(values []float64, length int) []float64 {
	if length <= 1 {
		return weightedMovingAverage(values, 1)
	}
	halfLength := int(math.Max(1, math.Floor(float64(length)/2)))
	sqrtLength := int(math.Max(1, math.Round(math.Sqrt(float64(length)))))
	half := weightedMovingAverage(values, halfLength)
	full := weightedMovingAverage(values, length)
	diff := make([]float64, len(values))
	for i := range diff {
		if usable(half[i]) && usable(full[i]) {
			diff[i] = 2*half[i] - full[i]
		} else {
			diff[i] = math.NaN()
		}
	}
	return weightedMovingAverage(diff, sqrtLength)
}

func rsiSeries(values []float64, length int) []float64 {
	out := make([]float64, len(values))
	for i := range out {
		out[i] = math.NaN()
	}
	if len(values) < length+1 {
		return out
	}
	gain, loss := float64(0), float64(0)
	for i := 1; i <= length; i++ {
		change := values[i] - values[i-1]
		if change >= 0 {
			gain += change
		} else {
			loss -= change
		}
	}
	gain /= float64(length)
	loss /= float64(length)
	push := func(i int) {
		if loss == 0 {
			out[i] = 100
			return
		}
		rs := gain / loss
		out[i] = 100 - 100/(1+rs)
	}
	push(length)
	for i := length + 1; i < len(values); i++ {
		change := values[i] - values[i-1]
		g, l := float64(0), float64(0)
		if change > 0 {
			g = change
		} else {
			l = -change
		}
		gain = (gain*float64(length-1) + g) / float64(length)
		loss = (loss*float64(length-1) + l) / float64(length)
		push(i)
	}
	return out
}

func changeSeries(values []float64, length int) []float64 {
	out := make([]float64, len(values))
	for i := range out {
		if i-length >= 0 && usable(values[i]) && usable(values[i-length]) {
			out[i] = values[i] - values[i-length]
		} else {
			out[i] = math.NaN()
		}
	}
	return out
}

func crossSeries(left, right []float64, direction string) []float64 {
	out := make([]float64, len(left))
	for i := 1; i < len(left) && i < len(right); i++ {
		if !usable(left[i]) || !usable(right[i]) || !usable(left[i-1]) || !usable(right[i-1]) {
			continue
		}
		if direction == "over" && left[i-1] <= right[i-1] && left[i] > right[i] {
			out[i] = 1
		}
		if direction == "under" && left[i-1] >= right[i-1] && left[i] < right[i] {
			out[i] = 1
		}
	}
	return out
}

func mapNumeric(value pineValue, length int, fn func(float64) float64) pineValue {
	if value.kind == kindNumber {
		return numberValue(fn(value.number))
	}
	out := make([]float64, length)
	for i := range out {
		point := getAt(value, i, length)
		if usable(point) {
			out[i] = fn(point)
		} else {
			out[i] = math.NaN()
		}
	}
	return seriesValue(out)
}

func reduceNumeric(values []pineValue, length int, fn func(float64, float64) float64) pineValue {
	if len(values) == 0 {
		return naNumber()
	}
	allScalar := true
	for _, value := range values {
		allScalar = allScalar && value.kind == kindNumber
	}
	if allScalar {
		out := values[0].number
		for _, value := range values[1:] {
			out = fn(out, value.number)
		}
		return numberValue(out)
	}
	out := make([]float64, length)
	for i := range out {
		point := getAt(values[0], i, length)
		if !usable(point) {
			out[i] = math.NaN()
			continue
		}
		for _, value := range values[1:] {
			next := getAt(value, i, length)
			if !usable(next) {
				point = math.NaN()
				break
			}
			point = fn(point, next)
		}
		out[i] = point
	}
	return seriesValue(out)
}

func formatPineTextValue(value pineValue, format pineValue, index int, context *evalContext) string {
	if value.kind == kindString {
		return value.text
	}
	point := getAt(value, index, len(context.candles))
	if !usable(point) {
		return "-"
	}
	formatName := ""
	if format.kind == kindString {
		formatName = format.text
	}
	switch formatName {
	case "format.mintick":
		return fmt.Sprintf("%.*f", mintickPrecision(contextMintick(context)), point)
	case "#":
		return fmt.Sprintf("%.0f", point)
	case "#.#":
		return fmt.Sprintf("%.1f", point)
	default:
		if math.Trunc(point) == point {
			return fmt.Sprintf("%.0f", point)
		}
		return fmt.Sprintf("%.2f", point)
	}
}

func inferPricePrecision(candles []Candle) int {
	precision := 0
	start := len(candles) - 100
	if start < 0 {
		start = 0
	}
	for _, candle := range candles[start:] {
		for _, value := range []float64{candle.Open, candle.High, candle.Low, candle.Close} {
			text := fmt.Sprintf("%f", value)
			text = strings.TrimRight(strings.TrimRight(text, "0"), ".")
			if dot := strings.Index(text, "."); dot >= 0 {
				precision = int(math.Max(float64(precision), float64(len(text)-dot-1)))
			}
		}
	}
	if precision > 5 {
		return 5
	}
	return precision
}

func inferMintick(candles []Candle) float64 {
	return 1 / math.Pow10(inferPricePrecision(candles))
}

func contextMintick(context *evalContext) float64 {
	if context != nil && usable(context.symbol.mintick) && context.symbol.mintick > 0 {
		return context.symbol.mintick
	}
	if context == nil {
		return 0.01
	}
	return inferMintick(context.candles)
}

func mintickPrecision(mintick float64) int {
	if !usable(mintick) || mintick <= 0 {
		return 2
	}
	for precision := 0; precision <= 8; precision++ {
		scaled := mintick * math.Pow10(precision)
		if math.Abs(scaled-math.Round(scaled)) < 1e-8 {
			return precision
		}
	}
	return 8
}

func functionParameterNames(raw string) []string {
	params := []string{}
	for _, param := range splitTopLevel(raw) {
		cleaned := regexp.MustCompile(`^(?:float|int|bool|color|string|series|simple)\s+`).ReplaceAllString(strings.TrimSpace(param), "")
		if regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_]*$`).MatchString(cleaned) {
			params = append(params, cleaned)
		}
	}
	return params
}

// rollingStatisticSeries applies a window statistic to every bar, staying NA
// while the warm-up period is incomplete.
func rollingStatisticSeries(values []float64, length int, statistic func([]float64, int) (float64, bool)) []float64 {
	result := make([]float64, len(values))
	for index := range result {
		result[index] = math.NaN()
		if value, ok := statistic(values[:index+1], length); ok {
			result[index] = value
		}
	}
	return result
}

// rollingLinregSeries applies ta.linreg with a fixed offset to every bar.
func rollingLinregSeries(values []float64, length, offset int) []float64 {
	return rollingStatisticSeries(values, length, func(window []float64, windowLength int) (float64, bool) {
		return taLinearRegressionValue(window, windowLength, offset)
	})
}

// rollingCorrelationSeries applies Pearson correlation to two aligned windows.
func rollingCorrelationSeries(left, right []float64, length int) []float64 {
	count := len(left)
	if len(right) < count {
		count = len(right)
	}
	result := make([]float64, count)
	for index := range result {
		result[index] = math.NaN()
		if index+1 < length {
			continue
		}
		if value, ok := taPearsonCorrelation(left[index+1-length:index+1], right[index+1-length:index+1]); ok {
			result[index] = value
		}
	}
	return result
}

// trailingNumber returns the newest sample of a scalar or series argument.
func trailingNumber(values []float64) float64 {
	if len(values) == 0 {
		return math.NaN()
	}
	return values[len(values)-1]
}

// trailingInt rounds the newest sample of an offset-style argument.
func trailingInt(values []float64) int {
	number := trailingNumber(values)
	if math.IsNaN(number) || math.IsInf(number, 0) {
		return 0
	}
	return int(math.Round(number))
}
