package pineruntime

import (
	"fmt"
	"math"
	"regexp"
	"strings"
)

func styleKey(target, id string) string {
	return target + ":" + id
}

func styleFieldKey(key, field string) string {
	return key + "." + field
}

func lineStyle(expression string) int {
	key := strings.ToLower(strings.TrimSpace(expression))
	for _, prefix := range []string{"plot.style_", "line.style_", "hline.style_"} {
		key = strings.TrimPrefix(key, prefix)
	}
	switch key {
	case "dotted":
		return 1
	case "dashed":
		return 2
	case "large_dashed":
		return 3
	case "sparse_dotted":
		return 4
	default:
		return 0
	}
}

func lineWidth(expression string, fallback int) int {
	value, ok := parseNumberLiteral(expression)
	if !ok {
		return fallback
	}
	return int(math.Max(1, math.Min(4, math.Round(value))))
}

func plotType(expression string) string {
	key := strings.ToLower(strings.TrimSpace(expression))
	if strings.Contains(key, "columns") || strings.Contains(key, "histogram") {
		return "histogram"
	}
	return "line"
}

func plotLineBreak(expression string) bool {
	key := strings.ToLower(strings.TrimSpace(expression))
	return key == "linebr" ||
		strings.HasSuffix(key, ".linebr") ||
		strings.HasSuffix(key, ".style_linebr")
}

func visualEditable(args callArguments) bool {
	raw := strings.TrimSpace(args.named["editable"])
	if raw == "" {
		return true
	}
	editable, ok := parseBoolLiteral(raw)
	return !ok || editable
}

func hlineVariableName(line string) string {
	match := regexp.MustCompile(`^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*hline\s*\(`).FindStringSubmatch(line)
	if len(match) == 0 {
		return ""
	}
	return match[1]
}

func intPtr(value int) *int { return &value }

func schemaColorContext(cleaned string) *evalContext {
	context := &evalContext{
		candles: []Candle{{
			Time: 1, Open: 1, High: 1, Low: 1, Close: 1, Volume: 1,
		}},
		variables: map[string]pineValue{},
		functions: map[string]pineFunction{},
		symbol:    pineSymbolInfo{kind: "forex", mintick: 0.00001, timezone: "UTC"},
	}
	errors := []RuntimeError{}
	readAssignments(cleaned, context, &errors)
	return context
}

func schemaDefaultColor(context *evalContext, expression, fallback string) string {
	color, _ := resolvePlotColor(expression, context, fallback)
	return color
}

func ExtractStyles(source string) []StyleDefinition {
	cleaned := normalizeSource(source)
	colorContext := schemaColorContext(cleaned)
	defs := extractPlotStyleDefinitions(cleaned, colorContext)
	defs = append(defs, extractHlineStyleDefinitions(cleaned, colorContext, len(defs))...)
	defs = append(defs, extractFillStyleDefinitions(cleaned, colorContext)...)
	defs = append(defs, extractDrawingStyleDefinitions(sourceLines(cleaned), colorContext, len(defs))...)
	return defs
}

// extractPlotStyleDefinitions reads every plot() call in source order.
func extractPlotStyleDefinitions(cleaned string, colorContext *evalContext) []StyleDefinition {
	defs := []StyleDefinition{}
	for index, body := range findCallBodies(cleaned, "plot") {
		args := parseCallArguments(body)
		title := fmt.Sprintf("Plot %d", index+1)
		if value, ok := unquote(args.named["title"]); ok {
			title = value
		} else if len(args.positional) > 1 {
			if value, ok := unquote(args.positional[1]); ok {
				title = value
			}
		}
		colorExpr := args.named["color"]
		if colorExpr == "" && len(args.positional) > 2 {
			colorExpr = args.positional[2]
		}
		widthExpr := args.named["linewidth"]
		if widthExpr == "" && len(args.positional) > 3 {
			widthExpr = args.positional[3]
		}
		styleExpr := args.named["style"]
		if styleExpr == "" && len(args.positional) > 4 {
			styleExpr = args.positional[4]
		}
		pt := plotType(styleExpr)
		editable := visualEditable(args)
		defs = append(defs, StyleDefinition{
			Key:               styleKey("plot", fmt.Sprint(index+1)),
			Title:             title,
			Target:            "plot",
			Group:             "Plots",
			DefaultVisible:    true,
			DefaultColor:      schemaDefaultColor(colorContext, colorExpr, defaultColors[index%len(defaultColors)]),
			DefaultLineWidth:  intPtr(lineWidth(widthExpr, 2)),
			DefaultLineStyle:  intPtr(lineStyle(args.named["linestyle"])),
			SupportsColor:     editable && !plotColorMayVary(cleaned, colorExpr),
			SupportsLineWidth: editable && pt != "histogram",
			SupportsLineStyle: editable && pt != "histogram",
		})
	}
	return defs
}

// extractHlineStyleDefinitions reads every hline() declaration, using offset (the
// number of definitions already collected) to keep fallback colour rotation stable.
func extractHlineStyleDefinitions(cleaned string, colorContext *evalContext, offset int) []StyleDefinition {
	defs := []StyleDefinition{}
	hlineIndex := 0
	for _, line := range sourceLines(cleaned) {
		if !strings.Contains(line.text, "hline(") {
			continue
		}
		bodies := findCallBodies(line.text, "hline")
		if len(bodies) == 0 {
			continue
		}
		hlineIndex++
		args := parseCallArguments(bodies[0])
		id := hlineVariableName(line.text)
		if id == "" {
			id = fmt.Sprint(hlineIndex)
		}
		title := fmt.Sprintf("HLine %d", hlineIndex)
		if value, ok := unquote(args.named["title"]); ok {
			title = value
		} else if len(args.positional) > 1 {
			if value, ok := unquote(args.positional[1]); ok {
				title = value
			}
		}
		colorExpr := args.named["color"]
		if colorExpr == "" && len(args.positional) > 2 {
			colorExpr = args.positional[2]
		}
		styleExpr := args.named["linestyle"]
		if styleExpr == "" && len(args.positional) > 3 {
			styleExpr = args.positional[3]
		}
		widthExpr := args.named["linewidth"]
		if widthExpr == "" && len(args.positional) > 4 {
			widthExpr = args.positional[4]
		}
		editable := visualEditable(args)
		defs = append(defs, StyleDefinition{
			Key:               styleKey("hline", id),
			Title:             title,
			Target:            "hline",
			Group:             "Horizontal Lines",
			DefaultVisible:    true,
			DefaultColor:      schemaDefaultColor(colorContext, colorExpr, defaultColors[(offset+len(defs)+hlineIndex)%len(defaultColors)]),
			DefaultLineWidth:  intPtr(lineWidth(widthExpr, 1)),
			DefaultLineStyle:  intPtr(lineStyle(styleExpr)),
			SupportsColor:     editable,
			SupportsLineWidth: editable,
			SupportsLineStyle: editable,
		})
	}
	return defs
}
