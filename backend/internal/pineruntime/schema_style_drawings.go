package pineruntime

import (
	"fmt"
)

// extractFillStyleDefinitions reads every fill() call.
func extractFillStyleDefinitions(cleaned string, colorContext *evalContext) []StyleDefinition {
	defs := []StyleDefinition{}
	for index, body := range findCallBodies(cleaned, "fill") {
		args := parseCallArguments(body)
		title := fmt.Sprintf("Fill %d", index+1)
		if value, ok := unquote(args.named["title"]); ok {
			title = value
		} else if len(args.positional) > 3 {
			if value, ok := unquote(args.positional[3]); ok {
				title = value
			}
		}
		colorExpr := args.named["color"]
		if colorExpr == "" && len(args.positional) > 2 {
			colorExpr = args.positional[2]
		}
		editable := visualEditable(args)
		defs = append(defs, StyleDefinition{
			Key:               styleKey("fill", fmt.Sprint(index+1)),
			Title:             title,
			Target:            "fill",
			Group:             "Fills",
			DefaultVisible:    true,
			DefaultColor:      schemaDefaultColor(colorContext, colorExpr, "#e040fb"),
			SupportsColor:     editable,
			SupportsLineWidth: false,
			SupportsLineStyle: false,
		})
	}
	return defs
}

// extractDrawingStyleDefinitions reads the line.new/box.new/label.new drawing
// objects; offset keeps the line colour rotation aligned with earlier targets.
func extractDrawingStyleDefinitions(lines []sourceLine, colorContext *evalContext, offset int) []StyleDefinition {
	defs := []StyleDefinition{}
	for index, call := range objectCreationCalls(lines, "line.new") {
		colorExpr := rawArg(call.args, "color", 6)
		widthExpr := rawArg(call.args, "width", 8)
		defs = append(defs, StyleDefinition{
			Key:               styleKey("line", call.variable),
			Title:             call.variable,
			Target:            "line",
			Group:             "Drawing Objects",
			DefaultVisible:    true,
			DefaultColor:      schemaDefaultColor(colorContext, colorExpr, defaultColors[(offset+index)%len(defaultColors)]),
			DefaultLineWidth:  intPtr(lineWidth(widthExpr, 2)),
			DefaultLineStyle:  intPtr(lineStyle(rawArg(call.args, "style", 7))),
			SupportsColor:     true,
			SupportsLineWidth: true,
			SupportsLineStyle: true,
		})
	}
	for _, call := range objectCreationCalls(lines, "box.new") {
		defs = append(defs, StyleDefinition{
			Key:               styleKey("box", call.variable),
			Title:             call.variable,
			Target:            "box",
			Group:             "Drawing Objects",
			DefaultVisible:    true,
			DefaultColor:      schemaDefaultColor(colorContext, rawArg(call.args, "bgcolor", 9), resolveColor("color.blue", defaultColors[0])),
			SupportsColor:     true,
			SupportsLineWidth: false,
			SupportsLineStyle: false,
		})
	}
	for _, call := range objectCreationCalls(lines, "label.new") {
		defs = append(defs, StyleDefinition{
			Key:               styleKey("label", call.variable),
			Title:             call.variable,
			Target:            "label",
			Group:             "Drawing Objects",
			DefaultVisible:    true,
			DefaultColor:      schemaDefaultColor(colorContext, rawArg(call.args, "textcolor", 7), "#ffffff"),
			SupportsColor:     true,
			SupportsLineWidth: false,
			SupportsLineStyle: false,
		})
	}
	return defs
}
