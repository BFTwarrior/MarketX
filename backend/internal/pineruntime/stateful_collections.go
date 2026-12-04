package pineruntime

import (
	"fmt"
	"math"
	"strconv"
	"strings"
)

func (vm *statefulVM) constructRecord(typeDef *statefulType, call *statefulCallExpr, scope *statefulScope) (statefulValue, error) {
	record := &statefulRecord{typeName: typeDef.name, fields: map[string]statefulValue{}}
	fieldIndexes := make(map[string]int, len(typeDef.fields))
	for index, field := range typeDef.fields {
		fieldIndexes[field.name] = index
	}
	values := make([]statefulValue, len(typeDef.fields))
	assigned := make([]bool, len(typeDef.fields))
	nextPositional := 0
	namedSeen := false
	for _, argument := range call.arguments {
		fieldIndex := -1
		if argument.name == "" {
			if namedSeen {
				return statefulNA(), fmt.Errorf("%s.new() positional argument cannot follow a named argument", typeDef.name)
			}
			if nextPositional >= len(typeDef.fields) {
				return statefulNA(), fmt.Errorf("%s.new() received too many arguments", typeDef.name)
			}
			fieldIndex = nextPositional
			nextPositional++
		} else {
			namedSeen = true
			var exists bool
			fieldIndex, exists = fieldIndexes[argument.name]
			if !exists {
				return statefulNA(), fmt.Errorf("%s.new() has no field %q", typeDef.name, argument.name)
			}
		}
		if assigned[fieldIndex] {
			return statefulNA(), fmt.Errorf("%s.new() field %q was assigned more than once", typeDef.name, typeDef.fields[fieldIndex].name)
		}
		evaluated, err := vm.evaluate(argument.expression, scope)
		if err != nil {
			return statefulNA(), err
		}
		values[fieldIndex], assigned[fieldIndex] = evaluated, true
	}
	for index, field := range typeDef.fields {
		value := values[index]
		if !assigned[index] {
			value = statefulNA()
			if field.defaultExp != nil {
				evaluated, err := vm.evaluate(field.defaultExp, scope)
				if err != nil {
					return statefulNA(), err
				}
				value = evaluated
			}
		}
		record.fields[field.name] = cloneStatefulValue(value)
	}
	return statefulValue{kind: statefulValueRecord, record: record}, nil
}

func (vm *statefulVM) constructArray(call *statefulCallExpr, scope *statefulScope) (statefulValue, error) {
	size := 0
	if len(call.arguments) > 0 {
		value, err := vm.evaluate(call.arguments[0].expression, scope)
		if err != nil {
			return statefulNA(), err
		}
		size = int(math.Max(0, math.Round(statefulNumeric(value))))
	}
	initial := statefulNA()
	if len(call.arguments) > 1 {
		value, err := vm.evaluate(call.arguments[1].expression, scope)
		if err != nil {
			return statefulNA(), err
		}
		initial = value
	}
	values := make([]statefulValue, size)
	for index := range values {
		values[index] = cloneStatefulValue(initial)
	}
	return statefulValue{kind: statefulValueArray, array: &statefulArray{elementType: call.generic, values: values}}, nil
}

func (vm *statefulVM) constructArrayFrom(call *statefulCallExpr, scope *statefulScope) (statefulValue, error) {
	values := make([]statefulValue, 0, len(call.arguments))
	for _, argument := range call.arguments {
		value, err := vm.evaluate(argument.expression, scope)
		if err != nil {
			return statefulNA(), err
		}
		values = append(values, cloneStatefulValue(value))
	}
	return statefulValue{kind: statefulValueArray, array: &statefulArray{values: values}}, nil
}

func (vm *statefulVM) constructMap(call *statefulCallExpr) statefulValue {
	types := strings.SplitN(call.generic, ",", 2)
	keyType, valueType := "", ""
	if len(types) > 0 {
		keyType = types[0]
	}
	if len(types) > 1 {
		valueType = types[1]
	}
	return statefulValue{
		kind: statefulValueMap,
		mapData: &statefulMap{
			keyType:   keyType,
			valueType: valueType,
		},
	}
}

func (vm *statefulVM) constructMatrix(call *statefulCallExpr, scope *statefulScope) (statefulValue, error) {
	rowValue, err := vm.callArgument(call, scope, "rows", 0)
	if err != nil {
		return statefulNA(), err
	}
	columnValue, err := vm.callArgument(call, scope, "columns", 1)
	if err != nil {
		return statefulNA(), err
	}
	rows := int(math.Max(0, math.Round(statefulNumeric(rowValue))))
	columns := int(math.Max(0, math.Round(statefulNumeric(columnValue))))
	initial := statefulNA()
	if len(call.arguments) > 2 {
		initial, err = vm.callArgument(call, scope, "initial_value", 2)
		if err != nil {
			return statefulNA(), err
		}
	}
	values := make([][]statefulValue, rows)
	for row := range values {
		values[row] = make([]statefulValue, columns)
		for column := range values[row] {
			values[row][column] = cloneStatefulValue(initial)
		}
	}
	return statefulValue{
		kind:   statefulValueMatrix,
		matrix: &statefulMatrix{elementType: call.generic, rows: values},
	}, nil
}

func statefulArrayIndex(array *statefulArray, target statefulValue, reverse bool) int {
	if reverse {
		for index := len(array.values) - 1; index >= 0; index-- {
			if statefulEqual(array.values[index], target) {
				return index
			}
		}
		return -1
	}
	for index, value := range array.values {
		if statefulEqual(value, target) {
			return index
		}
	}
	return -1
}

func statefulArrayAggregate(array *statefulArray, operation string) (statefulValue, error) {
	if len(array.values) == 0 {
		return statefulNA(), nil
	}
	result := 0.0
	count := 0
	for _, value := range array.values {
		number := statefulNumeric(value)
		if !statefulUsable(number) {
			continue
		}
		if count == 0 || operation == "min" && number < result || operation == "max" && number > result {
			result = number
		} else if operation == "sum" || operation == "avg" {
			result += number
		}
		count++
	}
	if count == 0 {
		return statefulNA(), nil
	}
	if operation == "avg" {
		result /= float64(count)
	}
	return statefulNumber(result), nil
}

func statefulMapIndex(data *statefulMap, key statefulValue) int {
	for index, entry := range data.entries {
		if statefulEqual(entry.key, key) {
			return index
		}
	}
	return -1
}

func (vm *statefulVM) evaluateMapMethod(call *statefulCallExpr, name string, data *statefulMap, scope *statefulScope) (statefulValue, error) {
	switch name {
	case "size":
		return statefulNumber(float64(len(data.entries))), nil
	case "clear":
		data.entries = nil
		return statefulNA(), nil
	case "copy":
		copied := &statefulMap{keyType: data.keyType, valueType: data.valueType}
		for _, entry := range data.entries {
			copied.entries = append(copied.entries, statefulMapEntry{
				key: cloneStatefulValue(entry.key), value: cloneStatefulValue(entry.value),
			})
		}
		return statefulValue{kind: statefulValueMap, mapData: copied}, nil
	case "keys", "values":
		values := make([]statefulValue, 0, len(data.entries))
		for _, entry := range data.entries {
			if name == "keys" {
				values = append(values, cloneStatefulValue(entry.key))
			} else {
				values = append(values, cloneStatefulValue(entry.value))
			}
		}
		return statefulValue{kind: statefulValueArray, array: &statefulArray{values: values}}, nil
	}
	key, err := vm.callArgument(call, scope, "key", 0)
	if err != nil {
		return statefulNA(), err
	}
	index := statefulMapIndex(data, key)
	switch name {
	case "contains":
		return statefulBool(index >= 0), nil
	case "get":
		if index < 0 {
			return statefulNA(), nil
		}
		return cloneStatefulValue(data.entries[index].value), nil
	case "remove":
		if index < 0 {
			return statefulNA(), nil
		}
		removed := data.entries[index].value
		data.entries = append(data.entries[:index], data.entries[index+1:]...)
		return removed, nil
	case "put":
		value, err := vm.callArgument(call, scope, "value", 1)
		if err != nil {
			return statefulNA(), err
		}
		if index >= 0 {
			data.entries[index].value = cloneStatefulValue(value)
		} else {
			data.entries = append(data.entries, statefulMapEntry{
				key: cloneStatefulValue(key), value: cloneStatefulValue(value),
			})
		}
		return statefulNA(), nil
	default:
		return statefulNA(), fmt.Errorf("unsupported map method %s()", name)
	}
}

func statefulMatrixDimensions(matrix *statefulMatrix) (int, int) {
	rows := len(matrix.rows)
	if rows == 0 {
		return 0, 0
	}
	return rows, len(matrix.rows[0])
}

func (vm *statefulVM) evaluateMatrixMethod(call *statefulCallExpr, name string, matrix *statefulMatrix, scope *statefulScope) (statefulValue, error) {
	rows, columns := statefulMatrixDimensions(matrix)
	switch name {
	case "rows":
		return statefulNumber(float64(rows)), nil
	case "columns":
		return statefulNumber(float64(columns)), nil
	case "copy":
		copied := &statefulMatrix{elementType: matrix.elementType, rows: make([][]statefulValue, rows)}
		for row := range matrix.rows {
			copied.rows[row] = make([]statefulValue, len(matrix.rows[row]))
			for column := range matrix.rows[row] {
				copied.rows[row][column] = cloneStatefulValue(matrix.rows[row][column])
			}
		}
		return statefulValue{kind: statefulValueMatrix, matrix: copied}, nil
	case "transpose":
		transposed := &statefulMatrix{elementType: matrix.elementType, rows: make([][]statefulValue, columns)}
		for column := 0; column < columns; column++ {
			transposed.rows[column] = make([]statefulValue, rows)
			for row := 0; row < rows; row++ {
				transposed.rows[column][row] = cloneStatefulValue(matrix.rows[row][column])
			}
		}
		return statefulValue{kind: statefulValueMatrix, matrix: transposed}, nil
	case "fill":
		value, err := vm.callArgument(call, scope, "value", 0)
		if err != nil {
			return statefulNA(), err
		}
		for row := range matrix.rows {
			for column := range matrix.rows[row] {
				matrix.rows[row][column] = cloneStatefulValue(value)
			}
		}
		return statefulNA(), nil
	}
	rowValue, err := vm.callArgument(call, scope, "row", 0)
	if err != nil {
		return statefulNA(), err
	}
	columnValue, err := vm.callArgument(call, scope, "column", 1)
	if err != nil {
		return statefulNA(), err
	}
	row := int(math.Round(statefulNumeric(rowValue)))
	column := int(math.Round(statefulNumeric(columnValue)))
	if row < 0 || row >= rows || column < 0 || column >= columns {
		return statefulNA(), fmt.Errorf("matrix index [%d,%d] out of bounds", row, column)
	}
	switch name {
	case "get":
		return cloneStatefulValue(matrix.rows[row][column]), nil
	case "set":
		value, err := vm.callArgument(call, scope, "value", 2)
		if err != nil {
			return statefulNA(), err
		}
		matrix.rows[row][column] = cloneStatefulValue(value)
		return statefulNA(), nil
	default:
		return statefulNA(), fmt.Errorf("unsupported matrix method %s()", name)
	}
}

func (vm *statefulVM) evaluateInput(name string, call *statefulCallExpr, scope *statefulScope) (statefulValue, error) {
	if override, ok := vm.request.InputOverrides[vm.assigningName]; ok {
		switch name {
		case "input":
			defaultValue, err := vm.callArgument(call, scope, "defval", 0)
			if err != nil {
				return statefulNA(), err
			}
			return statefulInputOverride(override, defaultValue), nil
		case "input.bool":
			return statefulInputOverride(override, statefulBool(false)), nil
		case "input.int", "input.float":
			return statefulNumber(inputValueAsFloat(override)), nil
		case "input.color":
			return statefulColor(fmt.Sprint(override)), nil
		case "input.source":
			if vm.bar < 0 || vm.bar >= len(vm.candles) {
				return statefulNA(), nil
			}
			candle := vm.candles[vm.bar]
			switch strings.ToLower(strings.TrimSpace(fmt.Sprint(override))) {
			case "open":
				return statefulNumber(candle.Open), nil
			case "high":
				return statefulNumber(candle.High), nil
			case "low":
				return statefulNumber(candle.Low), nil
			case "close":
				return statefulNumber(candle.Close), nil
			case "hl2":
				return statefulNumber((candle.High + candle.Low) / 2), nil
			case "hlc3":
				return statefulNumber((candle.High + candle.Low + candle.Close) / 3), nil
			case "ohlc4":
				return statefulNumber((candle.Open + candle.High + candle.Low + candle.Close) / 4), nil
			case "hlcc4":
				return statefulNumber((candle.High + candle.Low + candle.Close*2) / 4), nil
			default:
				return statefulNA(), fmt.Errorf("unsupported input.source override %q", override)
			}
		default:
			return statefulString(fmt.Sprint(override)), nil
		}
	}
	return vm.callArgument(call, scope, "defval", 0)
}

// input() is type-inferred in Pine: its return type is the type of defval.
// Preserve that contract for overrides instead of inferring from JSON text
// formatting (where false would otherwise become the truthy string "false").
func statefulInputOverride(raw InputValue, declared statefulValue) statefulValue {
	switch declared.kind {
	case statefulValueBool:
		if value, ok := raw.(bool); ok {
			return statefulBool(value)
		}
		parsed, err := strconv.ParseBool(strings.TrimSpace(fmt.Sprint(raw)))
		return statefulBool(err == nil && parsed)
	case statefulValueNumber:
		return statefulNumber(inputValueAsFloat(raw))
	case statefulValueColor:
		return statefulColor(fmt.Sprint(raw))
	case statefulValueString:
		return statefulString(fmt.Sprint(raw))
	default:
		switch value := raw.(type) {
		case bool:
			return statefulBool(value)
		case string:
			return statefulString(value)
		default:
			if number, ok := runtimeNumericValue(raw); ok {
				return statefulNumber(number)
			}
			return statefulString(fmt.Sprint(raw))
		}
	}
}

func (vm *statefulVM) numericReduce(call *statefulCallExpr, scope *statefulScope, reducer func(float64, float64) float64) (statefulValue, error) {
	if len(call.arguments) == 0 {
		return statefulNA(), nil
	}
	result, err := vm.evaluate(call.arguments[0].expression, scope)
	if err != nil {
		return statefulNA(), err
	}
	point := statefulNumeric(result)
	if !statefulUsable(point) {
		return statefulNA(), nil
	}
	for _, argument := range call.arguments[1:] {
		value, err := vm.evaluate(argument.expression, scope)
		if err != nil {
			return statefulNA(), err
		}
		other := statefulNumeric(value)
		if !statefulUsable(other) {
			return statefulNA(), nil
		}
		point = reducer(point, other)
	}
	return statefulNumber(point), nil
}

func (vm *statefulVM) numericUnary(call *statefulCallExpr, scope *statefulScope, operation func(float64) float64) (statefulValue, error) {
	value, err := vm.callArgument(call, scope, "", 0)
	if err != nil {
		return statefulNA(), err
	}
	point := statefulNumeric(value)
	if !statefulUsable(point) {
		return statefulNA(), nil
	}
	return statefulNumber(operation(point)), nil
}

func (vm *statefulVM) numericBinary(call *statefulCallExpr, scope *statefulScope, operation func(float64, float64) float64) (statefulValue, error) {
	left, err := vm.callArgument(call, scope, "", 0)
	if err != nil {
		return statefulNA(), err
	}
	right, err := vm.callArgument(call, scope, "", 1)
	if err != nil {
		return statefulNA(), err
	}
	a, b := statefulNumeric(left), statefulNumeric(right)
	if !statefulUsable(a) || !statefulUsable(b) {
		return statefulNA(), nil
	}
	return statefulNumber(operation(a, b)), nil
}

func (vm *statefulVM) numericAverage(call *statefulCallExpr, scope *statefulScope) (statefulValue, error) {
	if len(call.arguments) == 0 {
		return statefulNA(), nil
	}
	total := 0.0
	for _, argument := range call.arguments {
		value, err := vm.evaluate(argument.expression, scope)
		if err != nil {
			return statefulNA(), err
		}
		number := statefulNumeric(value)
		if !statefulUsable(number) {
			return statefulNA(), nil
		}
		total += number
	}
	return statefulNumber(total / float64(len(call.arguments))), nil
}

