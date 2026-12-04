package pineruntime

import (
	"fmt"
	"math"
	"regexp"
	"strings"
)

var namedColors = map[string]string{
	"color.blue":    "#2196f3",
	"color.orange":  "#ff9800",
	"color.green":   "#4caf50",
	"color.red":     "#f44336",
	"color.purple":  "#9c27b0",
	"color.aqua":    "#00bcd4",
	"color.lime":    "#00e676",
	"color.fuchsia": "#e040fb",
	"color.maroon":  "#880e4f",
	"color.navy":    "#311b92",
	"color.olive":   "#808000",
	"color.teal":    "#00897b",
	"color.yellow":  "#fdd835",
	"color.white":   "#ffffff",
	"color.black":   "#000000",
	"color.gray":    "#787b86",
	"color.grey":    "#787b86",
	"color.silver":  "#b2b5be",
	"blue":          "#2196f3",
	"orange":        "#ff9800",
	"green":         "#4caf50",
	"red":           "#f44336",
	"purple":        "#9c27b0",
	"aqua":          "#00bcd4",
	"lime":          "#00e676",
	"fuchsia":       "#e040fb",
	"maroon":        "#880e4f",
	"navy":          "#311b92",
	"olive":         "#808000",
	"teal":          "#00897b",
	"yellow":        "#fdd835",
	"white":         "#ffffff",
	"black":         "#000000",
	"gray":          "#787b86",
	"grey":          "#787b86",
	"silver":        "#b2b5be",
}

var defaultColors = []string{
	"#2962ff",
	"#ff6d00",
	"#26a69a",
	"#ab47bc",
	"#00bcd4",
	"#ef5350",
}

func resolveColor(expression, fallback string) string {
	trimmed := strings.TrimSpace(expression)
	if trimmed == "" {
		return fallback
	}
	if literal, ok := parsePineColorLiteral(trimmed); ok {
		return literal
	}
	if color, ok := namedColors[trimmed]; ok {
		return color
	}
	if strings.HasPrefix(trimmed, "color.new(") {
		body := ""
		if bodies := findCallBodies(trimmed, "color.new"); len(bodies) > 0 {
			body = bodies[0]
		}
		if body != "" {
			args := parseCallArguments(body)
			base := ""
			if len(args.positional) > 0 {
				base = args.positional[0]
			}
			transp := args.named["transp"]
			if transp == "" && len(args.positional) > 1 {
				transp = args.positional[1]
			}
			color := resolveColor(base, fallback)
			if value, ok := parseNumberLiteral(transp); ok {
				return withTransparency(color, value)
			}
			return color
		}
	}
	return fallback
}

func withTransparency(color string, transparency float64) string {
	literal, ok := parsePineColorLiteral(color)
	if !ok {
		return color
	}
	alpha := 1 - math.Max(0, math.Min(100, transparency))/100
	return fmt.Sprintf("rgba(%d, %d, %d, %.3f)", hexPair(literal[1:3]), hexPair(literal[3:5]), hexPair(literal[5:7]), alpha)
}

func hexPair(input string) int {
	value, _ := parseIntBase(input, 16)
	return int(value)
}

func parseIntBase(input string, base int) (int64, error) {
	var out int64
	for _, ch := range input {
		var digit int64
		switch {
		case ch >= '0' && ch <= '9':
			digit = int64(ch - '0')
		case ch >= 'a' && ch <= 'f':
			digit = int64(ch-'a') + 10
		case ch >= 'A' && ch <= 'F':
			digit = int64(ch-'A') + 10
		default:
			return 0, fmt.Errorf("invalid digit")
		}
		if digit >= int64(base) {
			return 0, fmt.Errorf("invalid digit")
		}
		out = out*int64(base) + digit
	}
	return out, nil
}

func sourceAssignmentExpressions(cleaned string) map[string]string {
	assignments := map[string]string{}
	for _, line := range sourceLines(cleaned) {
		match := assignmentMatch(line.text)
		if len(match) == 0 {
			continue
		}
		assignments[match[1]] = strings.TrimSpace(match[3])
	}
	return assignments
}

var colorSeriesDependencyPattern = regexp.MustCompile(
	`(?i)(?:^|[^A-Za-z0-9_.])(?:open|high|low|close|volume|time|bar_index|` +
		`hl2|hlc3|ohlc4|hlcc4|barstate\.[A-Za-z_]+|ta\.[A-Za-z_]+|request\.[A-Za-z_]+)(?:$|[^A-Za-z0-9_.])`,
)

var colorIdentifierPattern = regexp.MustCompile(`[A-Za-z_][A-Za-z0-9_]*`)

// A single Style color override cannot represent a Pine series-color palette.
// Detect series-dependent color expressions so the UI does not manufacture a
// fallback override that flattens all per-bar colors into one color.
func plotColorMayVary(cleaned, expression string) bool {
	assignments := sourceAssignmentExpressions(cleaned)
	var visit func(string, map[string]bool) bool
	visit = func(raw string, visiting map[string]bool) bool {
		text := strings.TrimSpace(raw)
		if text == "" {
			return false
		}
		if strings.Contains(text, "?") ||
			regexp.MustCompile(`(?i)^\s*if\b`).MatchString(text) ||
			colorSeriesDependencyPattern.MatchString(text) {
			return true
		}
		for _, identifier := range colorIdentifierPattern.FindAllString(text, -1) {
			if visiting[identifier] {
				continue
			}
			dependency, exists := assignments[identifier]
			if !exists {
				continue
			}
			next := make(map[string]bool, len(visiting)+1)
			for key, value := range visiting {
				next[key] = value
			}
			next[identifier] = true
			if visit(dependency, next) {
				return true
			}
		}
		return false
	}
	return visit(expression, map[string]bool{})
}
