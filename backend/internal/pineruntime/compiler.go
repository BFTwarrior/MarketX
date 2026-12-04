package pineruntime

import (
	"context"
	"fmt"
	"math"
	"strings"
)

const outputPrecisionStyleKey = "__output.precision"

func normalizedIndicatorValueFormat(value any) string {
	raw, ok := value.(string)
	if !ok {
		return ""
	}
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "format.volume", "volume":
		return "volume"
	case "format.percent", "percent":
		return "percent"
	case "format.price", "price":
		return "price"
	default:
		// format.inherit and absent/unknown future values intentionally leave
		// the chart renderer's normal output format untouched.
		return ""
	}
}

func indicatorOutputPrecision(meta ScriptMeta, styles map[string]InputValue) *int {
	value := meta.Properties["precision"]
	if override, ok := styles[outputPrecisionStyleKey]; ok {
		if text, isString := override.(string); !isString || !strings.EqualFold(strings.TrimSpace(text), "default") {
			value = override
		}
	}
	number, ok := runtimeNumericValue(value)
	if !ok {
		return nil
	}
	precision := int(math.Max(0, math.Min(8, math.Round(number))))
	return &precision
}

func applyIndicatorOutputPresentation(result *IndicatorResult, meta ScriptMeta, styles map[string]InputValue) {
	valueFormat := normalizedIndicatorValueFormat(meta.Properties["format"])
	precision := indicatorOutputPrecision(meta, styles)
	if valueFormat == "" && precision == nil {
		return
	}
	for index := range result.Series {
		result.Series[index].ValueFormat = valueFormat
		if precision != nil {
			seriesPrecision := *precision
			result.Series[index].Precision = &seriesPrecision
		}
	}
}

func Compile(ctx context.Context, req CompileRequest) CompileResponse {
	meta := ExtractMeta(req.SourceCode)
	id := req.ScriptID
	if id == "" {
		id = "custom"
	}
	resp := newCompileResponse(req, meta, id)
	if validateCompileRequest(&req, meta, &resp) {
		return resp
	}
	select {
	case <-ctx.Done():
		resp.Errors = append(resp.Errors, RuntimeError{Message: ctx.Err().Error()})
		return resp
	default:
	}
	if result, handled, errors := compileStatefulPine(ctx, req, id); handled {
		resp.Result = result
		resp.Result.ID = id
		resp.Errors = append(resp.Errors, errors...)
		applyIndicatorOutputPresentation(&resp.Result, meta, req.StyleOverrides)
		if req.ReplayCutoff != nil {
			resp.Result = clampIndicatorResultToReplay(resp.Result, *req.ReplayCutoff)
		}
		return resp
	}
	return compileVectorPine(ctx, req, id, meta, resp)
}

// newCompileResponse builds the response envelope before request validation.
func newCompileResponse(req CompileRequest, meta ScriptMeta, id string) CompileResponse {
	return CompileResponse{
		Meta: meta,
		Result: IndicatorResult{
			ID:     id,
			Series: []IndicatorSeries{},
		},
		Errors:              []RuntimeError{},
		Warnings:            []RuntimeError{},
		UnsupportedFeatures: unsupportedFeatures(req.SourceCode),
	}
}

// validateCompileRequest applies the source size, Pine version, unsupported
// feature, declaration property and replay cutoff gates, emits the version
// warnings, normalises the candles, and reports whether evaluation must stop.
func validateCompileRequest(req *CompileRequest, meta ScriptMeta, resp *CompileResponse) bool {
	if len(req.SourceCode) > maxSourceBytes {
		resp.Errors = append(resp.Errors, RuntimeError{Message: "source is too large"})
		return true
	}
	if meta.Version > 6 {
		feature := fmt.Sprintf("Pine version %d (only versions through v6 are supported)", meta.Version)
		resp.UnsupportedFeatures = append(resp.UnsupportedFeatures, feature)
		resp.Errors = append(resp.Errors, RuntimeError{Message: "unsupported Pine version: " + feature})
		return true
	}
	if meta.Version == 0 {
		resp.Warnings = append(resp.Warnings, RuntimeError{Message: "Pine version is not declared; using the v5-compatible historical subset"})
	} else if meta.Version < 5 {
		resp.Warnings = append(resp.Warnings, RuntimeError{Message: fmt.Sprintf("legacy Pine v%d syntax is accepted through the compatibility subset; v5/v6 semantics are preferred", meta.Version)})
	} else if meta.Version == 6 {
		resp.Warnings = append(resp.Warnings, RuntimeError{Message: "Pine v6 runs in documented closed-bar compatibility mode; realtime rollback and varip semantics remain unsupported"})
	}
	if blocked := blockingUnsupportedFeatures(req.SourceCode); len(blocked) > 0 {
		resp.Errors = append(resp.Errors, RuntimeError{Message: "unsupported Pine features: " + strings.Join(blocked, ", ")})
		return true
	}
	if blocked := unsupportedDeclarationExecutionProperties(meta); len(blocked) > 0 {
		resp.Errors = append(resp.Errors, RuntimeError{Message: "unsupported Pine declaration execution properties: " + strings.Join(blocked, ", ")})
		return true
	}
	if err := validateReplayCutoff(req.ReplayCutoff); err != nil {
		resp.Errors = append(resp.Errors, RuntimeError{Message: err.Error()})
		return true
	}
	req.Candles = normalizeRuntimeCandles(req.Candles)
	if req.ReplayCutoff != nil {
		// Replay is a fresh historical execution, not a full-history execution
		// followed by a visual crop. Truncate before the VM/vector evaluator sees
		// the input so pivots, request.security(), and mutable objects cannot
		// observe a future bar.
		req.Candles = candlesThroughReplayCutoff(req.Candles, *req.ReplayCutoff)
	}
	if len(req.Candles) > maxCompileCandles {
		req.Candles = req.Candles[len(req.Candles)-maxCompileCandles:]
		resp.Warnings = append(resp.Warnings, RuntimeError{Message: fmt.Sprintf("compile input truncated to %d candles", maxCompileCandles)})
	}
	return false
}

// compileOutput is one evaluator branch's contribution to the final result; the
// branches are merged in their historical fill/hline, plot, object order.
type compileOutput struct {
	hlines      []hlineDef
	plotHandles map[string][]float64
	series      []IndicatorSeries
	labels      []IndicatorOverlayLabel
	dashboard   *IndicatorDashboard
	errors      []RuntimeError
}

// compileVectorPine runs the vector evaluator path: assignments establish the
// immutable evaluation context, three independent output branches fill the
// result concurrently, and fills/hlines are appended before the plot series.
func compileVectorPine(ctx context.Context, req CompileRequest, id string, meta ScriptMeta, resp CompileResponse) CompileResponse {
	cleaned := normalizeSource(req.SourceCode)
	evalCtx := &evalContext{
		candles:        req.Candles,
		variables:      map[string]pineValue{},
		functions:      map[string]pineFunction{},
		inputOverrides: req.InputOverrides,
		symbol: pineSymbolInfo{
			tickerID: strings.TrimSpace(req.Symbol),
			kind:     strings.TrimSpace(req.SymbolType),
			mintick:  req.Mintick,
			timezone: strings.TrimSpace(req.Timezone),
		},
	}
	readAssignments(cleaned, evalCtx, &resp.Errors)

	// Assignments establish the immutable evaluation context. The three output
	// branches below are independent and can be evaluated concurrently while
	// preserving their historical fill/hline, plot, object result ordering.
	jobs := []orderedJob[compileOutput]{
		func(context.Context) (compileOutput, error) {
			output := compileOutput{errors: []RuntimeError{}}
			output.hlines = readHlines(cleaned, evalCtx, req.StyleOverrides, &output.errors)
			return output, nil
		},
		func(context.Context) (compileOutput, error) {
			output := compileOutput{errors: []RuntimeError{}}
			output.series, output.plotHandles = readPlots(cleaned, evalCtx, req.Candles, req.StyleOverrides, &output.errors)
			return output, nil
		},
		func(context.Context) (compileOutput, error) {
			output := compileOutput{errors: []RuntimeError{}}
			objectResult := compileObjectRuntime(cleaned, req.Candles, id, evalCtx, req.StyleOverrides, &output.errors)
			if objectResult != nil {
				output.series = objectResult.Series
				output.labels = objectResult.Labels
				output.dashboard = objectResult.Dashboard
			}
			return output, nil
		},
	}
	outputs, err := runOrderedJobs(ctx, jobs, len(jobs))
	if err != nil {
		resp.Errors = append(resp.Errors, RuntimeError{Message: err.Error()})
		return resp
	}
	hlineFills, plotFills := resolveFillSeries(
		cleaned,
		evalCtx,
		outputs[0].hlines,
		outputs[1].plotHandles,
		req.Candles,
		req.StyleOverrides,
		&resp.Errors,
	)
	resp.Result.Series = append(resp.Result.Series, hlineFills...)
	for _, line := range outputs[0].hlines {
		if !line.visible {
			continue
		}
		extendToVisibleRange := true
		resp.Result.Series = append(resp.Result.Series, IndicatorSeries{
			Key: line.title, Color: line.color, Data: flatLinePoints(line.value, req.Candles), Type: "line",
			LineWidth: &line.lineWidth, LineStyle: &line.lineStyle, ExtendToVisibleRange: &extendToVisibleRange,
		})
	}
	resp.Result.Series = append(resp.Result.Series, plotFills...)
	for _, output := range outputs {
		resp.Result.Series = append(resp.Result.Series, output.series...)
		resp.Result.Labels = append(resp.Result.Labels, output.labels...)
		if output.dashboard != nil {
			resp.Result.Dashboard = output.dashboard
		}
		resp.Errors = append(resp.Errors, output.errors...)
	}
	if len(resp.Result.Series) == 0 && len(resp.Result.Labels) == 0 && resp.Result.Dashboard == nil && len(resp.Errors) == 0 {
		resp.Errors = append(resp.Errors, RuntimeError{Message: "No supported plot(), hline(), fill(), or drawing object output found"})
	}
	applyIndicatorOutputPresentation(&resp.Result, meta, req.StyleOverrides)
	if req.ReplayCutoff != nil {
		resp.Result = clampIndicatorResultToReplay(resp.Result, *req.ReplayCutoff)
	}
	return resp
}
