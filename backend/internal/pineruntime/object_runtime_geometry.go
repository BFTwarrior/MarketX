package pineruntime

import (
	"math"
	"strings"
)

func numberExpressionAt(expression string, index int, context *evalContext) float64 {
	if strings.TrimSpace(expression) == "" {
		return math.NaN()
	}
	value, err := evaluateExpression(expression, context)
	if err != nil {
		return math.NaN()
	}
	return getAt(value, index, len(context.candles))
}

func colorExpressionAt(expression string, index int, context *evalContext, fallback string) string {
	trimmed := strings.TrimSpace(expression)
	if trimmed == "" {
		return fallback
	}
	compact := strings.ReplaceAll(strings.ReplaceAll(trimmed, " ", ""), "\t", "")
	if compact == "na" || compact == "color(na)" {
		return "transparent"
	}
	value, err := evaluateExpression(expression, context)
	if err == nil {
		if value.kind == kindNumber && !usable(value.number) {
			return "transparent"
		}
		if value.kind == kindColorSeries && index >= 0 && index < len(value.colors) && value.colors[index] == "" {
			return "transparent"
		}
		if color := colorAt(value, index); color != "" {
			return color
		}
	}
	return resolveColor(expression, fallback)
}

func textExpressionAt(expression string, index int, context *evalContext) string {
	if strings.TrimSpace(expression) == "" {
		return ""
	}
	scalar := scalarContextAt(context, index)
	value, err := evaluateExpression(expression, scalar)
	if err == nil {
		return stringAt(value, 0, 1)
	}
	if text, ok := unquote(expression); ok {
		return text
	}
	return ""
}

func scalarContextAt(context *evalContext, index int) *evalContext {
	scalar := &evalContext{
		candles:        []Candle{},
		variables:      map[string]pineValue{},
		functions:      context.functions,
		inputOverrides: context.inputOverrides,
		symbol:         context.symbol,
	}
	if index >= 0 && index < len(context.candles) {
		scalar.candles = []Candle{context.candles[index]}
	}
	for key, value := range context.variables {
		scalar.variables[key] = scalarValueAt(value, index, len(context.candles))
	}
	return scalar
}

func objectLineWidth(expression string, index int, context *evalContext) int {
	value := numberExpressionAt(expression, index, context)
	if !usable(value) {
		return 2
	}
	return int(math.Max(1, math.Min(4, math.Round(value))))
}

func enumExpression(expression string, fallback string) string {
	if value, ok := unquote(expression); ok {
		return value
	}
	if strings.TrimSpace(expression) != "" {
		return strings.TrimSpace(expression)
	}
	return fallback
}

func barIndexToTime(index float64, candles []Candle) (int64, bool) {
	if len(candles) == 0 || !usable(index) {
		return 0, false
	}
	rounded := int(math.Round(index))
	if rounded >= 0 && rounded < len(candles) {
		return candles[rounded].Time, true
	}
	step := candleStepSeconds(candles)
	if rounded < 0 {
		return candles[0].Time + int64(rounded)*step, true
	}
	return candles[len(candles)-1].Time + int64(rounded-len(candles)+1)*step, true
}

func objectXTime(expression string, evalIndex int, context *evalContext, xloc string) (int64, bool) {
	value := numberExpressionAt(expression, evalIndex, context)
	if !usable(value) {
		return 0, false
	}
	if xloc == "xloc.bar_time" {
		if value > 10_000_000_000 {
			return int64(value / 1000), true
		}
		return int64(value), true
	}
	return barIndexToTime(value, context.candles)
}

func objectLinePointsFromCoords(args struct {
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
}, context *evalContext) []LinePoint {
	x1, ok1 := objectXTime(args.x1Expression, args.x1Index, context, args.xloc)
	x2, ok2 := objectXTime(args.x2Expression, args.x2Index, context, args.xloc)
	y1 := numberExpressionAt(args.y1Expression, args.y1Index, context)
	y2 := numberExpressionAt(args.y2Expression, args.y2Index, context)
	if !ok1 || !ok2 || !usable(y1) || !usable(y2) {
		return []LinePoint{}
	}
	out := []LinePoint{{Time: x1, Value: y1}}
	if args.color != "" {
		out[0].Color = &args.color
	}
	if x2 != x1 || y2 != y1 {
		point := LinePoint{Time: x2, Value: y2}
		if args.color != "" {
			point.Color = &args.color
		}
		out = append(out, point)
	}
	if args.extendRight {
		step := candleStepSeconds(context.candles)
		for offset := 1; offset <= objectRightExtensionBars; offset++ {
			point := LinePoint{Time: x2 + int64(offset)*step, Value: y2}
			if args.color != "" {
				point.Color = &args.color
			}
			out = append(out, point)
		}
	}
	return out
}

func objectBoxFillPointsFromCoords(args struct {
	leftExpression  string
	topExpression   string
	rightExpression string
	leftIndex       int
	topIndex        int
	rightIndex      int
	extendRight     bool
	xloc            string
}, context *evalContext) []LinePoint {
	left, okLeft := objectXTime(args.leftExpression, args.leftIndex, context, args.xloc)
	right, okRight := objectXTime(args.rightExpression, args.rightIndex, context, args.xloc)
	top := numberExpressionAt(args.topExpression, args.topIndex, context)
	if !okLeft || !okRight || !usable(top) {
		return []LinePoint{}
	}
	out := []LinePoint{{Time: left, Value: top}}
	if right != left {
		out = append(out, LinePoint{Time: right, Value: top})
	}
	if args.extendRight {
		step := candleStepSeconds(context.candles)
		for offset := 1; offset <= objectRightExtensionBars; offset++ {
			out = append(out, LinePoint{Time: right + int64(offset)*step, Value: top})
		}
	}
	return out
}

func segmentEndTime(candles []Candle, endIndex int, extendRight bool) *int64 {
	if endIndex < 0 || endIndex >= len(candles) {
		return nil
	}
	value := candles[endIndex].Time
	if extendRight {
		value += candleStepSeconds(candles) * objectRightExtensionBars
	}
	return &value
}

func candleStepSeconds(candles []Candle) int64 {
	if len(candles) < 2 {
		return 60
	}
	step := candles[len(candles)-1].Time - candles[len(candles)-2].Time
	if step <= 0 {
		return 60
	}
	return step
}
