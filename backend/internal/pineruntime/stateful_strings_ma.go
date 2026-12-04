package pineruntime

import (
	"fmt"
	"math"
	"strings"
)

func (vm *statefulVM) evaluateStringFunction(name string, call *statefulCallExpr, scope *statefulScope) (statefulValue, error) {
	sourceValue, err := vm.callArgument(call, scope, "source", 0)
	if err != nil {
		return statefulNA(), err
	}
	source := statefulValueText(sourceValue, "")
	switch name {
	case "str.length":
		return statefulNumber(float64(len([]rune(source)))), nil
	case "str.lower":
		return statefulString(strings.ToLower(source)), nil
	case "str.upper":
		return statefulString(strings.ToUpper(source)), nil
	case "str.trim":
		return statefulString(strings.TrimSpace(source)), nil
	case "str.format":
		formatted := source
		for index := 1; index < len(call.arguments); index++ {
			value, err := vm.evaluate(call.arguments[index].expression, scope)
			if err != nil {
				return statefulNA(), err
			}
			formatted = strings.ReplaceAll(formatted,
				fmt.Sprintf("{%d}", index-1), statefulValueText(value, ""))
		}
		return statefulString(formatted), nil
	}
	targetValue, err := vm.callArgument(call, scope, "str", 1)
	if err != nil {
		return statefulNA(), err
	}
	target := statefulValueText(targetValue, "")
	switch name {
	case "str.contains":
		return statefulBool(strings.Contains(source, target)), nil
	case "str.startswith":
		return statefulBool(strings.HasPrefix(source, target)), nil
	case "str.endswith":
		return statefulBool(strings.HasSuffix(source, target)), nil
	case "str.pos":
		return statefulNumber(float64(strings.Index(source, target))), nil
	case "str.repeat":
		count := int(math.Max(0, math.Round(statefulNumeric(targetValue))))
		return statefulString(strings.Repeat(source, count)), nil
	case "str.replace_all":
		replacementValue, err := vm.callArgument(call, scope, "replacement", 2)
		if err != nil {
			return statefulNA(), err
		}
		return statefulString(strings.ReplaceAll(source, target, statefulValueText(replacementValue, ""))), nil
	case "str.substring":
		runes := []rune(source)
		begin := int(math.Round(statefulNumeric(targetValue)))
		end := len(runes)
		if len(call.arguments) > 2 {
			endValue, err := vm.callArgument(call, scope, "end_pos", 2)
			if err != nil {
				return statefulNA(), err
			}
			end = int(math.Round(statefulNumeric(endValue)))
		}
		if begin < 0 || begin > end || end > len(runes) {
			return statefulNA(), fmt.Errorf("substring indexes [%d,%d] out of bounds", begin, end)
		}
		return statefulString(string(runes[begin:end])), nil
	default:
		return statefulNA(), fmt.Errorf("unsupported string function %s()", name)
	}
}

func (vm *statefulVM) evaluateMovingAverage(name string, call *statefulCallExpr, scope *statefulScope) (statefulValue, error) {
	source, err := vm.callArgument(call, scope, "source", 0)
	if err != nil {
		return statefulNA(), err
	}
	lengthValue, err := vm.callArgument(call, scope, "length", 1)
	if err != nil {
		return statefulNA(), err
	}
	length := int(math.Max(1, math.Round(statefulNumeric(lengthValue))))
	site := statefulCallSite{call: call, scope: scope}
	state := vm.numericCalls[site]
	if state == nil {
		state = &statefulNumericCall{lastBar: -1}
		vm.numericCalls[site] = state
	}
	for state.lastBar+1 < vm.bar {
		state.values = append(state.values, math.NaN())
		state.volumes = append(state.volumes, math.NaN())
		state.lastBar++
	}
	point := statefulNumeric(source)
	volume := math.NaN()
	if vm.bar >= 0 && vm.bar < len(vm.candles) {
		volume = vm.candles[vm.bar].Volume
	}
	if state.lastBar == vm.bar {
		state.values[vm.bar] = point
		state.volumes[vm.bar] = volume
	} else {
		state.values = append(state.values, point)
		state.volumes = append(state.volumes, volume)
		state.lastBar = vm.bar
	}
	var values []float64
	switch name {
	case "ta.sma", "sma":
		values = rollingAverage(state.values, length)
	case "ta.ema", "ema":
		values = exponentialAverage(state.values, length)
	case "ta.rma", "rma":
		values = runningMovingAverage(state.values, length)
	case "ta.wma", "wma":
		values = weightedMovingAverage(state.values, length)
	case "ta.vwma", "vwma":
		values = volumeWeightedMovingAverage(state.values, state.volumes, length)
	default:
		return statefulNA(), fmt.Errorf("unsupported moving average %s()", name)
	}
	if vm.bar < 0 || vm.bar >= len(values) || !statefulUsable(values[vm.bar]) {
		return statefulNA(), nil
	}
	return statefulNumber(values[vm.bar]), nil
}

func (vm *statefulVM) evaluateValueWhen(call *statefulCallExpr, scope *statefulScope) (statefulValue, error) {
	condition, err := vm.callArgument(call, scope, "condition", 0)
	if err != nil {
		return statefulNA(), err
	}
	truthy, err := vm.booleanValue(condition)
	if err != nil {
		return statefulNA(), err
	}
	source, err := vm.callArgument(call, scope, "source", 1)
	if err != nil {
		return statefulNA(), err
	}
	occurrenceValue, err := vm.callArgument(call, scope, "occurrence", 2)
	if err != nil {
		return statefulNA(), err
	}
	occurrence := int(math.Max(0, math.Round(statefulNumeric(occurrenceValue))))
	site := statefulCallSite{call: call, scope: scope}
	state := vm.valueWhenCalls[site]
	if state == nil {
		state = &statefulValueWhenCall{lastBar: -1}
		vm.valueWhenCalls[site] = state
	}
	if state.lastBar != vm.bar {
		if truthy {
			state.values = append(state.values, cloneStatefulValue(source))
		}
		state.lastBar = vm.bar
	}
	index := len(state.values) - 1 - occurrence
	if index < 0 || index >= len(state.values) {
		return statefulNA(), nil
	}
	return cloneStatefulValue(state.values[index]), nil
}

func (vm *statefulVM) recordHistoryCall(call *statefulCallExpr, scope *statefulScope, values ...statefulValue) *statefulHistoryCall {
	site := statefulCallSite{call: call, scope: scope}
	state := vm.historyCalls[site]
	if state == nil {
		state = &statefulHistoryCall{lastBar: -1}
		vm.historyCalls[site] = state
	}
	for len(state.arguments) < len(values) {
		history := make([]statefulValue, state.lastBar+1)
		for index := range history {
			history[index] = statefulNA()
		}
		state.arguments = append(state.arguments, history)
	}
	for state.lastBar+1 < vm.bar {
		for index := range state.arguments {
			state.arguments[index] = append(state.arguments[index], statefulNA())
		}
		state.lastBar++
	}
	if state.lastBar == vm.bar {
		for index, value := range values {
			state.arguments[index][vm.bar] = cloneStatefulValue(value)
		}
		return state
	}
	for index := range state.arguments {
		value := statefulNA()
		if index < len(values) {
			value = cloneStatefulValue(values[index])
		}
		state.arguments[index] = append(state.arguments[index], value)
	}
	state.lastBar = vm.bar
	return state
}

func statefulHistoryAt(state *statefulHistoryCall, argument, bar int) statefulValue {
	if state == nil || argument < 0 || argument >= len(state.arguments) ||
		bar < 0 || bar >= len(state.arguments[argument]) {
		return statefulNA()
	}
	return cloneStatefulValue(state.arguments[argument][bar])
}

func statefulWindowNumbers(state *statefulHistoryCall, argument, end, length int) []float64 {
	if length <= 0 {
		return nil
	}
	start := end - length + 1
	if start < 0 {
		start = 0
	}
	values := []float64{}
	for bar := start; bar <= end; bar++ {
		number := statefulNumeric(statefulHistoryAt(state, argument, bar))
		if statefulUsable(number) {
			values = append(values, number)
		}
	}
	return values
}

func statefulMeanAndDeviation(values []float64) (float64, float64, bool) {
	if len(values) == 0 {
		return math.NaN(), math.NaN(), false
	}
	mean := 0.0
	for _, value := range values {
		mean += value
	}
	mean /= float64(len(values))
	variance := 0.0
	for _, value := range values {
		delta := value - mean
		variance += delta * delta
	}
	variance /= float64(len(values))
	return mean, math.Sqrt(variance), true
}

func (vm *statefulVM) callLength(call *statefulCallExpr, scope *statefulScope, name string, index, fallback int) (int, error) {
	value, err := vm.callArgument(call, scope, name, index)
	if err != nil {
		return 0, err
	}
	number := statefulNumeric(value)
	if !statefulUsable(number) {
		return fallback, nil
	}
	length := int(math.Round(number))
	if length <= 0 {
		return 0, fmt.Errorf("length must be greater than zero")
	}
	return length, nil
}

func (vm *statefulVM) evaluateRollingSum(call *statefulCallExpr, scope *statefulScope) (statefulValue, error) {
	source, err := vm.callArgument(call, scope, "source", 0)
	if err != nil {
		return statefulNA(), err
	}
	length, err := vm.callLength(call, scope, "length", 1, 1)
	if err != nil {
		return statefulNA(), err
	}
	state := vm.recordHistoryCall(call, scope, source)
	values := statefulWindowNumbers(state, 0, vm.bar, length)
	if len(values) < length {
		return statefulNA(), nil
	}
	sum := 0.0
	for _, value := range values {
		sum += value
	}
	return statefulNumber(sum), nil
}

