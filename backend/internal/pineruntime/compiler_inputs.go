package pineruntime

import (
	"fmt"
	"strings"
)

func evaluateInputExpression(expression string, context *evalContext, variableName string) (pineValue, error) {
	trimmed := strings.TrimSpace(expression)
	callName := inputCallName(trimmed)
	if callName == "" {
		return pineValue{}, nil
	}
	bodies := findCallBodies(trimmed, callName)
	if len(bodies) == 0 || trimmed != callName+"("+bodies[0]+")" {
		return pineValue{}, nil
	}
	args := parseCallArguments(bodies[0])
	defaultExpression := args.named["defval"]
	if defaultExpression == "" && len(args.positional) > 0 {
		defaultExpression = args.positional[0]
	}
	if variableName != "" {
		if definition, ok := parseInputDefinition(variableName, trimmed); ok {
			if override, exists := context.inputOverrides[variableName]; exists {
				return inputOverrideValue(override, definition, context, defaultExpression)
			}
		}
	}
	if defaultExpression == "" {
		return numberValue(0), nil
	}
	return evaluateExpression(defaultExpression, context)
}

func inputOverrideValue(raw InputValue, definition InputDefinition, context *evalContext, defaultExpression string) (pineValue, error) {
	switch definition.Kind {
	case "bool":
		switch value := raw.(type) {
		case bool:
			return boolValue(value), nil
		case string:
			return boolValue(value == "true"), nil
		default:
			return boolValue(false), nil
		}
	case "int", "float":
		return numberValue(inputValueAsFloat(raw)), nil
	case "color":
		return colorValue(fmt.Sprint(raw)), nil
	case "source":
		sourceName := fmt.Sprint(raw)
		if sourceName == "" {
			sourceName = fmt.Sprint(definition.DefaultValue)
		}
		value, err := evaluateExpression(sourceName, context)
		if err == nil {
			return value, nil
		}
		if defaultExpression != "" {
			return evaluateExpression(defaultExpression, context)
		}
		return sourceSeries(context.candles, "close"), nil
	default:
		return stringValue(fmt.Sprint(raw)), nil
	}
}

func inputValueAsFloat(raw InputValue) float64 {
	switch value := raw.(type) {
	case float64:
		return value
	case float32:
		return float64(value)
	case int:
		return float64(value)
	case int64:
		return float64(value)
	case string:
		if parsed, ok := parseNumberLiteral(value); ok {
			return parsed
		}
	}
	return 0
}
