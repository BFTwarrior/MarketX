package pineruntime

import (
	"fmt"
	"strings"
)

func compileBoxObjects(lines []sourceLine, candles []Candle, context *evalContext, styles map[string]InputValue, errors *[]RuntimeError) []IndicatorSeries {
	out := []IndicatorSeries{}
	for _, call := range objectCreationCalls(lines, "box.new") {
		starts := objectCreationIndices(call, context, errors)
		leftSetter := objectSetterExpression(lines, "box", call.variable, "left", 1)
		rightSetter := objectSetterExpression(lines, "box", call.variable, "right", 1)
		topSetter := objectSetterExpression(lines, "box", call.variable, "top", 1)
		bottomSetter := objectSetterExpression(lines, "box", call.variable, "bottom", 1)
		colorSetter := objectSetterExpression(lines, "box", call.variable, "bgcolor", 1)
		leftExpression := firstNonEmpty(leftSetter, rawArg(call.args, "left", 0))
		rightExpression := firstNonEmpty(rightSetter, rawArg(call.args, "right", 2))
		topExpression := firstNonEmpty(topSetter, rawArg(call.args, "top", 1))
		bottomExpression := firstNonEmpty(bottomSetter, rawArg(call.args, "bottom", 3))
		colorExpression := firstNonEmpty(colorSetter, rawArg(call.args, "bgcolor", 9))
		xloc := enumExpression(rawArg(call.args, "xloc", 8), "xloc.bar_index")
		extendSetter := objectSetterExpression(lines, "box", call.variable, "extend", 1)
		extendExpression := firstNonEmpty(extendSetter, rawArg(call.args, "extend", 7))
		if leftExpression == "" || rightExpression == "" || topExpression == "" || bottomExpression == "" {
			continue
		}
		for segmentIndex, startIndex := range starts {
			endIndex := objectSegmentEnd(starts, segmentIndex, len(candles))
			extendRight := enumExpression(extendExpression, "extend.none") == "extend.right"
			rightUsesSetter := rightSetter != ""
			topUsesSetter := topSetter != ""
			bottomUsesSetter := bottomSetter != ""
			baseValue := numberExpressionAt(bottomExpression, chooseIndex(bottomUsesSetter, endIndex, startIndex), context)
			if !usable(baseValue) {
				continue
			}
			key := styleKey("box", call.variable)
			if !styleVisible(styles, key) {
				continue
			}
			colorIndex := chooseIndex(colorSetter != "", endIndex, startIndex)
			color := styleColorValue(styles, key, colorExpressionAt(colorExpression, colorIndex, context, defaultColors[len(out)%len(defaultColors)]))
			data := objectBoxFillPointsFromCoords(struct {
				leftExpression  string
				topExpression   string
				rightExpression string
				leftIndex       int
				topIndex        int
				rightIndex      int
				extendRight     bool
				xloc            string
			}{
				leftExpression:  leftExpression,
				topExpression:   topExpression,
				rightExpression: rightExpression,
				leftIndex:       chooseIndex(leftSetter != "", endIndex, startIndex),
				topIndex:        chooseIndex(topUsesSetter, endIndex, startIndex),
				rightIndex:      chooseIndex(rightUsesSetter, endIndex, startIndex),
				extendRight:     extendRight,
				xloc:            xloc,
			}, context)
			if len(data) == 0 {
				continue
			}
			lineVisible := false
			lastValueVisible := false
			out = append(out, IndicatorSeries{
				Key:                 fmt.Sprintf("%s_%d", call.variable, segmentIndex+1),
				Color:               color,
				Type:                "baselineFill",
				BaseValue:           &baseValue,
				LineVisible:         &lineVisible,
				LastValueVisible:    &lastValueVisible,
				Data:                data,
				objectCreationIndex: startIndex,
				objectSourceLine:    call.line.number,
			})
		}
	}
	return out
}

func compileLineObjects(lines []sourceLine, candles []Candle, context *evalContext, styles map[string]InputValue, errors *[]RuntimeError) []IndicatorSeries {
	out := []IndicatorSeries{}
	for _, call := range objectCreationCalls(lines, "line.new") {
		starts := objectCreationIndices(call, context, errors)
		x1Setter := objectSetterExpression(lines, "line", call.variable, "x1", 1)
		x2Setter := objectSetterExpression(lines, "line", call.variable, "x2", 1)
		y1Setter := objectSetterExpression(lines, "line", call.variable, "y1", 1)
		y2Setter := objectSetterExpression(lines, "line", call.variable, "y2", 1)
		x1Expression := firstNonEmpty(x1Setter, rawArg(call.args, "x1", 0))
		x2Expression := firstNonEmpty(x2Setter, rawArg(call.args, "x2", 2))
		y1Expression := firstNonEmpty(y1Setter, rawArg(call.args, "y1", 1))
		y2Expression := firstNonEmpty(y2Setter, rawArg(call.args, "y2", 3))
		xloc := enumExpression(rawArg(call.args, "xloc", 4), "xloc.bar_index")
		extendSetter := objectSetterExpression(lines, "line", call.variable, "extend", 1)
		extendExpression := firstNonEmpty(extendSetter, rawArg(call.args, "extend", 5))
		if x1Expression == "" || x2Expression == "" || y1Expression == "" || y2Expression == "" {
			continue
		}
		for segmentIndex, startIndex := range starts {
			endIndex := objectSegmentEnd(starts, segmentIndex, len(candles))
			extendRight := enumExpression(extendExpression, "extend.none") == "extend.right"
			colorSetter := objectSetterExpression(lines, "line", call.variable, "color", 1)
			colorExpression := firstNonEmpty(colorSetter, rawArg(call.args, "color", 6))
			key := styleKey("line", call.variable)
			if !styleVisible(styles, key) {
				continue
			}
			color := styleColorValue(styles, key, colorExpressionAt(colorExpression, chooseIndex(colorSetter != "", endIndex, startIndex), context, defaultColors[len(out)%len(defaultColors)]))
			data := objectLinePointsFromCoords(struct {
				x1Expression string
				y1Expression string
				x2Expression string
				y2Expression string
				x1Index      int
				y1Index      int
				x2Index      int
				y2Index      int
				extendRight  bool
				xloc         string
				color        string
			}{
				x1Expression: x1Expression,
				y1Expression: y1Expression,
				x2Expression: x2Expression,
				y2Expression: y2Expression,
				x1Index:      chooseIndex(x1Setter != "", endIndex, startIndex),
				y1Index:      chooseIndex(y1Setter != "", endIndex, startIndex),
				x2Index:      chooseIndex(x2Setter != "", endIndex, startIndex),
				y2Index:      chooseIndex(y2Setter != "", endIndex, startIndex),
				extendRight:  extendRight,
				xloc:         xloc,
				color:        color,
			}, context)
			if len(data) == 0 {
				continue
			}
			widthSetter := objectSetterExpression(lines, "line", call.variable, "width", 1)
			width := styleLineWidthValue(styles, key, objectLineWidth(firstNonEmpty(widthSetter, rawArg(call.args, "width", 8)), chooseIndex(widthSetter != "", endIndex, startIndex), context))
			lineStyleValue := styleLineStyleValue(styles, key, lineStyle(rawArg(call.args, "style", 7)))
			lastValueVisible := false
			out = append(out, IndicatorSeries{
				Key:                 fmt.Sprintf("%s_%d", call.variable, segmentIndex+1),
				Color:               color,
				Type:                "line",
				LineWidth:           &width,
				LineStyle:           &lineStyleValue,
				LastValueVisible:    &lastValueVisible,
				Data:                data,
				objectCreationIndex: startIndex,
				objectSourceLine:    call.line.number,
			})
		}
	}
	return out
}

func compileLabelObjects(lines []sourceLine, candles []Candle, context *evalContext, styles map[string]InputValue, errors *[]RuntimeError) []IndicatorOverlayLabel {
	out := []IndicatorOverlayLabel{}
	for _, call := range objectCreationCalls(lines, "label.new") {
		starts := objectCreationIndices(call, context, errors)
		xSetter := objectSetterExpression(lines, "label", call.variable, "xy", 1)
		ySetter := objectSetterExpression(lines, "label", call.variable, "xy", 2)
		textSetter := objectSetterExpression(lines, "label", call.variable, "text", 1)
		backgroundSetter := objectSetterExpression(lines, "label", call.variable, "color", 1)
		colorSetter := objectSetterExpression(lines, "label", call.variable, "textcolor", 1)
		tooltipSetter := objectSetterExpression(lines, "label", call.variable, "tooltip", 1)
		styleSetter := objectSetterExpression(lines, "label", call.variable, "style", 1)
		xExpression := firstNonEmpty(xSetter, rawArg(call.args, "x", 0))
		yExpression := firstNonEmpty(ySetter, rawArg(call.args, "y", 1))
		textExpression := firstNonEmpty(textSetter, rawArg(call.args, "text", 2))
		backgroundExpression := firstNonEmpty(backgroundSetter, rawArg(call.args, "color", 5))
		colorExpression := firstNonEmpty(colorSetter, rawArg(call.args, "textcolor", 7))
		tooltipExpression := firstNonEmpty(tooltipSetter, rawArg(call.args, "tooltip", 10))
		xloc := enumExpression(rawArg(call.args, "xloc", 3), "xloc.bar_index")
		labelStyle := enumExpression(firstNonEmpty(styleSetter, rawArg(call.args, "style", 6)), "label.style_label_down")
		if yExpression == "" {
			continue
		}
		for segmentIndex, startIndex := range starts {
			endIndex := objectSegmentEnd(starts, segmentIndex, len(candles))
			labelIndex := chooseIndex(ySetter != "", endIndex, startIndex)
			price := numberExpressionAt(yExpression, labelIndex, context)
			if !usable(price) {
				continue
			}
			key := styleKey("label", call.variable)
			if !styleVisible(styles, key) {
				continue
			}
			textIndex := chooseIndex(textSetter != "", endIndex, startIndex)
			backgroundIndex := chooseIndex(backgroundSetter != "", endIndex, startIndex)
			colorIndex := chooseIndex(colorSetter != "", endIndex, startIndex)
			tooltipIndex := chooseIndex(tooltipSetter != "", endIndex, startIndex)
			text := textExpressionAt(textExpression, textIndex, context)
			if strings.TrimSpace(text) == "" {
				continue
			}
			anchorTime, hasAnchor := objectXTime(xExpression, chooseIndex(xSetter != "", endIndex, startIndex), context, xloc)
			rightEdgeTime := segmentEndTime(candles, endIndex, false)
			var labelTime *int64
			if hasAnchor {
				labelTime = &anchorTime
			} else {
				labelTime = rightEdgeTime
			}
			out = append(out, IndicatorOverlayLabel{
				Key:                 fmt.Sprintf("%s_%d", call.variable, segmentIndex+1),
				Price:               price,
				Text:                text,
				Color:               styleColorValue(styles, key, colorExpressionAt(colorExpression, colorIndex, context, "#ffffff")),
				BackgroundColor:     colorExpressionAt(backgroundExpression, backgroundIndex, context, resolveColor("color.blue", defaultColors[0])),
				Style:               labelStyle,
				Tooltip:             textExpressionAt(tooltipExpression, tooltipIndex, context),
				Time:                labelTime,
				objectCreationIndex: startIndex,
				objectSourceLine:    call.line.number,
			})
		}
	}
	return out
}
