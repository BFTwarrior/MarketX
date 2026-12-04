package pineruntime

import (
	"fmt"
	"math"
	"strings"
)

func (vm *statefulVM) evaluateTAFunction(name string, call *statefulCallExpr, scope *statefulScope) (statefulValue, error) {
	name = strings.TrimPrefix(name, "ta.")
	switch name {
	case "atr", "tr":
		return vm.evaluateTrueRangeFunction(name, call, scope)
	}

	source, lengthIndex, err := vm.taPrimarySource(name, call, scope)
	if err != nil {
		return statefulNA(), err
	}
	if value, handled, err := vm.evaluateTASpecialCall(name, call, scope, source); handled {
		return value, err
	}

	length, err := vm.callLength(call, scope, "length", lengthIndex, 1)
	if err != nil {
		return statefulNA(), err
	}
	state := vm.recordHistoryCall(call, scope, source)
	window := taWindowCall{
		vm:          vm,
		name:        name,
		call:        call,
		scope:       scope,
		source:      source,
		state:       state,
		length:      length,
		lengthIndex: lengthIndex,
		current:     statefulNumeric(statefulHistoryAt(state, 0, vm.bar)),
		previous:    statefulNumeric(statefulHistoryAt(state, 0, vm.bar-length)),
	}
	if value, handled, err := window.evaluateChange(); handled {
		return value, err
	}
	if value, handled, err := window.evaluateExtremes(); handled {
		return value, err
	}
	if value, handled, err := window.evaluateDeviation(); handled {
		return value, err
	}
	if value, handled, err := window.evaluateMovingStatistic(); handled {
		return value, err
	}
	return statefulNA(), fmt.Errorf("unsupported TA function ta.%s()", name)
}

// taPrimarySource resolves the source argument and the positional index of the
// length-like argument. A single-argument highest/lowest call reads the bar's
// high/low instead and takes its length from position 0.
func (vm *statefulVM) taPrimarySource(name string, call *statefulCallExpr, scope *statefulScope) (statefulValue, int, error) {
	sourceIndex, lengthIndex := 0, 1
	var source statefulValue
	var err error
	if (name == "highest" || name == "highestbars" || name == "lowest" || name == "lowestbars") && len(call.arguments) == 1 {
		if name == "highest" || name == "highestbars" {
			source, err = vm.resolveIdentifier("high", scope)
		} else {
			source, err = vm.resolveIdentifier("low", scope)
		}
		sourceIndex, lengthIndex = -1, 0
	} else {
		source, err = vm.callArgument(call, scope, "source", sourceIndex)
	}
	if err != nil {
		return statefulNA(), 0, err
	}
	return source, lengthIndex, nil
}

// evaluateTASpecialCall handles the ta.* calls that do not fit the shared
// source/length/state prelude: cross detection keeps a two-argument history,
// barssince walks history, vwap needs candle anchors, and macd keeps three EMAs.
// The bool reports whether the name belongs to this group.
func (vm *statefulVM) evaluateTASpecialCall(name string, call *statefulCallExpr, scope *statefulScope, source statefulValue) (statefulValue, bool, error) {
	switch name {
	case "cross", "crossover", "crossunder":
		second, err := vm.callArgument(call, scope, "source2", 1)
		if err != nil {
			return statefulNA(), true, err
		}
		state := vm.recordHistoryCall(call, scope, source, second)
		currentA := statefulNumeric(statefulHistoryAt(state, 0, vm.bar))
		currentB := statefulNumeric(statefulHistoryAt(state, 1, vm.bar))
		previousA := statefulNumeric(statefulHistoryAt(state, 0, vm.bar-1))
		previousB := statefulNumeric(statefulHistoryAt(state, 1, vm.bar-1))
		if !statefulUsable(currentA) || !statefulUsable(currentB) ||
			!statefulUsable(previousA) || !statefulUsable(previousB) {
			return statefulBool(false), true, nil
		}
		over := currentA > currentB && previousA <= previousB
		under := currentA < currentB && previousA >= previousB
		if name == "crossover" {
			return statefulBool(over), true, nil
		}
		if name == "crossunder" {
			return statefulBool(under), true, nil
		}
		return statefulBool(over || under), true, nil
	case "barssince":
		state := vm.recordHistoryCall(call, scope, source)
		for bar := vm.bar; bar >= 0; bar-- {
			value := statefulHistoryAt(state, 0, bar)
			if value.kind == statefulValueBool && value.boolean {
				return statefulNumber(float64(vm.bar - bar)), true, nil
			}
		}
		return statefulNA(), true, nil
	case "vwap", "vwap_stdev":
		anchor := "Session"
		if anchorVal, err := vm.callArgument(call, scope, "anchor", 1); err == nil && anchorVal.kind == statefulValueString && strings.TrimSpace(anchorVal.text) != "" {
			anchor = anchorVal.text
		}
		state := vm.recordHistoryCall(call, scope, source)
		values := statefulHistoryNumbers(state, 0)
		candles := vm.candles
		if len(values) < len(candles) {
			candles = candles[:len(values)]
		}
		vwapSeries, stdevSeries := anchoredVWAP(values, candles, vm.request.Timezone, anchor)
		if name == "vwap_stdev" {
			if vm.bar >= len(stdevSeries) || !statefulUsable(stdevSeries[vm.bar]) {
				return statefulNA(), true, nil
			}
			return statefulNumber(stdevSeries[vm.bar]), true, nil
		}
		if vm.bar >= len(vwapSeries) || !statefulUsable(vwapSeries[vm.bar]) {
			return statefulNA(), true, nil
		}
		return statefulNumber(vwapSeries[vm.bar]), true, nil
	case "macd":
		fastLength, err := vm.callLength(call, scope, "fastlen", 1, 12)
		if err != nil {
			return statefulNA(), true, err
		}
		slowLength, err := vm.callLength(call, scope, "slowlen", 2, 26)
		if err != nil {
			return statefulNA(), true, err
		}
		signalLength, err := vm.callLength(call, scope, "siglen", 3, 9)
		if err != nil {
			return statefulNA(), true, err
		}
		state := vm.recordHistoryCall(call, scope, source)
		values := statefulHistoryNumbers(state, 0)
		fast := exponentialAverage(values, fastLength)
		slow := exponentialAverage(values, slowLength)
		line := make([]float64, len(values))
		for index := range line {
			line[index] = math.NaN()
			if statefulUsable(fast[index]) && statefulUsable(slow[index]) {
				line[index] = fast[index] - slow[index]
			}
		}
		signal := exponentialAverage(line, signalLength)
		if vm.bar >= len(line) || !statefulUsable(line[vm.bar]) || !statefulUsable(signal[vm.bar]) {
			return statefulValue{kind: statefulValueTuple, tuple: []statefulValue{statefulNA(), statefulNA(), statefulNA()}}, true, nil
		}
		return statefulValue{kind: statefulValueTuple, tuple: []statefulValue{
			statefulNumber(line[vm.bar]),
			statefulNumber(signal[vm.bar]),
			statefulNumber(line[vm.bar] - signal[vm.bar]),
		}}, true, nil
	}
	return statefulNA(), false, nil
}

// taWindowCall carries the shared prelude of the ta.* calls that read one source
// series over a rolling length window. The evaluate* methods group the switch
// cases by semantics and report with the bool whether the name was handled.
type taWindowCall struct {
	vm          *statefulVM
	name        string
	call        *statefulCallExpr
	scope       *statefulScope
	source      statefulValue
	state       *statefulHistoryCall
	length      int
	lengthIndex int
	current     float64
	previous    float64
}

func (window taWindowCall) evaluateChange() (statefulValue, bool, error) {
	switch window.name {
	case "change":
		currentValue := statefulHistoryAt(window.state, 0, window.vm.bar)
		previousValue := statefulHistoryAt(window.state, 0, window.vm.bar-window.length)
		if currentValue.kind == statefulValueBool && previousValue.kind == statefulValueBool {
			return statefulBool(currentValue.boolean != previousValue.boolean), true, nil
		}
		if !statefulUsable(window.current) || !statefulUsable(window.previous) {
			return statefulNA(), true, nil
		}
		return statefulNumber(window.current - window.previous), true, nil
	case "mom":
		if !statefulUsable(window.current) || !statefulUsable(window.previous) {
			return statefulNA(), true, nil
		}
		return statefulNumber(window.current - window.previous), true, nil
	case "roc":
		if !statefulUsable(window.current) || !statefulUsable(window.previous) || window.previous == 0 {
			return statefulNA(), true, nil
		}
		return statefulNumber(100 * (window.current - window.previous) / window.previous), true, nil
	}
	return statefulNA(), false, nil
}

func (window taWindowCall) evaluateExtremes() (statefulValue, bool, error) {
	switch window.name {
	case "highest", "lowest", "highestbars", "lowestbars":
		if window.vm.bar+1 < window.length {
			return statefulNA(), true, nil
		}
		best := math.NaN()
		bestOffset := -1
		for offset := 0; offset < window.length; offset++ {
			value := statefulNumeric(statefulHistoryAt(window.state, 0, window.vm.bar-offset))
			if !statefulUsable(value) {
				return statefulNA(), true, nil
			}
			if !statefulUsable(best) ||
				(strings.HasPrefix(window.name, "highest") && value > best) ||
				(strings.HasPrefix(window.name, "lowest") && value < best) {
				best, bestOffset = value, offset
			}
		}
		if bestOffset < 0 {
			return statefulNA(), true, nil
		}
		if strings.HasSuffix(window.name, "bars") {
			return statefulNumber(float64(-bestOffset)), true, nil
		}
		return statefulNumber(best), true, nil
	case "rising", "falling":
		if !statefulUsable(window.current) {
			return statefulBool(false), true, nil
		}
		for offset := 1; offset <= window.length; offset++ {
			value := statefulNumeric(statefulHistoryAt(window.state, 0, window.vm.bar-offset))
			if !statefulUsable(value) {
				continue
			}
			if window.name == "rising" && window.current <= value || window.name == "falling" && window.current >= value {
				return statefulBool(false), true, nil
			}
		}
		return statefulBool(window.vm.bar > 0), true, nil
	}
	return statefulNA(), false, nil
}

func (window taWindowCall) evaluateDeviation() (statefulValue, bool, error) {
	switch window.name {
	case "dev", "stdev", "variance", "range", "bb", "bbw":
		values := statefulWindowNumbers(window.state, 0, window.vm.bar, window.length)
		if len(values) < window.length {
			if window.name == "bb" {
				return statefulValue{kind: statefulValueTuple, tuple: []statefulValue{
					statefulNA(), statefulNA(), statefulNA(),
				}}, true, nil
			}
			return statefulNA(), true, nil
		}
		mean, deviation, ok := statefulMeanAndDeviation(values)
		if !ok {
			return statefulNA(), true, nil
		}
		switch window.name {
		case "dev":
			total := 0.0
			for _, value := range values {
				total += math.Abs(value - mean)
			}
			return statefulNumber(total / float64(len(values))), true, nil
		case "stdev":
			return statefulNumber(deviation), true, nil
		case "variance":
			return statefulNumber(deviation * deviation), true, nil
		case "range":
			minimum, maximum := values[0], values[0]
			for _, value := range values[1:] {
				minimum = math.Min(minimum, value)
				maximum = math.Max(maximum, value)
			}
			return statefulNumber(maximum - minimum), true, nil
		case "bb", "bbw":
			multiplier, err := window.vm.callArgument(window.call, window.scope, "mult", 2)
			if err != nil {
				return statefulNA(), true, err
			}
			mult := statefulNumeric(multiplier)
			upper, lower := mean+mult*deviation, mean-mult*deviation
			if window.name == "bbw" {
				if mean == 0 {
					return statefulNA(), true, nil
				}
				return statefulNumber((upper - lower) / mean), true, nil
			}
			return statefulValue{kind: statefulValueTuple, tuple: []statefulValue{
				statefulNumber(mean), statefulNumber(upper), statefulNumber(lower),
			}}, true, nil
		}
	}
	return statefulNA(), false, nil
}

func (window taWindowCall) evaluateMovingStatistic() (statefulValue, bool, error) {
	switch window.name {
	case "rsi":
		values := statefulHistoryNumbers(window.state, 0)
		gains := make([]float64, len(values))
		losses := make([]float64, len(values))
		for index := range values {
			gains[index], losses[index] = math.NaN(), math.NaN()
			if index > 0 && statefulUsable(values[index]) && statefulUsable(values[index-1]) {
				delta := values[index] - values[index-1]
				gains[index] = math.Max(delta, 0)
				losses[index] = math.Max(-delta, 0)
			}
		}
		averageGain := runningMovingAverage(gains, window.length)
		averageLoss := runningMovingAverage(losses, window.length)
		if window.vm.bar >= len(averageGain) || !statefulUsable(averageGain[window.vm.bar]) || !statefulUsable(averageLoss[window.vm.bar]) {
			return statefulNA(), true, nil
		}
		if averageLoss[window.vm.bar] == 0 {
			return statefulNumber(100), true, nil
		}
		return statefulNumber(100 - 100/(1+averageGain[window.vm.bar]/averageLoss[window.vm.bar])), true, nil
	case "hma":
		values := statefulHistoryNumbers(window.state, 0)
		half := int(math.Max(1, math.Round(float64(window.length)/2)))
		root := int(math.Max(1, math.Round(math.Sqrt(float64(window.length)))))
		fullWMA := weightedMovingAverage(values, window.length)
		halfWMA := weightedMovingAverage(values, half)
		combined := make([]float64, len(values))
		for index := range values {
			combined[index] = math.NaN()
			if statefulUsable(fullWMA[index]) && statefulUsable(halfWMA[index]) {
				combined[index] = 2*halfWMA[index] - fullWMA[index]
			}
		}
		hull := weightedMovingAverage(combined, root)
		if window.vm.bar >= len(hull) || !statefulUsable(hull[window.vm.bar]) {
			return statefulNA(), true, nil
		}
		return statefulNumber(hull[window.vm.bar]), true, nil
	case "median":
		median, ok := taMedianValue(statefulHistoryNumbers(window.state, 0), window.length)
		if !ok || !statefulUsable(median) {
			return statefulNA(), true, nil
		}
		return statefulNumber(median), true, nil
	case "percentile_linear_interpolation", "percentile_nearest_rank":
		percentage, err := window.vm.callArgument(window.call, window.scope, "percentage", window.lengthIndex+1)
		if err != nil {
			return statefulNA(), true, err
		}
		percent := statefulNumeric(percentage)
		if !statefulUsable(percent) {
			return statefulNA(), true, nil
		}
		values := statefulHistoryNumbers(window.state, 0)
		var result float64
		var ok bool
		if window.name == "percentile_linear_interpolation" {
			result, ok = taPercentileLinearInterpolation(values, window.length, percent)
		} else {
			result, ok = taPercentileNearestRank(values, window.length, percent)
		}
		if !ok || !statefulUsable(result) {
			return statefulNA(), true, nil
		}
		return statefulNumber(result), true, nil
	case "linreg":
		offset, err := window.vm.callArgument(window.call, window.scope, "offset", window.lengthIndex+1)
		if err != nil {
			return statefulNA(), true, err
		}
		shift := 0
		if raw := statefulNumeric(offset); statefulUsable(raw) {
			shift = int(math.Round(raw))
		}
		regression, ok := taLinearRegressionValue(statefulHistoryNumbers(window.state, 0), window.length, shift)
		if !ok || !statefulUsable(regression) {
			return statefulNA(), true, nil
		}
		return statefulNumber(regression), true, nil
	case "correlation":
		second, err := window.vm.callArgument(window.call, window.scope, "source2", 1)
		if err != nil {
			return statefulNA(), true, err
		}
		pairState := window.vm.recordHistoryCall(window.call, window.scope, window.source, second)
		if window.length <= 0 || window.vm.bar+1 < window.length {
			return statefulNA(), true, nil
		}
		left := statefulWindowNumbers(pairState, 0, window.vm.bar, window.length)
		right := statefulWindowNumbers(pairState, 1, window.vm.bar, window.length)
		if len(left) != window.length || len(right) != window.length {
			return statefulNA(), true, nil
		}
		correlation, ok := taPearsonCorrelation(left, right)
		if !ok || !statefulUsable(correlation) {
			return statefulNA(), true, nil
		}
		return statefulNumber(correlation), true, nil
	}
	return statefulNA(), false, nil
}

func statefulHistoryNumbers(state *statefulHistoryCall, argument int) []float64 {
	if state == nil || argument < 0 || argument >= len(state.arguments) {
		return nil
	}
	values := make([]float64, len(state.arguments[argument]))
	for index, value := range state.arguments[argument] {
		values[index] = statefulNumeric(value)
	}
	return values
}

func (vm *statefulVM) evaluateTrueRangeFunction(name string, call *statefulCallExpr, scope *statefulScope) (statefulValue, error) {
	trueRanges := make([]float64, vm.bar+1)
	for index := range trueRanges {
		candle := vm.candles[index]
		if index == 0 {
			trueRanges[index] = candle.High - candle.Low
			continue
		}
		previousClose := vm.candles[index-1].Close
		trueRanges[index] = math.Max(candle.High-candle.Low,
			math.Max(math.Abs(candle.High-previousClose), math.Abs(candle.Low-previousClose)))
	}
	if name == "tr" {
		return statefulNumber(trueRanges[vm.bar]), nil
	}
	length, err := vm.callLength(call, scope, "length", 0, 14)
	if err != nil {
		return statefulNA(), err
	}
	average := runningMovingAverage(trueRanges, length)
	if vm.bar >= len(average) || !statefulUsable(average[vm.bar]) {
		return statefulNA(), nil
	}
	return statefulNumber(average[vm.bar]), nil
}

func (vm *statefulVM) evaluatePivot(call *statefulCallExpr, scope *statefulScope, kind string) (statefulValue, error) {
	positional := 0
	hasNamedSource := false
	for _, argument := range call.arguments {
		if argument.name == "" {
			positional++
		} else if argument.name == "source" {
			hasNamedSource = true
		}
	}
	source := statefulExpr(&statefulIdentifierExpr{name: kind})
	leftIndex, rightIndex := 0, 1
	if positional >= 3 || hasNamedSource {
		source = vm.rawArgument(call, "source", 0)
		leftIndex, rightIndex = 1, 2
	}
	if source == nil {
		return statefulNA(), fmt.Errorf("ta.pivot%s() is missing its source", kind)
	}
	leftValue, err := vm.callArgument(call, scope, "leftbars", leftIndex)
	if err != nil {
		return statefulNA(), err
	}
	rightValue, err := vm.callArgument(call, scope, "rightbars", rightIndex)
	if err != nil {
		return statefulNA(), err
	}
	left := int(math.Max(1, math.Round(statefulNumeric(leftValue))))
	right := int(math.Max(1, math.Round(statefulNumeric(rightValue))))
	if vm.bar < left+right {
		return statefulNA(), nil
	}
	center, err := vm.numericExpressionAtOffset(source, scope, right)
	if err != nil || !statefulUsable(center) {
		return statefulNA(), err
	}
	for offset := right + 1; offset <= right+left; offset++ {
		neighbor, err := vm.numericExpressionAtOffset(source, scope, offset)
		if err != nil {
			return statefulNA(), err
		}
		if !statefulUsable(neighbor) || (kind == "high" && neighbor >= center) || (kind == "low" && neighbor <= center) {
			return statefulNA(), nil
		}
	}
	for offset := right - 1; offset >= 0; offset-- {
		neighbor, err := vm.numericExpressionAtOffset(source, scope, offset)
		if err != nil {
			return statefulNA(), err
		}
		if !statefulUsable(neighbor) || (kind == "high" && neighbor >= center) || (kind == "low" && neighbor <= center) {
			return statefulNA(), nil
		}
	}
	return statefulNumber(center), nil
}

func (vm *statefulVM) numericExpressionAtOffset(expression statefulExpr, scope *statefulScope, offset int) (float64, error) {
	identifier, ok := expression.(*statefulIdentifierExpr)
	if !ok {
		if offset != 0 {
			return math.NaN(), nil
		}
		value, err := vm.evaluate(expression, scope)
		return statefulNumeric(value), err
	}
	if cell, exists := scope.lookup(identifier.name); exists {
		if offset == 0 {
			return statefulNumeric(cell.value), nil
		}
		at := len(cell.history) - offset
		if at >= 0 && at < len(cell.history) {
			return statefulNumeric(cell.history[at]), nil
		}
		return math.NaN(), nil
	}
	at := vm.bar - offset
	if at < 0 || at >= len(vm.candles) {
		return math.NaN(), nil
	}
	candle := vm.candles[at]
	switch identifier.name {
	case "open":
		return candle.Open, nil
	case "high":
		return candle.High, nil
	case "low":
		return candle.Low, nil
	case "close":
		return candle.Close, nil
	case "volume":
		return candle.Volume, nil
	default:
		return math.NaN(), nil
	}
}

func (vm *statefulVM) callArgument(call *statefulCallExpr, scope *statefulScope, name string, index int) (statefulValue, error) {
	if name != "" {
		for _, argument := range call.arguments {
			if argument.name == name {
				return vm.evaluate(argument.expression, scope)
			}
		}
	}
	positional := 0
	for _, argument := range call.arguments {
		if argument.name != "" {
			continue
		}
		if positional == index {
			return vm.evaluate(argument.expression, scope)
		}
		positional++
	}
	return statefulNA(), nil
}

func (vm *statefulVM) rawArgument(call *statefulCallExpr, name string, index int) statefulExpr {
	if name != "" {
		for _, argument := range call.arguments {
			if argument.name == name {
				return argument.expression
			}
		}
	}
	positional := 0
	for _, argument := range call.arguments {
		if argument.name != "" {
			continue
		}
		if positional == index {
			return argument.expression
		}
		positional++
	}
	return nil
}
