package pineruntime

import (
	"fmt"
	"math"
	"strings"
)

func statefulBinary(operator string, left, right statefulValue) (statefulValue, error) {
	if operator == "and" {
		return statefulBool(statefulTruthy(left) && statefulTruthy(right)), nil
	}
	if operator == "or" {
		return statefulBool(statefulTruthy(left) || statefulTruthy(right)), nil
	}
	if operator == "==" || operator == "!=" {
		equal := statefulEqual(left, right)
		if operator == "!=" {
			equal = !equal
		}
		return statefulBool(equal), nil
	}
	if (left.kind == statefulValueString || left.kind == statefulValueColor || right.kind == statefulValueString || right.kind == statefulValueColor) && operator == "+" {
		return statefulString(statefulValueText(left, "") + statefulValueText(right, "")), nil
	}
	a, b := statefulNumeric(left), statefulNumeric(right)
	if !statefulUsable(a) || !statefulUsable(b) {
		if operator == ">" || operator == ">=" || operator == "<" || operator == "<=" {
			return statefulBool(false), nil
		}
		return statefulNA(), nil
	}
	switch operator {
	case "+":
		return statefulNumber(a + b), nil
	case "-":
		return statefulNumber(a - b), nil
	case "*":
		return statefulNumber(a * b), nil
	case "/":
		if b == 0 {
			return statefulNA(), nil
		}
		return statefulNumber(a / b), nil
	case "%":
		if b == 0 {
			return statefulNA(), nil
		}
		return statefulNumber(math.Mod(a, b)), nil
	case ">":
		return statefulBool(a > b), nil
	case ">=":
		return statefulBool(a >= b), nil
	case "<":
		return statefulBool(a < b), nil
	case "<=":
		return statefulBool(a <= b), nil
	default:
		return statefulNA(), fmt.Errorf("unsupported operator %q", operator)
	}
}

func statefulEqual(left, right statefulValue) bool {
	if left.kind == statefulValueNA || right.kind == statefulValueNA {
		return false
	}
	if left.kind == statefulValueString || left.kind == statefulValueColor || right.kind == statefulValueString || right.kind == statefulValueColor {
		return statefulValueText(left, "") == statefulValueText(right, "")
	}
	if left.kind == statefulValueObject || right.kind == statefulValueObject {
		return left.object == right.object
	}
	if left.kind == statefulValueArray || right.kind == statefulValueArray {
		return left.array == right.array
	}
	if left.kind == statefulValueMap || right.kind == statefulValueMap {
		return left.mapData == right.mapData
	}
	if left.kind == statefulValueMatrix || right.kind == statefulValueMatrix {
		return left.matrix == right.matrix
	}
	if left.kind == statefulValueBool && right.kind == statefulValueBool {
		return left.boolean == right.boolean
	}
	a, b := statefulNumeric(left), statefulNumeric(right)
	return statefulUsable(a) && statefulUsable(b) && a == b
}

func (vm *statefulVM) resolveIdentifier(name string, scope *statefulScope) (statefulValue, error) {
	if cell, ok := scope.lookup(name); ok && cell.initialized {
		return cloneStatefulValue(cell.value), nil
	}
	if color, ok := namedColors[name]; ok {
		return statefulColor(color), nil
	}
	if vm.bar < 0 || vm.bar >= len(vm.candles) {
		return statefulNA(), nil
	}
	candle := vm.candles[vm.bar]
	switch name {
	case "open":
		return statefulNumber(candle.Open), nil
	case "high":
		return statefulNumber(candle.High), nil
	case "low":
		return statefulNumber(candle.Low), nil
	case "close":
		return statefulNumber(candle.Close), nil
	case "volume":
		return statefulNumber(candle.Volume), nil
	case "time":
		return statefulNumber(float64(candle.Time)), nil
	case "bar_index":
		return statefulNumber(float64(vm.bar)), nil
	case "true":
		return statefulBool(true), nil
	case "false":
		return statefulBool(false), nil
	case "na":
		return statefulNA(), nil
	case "barstate":
		return statefulString("barstate"), nil
	case "syminfo", "xloc", "position", "size", "format", "line", "box", "label", "table", "array", "map", "matrix", "color", "math", "str", "ta", "request", "plot", "shape", "location", "extend":
		return statefulString(name), nil
	default:
		return statefulNA(), fmt.Errorf("unknown identifier %q", name)
	}
}

func (vm *statefulVM) evaluateField(expression *statefulFieldExpr, scope *statefulScope) (statefulValue, error) {
	if identifier, ok := expression.receiver.(*statefulIdentifierExpr); ok {
		qualified := identifier.name + "." + expression.name
		if color, exists := namedColors[qualified]; exists {
			return statefulColor(color), nil
		}
		switch qualified {
		case "barstate.isfirst":
			return statefulBool(vm.bar == 0), nil
		case "barstate.islast":
			return statefulBool(vm.bar == len(vm.candles)-1), nil
		case "barstate.isconfirmed", "barstate.ishistory":
			return statefulBool(true), nil
		case "barstate.isrealtime":
			return statefulBool(false), nil
		case "syminfo.tickerid":
			return statefulString(strings.TrimSpace(vm.request.Symbol)), nil
		case "syminfo.type":
			if kind := strings.TrimSpace(vm.request.SymbolType); kind != "" {
				return statefulString(kind), nil
			}
			return statefulString("forex"), nil
		case "syminfo.mintick":
			if vm.request.Mintick > 0 {
				return statefulNumber(vm.request.Mintick), nil
			}
			return statefulNumber(inferMintick(vm.candles)), nil
		case "syminfo.timezone":
			if timezone := strings.TrimSpace(vm.request.Timezone); timezone != "" {
				return statefulString(timezone), nil
			}
			return statefulString("UTC"), nil
		}
		if identifier.name == "xloc" || identifier.name == "position" || identifier.name == "size" || identifier.name == "format" || identifier.name == "line" || identifier.name == "box" || identifier.name == "label" || identifier.name == "plot" || identifier.name == "shape" || identifier.name == "location" || identifier.name == "extend" {
			return statefulString(qualified), nil
		}
	}
	receiver, err := vm.evaluate(expression.receiver, scope)
	if err != nil {
		return statefulNA(), err
	}
	if receiver.kind == statefulValueRecord && receiver.record != nil {
		if field, ok := receiver.record.fields[expression.name]; ok {
			return cloneStatefulValue(field), nil
		}
		return statefulNA(), fmt.Errorf("type %s has no field %s", receiver.record.typeName, expression.name)
	}
	if receiver.kind == statefulValueString {
		return statefulString(receiver.text + "." + expression.name), nil
	}
	return statefulNA(), fmt.Errorf("cannot access field %s", expression.name)
}

func (vm *statefulVM) evaluateIndex(expression *statefulIndexExpr, scope *statefulScope) (statefulValue, error) {
	indexValue, err := vm.evaluate(expression.index, scope)
	if err != nil {
		return statefulNA(), err
	}
	offset := int(math.Max(0, math.Round(statefulNumeric(indexValue))))
	if identifier, ok := expression.receiver.(*statefulIdentifierExpr); ok {
		name := identifier.name
		if cell, exists := scope.lookup(name); exists {
			if offset == 0 {
				return cloneStatefulValue(cell.value), nil
			}
			at := len(cell.history) - offset
			if at >= 0 && at < len(cell.history) {
				return cloneStatefulValue(cell.history[at]), nil
			}
			return statefulNA(), nil
		}
		at := vm.bar - offset
		if at < 0 || at >= len(vm.candles) {
			return statefulNA(), nil
		}
		candle := vm.candles[at]
		switch name {
		case "open":
			return statefulNumber(candle.Open), nil
		case "high":
			return statefulNumber(candle.High), nil
		case "low":
			return statefulNumber(candle.Low), nil
		case "close":
			return statefulNumber(candle.Close), nil
		case "volume":
			return statefulNumber(candle.Volume), nil
		case "time":
			return statefulNumber(float64(candle.Time)), nil
		}
	}
	receiver, err := vm.evaluate(expression.receiver, scope)
	if err != nil {
		return statefulNA(), err
	}
	if receiver.kind == statefulValueArray && receiver.array != nil && offset < len(receiver.array.values) {
		return cloneStatefulValue(receiver.array.values[offset]), nil
	}
	return statefulNA(), nil
}

func (vm *statefulVM) evaluateCall(call *statefulCallExpr, scope *statefulScope) (statefulValue, error) {
	name := statefulExpressionName(call.callee)
	if name == "request.security" {
		return vm.evaluateSecurity(call, scope)
	}
	if dot := strings.LastIndex(name, "."); dot > 0 && name[dot+1:] == "new" {
		if typeDef, ok := vm.program.types[name[:dot]]; ok {
			return vm.constructRecord(typeDef, call, scope)
		}
	}
	if field, ok := call.callee.(*statefulFieldExpr); ok {
		// Namespace calls (math.min, color.new, type.new, etc.) retain
		// their qualified name.  Calls on a runtime value use method
		// dispatch and never inspect the source formula.
		if identifier, direct := field.receiver.(*statefulIdentifierExpr); !direct || !statefulNamespace(identifier.name) {
			receiver, err := vm.evaluate(field.receiver, scope)
			if err != nil {
				return statefulNA(), err
			}
			return vm.evaluateMethod(call, field.name, receiver, scope)
		}
	}
	if function, ok := vm.program.functions[name]; ok {
		return vm.callFunction(function, call, scope, nil)
	}
	if value, handled, err := vm.evaluateCollectionNamespaceCall(name, call, scope); handled {
		return value, err
	}
	if value, handled, err := vm.evaluateNumericBuiltinCall(name, call, scope); handled {
		return value, err
	}
	if value, handled, err := vm.evaluateSeriesBuiltinCall(name, call, scope); handled {
		return value, err
	}
	if value, handled, err := vm.evaluateValueBuiltinCall(name, call, scope); handled {
		return value, err
	}
	if value, handled, err := vm.evaluateObjectBuiltinCall(name, call, scope); handled {
		return value, err
	}
	return statefulNA(), fmt.Errorf("unsupported call %s()", name)
}

// evaluateCollectionNamespaceCall handles input()/array/map/matrix construction
// and the array.*, map.*, matrix.* namespace methods that are rewritten into
// receiver method calls before dispatch.
func (vm *statefulVM) evaluateCollectionNamespaceCall(name string, call *statefulCallExpr, scope *statefulScope) (statefulValue, bool, error) {
	for _, namespace := range []string{"array.", "map.", "matrix."} {
		if strings.HasPrefix(name, namespace) &&
			name != namespace+"new" && name != "array.from" &&
			!strings.HasPrefix(name, "array.new_") {
			receiver, err := vm.callArgument(call, scope, "", 0)
			if err != nil {
				return statefulNA(), true, err
			}
			methodCall := *call
			methodCall.arguments = append([]statefulCallArgument(nil), call.arguments[1:]...)
			return handledCall(vm.evaluateMethod(&methodCall, strings.TrimPrefix(name, namespace), receiver, scope))
		}
	}
	switch name {
	case "input", "input.int", "input.float", "input.bool", "input.color", "input.string", "input.timeframe", "input.source", "input.symbol", "input.session", "input.text_area":
		return handledCall(vm.evaluateInput(name, call, scope))
	case "array.new", "array.new_float", "array.new_int", "array.new_bool", "array.new_string", "array.new_color", "array.new_line", "array.new_box", "array.new_label":
		return handledCall(vm.constructArray(call, scope))
	case "array.from":
		return handledCall(vm.constructArrayFrom(call, scope))
	case "map.new":
		return vm.constructMap(call), true, nil
	case "matrix.new":
		return handledCall(vm.constructMatrix(call, scope))
	}
	return statefulNA(), false, nil
}

// evaluateNumericBuiltinCall handles math.* arithmetic, the numeric casts and the
// boolean/string casts that take a single positional argument.
func (vm *statefulVM) evaluateNumericBuiltinCall(name string, call *statefulCallExpr, scope *statefulScope) (statefulValue, bool, error) {
	switch name {
	case "math.min", "min":
		return handledCall(vm.numericReduce(call, scope, math.Min))
	case "math.max", "max":
		return handledCall(vm.numericReduce(call, scope, math.Max))
	case "math.abs", "abs":
		value, err := vm.callArgument(call, scope, "", 0)
		if err != nil {
			return statefulNA(), true, err
		}
		return statefulNumber(math.Abs(statefulNumeric(value))), true, nil
	case "math.exp", "exp":
		return handledCall(vm.numericUnary(call, scope, math.Exp))
	case "math.sin", "sin":
		return handledCall(vm.numericUnary(call, scope, math.Sin))
	case "math.cos", "cos":
		return handledCall(vm.numericUnary(call, scope, math.Cos))
	case "math.tan", "tan":
		return handledCall(vm.numericUnary(call, scope, math.Tan))
	case "math.asin":
		return handledCall(vm.numericUnary(call, scope, math.Asin))
	case "math.acos":
		return handledCall(vm.numericUnary(call, scope, math.Acos))
	case "math.atan":
		return handledCall(vm.numericUnary(call, scope, math.Atan))
	case "math.sqrt", "sqrt":
		return handledCall(vm.numericUnary(call, scope, math.Sqrt))
	case "math.log":
		return handledCall(vm.numericUnary(call, scope, math.Log))
	case "math.log10":
		return handledCall(vm.numericUnary(call, scope, math.Log10))
	case "math.round", "round":
		return handledCall(vm.numericUnary(call, scope, math.Round))
	case "math.floor", "floor":
		return handledCall(vm.numericUnary(call, scope, math.Floor))
	case "math.ceil":
		return handledCall(vm.numericUnary(call, scope, math.Ceil))
	case "math.sign":
		return handledCall(vm.numericUnary(call, scope, func(value float64) float64 {
			switch {
			case value > 0:
				return 1
			case value < 0:
				return -1
			default:
				return 0
			}
		}))
	case "math.pow":
		return handledCall(vm.numericBinary(call, scope, math.Pow))
	case "math.avg":
		return handledCall(vm.numericAverage(call, scope))
	case "int":
		return handledCall(vm.numericUnary(call, scope, math.Trunc))
	case "float":
		return handledCall(vm.numericUnary(call, scope, func(value float64) float64 { return value }))
	case "bool":
		value, err := vm.callArgument(call, scope, "", 0)
		if err != nil {
			return statefulNA(), true, err
		}
		return statefulBool(statefulTruthy(value)), true, nil
	case "string":
		value, err := vm.callArgument(call, scope, "", 0)
		if err != nil {
			return statefulNA(), true, err
		}
		return statefulString(statefulValueText(value, "")), true, nil
	}
	return statefulNA(), false, nil
}

// evaluateSeriesBuiltinCall routes the ta.* stateful family and the remaining
// stateful helpers (math.sum, valuewhen, cum, pivots) to their implementations.
func (vm *statefulVM) evaluateSeriesBuiltinCall(name string, call *statefulCallExpr, scope *statefulScope) (statefulValue, bool, error) {
	switch name {
	case "ta.sma", "sma", "ta.ema", "ema", "ta.rma", "rma", "ta.wma", "wma", "ta.vwma", "vwma":
		return handledCall(vm.evaluateMovingAverage(name, call, scope))
	case "ta.change", "change", "ta.mom", "mom",
		"ta.highest", "highest", "ta.lowest", "lowest",
		"ta.highestbars", "highestbars", "ta.lowestbars", "lowestbars",
		"ta.barssince", "barssince", "ta.cross", "cross",
		"ta.crossover", "crossover", "ta.crossunder", "crossunder",
		"ta.rising", "rising", "ta.falling", "falling",
		"ta.dev", "dev", "ta.stdev", "stdev", "ta.variance", "variance",
		"ta.range", "range", "ta.roc", "roc", "ta.rsi", "rsi",
		"ta.atr", "atr", "ta.tr", "tr", "ta.hma", "hma",
		"ta.bb", "bb", "ta.bbw", "bbw", "ta.macd", "macd",
		"ta.vwap", "vwap", "ta.vwap_stdev", "vwap_stdev",
		"ta.median", "median",
		"ta.percentile_linear_interpolation", "percentile_linear_interpolation",
		"ta.percentile_nearest_rank", "percentile_nearest_rank",
		"ta.linreg", "linreg", "ta.correlation", "correlation":
		return handledCall(vm.evaluateTAFunction(name, call, scope))
	case "math.sum":
		return handledCall(vm.evaluateRollingSum(call, scope))
	case "ta.valuewhen", "valuewhen":
		return handledCall(vm.evaluateValueWhen(call, scope))
	case "ta.cum", "cum":
		value, err := vm.callArgument(call, scope, "", 0)
		if err != nil {
			return statefulNA(), true, err
		}
		point := statefulNumeric(value)
		if statefulUsable(point) {
			vm.cumulativeCalls[statefulCallSite{call: call, scope: scope}] += point
		}
		return statefulNumber(vm.cumulativeCalls[statefulCallSite{call: call, scope: scope}]), true, nil
	case "ta.pivothigh", "pivothigh":
		return handledCall(vm.evaluatePivot(call, scope, "high"))
	case "ta.pivotlow", "pivotlow":
		return handledCall(vm.evaluatePivot(call, scope, "low"))
	}
	return statefulNA(), false, nil
}

// evaluateValueBuiltinCall handles color/string/na/nz value helpers.
func (vm *statefulVM) evaluateValueBuiltinCall(name string, call *statefulCallExpr, scope *statefulScope) (statefulValue, bool, error) {
	switch name {
	case "color.new":
		return handledCall(vm.colorNew(call, scope))
	case "color":
		// Pine permits an explicit color cast, including color(na).  The
		// latter must remain `na` so drawing constructors can distinguish an
		// omitted/transparent color from a literal fallback.
		value, err := vm.callArgument(call, scope, "", 0)
		if err != nil {
			return statefulNA(), true, err
		}
		if value.kind == statefulValueNA || value.kind == statefulValueNumber && !statefulUsable(value.number) {
			return statefulNA(), true, nil
		}
		if color := statefulColorText(value); color != "" {
			return statefulColor(color), true, nil
		}
		return statefulColor(statefulValueText(value, "")), true, nil
	case "color.r", "color.g", "color.b":
		return handledCall(vm.colorComponent(name, call, scope))
	case "color.rgb":
		return handledCall(vm.colorRGB(call, scope))
	case "str.tostring":
		value, err := vm.callArgument(call, scope, "", 0)
		if err != nil {
			return statefulNA(), true, err
		}
		format := ""
		if len(call.arguments) > 1 {
			formatValue, err := vm.evaluate(call.arguments[1].expression, scope)
			if err != nil {
				return statefulNA(), true, err
			}
			format = statefulValueText(formatValue, "")
		}
		return statefulString(statefulValueText(value, format)), true, nil
	case "str.length", "str.lower", "str.upper", "str.trim",
		"str.contains", "str.startswith", "str.endswith",
		"str.replace_all", "str.substring", "str.pos", "str.repeat", "str.format":
		return handledCall(vm.evaluateStringFunction(name, call, scope))
	case "na":
		if len(call.arguments) == 0 {
			return statefulBool(true), true, nil
		}
		value, err := vm.evaluate(call.arguments[0].expression, scope)
		if err != nil {
			return statefulNA(), true, err
		}
		return statefulBool(value.kind == statefulValueNA || value.kind == statefulValueNumber && !statefulUsable(value.number)), true, nil
	case "nz":
		value, err := vm.callArgument(call, scope, "", 0)
		if err != nil {
			return statefulNA(), true, err
		}
		if value.kind != statefulValueNA && !(value.kind == statefulValueNumber && !statefulUsable(value.number)) {
			return value, true, nil
		}
		if len(call.arguments) > 1 {
			return handledCall(vm.evaluate(call.arguments[1].expression, scope))
		}
		return statefulNumber(0), true, nil
	}
	return statefulNA(), false, nil
}

// evaluateObjectBuiltinCall handles drawing-object constructors, table calls and
// the output calls (plot/fill/alertcondition).
func (vm *statefulVM) evaluateObjectBuiltinCall(name string, call *statefulCallExpr, scope *statefulScope) (statefulValue, bool, error) {
	switch name {
	case "box.new":
		return handledCall(vm.constructBox(call, scope))
	case "line.new":
		return handledCall(vm.constructLine(call, scope))
	case "line.get_x2":
		return handledCall(vm.lineCoordinate(call, scope, "x2"))
	case "line.set_x2":
		return handledCall(vm.setLineCoordinate(call, scope, "x2"))
	case "label.new":
		return handledCall(vm.constructLabel(call, scope))
	case "table.new":
		return handledCall(vm.constructTable(call, scope))
	case "plot":
		return handledCall(vm.evaluatePlot(call, scope))
	case "plotshape", "plotchar", "plotarrow":
		return handledCall(vm.evaluatePlotMarker(name, call, scope))
	case "fill":
		return handledCall(vm.evaluateFill(call, scope))
	case "alertcondition":
		return statefulNA(), true, nil
	}
	return statefulNA(), false, nil
}

func statefulNamespace(name string) bool {
	switch name {
	case "input", "array", "map", "matrix", "math", "ta", "color", "str", "request", "box", "line", "label", "table", "plot", "shape", "location", "extend":
		return true
	default:
		return false
	}
}

func (vm *statefulVM) evaluateMethod(call *statefulCallExpr, name string, receiver statefulValue, scope *statefulScope) (statefulValue, error) {
	if receiver.kind == statefulValueArray && receiver.array != nil {
		if value, handled, err := vm.evaluateArrayAccessMethod(call, name, receiver.array, scope); handled {
			return value, err
		}
		if value, handled, err := vm.evaluateArrayQueryMethod(call, name, receiver.array, scope); handled {
			return value, err
		}
	}
	if receiver.kind == statefulValueMap && receiver.mapData != nil {
		return vm.evaluateMapMethod(call, name, receiver.mapData, scope)
	}
	if receiver.kind == statefulValueMatrix && receiver.matrix != nil {
		return vm.evaluateMatrixMethod(call, name, receiver.matrix, scope)
	}
	if receiver.kind == statefulValueObject && receiver.object != nil {
		if value, handled, err := vm.evaluateObjectMethod(call, name, receiver, scope); handled {
			return value, err
		}
	}
	if function, ok := vm.program.methods[name]; ok {
		return vm.callFunction(function, call, scope, &receiver)
	}
	return statefulNA(), fmt.Errorf("unsupported method %s()", name)
}

// evaluateArrayAccessMethod handles the array.* element access and mutation
// methods that read or change the receiver array in place.
func (vm *statefulVM) evaluateArrayAccessMethod(call *statefulCallExpr, name string, array *statefulArray, scope *statefulScope) (statefulValue, bool, error) {
	switch name {
	case "size":
		return statefulNumber(float64(len(array.values))), true, nil
	case "get":
		index, err := vm.methodIndex(call, scope)
		if err != nil {
			return statefulNA(), true, err
		}
		if index < 0 || index >= len(array.values) {
			return statefulNA(), true, fmt.Errorf("array index %d out of bounds", index)
		}
		return cloneStatefulValue(array.values[index]), true, nil
	case "set":
		index, err := vm.methodIndex(call, scope)
		if err != nil {
			return statefulNA(), true, err
		}
		if index < 0 || index >= len(array.values) {
			return statefulNA(), true, fmt.Errorf("array index %d out of bounds", index)
		}
		value, err := vm.callArgument(call, scope, "", 1)
		if err != nil {
			return statefulNA(), true, err
		}
		array.values[index] = cloneStatefulValue(value)
		return statefulNA(), true, nil
	case "first":
		if len(array.values) == 0 {
			return statefulNA(), true, fmt.Errorf("array is empty")
		}
		return cloneStatefulValue(array.values[0]), true, nil
	case "last":
		if len(array.values) == 0 {
			return statefulNA(), true, fmt.Errorf("array is empty")
		}
		return cloneStatefulValue(array.values[len(array.values)-1]), true, nil
	case "pop":
		if len(array.values) == 0 {
			return statefulNA(), true, fmt.Errorf("array is empty")
		}
		last := array.values[len(array.values)-1]
		array.values = array.values[:len(array.values)-1]
		return last, true, nil
	case "shift":
		if len(array.values) == 0 {
			return statefulNA(), true, fmt.Errorf("array is empty")
		}
		first := array.values[0]
		array.values = array.values[1:]
		return first, true, nil
	case "remove":
		index, err := vm.methodIndex(call, scope)
		if err != nil {
			return statefulNA(), true, err
		}
		if index < 0 || index >= len(array.values) {
			return statefulNA(), true, fmt.Errorf("array index %d out of bounds", index)
		}
		removed := array.values[index]
		array.values = append(array.values[:index], array.values[index+1:]...)
		return removed, true, nil
	case "unshift":
		value, err := vm.callArgument(call, scope, "", 0)
		if err != nil {
			return statefulNA(), true, err
		}
		array.values = append([]statefulValue{cloneStatefulValue(value)}, array.values...)
		return statefulNA(), true, nil
	case "insert":
		index, err := vm.methodIndex(call, scope)
		if err != nil {
			return statefulNA(), true, err
		}
		if index < 0 || index > len(array.values) {
			return statefulNA(), true, fmt.Errorf("array index %d out of bounds", index)
		}
		value, err := vm.callArgument(call, scope, "", 1)
		if err != nil {
			return statefulNA(), true, err
		}
		array.values = append(array.values, statefulNA())
		copy(array.values[index+1:], array.values[index:])
		array.values[index] = cloneStatefulValue(value)
		return statefulNA(), true, nil
	case "push":
		value, err := vm.callArgument(call, scope, "", 0)
		if err != nil {
			return statefulNA(), true, err
		}
		array.values = append(array.values, cloneStatefulValue(value))
		return statefulNA(), true, nil
	case "clear":
		array.values = nil
		return statefulNA(), true, nil
	}
	return statefulNA(), false, nil
}

// evaluateArrayQueryMethod handles the read-only array.* helpers: search, copy,
// reversal, concatenation and the numeric aggregates.
func (vm *statefulVM) evaluateArrayQueryMethod(call *statefulCallExpr, name string, array *statefulArray, scope *statefulScope) (statefulValue, bool, error) {
	switch name {
	case "includes":
		value, err := vm.callArgument(call, scope, "", 0)
		if err != nil {
			return statefulNA(), true, err
		}
		return statefulBool(statefulArrayIndex(array, value, false) >= 0), true, nil
	case "indexof":
		value, err := vm.callArgument(call, scope, "", 0)
		if err != nil {
			return statefulNA(), true, err
		}
		return statefulNumber(float64(statefulArrayIndex(array, value, false))), true, nil
	case "lastindexof":
		value, err := vm.callArgument(call, scope, "", 0)
		if err != nil {
			return statefulNA(), true, err
		}
		return statefulNumber(float64(statefulArrayIndex(array, value, true))), true, nil
	case "copy":
		values := make([]statefulValue, len(array.values))
		for index := range array.values {
			values[index] = cloneStatefulValue(array.values[index])
		}
		return statefulValue{kind: statefulValueArray, array: &statefulArray{elementType: array.elementType, values: values}}, true, nil
	case "reverse":
		for left, right := 0, len(array.values)-1; left < right; left, right = left+1, right-1 {
			array.values[left], array.values[right] = array.values[right], array.values[left]
		}
		return statefulNA(), true, nil
	case "concat":
		other, err := vm.callArgument(call, scope, "", 0)
		if err != nil {
			return statefulNA(), true, err
		}
		if other.kind != statefulValueArray || other.array == nil {
			return statefulNA(), true, fmt.Errorf("array.concat() expects an array")
		}
		for _, value := range other.array.values {
			array.values = append(array.values, cloneStatefulValue(value))
		}
		return statefulValue{kind: statefulValueArray, array: array}, true, nil
	case "sum", "avg", "min", "max":
		return handledCall(statefulArrayAggregate(array, name))
	}
	return statefulNA(), false, nil
}

// evaluateObjectMethod handles the object lifecycle helpers: object.delete() and
// the table cell read.
func (vm *statefulVM) evaluateObjectMethod(call *statefulCallExpr, name string, receiver statefulValue, scope *statefulScope) (statefulValue, bool, error) {
	object := receiver.object
	switch name {
	case "delete":
		object.deleted = true
		return statefulNA(), true, nil
	case "cell":
		if object.kind != statefulTableObject {
			return statefulNA(), true, fmt.Errorf("cell() receiver is not a table")
		}
		return handledCall(vm.evaluateTableCell(object, call, scope))
	}
	return statefulNA(), false, nil
}

func (vm *statefulVM) methodIndex(call *statefulCallExpr, scope *statefulScope) (int, error) {
	value, err := vm.callArgument(call, scope, "", 0)
	if err != nil {
		return 0, err
	}
	point := statefulNumeric(value)
	if !statefulUsable(point) {
		return 0, fmt.Errorf("array index is na")
	}
	return int(math.Round(point)), nil
}

func (vm *statefulVM) callFunction(function *statefulFunction, call *statefulCallExpr, caller *statefulScope, receiver *statefulValue) (statefulValue, error) {
	site := statefulCallSite{call: call, scope: caller}
	persistent := vm.functionState[site]
	if persistent == nil {
		persistent = newStatefulScope(vm.global)
		vm.functionState[site] = persistent
	}
	local := persistent
	vm.functionLastBar[site] = vm.bar
	argumentIndex := 0
	for index, parameter := range function.parameters {
		var value statefulValue
		if receiver != nil && index == 0 {
			value = cloneStatefulValue(*receiver)
		} else if argumentIndex < len(call.arguments) {
			evaluated, err := vm.evaluate(call.arguments[argumentIndex].expression, caller)
			if err != nil {
				return statefulNA(), err
			}
			value = evaluated
			argumentIndex++
		} else {
			value = statefulNA()
		}
		cell := local.ensure(parameter)
		cell.value, cell.initialized = cloneStatefulValue(value), true
	}
	if function.inline != nil {
		return vm.evaluate(function.inline, local)
	}
	return vm.executeBlock(function.body, local)
}

// handledCall marks a two-value call result as handled by the current dispatch
// helper, so a switch case can forward it without introducing a temporary.
func handledCall(value statefulValue, err error) (statefulValue, bool, error) {
	return value, true, err
}
