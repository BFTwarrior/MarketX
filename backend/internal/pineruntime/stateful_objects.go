package pineruntime

import (
	"fmt"
	"math"
	"strings"
)

func (vm *statefulVM) colorNew(call *statefulCallExpr, scope *statefulScope) (statefulValue, error) {
	base, err := vm.callArgument(call, scope, "color", 0)
	if err != nil {
		return statefulNA(), err
	}
	transparency, err := vm.callArgument(call, scope, "transp", 1)
	if err != nil {
		return statefulNA(), err
	}
	color := statefulColorText(base)
	point := statefulNumeric(transparency)
	if color == "" {
		return statefulNA(), nil
	}
	if !statefulUsable(point) {
		return statefulColor(color), nil
	}
	return statefulColor(withTransparency(color, point)), nil
}

func (vm *statefulVM) colorComponent(name string, call *statefulCallExpr, scope *statefulScope) (statefulValue, error) {
	value, err := vm.callArgument(call, scope, "", 0)
	if err != nil {
		return statefulNA(), err
	}
	r, g, b := statefulRGBComponents(statefulColorText(value))
	switch name {
	case "color.r":
		return statefulNumber(float64(r)), nil
	case "color.g":
		return statefulNumber(float64(g)), nil
	default:
		return statefulNumber(float64(b)), nil
	}
}

func (vm *statefulVM) colorRGB(call *statefulCallExpr, scope *statefulScope) (statefulValue, error) {
	components := [3]int{}
	for index := 0; index < 3; index++ {
		value, err := vm.callArgument(call, scope, "", index)
		if err != nil {
			return statefulNA(), err
		}
		components[index] = int(math.Max(0, math.Min(255, math.Round(statefulNumeric(value)))))
	}
	color := fmt.Sprintf("#%02x%02x%02x", components[0], components[1], components[2])
	if len(call.arguments) > 3 {
		transparency, err := vm.callArgument(call, scope, "transp", 3)
		if err != nil {
			return statefulNA(), err
		}
		if point := statefulNumeric(transparency); statefulUsable(point) {
			color = withTransparency(color, point)
		}
	}
	return statefulColor(color), nil
}

func statefulRGBComponents(color string) (int, int, int) {
	color = strings.TrimSpace(color)
	if len(color) >= 7 && color[0] == '#' {
		return hexPair(color[1:3]), hexPair(color[3:5]), hexPair(color[5:7])
	}
	var r, g, b int
	if _, err := fmt.Sscanf(color, "rgba(%d, %d, %d", &r, &g, &b); err == nil {
		return r, g, b
	}
	if _, err := fmt.Sscanf(color, "rgb(%d, %d, %d", &r, &g, &b); err == nil {
		return r, g, b
	}
	return 0, 0, 0
}

func (vm *statefulVM) constructBox(call *statefulCallExpr, scope *statefulScope) (statefulValue, error) {
	object := vm.newObject(statefulBoxObject)
	var err error
	if object.x1, err = vm.numberArgument(call, scope, "left", 0); err != nil {
		return statefulNA(), err
	}
	if object.y1, err = vm.numberArgument(call, scope, "top", 1); err != nil {
		return statefulNA(), err
	}
	if object.x2, err = vm.numberArgument(call, scope, "right", 2); err != nil {
		return statefulNA(), err
	}
	if object.y2, err = vm.numberArgument(call, scope, "bottom", 3); err != nil {
		return statefulNA(), err
	}
	object.xloc = vm.textArgument(call, scope, "xloc", 8, "xloc.bar_index")
	object.background = vm.colorArgument(call, scope, "bgcolor", 9, defaultColors[0])
	object.color = vm.colorArgument(call, scope, "border_color", 4, "")
	vm.retainObject(object, vm.program.maxBoxes)
	return statefulValue{kind: statefulValueObject, object: object}, nil
}

func (vm *statefulVM) constructLine(call *statefulCallExpr, scope *statefulScope) (statefulValue, error) {
	object := vm.newObject(statefulLineObject)
	var err error
	if object.x1, err = vm.numberArgument(call, scope, "x1", 0); err != nil {
		return statefulNA(), err
	}
	if object.y1, err = vm.numberArgument(call, scope, "y1", 1); err != nil {
		return statefulNA(), err
	}
	if object.x2, err = vm.numberArgument(call, scope, "x2", 2); err != nil {
		return statefulNA(), err
	}
	if object.y2, err = vm.numberArgument(call, scope, "y2", 3); err != nil {
		return statefulNA(), err
	}
	object.xloc = vm.textArgument(call, scope, "xloc", 4, "xloc.bar_index")
	object.color = vm.colorArgument(call, scope, "color", 6, defaultColors[0])
	object.style = vm.textArgument(call, scope, "style", 7, "line.style_solid")
	width := vm.numberArgumentOr(call, scope, "width", 8, 1)
	object.width = int(math.Max(1, math.Round(width)))
	vm.retainObject(object, vm.program.maxLines)
	return statefulValue{kind: statefulValueObject, object: object}, nil
}

func (vm *statefulVM) lineCoordinate(call *statefulCallExpr, scope *statefulScope, coordinate string) (statefulValue, error) {
	value, err := vm.callArgument(call, scope, "id", 0)
	if err != nil {
		return statefulNA(), err
	}
	if value.kind != statefulValueObject || value.object == nil || value.object.kind != statefulLineObject || value.object.deleted {
		return statefulNA(), nil
	}
	switch coordinate {
	case "x2":
		return statefulNumber(value.object.x2), nil
	default:
		return statefulNA(), fmt.Errorf("unsupported line coordinate %s", coordinate)
	}
}

func (vm *statefulVM) setLineCoordinate(call *statefulCallExpr, scope *statefulScope, coordinate string) (statefulValue, error) {
	value, err := vm.callArgument(call, scope, "id", 0)
	if err != nil {
		return statefulNA(), err
	}
	if value.kind != statefulValueObject || value.object == nil || value.object.kind != statefulLineObject || value.object.deleted {
		return statefulNA(), nil
	}
	coordinateValue, err := vm.callArgument(call, scope, coordinate, 1)
	if err != nil {
		return statefulNA(), err
	}
	point := statefulNumeric(coordinateValue)
	if !statefulUsable(point) {
		return statefulNA(), nil
	}
	switch coordinate {
	case "x2":
		value.object.x2 = point
	default:
		return statefulNA(), fmt.Errorf("unsupported line coordinate %s", coordinate)
	}
	return statefulNA(), nil
}

func (vm *statefulVM) constructLabel(call *statefulCallExpr, scope *statefulScope) (statefulValue, error) {
	object := vm.newObject(statefulLabelObject)
	var err error
	if object.x1, err = vm.numberArgument(call, scope, "x", 0); err != nil {
		return statefulNA(), err
	}
	if object.y1, err = vm.numberArgument(call, scope, "y", 1); err != nil {
		return statefulNA(), err
	}
	object.text = vm.textArgument(call, scope, "text", 2, "")
	object.xloc = vm.textArgument(call, scope, "xloc", 3, "xloc.bar_index")
	object.background = vm.colorArgument(call, scope, "color", 5, resolveColor("color.blue", defaultColors[0]))
	object.style = vm.textArgument(call, scope, "style", 6, "label.style_label_down")
	object.color = vm.colorArgument(call, scope, "textcolor", 7, "#ffffff")
	object.tooltip = vm.textArgument(call, scope, "tooltip", 10, "")
	vm.retainObject(object, vm.program.maxLabels)
	return statefulValue{kind: statefulValueObject, object: object}, nil
}

func (vm *statefulVM) constructTable(call *statefulCallExpr, scope *statefulScope) (statefulValue, error) {
	object := vm.newObject(statefulTableObject)
	object.position = vm.textArgument(call, scope, "position", 0, "position.top_right")
	object.table = map[int]map[int]statefulTableCell{}
	vm.objects = append(vm.objects, object)
	return statefulValue{kind: statefulValueObject, object: object}, nil
}

func (vm *statefulVM) newObject(kind statefulObjectKind) *statefulObject {
	vm.nextObjectID++
	return &statefulObject{id: vm.nextObjectID, kind: kind, createdBar: vm.bar, width: 1}
}

func (vm *statefulVM) retainObject(object *statefulObject, limit int) {
	if vm.outputSuppressed {
		return
	}
	vm.objects = append(vm.objects, object)
	if limit <= 0 {
		return
	}
	count := 0
	for index := len(vm.objects) - 1; index >= 0; index-- {
		candidate := vm.objects[index]
		if candidate.kind != object.kind || candidate.deleted {
			continue
		}
		count++
		if count > limit {
			candidate.deleted = true
		}
	}
}

func (vm *statefulVM) numberArgument(call *statefulCallExpr, scope *statefulScope, name string, index int) (float64, error) {
	value, err := vm.callArgument(call, scope, name, index)
	if err != nil {
		return math.NaN(), err
	}
	return statefulNumeric(value), nil
}

func (vm *statefulVM) numberArgumentOr(call *statefulCallExpr, scope *statefulScope, name string, index int, fallback float64) float64 {
	value, err := vm.numberArgument(call, scope, name, index)
	if err != nil || !statefulUsable(value) {
		return fallback
	}
	return value
}

func (vm *statefulVM) textArgument(call *statefulCallExpr, scope *statefulScope, name string, index int, fallback string) string {
	value, err := vm.callArgument(call, scope, name, index)
	if err != nil {
		return fallback
	}
	text := statefulValueText(value, "")
	if text == "" || text == "NaN" {
		return fallback
	}
	return text
}

func (vm *statefulVM) colorArgument(call *statefulCallExpr, scope *statefulScope, name string, index int, fallback string) string {
	expression := vm.rawArgument(call, name, index)
	if expression == nil {
		return fallback
	}
	value, err := vm.evaluate(expression, scope)
	if err != nil {
		return fallback
	}
	if value.kind == statefulValueNA || value.kind == statefulValueNumber && !statefulUsable(value.number) {
		// Preserve an explicitly supplied color(na) as transparent. Returning the
		// fallback here would make it indistinguishable from an omitted argument
		// and gives labels/boxes an opaque default background.
		return "transparent"
	}
	if color := statefulColorText(value); color != "" {
		return color
	}
	return fallback
}

func (vm *statefulVM) evaluateTableCell(object *statefulObject, call *statefulCallExpr, scope *statefulScope) (statefulValue, error) {
	column := int(math.Round(vm.numberArgumentOr(call, scope, "column", 0, -1)))
	row := int(math.Round(vm.numberArgumentOr(call, scope, "row", 1, -1)))
	if column < 0 || row < 0 {
		return statefulNA(), fmt.Errorf("table cell coordinates must be non-negative")
	}
	text := vm.textArgument(call, scope, "text", 2, "")
	textColor := vm.colorArgument(call, scope, "text_color", 5, "#ffffff")
	textSize := vm.textArgument(call, scope, "text_size", 8, "")
	if object.table == nil {
		object.table = map[int]map[int]statefulTableCell{}
	}
	if object.table[row] == nil {
		object.table[row] = map[int]statefulTableCell{}
	}
	object.table[row][column] = statefulTableCell{text: text, textColor: textColor, textSize: textSize}
	if textSize != "" {
		object.textSize = textSize
	}
	return statefulNA(), nil
}

func (vm *statefulVM) evaluatePlot(call *statefulCallExpr, scope *statefulScope) (statefulValue, error) {
	site := statefulCallSite{call: call, scope: scope}
	plot := vm.plotCalls[site]
	if plot == nil {
		vm.nextPlotID++
		name := vm.textArgument(call, scope, "title", 1, vm.assigningName)
		style := vm.textArgument(call, scope, "style", 4, "plot.style_line")
		width := int(math.Max(1, math.Round(vm.numberArgumentOr(call, scope, "linewidth", 3, 1))))
		offset := int(math.Round(vm.numberArgumentOr(call, scope, "offset", 7, 0)))
		plot = &statefulPlot{
			id: vm.nextPlotID, name: name, style: style, width: width,
			offset: offset, lastBar: -1, declared: true,
		}
		vm.plotCalls[site] = plot
		if !vm.outputSuppressed {
			vm.plots = append(vm.plots, plot)
		}
	}
	value, err := vm.callArgument(call, scope, "series", 0)
	if err != nil {
		return statefulNA(), err
	}
	color := vm.colorArgument(call, scope, "color", 2, defaultColors[0])
	for plot.lastBar+1 < vm.bar {
		plot.values = append(plot.values, math.NaN())
		plot.colors = append(plot.colors, "")
		plot.lastBar++
	}
	point := statefulNumeric(value)
	if plot.lastBar == vm.bar {
		plot.values[vm.bar], plot.colors[vm.bar] = point, color
	} else {
		plot.values = append(plot.values, point)
		plot.colors = append(plot.colors, color)
		plot.lastBar = vm.bar
	}
	return statefulValue{kind: statefulValuePlot, plot: plot}, nil
}

func (vm *statefulVM) evaluatePlotMarker(name string, call *statefulCallExpr, scope *statefulScope) (statefulValue, error) {
	series, err := vm.callArgument(call, scope, "series", 0)
	if err != nil {
		return statefulNA(), err
	}
	marker := ""
	location := vm.textArgument(call, scope, "location", 3, "location.abovebar")
	y := vm.candles[vm.bar].High
	if location == "location.belowbar" {
		y = vm.candles[vm.bar].Low
	}
	if name == "plotarrow" {
		value := statefulNumeric(series)
		if !statefulUsable(value) || value == 0 {
			return statefulNA(), nil
		}
		if value > 0 {
			marker, location, y = "▲", "location.belowbar", vm.candles[vm.bar].Low
		} else {
			marker, location, y = "▼", "location.abovebar", vm.candles[vm.bar].High
		}
	} else {
		visible, err := vm.booleanValue(series)
		if err != nil {
			return statefulNA(), err
		}
		if !visible {
			return statefulNA(), nil
		}
		if name == "plotchar" {
			marker = vm.textArgument(call, scope, "char", 2, "•")
		} else {
			style := vm.textArgument(call, scope, "style", 2, "shape.xcross")
			marker = statefulShapeText(style)
			if text := vm.textArgument(call, scope, "text", 6, ""); text != "" {
				marker = text
			}
		}
		if location == "location.absolute" {
			y = statefulNumeric(series)
		}
	}
	object := vm.newObject(statefulLabelObject)
	object.x1 = float64(vm.bar) + vm.numberArgumentOr(call, scope, "offset", 5, 0)
	object.y1 = y
	object.xloc = "xloc.bar_index"
	object.text = marker
	object.style = "label.style_none"
	object.color = vm.colorArgument(call, scope, "textcolor", 7,
		vm.colorArgument(call, scope, "color", 4, defaultColors[0]))
	object.background = "transparent"
	object.position = location
	object.textSize = vm.textArgument(call, scope, "size", 9, "size.auto")
	vm.retainObject(object, vm.program.maxLabels)
	return statefulValue{kind: statefulValueObject, object: object}, nil
}

func statefulShapeText(style string) string {
	switch style {
	case "shape.triangleup":
		return "▲"
	case "shape.triangledown":
		return "▼"
	case "shape.arrowup":
		return "↑"
	case "shape.arrowdown":
		return "↓"
	case "shape.circle":
		return "●"
	case "shape.square":
		return "■"
	case "shape.diamond":
		return "◆"
	case "shape.cross":
		return "+"
	case "shape.labelup", "shape.labeldown":
		return ""
	default:
		return "×"
	}
}

func (vm *statefulVM) evaluateFill(call *statefulCallExpr, scope *statefulScope) (statefulValue, error) {
	first, err := vm.callArgument(call, scope, "plot1", 0)
	if err != nil {
		return statefulNA(), err
	}
	second, err := vm.callArgument(call, scope, "plot2", 1)
	if err != nil {
		return statefulNA(), err
	}
	if first.kind != statefulValuePlot || second.kind != statefulValuePlot {
		return statefulNA(), fmt.Errorf("fill() expects plot handles")
	}
	site := statefulCallSite{call: call, scope: scope}
	fill := vm.fillCalls[site]
	if fill == nil {
		vm.nextFillID++
		fill = &statefulFill{id: vm.nextFillID, first: first.plot, second: second.plot, lastBar: -1}
		vm.fillCalls[site] = fill
		if !vm.outputSuppressed {
			vm.fills = append(vm.fills, fill)
		}
	}
	color := vm.colorArgument(call, scope, "color", 2, "")
	for fill.lastBar+1 < vm.bar {
		fill.colors = append(fill.colors, "")
		fill.lastBar++
	}
	if fill.lastBar == vm.bar {
		fill.colors[vm.bar] = color
	} else {
		fill.colors = append(fill.colors, color)
		fill.lastBar = vm.bar
	}
	return statefulNA(), nil
}

func (vm *statefulVM) evaluateSecurity(call *statefulCallExpr, scope *statefulScope) (statefulValue, error) {
	site := statefulCallSite{call: call, scope: scope}
	if cached, ok := vm.securityCalls[site]; ok {
		if vm.bar >= 0 && vm.bar < len(cached.values) {
			return cloneStatefulValue(cached.values[vm.bar]), nil
		}
		return statefulNA(), nil
	}
	timeframeExpression := vm.rawArgument(call, "timeframe", 1)
	requestedExpression := vm.rawArgument(call, "expression", 2)
	if vm.rawArgument(call, "symbol", 0) == nil || timeframeExpression == nil || requestedExpression == nil {
		return statefulNA(), fmt.Errorf("request.security() expects symbol, timeframe, and expression")
	}
	timeframeValue, err := vm.evaluate(timeframeExpression, scope)
	if err != nil {
		return statefulNA(), err
	}
	timeframe := statefulValueText(timeframeValue, "")
	chartSeconds := statefulCandleInterval(vm.candles)
	targetSeconds, valid := timeframeSeconds(timeframe)
	if !valid {
		return statefulNA(), fmt.Errorf("unsupported request.security() timeframe %q", timeframe)
	}
	if targetSeconds > 0 && targetSeconds < chartSeconds {
		return statefulNA(), fmt.Errorf("lower-timeframe request.security() is unsupported")
	}
	if targetSeconds == chartSeconds {
		targetSeconds = 0
	}
	targetCandles := vm.candles
	if targetSeconds > 0 {
		targetCandles, err = aggregateRuntimeCandles(vm.candles, targetSeconds)
		if err != nil {
			return statefulNA(), err
		}
	}
	childRequest := vm.request
	childRequest.Candles = targetCandles
	child := newStatefulVM(vm.ctx, vm.program, childRequest, targetCandles)
	child.outputSuppressed = true
	// request.security has an independent execution context. Re-run the global
	// statements that precede this call on every target bar so intermediate
	// dependencies (for example `src = close * 2`) use target-timeframe OHLCV.
	// Copying the parent scalar cell would freeze it at the chart bar and also
	// leak parent `var` state into the child context.
	prefix := statefulStatementsBeforeCall(vm.program.statements, call)
	targetValues := make([]statefulValue, len(targetCandles))
	for index := range targetCandles {
		select {
		case <-vm.ctx.Done():
			return statefulNA(), vm.ctx.Err()
		default:
		}
		child.bar = index
		if _, err := child.executeBlock(prefix, child.global); err != nil {
			return statefulNA(), fmt.Errorf("request.security dependency: %w", err)
		}
		value, err := child.evaluate(requestedExpression, child.global)
		if err != nil {
			return statefulNA(), fmt.Errorf("request.security expression: %w", err)
		}
		targetValues[index] = cloneStatefulValue(value)
		child.commitBar()
	}
	mapped := targetValues
	if targetSeconds > 0 {
		mapped = mapStatefulSecurityValues(vm.candles, targetCandles, targetValues, targetSeconds)
	}
	vm.securityCalls[site] = statefulSecurityResult{values: mapped}
	if vm.bar >= 0 && vm.bar < len(mapped) {
		return cloneStatefulValue(mapped[vm.bar]), nil
	}
	return statefulNA(), nil
}

func statefulStatementsBeforeCall(statements []statefulStmt, target *statefulCallExpr) []statefulStmt {
	for index, statement := range statements {
		if statefulStatementContainsCall(statement, target) {
			return statements[:index]
		}
	}
	return statements
}

func statefulStatementContainsCall(statement statefulStmt, target *statefulCallExpr) bool {
	switch value := statement.(type) {
	case *statefulAssignStmt:
		return statefulExpressionContainsCall(value.expression, target)
	case *statefulExprStmt:
		return statefulExpressionContainsCall(value.expression, target)
	case *statefulIfStmt:
		for _, branch := range value.branches {
			if statefulExpressionContainsCall(branch.condition, target) {
				return true
			}
			for _, child := range branch.body {
				if statefulStatementContainsCall(child, target) {
					return true
				}
			}
		}
		for _, child := range value.other {
			if statefulStatementContainsCall(child, target) {
				return true
			}
		}
	case *statefulForStmt:
		if statefulExpressionContainsCall(value.from, target) ||
			statefulExpressionContainsCall(value.to, target) ||
			statefulExpressionContainsCall(value.in, target) {
			return true
		}
		for _, child := range value.body {
			if statefulStatementContainsCall(child, target) {
				return true
			}
		}
	}
	return false
}

func statefulExpressionContainsCall(expression statefulExpr, target *statefulCallExpr) bool {
	if expression == nil {
		return false
	}
	switch value := expression.(type) {
	case *statefulCallExpr:
		if value == target || statefulExpressionContainsCall(value.callee, target) {
			return true
		}
		for _, argument := range value.arguments {
			if statefulExpressionContainsCall(argument.expression, target) {
				return true
			}
		}
	case *statefulUnaryExpr:
		return statefulExpressionContainsCall(value.value, target)
	case *statefulBinaryExpr:
		return statefulExpressionContainsCall(value.left, target) || statefulExpressionContainsCall(value.right, target)
	case *statefulTernaryExpr:
		return statefulExpressionContainsCall(value.condition, target) ||
			statefulExpressionContainsCall(value.whenTrue, target) ||
			statefulExpressionContainsCall(value.whenFalse, target)
	case *statefulFieldExpr:
		return statefulExpressionContainsCall(value.receiver, target)
	case *statefulIndexExpr:
		return statefulExpressionContainsCall(value.receiver, target) || statefulExpressionContainsCall(value.index, target)
	case *statefulTupleExpr:
		for _, item := range value.values {
			if statefulExpressionContainsCall(item, target) {
				return true
			}
		}
	}
	return false
}

func mapStatefulSecurityValues(original, target []Candle, values []statefulValue, seconds int64) []statefulValue {
	out := make([]statefulValue, len(original))
	byBucket := make(map[int64]int, len(target))
	for index, candle := range target {
		byBucket[candle.Time] = index
	}
	placeholder := statefulNA()
	if len(values) > 0 && values[0].kind == statefulValueTuple {
		items := make([]statefulValue, len(values[0].tuple))
		for index := range items {
			items[index] = statefulNA()
		}
		placeholder = statefulValue{kind: statefulValueTuple, tuple: items}
	}
	for index, candle := range original {
		bucket := candle.Time - candle.Time%seconds
		targetIndex, ok := byBucket[bucket]
		if !ok {
			out[index] = cloneStatefulValue(placeholder)
			continue
		}
		isFinalSubbar := index == len(original)-1 || original[index+1].Time-original[index+1].Time%seconds != bucket
		visibleIndex := targetIndex
		if !isFinalSubbar {
			visibleIndex--
		}
		if visibleIndex < 0 || visibleIndex >= len(values) {
			out[index] = cloneStatefulValue(placeholder)
		} else {
			out[index] = cloneStatefulValue(values[visibleIndex])
		}
	}
	return out
}

func statefulCandleInterval(candles []Candle) int64 {
	if len(candles) < 2 {
		return 60
	}
	best := int64(math.MaxInt64)
	for index := 1; index < len(candles); index++ {
		step := candles[index].Time - candles[index-1].Time
		if step > 0 && step < best {
			best = step
		}
	}
	if best == int64(math.MaxInt64) {
		return 60
	}
	return best
}
