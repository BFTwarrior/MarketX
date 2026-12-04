package pineruntime

import (
	"fmt"
	"strings"
)

type hlineDef struct {
	id        string
	title     string
	value     float64
	visible   bool
	color     string
	lineWidth int
	lineStyle int
}

func readHlines(cleaned string, context *evalContext, styles map[string]InputValue, errors *[]RuntimeError) []hlineDef {
	out := []hlineDef{}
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
		if len(args.positional) == 0 {
			*errors = append(*errors, RuntimeError{Line: line.number, Message: "hline() missing price"})
			continue
		}
		value, err := evaluateExpression(args.positional[0], context)
		if err != nil {
			*errors = append(*errors, RuntimeError{Line: line.number, Message: err.Error()})
			continue
		}
		price := getAt(value, len(context.candles)-1, len(context.candles))
		if !usable(price) {
			price = getAt(value, 0, len(context.candles))
		}
		id := hlineVariableName(line.text)
		styleID := id
		if id == "" {
			id = fmt.Sprintf("hline_%d", hlineIndex)
			styleID = fmt.Sprint(hlineIndex)
		}
		title := id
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
		key := styleKey("hline", styleID)
		color, _ := resolvePlotColor(colorExpr, context, defaultColors[len(out)%len(defaultColors)])
		out = append(out, hlineDef{
			id:        id,
			title:     title,
			value:     price,
			visible:   styleVisible(styles, key),
			color:     styleColorValue(styles, key, color),
			lineWidth: styleLineWidthValue(styles, key, lineWidth(widthExpr, 1)),
			lineStyle: styleLineStyleValue(styles, key, lineStyle(styleExpr)),
		})
	}
	return out
}

// legacy readFills removed; see resolveFillSeries in compiler_fills.go.
