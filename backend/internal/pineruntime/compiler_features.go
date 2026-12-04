package pineruntime

import (
	"regexp"
	"strings"
)

func unsupportedFeatures(source string) []string {
	features := []string{}
	cleaned := normalizeSource(source)
	checks := []struct {
		name    string
		pattern string
	}{
		{name: "strategies and broker orders", pattern: `(?m)\b(strategy\s*\(|strategy\.)`},
		{name: "libraries and imports", pattern: `(?m)^\s*(library|import|export)\b`},
		{name: "polylines", pattern: `\bpolyline\.`},
		{name: "lower-timeframe array requests", pattern: `\brequest\.security_lower_tf\s*\(`},
		{name: "request.security lookahead_on", pattern: `\bbarmerge\.lookahead_on\b`},
		{name: "request.security gaps_on", pattern: `\bbarmerge\.gaps_on\b`},
		{name: "unsupported bar/background visual calls", pattern: `\b(plotcandle|plotbar|barcolor|bgcolor)\s*\(`},
		{name: "realtime varip semantics", pattern: `\bvarip\b`},
		{name: "realtime rollback semantics", pattern: `\bbarstate\.isrealtime\b`},
		{name: "alert event delivery", pattern: `\b(alert|alertcondition)\s*\(`},
	}
	for _, check := range checks {
		if regexp.MustCompile(check.pattern).MatchString(cleaned) {
			features = append(features, check.name)
		}
	}
	if unsupportedRequestSecuritySymbol(cleaned) {
		features = append(features, "multi-symbol data requests")
	}
	return features
}

func unsupportedRequestSecuritySymbol(source string) bool {
	for _, body := range findCallBodies(source, "request.security") {
		args := parseCallArguments(body)
		symbol := strings.TrimSpace(rawArg(args, "symbol", 0))
		switch symbol {
		case "", "syminfo.tickerid", "syminfo.main_tickerid":
			// Empty/current-symbol identifiers are the only data contexts this
			// runtime can evaluate without a second market-data stream.
		default:
			return true
		}
	}
	return false
}

func blockingUnsupportedFeatures(source string) []string {
	blocked := []string{}
	for _, feature := range unsupportedFeatures(source) {
		switch feature {
		case "alert event delivery", "realtime rollback semantics":
			// These do not affect historical chart primitives. Report them in
			// UnsupportedFeatures while still compiling the closed-bar output.
			continue
		default:
			blocked = append(blocked, feature)
		}
	}
	return blocked
}

func unsupportedDeclarationExecutionProperties(meta ScriptMeta) []string {
	properties := meta.Properties
	if len(properties) == 0 {
		return nil
	}
	blocked := []string{}
	// A non-empty declaration timeframe changes the dataset on which the whole
	// script executes. Compile() only owns the candles supplied by its caller,
	// so pretending to apply this property would produce valid-looking but
	// semantically different output.
	if meta.Timeframe != "" {
		blocked = append(blocked, "timeframe/resolution")
	}
	for _, key := range []string{"timeframe_gaps", "resolution_gaps", "calc_bars_count", "dynamic_requests"} {
		if _, ok := properties[key]; ok {
			blocked = append(blocked, key)
		}
	}
	return blocked
}
