package pineruntime

import (
	"fmt"
	"math"
	"regexp"
	"strings"
)

func readAssignments(cleaned string, context *evalContext, errors *[]RuntimeError) {
	lines := sourceLines(cleaned)
	for index := 0; index < len(lines); index++ {
		line := lines[index]
		text := line.text
		if text == "" ||
			strings.HasPrefix(text, "//@version") ||
			regexp.MustCompile(`^(indicator|study|strategy|plot|hline|fill|alertcondition)\s*\(`).MatchString(text) {
			continue
		}
		if match := functionDefinitionMatch(text); len(match) > 0 {
			expression := strings.TrimSpace(match[3])
			if expression == "" {
				parsed, end, err := parsePineFunctionBody(lines, index, line.indent)
				if err != nil {
					*errors = append(*errors, RuntimeError{Line: line.number, Message: err.Error()})
					continue
				}
				expression = parsed
				index = end - 1
			}
			context.functions[match[1]] = pineFunction{
				params:     functionParameterNames(match[2]),
				expression: expression,
			}
			continue
		}
		compound := compoundAssignmentMatch(text)
		match := compound
		if len(match) == 0 {
			match = assignmentMatch(text)
		}
		if len(match) == 0 {
			continue
		}
		name := match[1]
		expression := strings.TrimSpace(match[3])
		if len(compound) > 0 {
			expression = fmt.Sprintf("%s %s (%s)", name, compound[2], strings.TrimSpace(compound[3]))
		}
		if isDeclarationExpression(expression) {
			continue
		}
		if isPineIfExpressionStart(expression) {
			parsed, end, err := parsePineIfExpression(lines, index, line.indent, expression)
			if err != nil {
				*errors = append(*errors, RuntimeError{Line: line.number, Message: err.Error()})
				continue
			}
			expression = parsed
			index = end - 1
		}
		value, err := evaluateAssignmentValue(name, expression, context)
		if err != nil {
			*errors = append(*errors, RuntimeError{Line: line.number, Message: err.Error()})
			continue
		}
		context.variables[name] = value
		context.assignments = append(context.assignments, pineAssignment{name: name, expression: expression})
	}
}

func evaluateAssignmentValue(name string, expression string, context *evalContext) (pineValue, error) {
	value, err := evaluateInputExpression(expression, context, name)
	if err != nil {
		return pineValue{}, err
	}
	if value.kind == 0 && len(expression) > 0 && !isNumberZeroValue(value) {
		// no-op; see the non-input fallback below
	}
	if value.kind == 0 && value.number == 0 && !isInputExpression(expression) {
		if recursive, ok := evaluateRecursiveAssignment(name, expression, context); ok {
			return recursive, nil
		}
		if self, ok := evaluateSelfReferentialAssignment(name, expression, context); ok {
			return self, nil
		}
		return evaluateExpression(expression, context)
	}
	return value, nil
}

func isNumberZeroValue(value pineValue) bool {
	return value.kind == kindNumber && value.number == 0
}

func isDeclarationExpression(expression string) bool {
	return regexp.MustCompile(`^(plot|hline|fill|alertcondition|line\.new|box\.new|label\.new|table\.new|line\.set_|box\.set_|label\.set_|table\.cell)\s*\(`).MatchString(strings.TrimSpace(expression))
}

func isInputExpression(expression string) bool {
	return inputCallName(expression) != ""
}

func evaluateRecursiveAssignment(name, expression string, context *evalContext) (pineValue, bool) {
	escaped := regexp.QuoteMeta(name)
	prev := fmt.Sprintf(`nz\(\s*%s\[\s*1\s*\]\s*\)`, escaped)
	re := regexp.MustCompile(`^` + prev + `\s*\+\s*\((.+?)\s*-\s*` + prev + `\)\s*/\s*(.+)$`)
	match := re.FindStringSubmatch(expression)
	if len(match) == 0 {
		return pineValue{}, false
	}
	source, err := evaluateExpression(match[1], context)
	if err != nil {
		return pineValue{}, false
	}
	lengthValue, err := evaluateExpression(match[2], context)
	if err != nil {
		return pineValue{}, false
	}
	length := period(lengthValue)
	values := toSeries(source, len(context.candles))
	out := make([]float64, len(values))
	prevValue := float64(0)
	for i, point := range values {
		if !usable(point) {
			out[i] = math.NaN()
			continue
		}
		prevValue = prevValue + (point-prevValue)/float64(length)
		out[i] = prevValue
	}
	return seriesValue(out), true
}

func evaluateSelfReferentialAssignment(name, expression string, context *evalContext) (pineValue, bool) {
	re := regexp.MustCompile(`\b` + regexp.QuoteMeta(name) + `\s*\[\s*(\d+)\s*\]`)
	matches := re.FindAllStringSubmatch(expression, -1)
	if len(matches) == 0 {
		return pineValue{}, false
	}
	offsets := map[int]bool{}
	scalarExpression := expression
	for _, match := range matches {
		offset := int(inputValueAsFloat(match[1]))
		offsets[offset] = true
		scalarExpression = regexp.MustCompile(`\b`+regexp.QuoteMeta(name)+`\s*\[\s*`+regexp.QuoteMeta(match[1])+`\s*\]`).ReplaceAllString(scalarExpression, fmt.Sprintf("__%s_%d", name, offset))
	}
	out := []float64{}
	for i, candle := range context.candles {
		scalar := &evalContext{
			candles:        []Candle{candle},
			variables:      map[string]pineValue{},
			functions:      context.functions,
			inputOverrides: context.inputOverrides,
			symbol:         context.symbol,
		}
		for key, value := range context.variables {
			scalar.variables[key] = scalarValueAt(value, i, len(context.candles))
		}
		scalar.variables[name] = scalarValueAt(seriesValue(out), i, len(context.candles))
		for offset := range offsets {
			value := math.NaN()
			if i-offset >= 0 && i-offset < len(out) {
				value = out[i-offset]
			}
			scalar.variables[fmt.Sprintf("__%s_%d", name, offset)] = numberValue(value)
		}
		evaluated, err := evaluateExpression(scalarExpression, scalar)
		if err != nil {
			out = append(out, math.NaN())
			continue
		}
		point := getAt(evaluated, 0, 1)
		if usable(point) {
			out = append(out, point)
		} else {
			out = append(out, math.NaN())
		}
	}
	return seriesValue(out), true
}

func scalarValueAt(value pineValue, index int, length int) pineValue {
	if value.kind == kindSeries {
		return numberValue(getAt(value, index, length))
	}
	if value.kind == kindColorSeries {
		color := colorAt(value, index)
		if color == "" {
			return naNumber()
		}
		return colorValue(color)
	}
	return value
}
