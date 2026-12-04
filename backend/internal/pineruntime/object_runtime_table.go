package pineruntime

import (
	"math"
	"regexp"
	"strings"
)

func compileTableDashboard(lines []sourceLine, context *evalContext, errors *[]RuntimeError) *IndicatorDashboard {
	calls := objectCreationCalls(lines, "table.new")
	if len(calls) == 0 || len(context.candles) == 0 {
		return nil
	}
	tableCall := calls[0]
	lastIndex := len(context.candles) - 1
	type cell struct {
		text  string
		color string
	}
	cells := map[int]map[int]cell{}
	logicalLines := coalesceObjectCallLines(lines, "table.cell")
	tableCellPattern := regexp.MustCompile(`^table\.cell\s*\(`)
	for index, line := range logicalLines {
		if !tableCellPattern.MatchString(line.text) {
			continue
		}
		condition := enclosingIfCondition(logicalLines, index)
		if condition != "" {
			value, err := evaluateExpression(condition, context)
			if err != nil {
				*errors = append(*errors, RuntimeError{Line: line.number, Message: err.Error()})
				continue
			}
			if !truthyAt(value, lastIndex, len(context.candles)) {
				continue
			}
		}
		bodies := findCallBodies(line.text, "table.cell")
		if len(bodies) == 0 {
			continue
		}
		args := parseCallArguments(bodies[0])
		if len(args.positional) < 4 || strings.TrimSpace(args.positional[0]) != tableCall.variable {
			continue
		}
		col := int(math.Round(numberExpressionAt(args.positional[1], lastIndex, context)))
		row := int(math.Round(numberExpressionAt(args.positional[2], lastIndex, context)))
		if col < 0 || row < 0 {
			continue
		}
		rowMap := cells[row]
		if rowMap == nil {
			rowMap = map[int]cell{}
			cells[row] = rowMap
		}
		rowMap[col] = cell{
			text:  textExpressionAt(args.positional[3], lastIndex, context),
			color: colorExpressionAt(args.named["text_color"], lastIndex, context, "#ffffff"),
		}
	}
	title := cells[0][0].text
	rows := []IndicatorDashboardRow{}
	for row := 1; row < 64; row++ {
		rowMap := cells[row]
		if rowMap == nil {
			continue
		}
		label := rowMap[0].text
		value := rowMap[1].text
		if label == "" && value == "" {
			continue
		}
		rows = append(rows, IndicatorDashboardRow{Label: label, Value: value, ValueColor: rowMap[1].color})
	}
	if title == "" && len(rows) == 0 {
		return nil
	}
	return &IndicatorDashboard{
		Key:      tableCall.variable + "_dashboard",
		Title:    title,
		Subtitle: cells[0][1].text,
		Rows:     rows,
	}
}
