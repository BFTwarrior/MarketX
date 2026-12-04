package pineruntime

import (
	"regexp"
	"sort"
	"strings"
)

const objectRightExtensionBars = 12

type pineObjectCall struct {
	line       sourceLine
	variable   string
	args       callArguments
	condition  string
	persistent bool
}

// compileObjectRuntime turns Pine's mutable drawing handles into immutable
// series/labels/dashboard output. This is intentionally source-structure aware:
// constructors and setters carry geometry, style, and enclosing `if` conditions
// that would be lost if they were treated like numeric functions.
func compileObjectRuntime(cleaned string, candles []Candle, indicatorID string, context *evalContext, styles map[string]InputValue, errors *[]RuntimeError) *IndicatorResult {
	if !regexp.MustCompile(`(?:line|box|label|table)\.(?:new|set_|cell)\s*\(`).MatchString(cleaned) {
		return nil
	}
	lines := sourceLines(cleaned)
	result := IndicatorResult{ID: indicatorID, Series: []IndicatorSeries{}}

	properties := ExtractMeta(cleaned).Properties
	boxes := compileBoxObjects(lines, candles, context, styles, errors)
	linesOutput := compileLineObjects(lines, candles, context, styles, errors)
	labels := compileLabelObjects(lines, candles, context, styles, errors)
	result.Series = append(result.Series, tailSeries(boxes, declarationObjectLimit(properties, "max_boxes_count"))...)
	result.Series = append(result.Series, tailSeries(linesOutput, declarationObjectLimit(properties, "max_lines_count"))...)
	result.Labels = append(result.Labels, tailLabels(labels, declarationObjectLimit(properties, "max_labels_count"))...)
	if dashboard := compileTableDashboard(lines, context, errors); dashboard != nil {
		result.Dashboard = dashboard
	}

	if len(result.Series) == 0 && len(result.Labels) == 0 && result.Dashboard == nil {
		return nil
	}
	return &result
}

func declarationObjectLimit(properties map[string]any, key string) int {
	const pineDefault = 50
	switch value := properties[key].(type) {
	case int:
		if value > 0 {
			return value
		}
	case float64:
		if value > 0 {
			return int(value)
		}
	}
	return pineDefault
}

func tailSeries(values []IndicatorSeries, limit int) []IndicatorSeries {
	ordered := append([]IndicatorSeries(nil), values...)
	sort.SliceStable(ordered, func(left, right int) bool {
		if ordered[left].objectCreationIndex != ordered[right].objectCreationIndex {
			return ordered[left].objectCreationIndex < ordered[right].objectCreationIndex
		}
		return ordered[left].objectSourceLine < ordered[right].objectSourceLine
	})
	if limit <= 0 || len(ordered) <= limit {
		return ordered
	}
	return ordered[len(ordered)-limit:]
}

func tailLabels(values []IndicatorOverlayLabel, limit int) []IndicatorOverlayLabel {
	ordered := append([]IndicatorOverlayLabel(nil), values...)
	sort.SliceStable(ordered, func(left, right int) bool {
		if ordered[left].objectCreationIndex != ordered[right].objectCreationIndex {
			return ordered[left].objectCreationIndex < ordered[right].objectCreationIndex
		}
		return ordered[left].objectSourceLine < ordered[right].objectSourceLine
	})
	if limit <= 0 || len(ordered) <= limit {
		return ordered
	}
	return ordered[len(ordered)-limit:]
}

func objectSegmentEnd(starts []int, segmentIndex int, candleCount int) int {
	if segmentIndex+1 < len(starts) {
		return max(0, starts[segmentIndex+1]-1)
	}
	return max(0, candleCount-1)
}

func chooseIndex(condition bool, whenTrue int, whenFalse int) int {
	if condition {
		return whenTrue
	}
	return whenFalse
}

func firstNonEmpty(values ...string) string {
	for _, value := range values {
		if strings.TrimSpace(value) != "" {
			return value
		}
	}
	return ""
}
