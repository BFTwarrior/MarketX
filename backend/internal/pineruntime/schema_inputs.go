package pineruntime

import (
	"fmt"
	"math"
	"regexp"
	"strings"
)

func inputCallName(expression string) string {
	trimmed := strings.TrimSpace(expression)
	match := regexp.MustCompile(`^(input(?:\.[A-Za-z_]+)?)\s*\(`).FindStringSubmatch(trimmed)
	if len(match) == 0 {
		return ""
	}
	return match[1]
}

func inferInputKind(callName string, args callArguments, defaultExpression string) string {
	if strings.Contains(callName, ".") {
		switch strings.Split(callName, ".")[1] {
		case "int":
			return "int"
		case "float":
			return "float"
		case "bool":
			return "bool"
		case "color":
			return "color"
		case "source":
			return "source"
		case "timeframe":
			return "timeframe"
		case "string", "symbol", "session", "text_area":
			return "string"
		}
	}
	typeName := strings.TrimSpace(args.named["type"])
	if strings.HasSuffix(typeName, ".integer") || strings.HasSuffix(typeName, ".int") || typeName == "integer" {
		return "int"
	}
	if strings.HasSuffix(typeName, ".float") || typeName == "float" {
		return "float"
	}
	if strings.HasSuffix(typeName, ".bool") || typeName == "bool" {
		return "bool"
	}
	if strings.HasSuffix(typeName, ".color") || typeName == "color" {
		return "color"
	}
	if strings.HasSuffix(typeName, ".source") || typeName == "source" {
		return "source"
	}
	if strings.HasSuffix(typeName, ".string") || typeName == "string" {
		return "string"
	}
	def := strings.TrimSpace(defaultExpression)
	if _, ok := parseBoolLiteral(def); ok {
		return "bool"
	}
	if _, ok := parsePineColorLiteral(def); strings.HasPrefix(def, "color.") || ok {
		return "color"
	}
	if _, ok := unquote(def); ok {
		return "string"
	}
	switch strings.ToLower(def) {
	case "open", "high", "low", "close", "hl2", "hlc3", "ohlc4", "hlcc4", "volume":
		return "source"
	}
	if value, ok := parseNumberLiteral(def); ok {
		if math.Trunc(value) == value {
			return "int"
		}
		return "float"
	}
	return "string"
}

func inputDefaultValue(expression, kind string) InputValue {
	raw := strings.TrimSpace(expression)
	switch kind {
	case "bool":
		if value, ok := parseBoolLiteral(raw); ok {
			return value
		}
		return false
	case "int":
		if value, ok := parseNumberLiteral(raw); ok {
			return int(math.Round(value))
		}
		return 0
	case "float":
		if value, ok := parseNumberLiteral(raw); ok {
			return value
		}
		return float64(0)
	case "color":
		return resolveColor(raw, "#2962ff")
	case "source":
		if value, ok := unquote(raw); ok {
			return value
		}
		if raw == "" {
			return "close"
		}
		return raw
	default:
		if value, ok := unquote(raw); ok {
			return value
		}
		return raw
	}
}

func parseListLiteral(raw string) []InputValue {
	trimmed := strings.TrimSpace(raw)
	if !strings.HasPrefix(trimmed, "[") || !strings.HasSuffix(trimmed, "]") {
		return nil
	}
	values := []InputValue{}
	for _, part := range splitTopLevel(trimmed[1 : len(trimmed)-1]) {
		if value, ok := unquote(part); ok {
			values = append(values, value)
		} else if value, ok := parseBoolLiteral(part); ok {
			values = append(values, value)
		} else if value, ok := parseNumberLiteral(part); ok {
			values = append(values, value)
		} else if strings.TrimSpace(part) != "" {
			values = append(values, strings.TrimSpace(part))
		}
	}
	return values
}

func sourceInputOptions(defaultValue InputValue) []InputValue {
	defaults := []InputValue{"open", "high", "low", "close", "hl2", "hlc3", "ohlc4", "hlcc4", "volume"}
	value := fmt.Sprint(defaultValue)
	for _, item := range defaults {
		if item == value {
			return defaults
		}
	}
	return append([]InputValue{value}, defaults...)
}

func parseInputDefinition(key, expression string) (InputDefinition, bool) {
	callName := inputCallName(expression)
	if callName == "" {
		return InputDefinition{}, false
	}
	bodies := findCallBodies(strings.TrimSpace(expression), callName)
	if len(bodies) == 0 || strings.TrimSpace(expression) != callName+"("+bodies[0]+")" {
		return InputDefinition{}, false
	}
	args := parseCallArguments(bodies[0])
	defaultExpression := args.named["defval"]
	if defaultExpression == "" && len(args.positional) > 0 {
		defaultExpression = args.positional[0]
	}
	kind := inferInputKind(callName, args, defaultExpression)
	defaultValue := inputDefaultValue(defaultExpression, kind)
	options := parseListLiteral(args.named["options"])
	if len(options) == 0 && kind == "source" {
		options = sourceInputOptions(defaultValue)
	}
	title := key
	if value, ok := unquote(args.named["title"]); ok {
		title = value
	} else if len(args.positional) > 1 {
		if value, ok := unquote(args.positional[1]); ok {
			title = value
		}
	}
	def := InputDefinition{
		Key:          key,
		Title:        title,
		Kind:         kind,
		DefaultValue: defaultValue,
		Options:      options,
	}
	if value, ok := unquote(args.named["group"]); ok {
		def.Group = value
	}
	if value, ok := unquote(args.named["inline"]); ok {
		def.Inline = value
	}
	if value, ok := unquote(args.named["tooltip"]); ok {
		def.Tooltip = value
	}
	if value, ok := parseNumberLiteral(args.named["minval"]); ok {
		def.Min = &value
	}
	if value, ok := parseNumberLiteral(args.named["maxval"]); ok {
		def.Max = &value
	}
	if value, ok := parseNumberLiteral(args.named["step"]); ok {
		def.Step = &value
	}
	return def, true
}

func ExtractInputs(source string) []InputDefinition {
	cleaned := normalizeSource(source)
	defs := []InputDefinition{}
	seen := map[string]bool{}
	for _, line := range sourceLines(cleaned) {
		match := assignmentMatch(line.text)
		if len(match) == 0 {
			continue
		}
		if def, ok := parseInputDefinition(match[1], strings.TrimSpace(match[3])); ok && !seen[def.Key] {
			seen[def.Key] = true
			defs = append(defs, def)
		}
	}
	return defs
}
