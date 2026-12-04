package pineruntime

import (
	"context"
	"fmt"
	"testing"
)

// TestC4PublicReachability is the acceptance gate for the C4 function list: every
// entry must compile from plain Pine source and produce a usable value.
func TestC4PublicReachability(t *testing.T) {
	entries := []struct{ name, expr string }{
		{"ta.sma", "ta.sma(close, 5)"},
		{"ta.ema", "ta.ema(close, 5)"},
		{"ta.rma", "ta.rma(close, 5)"},
		{"ta.wma", "ta.wma(close, 5)"},
		{"ta.vwma", "ta.vwma(close, 5)"},
		{"ta.hma", "ta.hma(close, 5)"},
		{"ta.rsi", "ta.rsi(close, 5)"},
		{"ta.highest", "ta.highest(close, 5)"},
		{"ta.lowest", "ta.lowest(close, 5)"},
		{"ta.stdev", "ta.stdev(close, 5)"},
		{"ta.change", "ta.change(close, 1)"},
		{"ta.crossover", "ta.crossover(close, open)"},
		{"ta.crossunder", "ta.crossunder(close, open)"},
		{"ta.dev", "ta.dev(close, 5)"},
		{"ta.variance", "ta.variance(close, 5)"},
		{"ta.rising", "ta.rising(close, 3)"},
		{"ta.falling", "ta.falling(close, 3)"},
		{"ta.roc", "ta.roc(close, 5)"},
		{"ta.range", "ta.range(close, 5)"},
		{"ta.tr()", "ta.tr(true)"},
		{"ta.tr", "ta.tr"},
		{"ta.atr", "ta.atr(5)"},
		{"ta.barssince", "ta.barssince(close > 3)"},
		{"ta.valuewhen", "ta.valuewhen(close > 3, close, 0)"},
		{"ta.median", "ta.median(close, 5)"},
		{"ta.linreg", "ta.linreg(close, 5, 0)"},
		{"ta.correlation", "ta.correlation(close, open, 5)"},
		{"ta.percentile_linear_interpolation", "ta.percentile_linear_interpolation(close, 5, 50)"},
		{"ta.percentile_nearest_rank", "ta.percentile_nearest_rank(close, 5, 50)"},
		{"math.round", "math.round(close)"},
		{"math.floor", "math.floor(close)"},
		{"math.ceil", "math.ceil(close)"},
		{"math.sign", "math.sign(close)"},
		{"str.length", `str.length("abc")`},
		{"str.substring", `str.substring("abcdef", 1, 3)`},
	}
	rejected := []string{}
	for _, item := range entries {
		source := fmt.Sprintf("//@version=6\nindicator(\"c4\")\nplot(%s)\n", item.expr)
		response := Compile(context.Background(), CompileRequest{
			SourceCode: source,
			Candles:    taStatisticsCandles([]float64{1, 2, 3, 4, 5, 6, 7}),
		})
		if len(response.Errors) != 0 {
			rejected = append(rejected, fmt.Sprintf("%s -> %s", item.name, response.Errors[0].Message))
		}
	}
	if len(rejected) != 0 {
		t.Fatalf("C4 functions not publicly reachable:\n%v", rejected)
	}
}

// TestC4OutOfScopeFunctionsStayRejected pins the functions Codex excluded so the
// registration list does not silently grow.
func TestC4OutOfScopeFunctionsStayRejected(t *testing.T) {
	for _, expr := range []string{"ta.bb(close, 5, 2)", "ta.bbw(close, 5, 2)", "ta.macd(close, 5, 10, 3)", "ta.mom(close, 5)"} {
		source := fmt.Sprintf("//@version=6\nindicator(\"oos\")\nplot(%s)\n", expr)
		response := Compile(context.Background(), CompileRequest{
			SourceCode: source,
			Candles:    taStatisticsCandles([]float64{1, 2, 3, 4, 5}),
		})
		if len(response.Errors) == 0 {
			t.Fatalf("%s is out of C4 scope but was accepted", expr)
		}
	}
}