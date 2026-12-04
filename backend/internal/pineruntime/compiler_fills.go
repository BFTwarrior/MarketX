package pineruntime

import (
	"fmt"
	"math"
	"regexp"
	"strings"
)

var plotAssignmentPattern = regexp.MustCompile(`^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*plot\s*\(`)

// plotHandleNames maps 0-based plot() call indices to their assigned Pine variable
// names so fill(plot1, plot2) can bind dynamically computed series handles.
func plotHandleNames(cleaned string) map[int]string {
	handles := map[int]string{}
	lines := sourceLines(cleaned)
	plotIndex := 0
	for _, line := range lines {
		bodies := findCallBodies(line.text, "plot")
		if len(bodies) == 0 {
			continue
		}
		if match := plotAssignmentPattern.FindStringSubmatch(line.text); len(match) > 1 {
			handles[plotIndex] = match[1]
		}
		plotIndex += len(bodies)
	}
	return handles
}

func offsetSeriesValues(values []float64, offset int) []float64 {
	if offset == 0 || len(values) == 0 {
		return values
	}
	shifted := make([]float64, len(values))
	for i := range shifted {
		shifted[i] = math.NaN()
	}
	for i, value := range values {
		target := i + offset
		if target >= 0 && target < len(shifted) {
			shifted[target] = value
		}
	}
	return shifted
}

func bandFillSeries(title, color string, first, second []float64, candles []Candle) []IndicatorSeries {
	length := len(candles)
	if len(first) < length {
		length = len(first)
	}
	if len(second) < length {
		length = len(second)
	}
	points := make([]LinePoint, 0, length)
	seen := map[int64]bool{}
	for i := 0; i < length; i++ {
		if !usable(first[i]) || !usable(second[i]) {
			continue
		}
		t := candles[i].Time
		if seen[t] {
			continue
		}
		seen[t] = true
		upper := math.Max(first[i], second[i])
		lower := math.Min(first[i], second[i])
		points = append(points, LinePoint{
			Time:       t,
			Value:      upper,
			LowerValue: &lower,
		})
	}
	if len(points) == 0 {
		return nil
	}
	lineVisible := false
	lastValueVisible := false
	statusLineVisible := false
	return []IndicatorSeries{{
		Key:               title,
		Color:             color,
		Type:              "bandFill",
		Data:              points,
		LineVisible:       &lineVisible,
		LastValueVisible:  &lastValueVisible,
		StatusLineVisible: &statusLineVisible,
	}}
}

func resolveFillSeries(
	cleaned string,
	context *evalContext,
	hlines []hlineDef,
	plotHandles map[string][]float64,
	candles []Candle,
	styles map[string]InputValue,
	errors *[]RuntimeError,
) (hlineFills []IndicatorSeries, plotFills []IndicatorSeries) {
	byHline := map[string]hlineDef{}
	for _, line := range hlines {
		byHline[line.id] = line
	}
	fillIndex := 0
	for _, line := range sourceLines(cleaned) {
		if !strings.HasPrefix(line.text, "fill(") {
			continue
		}
		bodies := findCallBodies(line.text, "fill")
		if len(bodies) == 0 {
			continue
		}
		fillIndex++
		args := parseCallArguments(bodies[0])
		if len(args.positional) < 2 {
			continue
		}
		firstName := strings.TrimSpace(args.positional[0])
		secondName := strings.TrimSpace(args.positional[1])

		colorExpr := args.named["color"]
		if colorExpr == "" && len(args.positional) > 2 {
			colorExpr = args.positional[2]
		}
		color, _ := resolvePlotColor(colorExpr, context, "#e040fb")
		transp := args.named["transp"]
		if transp == "" && len(args.positional) > 3 {
			if _, ok := parseNumberLiteral(args.positional[3]); ok {
				transp = args.positional[3]
			}
		}
		if value, ok := parseNumberLiteral(transp); ok {
			color = withTransparency(color, value)
		}
		key := styleKey("fill", fmt.Sprint(fillIndex))
		if !styleVisible(styles, key) {
			continue
		}
		color = styleColorValue(styles, key, color)
		title := fmt.Sprintf("fill_%d", fillIndex)
		if value, ok := unquote(args.named["title"]); ok {
			title = value
		} else if len(args.positional) > 3 {
			if value, ok := unquote(args.positional[3]); ok {
				title = value
			} else if len(args.positional) > 4 {
				if value, ok := unquote(args.positional[4]); ok {
					title = value
				}
			}
		}

		firstHline, ok1 := byHline[firstName]
		secondHline, ok2 := byHline[secondName]
		if ok1 && ok2 {
			low := math.Min(firstHline.value, secondHline.value)
			high := math.Max(firstHline.value, secondHline.value)
			lineVisible := false
			lastValueVisible := false
			extendToVisibleRange := true
			hlineFills = append(hlineFills, IndicatorSeries{
				Key:                  title,
				Color:                color,
				Type:                 "baselineFill",
				BaseValue:            &low,
				LineVisible:          &lineVisible,
				LastValueVisible:     &lastValueVisible,
				ExtendToVisibleRange: &extendToVisibleRange,
				Data:                 flatLinePoints(high, candles),
			})
			continue
		}

		firstPlot, pok1 := plotHandles[firstName]
		secondPlot, pok2 := plotHandles[secondName]
		if pok1 && pok2 {
			plotFills = append(plotFills, bandFillSeries(title, color, firstPlot, secondPlot, candles)...)
			continue
		}
		*errors = append(*errors, RuntimeError{Line: line.number, Message: "fill() targets must both be plot or hline variables"})
	}
	return hlineFills, plotFills
}
