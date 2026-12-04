package pineruntime

import (
	"fmt"
	"math"
	"strings"
	"unicode"
)

type tokenKind int

const (
	tokenNumber tokenKind = iota
	tokenIdentifier
	tokenString
	tokenColor
	tokenOperator
	tokenParen
	tokenBracket
	tokenComma
	tokenEquals
	tokenComparison
	tokenQuestion
	tokenColon
	tokenEOF
)

type token struct {
	kind  tokenKind
	text  string
	value float64
}

func tokenize(input string) ([]token, error) {
	tokens := []token{}
	for i := 0; i < len(input); {
		ch := input[i]
		if unicode.IsSpace(rune(ch)) {
			i++
			continue
		}
		if ch == '#' {
			literal, next, ok := scanPineColorLiteral(input, i)
			if !ok {
				return nil, fmt.Errorf("invalid color literal %q", literal)
			}
			tokens = append(tokens, token{kind: tokenColor, text: literal})
			i = next
			continue
		}
		if (ch >= '0' && ch <= '9') || ch == '.' {
			start := i
			i++
			for i < len(input) && ((input[i] >= '0' && input[i] <= '9') || input[i] == '.') {
				i++
			}
			value, ok := parseNumberLiteral(input[start:i])
			if !ok {
				return nil, fmt.Errorf("invalid number %q", input[start:i])
			}
			tokens = append(tokens, token{kind: tokenNumber, value: value, text: input[start:i]})
			continue
		}
		if unicode.IsLetter(rune(ch)) || ch == '_' {
			start := i
			i++
			for i < len(input) && (unicode.IsLetter(rune(input[i])) || unicode.IsDigit(rune(input[i])) || input[i] == '_' || input[i] == '.') {
				i++
			}
			tokens = append(tokens, token{kind: tokenIdentifier, text: input[start:i]})
			continue
		}
		if ch == '"' || ch == '\'' {
			quote := ch
			start := i
			i++
			escaped := false
			for i < len(input) {
				if escaped {
					escaped = false
					i++
					continue
				}
				if input[i] == '\\' {
					escaped = true
					i++
					continue
				}
				if input[i] == quote {
					i++
					break
				}
				i++
			}
			value, ok := unquote(input[start:i])
			if !ok {
				return nil, fmt.Errorf("unterminated string")
			}
			tokens = append(tokens, token{kind: tokenString, text: value})
			continue
		}
		if strings.ContainsRune("+-*/", rune(ch)) {
			tokens = append(tokens, token{kind: tokenOperator, text: string(ch)})
			i++
			continue
		}
		if strings.ContainsRune("<>=!", rune(ch)) && i+1 < len(input) && input[i+1] == '=' {
			tokens = append(tokens, token{kind: tokenComparison, text: input[i : i+2]})
			i += 2
			continue
		}
		if ch == '>' || ch == '<' {
			tokens = append(tokens, token{kind: tokenComparison, text: string(ch)})
			i++
			continue
		}
		switch ch {
		case '(':
			tokens = append(tokens, token{kind: tokenParen, text: "("})
		case ')':
			tokens = append(tokens, token{kind: tokenParen, text: ")"})
		case '[':
			tokens = append(tokens, token{kind: tokenBracket, text: "["})
		case ']':
			tokens = append(tokens, token{kind: tokenBracket, text: "]"})
		case ',':
			tokens = append(tokens, token{kind: tokenComma, text: ","})
		case '=':
			tokens = append(tokens, token{kind: tokenEquals, text: "="})
		case '?':
			tokens = append(tokens, token{kind: tokenQuestion, text: "?"})
		case ':':
			tokens = append(tokens, token{kind: tokenColon, text: ":"})
		default:
			return nil, fmt.Errorf("unsupported token %q", ch)
		}
		i++
	}
	tokens = append(tokens, token{kind: tokenEOF})
	return tokens, nil
}

type expressionParser struct {
	tokens  []token
	index   int
	context *evalContext
}

func evaluateExpression(expression string, context *evalContext) (pineValue, error) {
	if value, handled, err := evaluateRequestSecurityExpression(expression, context); handled {
		return value, err
	}
	tokens, err := tokenize(expression)
	if err != nil {
		return pineValue{}, err
	}
	parser := &expressionParser{tokens: tokens, context: context}
	value, err := parser.parse()
	if err != nil {
		return pineValue{}, err
	}
	if parser.peek().kind != tokenEOF {
		return pineValue{}, fmt.Errorf("unexpected expression tail")
	}
	return value, nil
}

func (p *expressionParser) peek() token {
	return p.tokens[p.index]
}

func (p *expressionParser) next() token {
	tok := p.tokens[p.index]
	p.index++
	return tok
}

func (p *expressionParser) parse() (pineValue, error) {
	return p.parseTernary()
}

func (p *expressionParser) parseTernary() (pineValue, error) {
	condition, err := p.parseLogical()
	if err != nil || p.peek().kind != tokenQuestion {
		return condition, err
	}
	p.next()
	whenTrue, err := p.parseTernary()
	if err != nil {
		return pineValue{}, err
	}
	if p.next().kind != tokenColon {
		return pineValue{}, fmt.Errorf("expected ':' in conditional expression")
	}
	whenFalse, err := p.parseTernary()
	if err != nil {
		return pineValue{}, err
	}
	return chooseValue(condition, whenTrue, whenFalse, len(p.context.candles)), nil
}

func (p *expressionParser) parseLogical() (pineValue, error) {
	left, err := p.parseComparison()
	if err != nil {
		return pineValue{}, err
	}
	for p.peek().kind == tokenIdentifier && (strings.EqualFold(p.peek().text, "and") || strings.EqualFold(p.peek().text, "or")) {
		op := strings.ToLower(p.next().text)
		right, err := p.parseComparison()
		if err != nil {
			return pineValue{}, err
		}
		left = logicalValues(left, right, op, len(p.context.candles))
	}
	return left, nil
}

func (p *expressionParser) parseComparison() (pineValue, error) {
	left, err := p.parseAdditive()
	if err != nil {
		return pineValue{}, err
	}
	for p.peek().kind == tokenComparison {
		op := p.next().text
		right, err := p.parseAdditive()
		if err != nil {
			return pineValue{}, err
		}
		left = compareValues(left, right, op, len(p.context.candles))
	}
	return left, nil
}

func (p *expressionParser) parseAdditive() (pineValue, error) {
	left, err := p.parseMultiplicative()
	if err != nil {
		return pineValue{}, err
	}
	for p.peek().kind == tokenOperator && (p.peek().text == "+" || p.peek().text == "-") {
		op := p.next().text
		right, err := p.parseMultiplicative()
		if err != nil {
			return pineValue{}, err
		}
		left = combineValues(left, right, op, len(p.context.candles))
	}
	return left, nil
}

func (p *expressionParser) parseMultiplicative() (pineValue, error) {
	left, err := p.parseUnary()
	if err != nil {
		return pineValue{}, err
	}
	for p.peek().kind == tokenOperator && (p.peek().text == "*" || p.peek().text == "/") {
		op := p.next().text
		right, err := p.parseUnary()
		if err != nil {
			return pineValue{}, err
		}
		left = combineValues(left, right, op, len(p.context.candles))
	}
	return left, nil
}

func (p *expressionParser) parseUnary() (pineValue, error) {
	if p.peek().kind == tokenIdentifier && strings.EqualFold(p.peek().text, "not") {
		p.next()
		value, err := p.parseUnary()
		if err != nil {
			return pineValue{}, err
		}
		return logicalNotValue(value, len(p.context.candles)), nil
	}
	if p.peek().kind == tokenOperator && p.peek().text == "-" {
		p.next()
		value, err := p.parseUnary()
		if err != nil {
			return pineValue{}, err
		}
		return negateValue(value, len(p.context.candles)), nil
	}
	return p.parsePrimary()
}

func (p *expressionParser) parsePrimary() (pineValue, error) {
	tok := p.next()
	switch tok.kind {
	case tokenNumber:
		return numberValue(tok.value), nil
	case tokenString:
		return stringValue(tok.text), nil
	case tokenColor:
		return colorValue(tok.text), nil
	case tokenIdentifier:
		if p.peek().kind == tokenParen && p.peek().text == "(" {
			p.next()
			args := []callArg{}
			if !(p.peek().kind == tokenParen && p.peek().text == ")") {
				for {
					name := ""
					if p.peek().kind == tokenIdentifier && p.tokens[p.index+1].kind == tokenEquals {
						name = p.next().text
						p.next()
					}
					value, err := p.parseTernary()
					if err != nil {
						return pineValue{}, err
					}
					args = append(args, callArg{name: name, value: value})
					if p.peek().kind == tokenComma {
						p.next()
						continue
					}
					break
				}
			}
			if p.next().text != ")" {
				return pineValue{}, fmt.Errorf("unclosed call %s()", tok.text)
			}
			value, err := evaluateCall(tok.text, args, p.context)
			if err != nil {
				return pineValue{}, err
			}
			return p.parsePostfix(value)
		}
		value, err := resolveIdentifier(tok.text, p.context)
		if err != nil {
			return pineValue{}, err
		}
		return p.parsePostfix(value)
	case tokenParen:
		if tok.text == "(" {
			value, err := p.parseTernary()
			if err != nil {
				return pineValue{}, err
			}
			if p.next().text != ")" {
				return pineValue{}, fmt.Errorf("unclosed parenthesized expression")
			}
			return value, nil
		}
	}
	return pineValue{}, fmt.Errorf("expected expression")
}

func (p *expressionParser) parsePostfix(value pineValue) (pineValue, error) {
	current := value
	for p.peek().kind == tokenBracket && p.peek().text == "[" {
		p.next()
		offset := p.next()
		if offset.kind != tokenNumber {
			return pineValue{}, fmt.Errorf("history reference expects a numeric offset")
		}
		if p.next().text != "]" {
			return pineValue{}, fmt.Errorf("unclosed history reference")
		}
		current = shiftValue(current, int(math.Max(0, math.Round(offset.value))), len(p.context.candles))
	}
	return current, nil
}

func resolveIdentifier(name string, context *evalContext) (pineValue, error) {
	if stored, ok := context.variables[name]; ok {
		return stored, nil
	}
	if color, ok := namedColors[name]; ok {
		return colorValue(color), nil
	}
	if strings.HasPrefix(name, "input.") ||
		strings.HasPrefix(name, "plot.style_") ||
		strings.HasPrefix(name, "format.") ||
		strings.HasPrefix(name, "line.style_") ||
		strings.HasPrefix(name, "label.style_") ||
		strings.HasPrefix(name, "position.") ||
		strings.HasPrefix(name, "size.") ||
		strings.HasPrefix(name, "text.align_") ||
		strings.HasPrefix(name, "barmerge.") ||
		strings.HasPrefix(name, "xloc.") ||
		strings.HasPrefix(name, "yloc.") ||
		strings.HasPrefix(name, "extend.") {
		return stringValue(name), nil
	}
	switch name {
	case "integer", "float", "bool", "source", "string", "line", "linebr", "columns", "histogram", "solid", "dashed", "dotted":
		return stringValue(name), nil
	case "open", "high", "low", "close", "volume", "time":
		return sourceSeries(context.candles, name), nil
	case "bar_index":
		values := make([]float64, len(context.candles))
		for i := range values {
			values[i] = float64(i)
		}
		return seriesValue(values), nil
	case "last_bar_index":
		return numberValue(math.Max(0, float64(len(context.candles)-1))), nil
	case "last_bar_time":
		if len(context.candles) == 0 {
			return naNumber(), nil
		}
		return numberValue(float64(context.candles[len(context.candles)-1].Time)), nil
	case "barstate.islast":
		values := make([]float64, len(context.candles))
		if len(values) > 0 {
			values[len(values)-1] = 1
		}
		return seriesValue(values), nil
	case "barstate.isfirst":
		values := make([]float64, len(context.candles))
		if len(values) > 0 {
			values[0] = 1
		}
		return seriesValue(values), nil
	case "barstate.isconfirmed", "barstate.ishistory":
		values := make([]float64, len(context.candles))
		for i := range values {
			values[i] = 1
		}
		return seriesValue(values), nil
	case "barstate.isrealtime":
		return boolValue(false), nil
	case "timeframe.period":
		return stringValue(inferTimeframePeriod(context.candles)), nil
	case "syminfo.mintick":
		return numberValue(contextMintick(context)), nil
	case "syminfo.timezone":
		if context.symbol.timezone != "" {
			return stringValue(context.symbol.timezone), nil
		}
		return stringValue("UTC"), nil
	case "syminfo.type":
		if context.symbol.kind != "" {
			return stringValue(context.symbol.kind), nil
		}
		return stringValue("forex"), nil
	case "syminfo.tickerid":
		return stringValue(context.symbol.tickerID), nil
	case "hl2":
		return pairAverage(context.candles, "high", "low"), nil
	case "hlc3":
		return pairAverage(context.candles, "high", "low", "close"), nil
	case "ohlc4":
		return pairAverage(context.candles, "open", "high", "low", "close"), nil
	case "hlcc4":
		return pairAverage(context.candles, "high", "low", "close", "close"), nil
	case "true":
		return boolValue(true), nil
	case "false":
		return boolValue(false), nil
	case "ta.tr", "tr":
		return seriesValue(trueRangeSeries(context.candles)), nil
	case "na":
		return naNumber(), nil
	default:
		return pineValue{}, fmt.Errorf("unknown identifier %q", name)
	}
}

// callArgView adapts the raw call arguments to the named/positional lookups the
// builtin dispatch helpers use. Keeping the lookups on one small type lets the
// switch be grouped by semantics without duplicating accessor closures.
type callArgView struct {
	items []callArg
}

func (view callArgView) arg(index int) (pineValue, bool) {
	if index >= 0 && index < len(view.items) {
		return view.items[index].value, true
	}
	return pineValue{}, false
}

func (view callArgView) named(key string) (pineValue, bool) {
	for _, item := range view.items {
		if item.name == key {
			return item.value, true
		}
	}
	return pineValue{}, false
}

func (view callArgView) byNameOrIndex(key string, index int) pineValue {
	if value, ok := view.named(key); ok {
		return value
	}
	if value, ok := view.arg(index); ok {
		return value
	}
	return naNumber()
}

func evaluateCall(name string, args []callArg, context *evalContext) (pineValue, error) {
	if fn, ok := context.functions[name]; ok {
		fnContext := &evalContext{
			candles:        context.candles,
			variables:      map[string]pineValue{},
			functions:      context.functions,
			inputOverrides: context.inputOverrides,
			symbol:         context.symbol,
		}
		for key, value := range context.variables {
			fnContext.variables[key] = value
		}
		for i, param := range fn.params {
			if i < len(args) {
				fnContext.variables[param] = args[i].value
			} else {
				fnContext.variables[param] = naNumber()
			}
		}
		return evaluateExpression(fn.expression, fnContext)
	}

	view := callArgView{items: args}
	if value, handled, err := evaluateCallInputValueBuiltin(name, view, context); handled {
		return value, err
	}
	if value, handled, err := evaluateCallSeriesBuiltin(name, view, context); handled {
		return value, err
	}
	if value, handled, err := evaluateCallScalarBuiltin(name, view, context); handled {
		return value, err
	}
	return pineValue{}, fmt.Errorf("unsupported function %q", name+"()")
}

// evaluateCallInputValueBuiltin handles request/input/color/string/na/nz and the
// numeric reducers, which read their arguments by name or position.
func evaluateCallInputValueBuiltin(name string, view callArgView, context *evalContext) (pineValue, bool, error) {
	switch name {
	case "request.security":
		if len(view.items) >= 3 {
			return view.items[2].value, true, nil
		}
		return naNumber(), true, nil
	case "time":
		tf := ""
		if len(view.items) > 0 && view.items[0].value.kind == kindString {
			tf = view.items[0].value.text
		}
		if tf == "" {
			return sourceSeries(context.candles, "time"), true, nil
		}
		return seriesValue(timeframeOpenTimeSeries(context.candles, tf)), true, nil
	case "input", "input.int", "input.float", "input.source", "input.bool", "input.color", "input.string", "input.text_area", "input.timeframe", "input.symbol", "input.session":
		if value, ok := view.named("defval"); ok {
			return value, true, nil
		}
		if value, ok := view.arg(0); ok {
			return value, true, nil
		}
		return numberValue(0), true, nil
	case "color", "color.new":
		base, ok := view.arg(0)
		if !ok || (base.kind != kindColor && base.kind != kindColorSeries) {
			return colorValue(defaultColors[0]), true, nil
		}
		transp := view.byNameOrIndex("transp", 1)
		t := getAt(transp, 0, len(context.candles))
		if base.kind == kindColorSeries {
			values := make([]string, len(base.colors))
			for i, color := range base.colors {
				if color != "" && usable(t) {
					values[i] = withTransparency(color, t)
				} else {
					values[i] = color
				}
			}
			return colorSeriesValue(values), true, nil
		}
		if usable(t) {
			return colorValue(withTransparency(base.color, t)), true, nil
		}
		return base, true, nil
	case "na":
		if len(view.items) == 0 {
			return boolValue(true), true, nil
		}
		return naValue(view.items[0].value, len(context.candles)), true, nil
	case "nz":
		var fallback pineValue
		if len(view.items) > 1 {
			fallback = view.items[1].value
		} else {
			fallback = numberValue(0)
		}
		if len(view.items) == 0 {
			return fallback, true, nil
		}
		return nzValue(view.items[0].value, fallback, len(context.candles)), true, nil
	case "str.tostring":
		if len(view.items) == 0 {
			return stringValue(""), true, nil
		}
		format := pineValue{}
		if len(view.items) > 1 {
			format = view.items[1].value
		}
		return stringValue(formatPineTextValue(view.items[0].value, format, len(context.candles)-1, context)), true, nil
	case "str.format_time":
		if len(view.items) == 0 {
			return stringValue(""), true, nil
		}
		timezone := context.symbol.timezone
		if len(view.items) > 2 && view.items[2].value.kind == kindString {
			timezone = view.items[2].value.text
		}
		return stringValue(formatPineDate(
			getAt(view.items[0].value, len(context.candles)-1, len(context.candles)),
			timezone,
		)), true, nil
	case "math.abs", "abs":
		return mapNumeric(view.byNameOrIndex("", 0), len(context.candles), math.Abs), true, nil
	case "math.max", "max":
		values := make([]pineValue, len(view.items))
		for i, item := range view.items {
			values[i] = item.value
		}
		return reduceNumeric(values, len(context.candles), math.Max), true, nil
	case "math.min", "min":
		values := make([]pineValue, len(view.items))
		for i, item := range view.items {
			values[i] = item.value
		}
		return reduceNumeric(values, len(context.candles), math.Min), true, nil
	}
	return pineValue{}, false, nil
}

// evaluateCallSeriesBuiltin turns the ta.* calls into series values.
func evaluateCallSeriesBuiltin(name string, view callArgView, context *evalContext) (pineValue, bool, error) {
	switch name {
	case "ta.sma", "sma":
		return seriesValue(rollingAverage(toSeries(view.byNameOrIndex("source", 0), len(context.candles)), period(view.byNameOrIndex("length", 1)))), true, nil
	case "ta.ema", "ema":
		return seriesValue(exponentialAverage(toSeries(view.byNameOrIndex("source", 0), len(context.candles)), period(view.byNameOrIndex("length", 1)))), true, nil
	case "ta.rma", "rma":
		return seriesValue(runningMovingAverage(toSeries(view.byNameOrIndex("source", 0), len(context.candles)), period(view.byNameOrIndex("length", 1)))), true, nil
	case "ta.wma", "wma":
		return seriesValue(weightedMovingAverage(toSeries(view.byNameOrIndex("source", 0), len(context.candles)), period(view.byNameOrIndex("length", 1)))), true, nil
	case "ta.hma", "hma":
		return seriesValue(hullMovingAverage(toSeries(view.byNameOrIndex("source", 0), len(context.candles)), period(view.byNameOrIndex("length", 1)))), true, nil
	case "ta.vwma", "vwma":
		return seriesValue(volumeWeightedMovingAverage(
			toSeries(view.byNameOrIndex("source", 0), len(context.candles)),
			toSeries(sourceSeries(context.candles, "volume"), len(context.candles)),
			period(view.byNameOrIndex("length", 1)),
		)), true, nil
	case "ta.vwap", "vwap":
		anchor := "Session"
		if value := view.byNameOrIndex("anchor", 1); value.kind == kindString && strings.TrimSpace(value.text) != "" {
			anchor = value.text
		}
		vwapSeries, _ := anchoredVWAP(
			toSeries(view.byNameOrIndex("source", 0), len(context.candles)),
			context.candles,
			context.symbol.timezone,
			anchor,
		)
		return seriesValue(vwapSeries), true, nil
	case "ta.vwap_stdev", "vwap_stdev":
		anchor := "Session"
		if value := view.byNameOrIndex("anchor", 1); value.kind == kindString && strings.TrimSpace(value.text) != "" {
			anchor = value.text
		}
		_, stdevSeries := anchoredVWAP(
			toSeries(view.byNameOrIndex("source", 0), len(context.candles)),
			context.candles,
			context.symbol.timezone,
			anchor,
		)
		return seriesValue(stdevSeries), true, nil
	case "ta.rsi", "rsi":
		return seriesValue(rsiSeries(toSeries(view.byNameOrIndex("source", 0), len(context.candles)), period(view.byNameOrIndex("length", 1)))), true, nil
	case "ta.highest", "highest":
		return seriesValue(rollingExtreme(toSeries(view.byNameOrIndex("source", 0), len(context.candles)), period(view.byNameOrIndex("length", 1)), true)), true, nil
	case "ta.lowest", "lowest":
		return seriesValue(rollingExtreme(toSeries(view.byNameOrIndex("source", 0), len(context.candles)), period(view.byNameOrIndex("length", 1)), false)), true, nil
	case "ta.stdev", "stdev":
		return seriesValue(rollingStandardDeviation(toSeries(view.byNameOrIndex("source", 0), len(context.candles)), period(view.byNameOrIndex("length", 1)))), true, nil
	case "ta.change", "change":
		length := 1
		if len(view.items) > 1 {
			length = period(view.byNameOrIndex("length", 1))
		}
		return seriesValue(changeSeries(toSeries(view.byNameOrIndex("source", 0), len(context.candles)), length)), true, nil
	case "ta.crossover", "crossover":
		return seriesValue(crossSeries(toSeries(view.byNameOrIndex("source1", 0), len(context.candles)), toSeries(view.byNameOrIndex("source2", 1), len(context.candles)), "over")), true, nil
	case "ta.crossunder", "crossunder":
		return seriesValue(crossSeries(toSeries(view.byNameOrIndex("source1", 0), len(context.candles)), toSeries(view.byNameOrIndex("source2", 1), len(context.candles)), "under")), true, nil
	case "ta.pivothigh", "pivothigh":
		values, left, right := pivotCallInputs(view.items, context, "high")
		return seriesValue(pivotSeries(values, left, right, "high")), true, nil
	case "ta.pivotlow", "pivotlow":
		values, left, right := pivotCallInputs(view.items, context, "low")
		return seriesValue(pivotSeries(values, left, right, "low")), true, nil
	case "ta.median", "median":
		return seriesValue(rollingStatisticSeries(toSeries(view.byNameOrIndex("source", 0), len(context.candles)), period(view.byNameOrIndex("length", 1)), taMedianValue)), true, nil
	case "ta.percentile_linear_interpolation", "percentile_linear_interpolation":
		percentage := trailingNumber(toSeries(view.byNameOrIndex("percentage", 2), len(context.candles)))
		return seriesValue(rollingStatisticSeries(toSeries(view.byNameOrIndex("source", 0), len(context.candles)), period(view.byNameOrIndex("length", 1)), func(values []float64, length int) (float64, bool) {
			return taPercentileLinearInterpolation(values, length, percentage)
		})), true, nil
	case "ta.percentile_nearest_rank", "percentile_nearest_rank":
		percentage := trailingNumber(toSeries(view.byNameOrIndex("percentage", 2), len(context.candles)))
		return seriesValue(rollingStatisticSeries(toSeries(view.byNameOrIndex("source", 0), len(context.candles)), period(view.byNameOrIndex("length", 1)), func(values []float64, length int) (float64, bool) {
			return taPercentileNearestRank(values, length, percentage)
		})), true, nil
	case "ta.linreg", "linreg":
		return seriesValue(rollingLinregSeries(
			toSeries(view.byNameOrIndex("source", 0), len(context.candles)),
			period(view.byNameOrIndex("length", 1)),
			trailingInt(toSeries(view.byNameOrIndex("offset", 2), len(context.candles))),
		)), true, nil
	case "ta.correlation", "correlation":
		return seriesValue(rollingCorrelationSeries(
			toSeries(view.byNameOrIndex("source1", 0), len(context.candles)),
			toSeries(view.byNameOrIndex("source2", 1), len(context.candles)),
			period(view.byNameOrIndex("length", 2)),
		)), true, nil
	case "ta.dev", "dev":
		return seriesValue(rollingDeviationSeries(toSeries(view.byNameOrIndex("source", 0), len(context.candles)), period(view.byNameOrIndex("length", 1)))), true, nil
	case "ta.variance", "variance":
		return seriesValue(rollingVarianceSeries(toSeries(view.byNameOrIndex("source", 0), len(context.candles)), period(view.byNameOrIndex("length", 1)))), true, nil
	case "ta.range", "range":
		return seriesValue(rollingRangeSeries(toSeries(view.byNameOrIndex("source", 0), len(context.candles)), period(view.byNameOrIndex("length", 1)))), true, nil
	case "ta.roc", "roc":
		return seriesValue(rollingRateOfChangeSeries(toSeries(view.byNameOrIndex("source", 0), len(context.candles)), period(view.byNameOrIndex("length", 1)))), true, nil
	case "ta.rising", "rising":
		return seriesValue(rollingDirectionSeries(toSeries(view.byNameOrIndex("source", 0), len(context.candles)), period(view.byNameOrIndex("length", 1)), true)), true, nil
	case "ta.falling", "falling":
		return seriesValue(rollingDirectionSeries(toSeries(view.byNameOrIndex("source", 0), len(context.candles)), period(view.byNameOrIndex("length", 1)), false)), true, nil
	case "ta.tr", "tr":
		return seriesValue(trueRangeSeries(context.candles)), true, nil
	case "ta.atr", "atr":
		return seriesValue(runningMovingAverage(trueRangeSeries(context.candles), period(view.byNameOrIndex("length", 0)))), true, nil
	case "ta.barssince", "barssince":
		return seriesValue(barsSinceSeries(toSeries(view.byNameOrIndex("", 0), len(context.candles)))), true, nil
	case "ta.valuewhen", "valuewhen":
		return seriesValue(valueWhenSeries(
			toSeries(view.byNameOrIndex("condition", 0), len(context.candles)),
			toSeries(view.byNameOrIndex("source", 1), len(context.candles)),
			trailingInt(toSeries(view.byNameOrIndex("occurrence", 2), len(context.candles))),
		)), true, nil
	}
	return pineValue{}, false, nil
}

// evaluateCallScalarBuiltin handles the scalar math and string helpers.
func evaluateCallScalarBuiltin(name string, view callArgView, context *evalContext) (pineValue, bool, error) {
	switch name {
	case "math.round", "round":
		return mapNumeric(view.byNameOrIndex("", 0), len(context.candles), roundHalfAwayFromZero), true, nil
	case "math.floor", "floor":
		return mapNumeric(view.byNameOrIndex("", 0), len(context.candles), math.Floor), true, nil
	case "math.ceil", "ceil":
		return mapNumeric(view.byNameOrIndex("", 0), len(context.candles), math.Ceil), true, nil
	case "math.sign", "sign":
		return mapNumeric(view.byNameOrIndex("", 0), len(context.candles), signValue), true, nil
	case "str.length":
		return numberValue(float64(len([]rune(pineTextOf(view.byNameOrIndex("", 0), context))))), true, nil
	case "str.substring":
		// Note: byNameOrIndex with an empty key is wrong here because named("")
		// matches the first positional argument; read the trailing positions
		// through arg() instead.
		sourceText := pineTextOf(view.byNameOrIndex("source", 0), context)
		begin := 0
		if value, ok := view.named("begin_pos"); ok {
			begin = trailingInt(toSeries(value, len(context.candles)))
		} else if value, ok := view.arg(1); ok {
			begin = trailingInt(toSeries(value, len(context.candles)))
		}
		end := len([]rune(sourceText))
		if value, ok := view.named("end_pos"); ok {
			end = trailingInt(toSeries(value, len(context.candles)))
		} else if value, ok := view.arg(2); ok {
			end = trailingInt(toSeries(value, len(context.candles)))
		}
		return stringValue(substringText(sourceText, begin, end)), true, nil
	}
	return pineValue{}, false, nil
}
