package pineruntime

import (
	"fmt"
	"strings"
	"testing"
	"time"
)

func TestRuntimeIndicatorScanFileCap(t *testing.T) {
	dir := t.TempDir()
	isolateRuntimeIndicators(t, dir)
	for index := 0; index < maxRuntimeIndicatorFiles+2; index++ {
		writeRuntimePine(t, dir, fmt.Sprintf("CAP_%03d.pine", index), runtimeTestSource)
	}

	set := scanRuntimeIndicators(dir)
	if len(set.indicators) != maxRuntimeIndicatorFiles {
		t.Fatalf("accepted indicators = %d, want the cap %d", len(set.indicators), maxRuntimeIndicatorFiles)
	}
	if len(set.errors) != 1 {
		t.Fatalf("errors = %+v, want exactly one accepted-limit summary", set.errors)
	}
	if message := set.errors[0].Message; !strings.Contains(message, "accepted limit") || !strings.Contains(message, "2 further candidates were skipped") {
		t.Fatalf("accepted-limit summary = %q", message)
	}
}

// TestRuntimeIndicatorDiagnosticsAreBoundedWithoutStoppingTheScan covers the
// diagnostics cap: a directory of broken files must not inflate catalog errors
// without bound, and the cap must not abort a scan that later finds valid files.
func TestRuntimeIndicatorDiagnosticsAreBoundedWithoutStoppingTheScan(t *testing.T) {
	dir := t.TempDir()
	isolateRuntimeIndicators(t, dir)

	const extraBroken = 6
	for index := 0; index < maxRuntimeIndicatorDiagnostics+extraBroken; index++ {
		writeRuntimePine(t, dir, fmt.Sprintf("BROKEN_%03d.pine", index), "")
	}
	// Sorts after the broken files, so it is only reached if the diagnostic cap
	// does not stop the scan.
	writeRuntimePine(t, dir, "ZZZ_GOOD.pine", runtimeTestSource)

	set := scanRuntimeIndicators(dir)
	if types := runtimeIndicatorTypes(set); len(types) != 1 || types[0] != "ZZZ_GOOD" {
		t.Fatalf("accepted types = %v, want the valid file to load past the diagnostic cap", types)
	}
	if len(set.errors) != maxRuntimeIndicatorDiagnostics+1 {
		t.Fatalf("scan errors = %d, want %d capped diagnostics plus one summary", len(set.errors), maxRuntimeIndicatorDiagnostics+1)
	}
	if !strings.Contains(set.errors[0].Message, "BROKEN_000.pine") {
		t.Fatalf("first diagnostic = %q, want an early broken file to still be reported", set.errors[0].Message)
	}
	summary := set.errors[len(set.errors)-1].Message
	if !strings.Contains(summary, fmt.Sprintf("%d further runtime indicator diagnostics were suppressed", extraBroken)) {
		t.Fatalf("summary = %q, want the dropped diagnostic count", summary)
	}
}

// TestRuntimeIndicatorCandidateLimitBoundsInspection pins the candidate limit: a
// directory holding far more .pine candidates than the limit must be inspected
// only up to the window, keep loading good files inside that window, keep
// diagnostics bounded, and report how many candidates were left unchecked.
func TestRuntimeIndicatorCandidateLimitBoundsInspection(t *testing.T) {
	dir := t.TempDir()
	isolateRuntimeIndicators(t, dir)

	const brokenBefore = 200
	const brokenAfter = 100
	for index := 0; index < brokenBefore; index++ {
		writeRuntimePine(t, dir, fmt.Sprintf("BAD_%03d.pine", index), "")
	}
	// Sorts after the BAD_* block but inside the candidate window, so the scan
	// must still accept it even though hundreds of broken files came first.
	writeRuntimePine(t, dir, "ZZZ_GOOD.pine", runtimeTestSource)
	// Broken tail: sorts after ZZZ_GOOD and is only partly inside the candidate
	// window.
	for index := 0; index < brokenAfter; index++ {
		writeRuntimePine(t, dir, fmt.Sprintf("ZZZ_TAIL_BAD_%03d.pine", index), "")
	}
	// Legal tail: sorts after every other candidate, so it sits outside the
	// candidate window. If the window truncation ever stops working this file is
	// read and accepted, which is exactly what distinguishes "truncated" from
	// "scanned end to end".
	writeRuntimePine(t, dir, "ZZZ_TAIL_GOOD.pine", runtimeTestSource)
	total := brokenBefore + 1 + brokenAfter + 1
	if total <= maxRuntimeIndicatorCandidates {
		t.Fatalf("fixture has %d candidates, must exceed the %d candidate limit", total, maxRuntimeIndicatorCandidates)
	}

	start := time.Now()
	set := scanRuntimeIndicators(dir)
	elapsed := time.Since(start)
	t.Logf("candidate-limit scan: candidates=%d accepted=%d errors=%d elapsed=%s", total, len(set.indicators), len(set.errors), elapsed)

	types := runtimeIndicatorTypes(set)
	if len(types) != 1 || types[0] != "ZZZ_GOOD" {
		if containsString(types, "ZZZ_TAIL_GOOD") {
			t.Fatalf("out-of-window legal file was read: accepted types = %v; ZZZ_TAIL_GOOD sorts after the %d-candidate window and must never be loaded", types, maxRuntimeIndicatorCandidates)
		}
		t.Fatalf("accepted types = %v, want exactly [ZZZ_GOOD]: the in-window good file must load after hundreds of broken files", types)
	}

	// The catalog is built from the same scan, so it must not expose the tail
	// file either.
	catalog, err := indicatorCatalogWithRuntimeSources()
	if err != nil {
		t.Fatalf("merged catalog: %v", err)
	}
	for _, definition := range catalog.Indicators {
		if definition.Type == "ZZZ_TAIL_GOOD" {
			t.Fatal("out-of-window legal file reached the catalog as ZZZ_TAIL_GOOD")
		}
	}

	wantSkipped := total - maxRuntimeIndicatorCandidates
	candidateSummary := ""
	for _, item := range set.errors {
		if strings.Contains(item.Message, "candidate limit") {
			candidateSummary = item.Message
		}
		if strings.Contains(item.Message, "accepted limit") {
			t.Fatalf("unexpected accepted-limit summary when the accepted cap was never reached: %q", item.Message)
		}
	}
	if candidateSummary == "" {
		t.Fatalf("no candidate-limit summary among %d errors", len(set.errors))
	}
	if !strings.Contains(candidateSummary, fmt.Sprintf("%d further candidates were not checked", wantSkipped)) {
		t.Fatalf("candidate summary = %q, want it to state %d skipped candidates", candidateSummary, wantSkipped)
	}
	if len(set.errors) != maxRuntimeIndicatorDiagnostics+2 {
		t.Fatalf("errors = %d, want %d capped diagnostics plus 2 limit summaries", len(set.errors), maxRuntimeIndicatorDiagnostics+2)
	}
	if elapsed > 30*time.Second {
		t.Fatalf("scan took %s; the candidate limit must bound the work", elapsed)
	}
}

// TestRuntimeIndicatorLimitInteractionsDoNotSwallowEachOther drives all three
// limits close to their boundary at once: enough broken files to exhaust the
// diagnostics cap, enough valid files to reach the accepted cap, and enough
// candidates in total to exceed the candidate cap. Each limit must emit its own
// summary, and the scan must not panic.
func TestRuntimeIndicatorLimitInteractionsDoNotSwallowEachOther(t *testing.T) {
	dir := t.TempDir()
	isolateRuntimeIndicators(t, dir)

	const broken = 80
	const good = maxRuntimeIndicatorFiles // fills the accepted limit exactly
	const extra = 60
	for index := 0; index < broken; index++ {
		writeRuntimePine(t, dir, fmt.Sprintf("AAA_BAD_%03d.pine", index), "")
	}
	for index := 0; index < good; index++ {
		writeRuntimePine(t, dir, fmt.Sprintf("BBB_GOOD_%03d.pine", index), runtimeTestSource)
	}
	// The last CCC_MORE_* files (all legal) sort outside the candidate window.
	// They are what makes truncation observable here: if the window regresses and
	// they are read, the accepted-skipped count becomes 60 instead of 48 and the
	// summary assertion below fails.
	for index := 0; index < extra; index++ {
		writeRuntimePine(t, dir, fmt.Sprintf("CCC_MORE_%03d.pine", index), runtimeTestSource)
	}
	total := broken + good + extra
	if total <= maxRuntimeIndicatorCandidates {
		t.Fatalf("fixture has %d candidates, must exceed the %d candidate limit", total, maxRuntimeIndicatorCandidates)
	}

	set := scanRuntimeIndicators(dir) // must not panic

	if len(set.indicators) != maxRuntimeIndicatorFiles {
		t.Fatalf("accepted indicators = %d, want the accepted cap %d", len(set.indicators), maxRuntimeIndicatorFiles)
	}
	wantCandidateSkipped := total - maxRuntimeIndicatorCandidates
	wantAcceptedSkipped := maxRuntimeIndicatorCandidates - broken - good
	wantDiagnosticsSuppressed := broken - maxRuntimeIndicatorDiagnostics
	summaries := map[string]string{}
	for _, item := range set.errors {
		switch {
		case strings.Contains(item.Message, "candidate limit"):
			summaries["candidate"] = item.Message
		case strings.Contains(item.Message, "accepted limit"):
			summaries["accepted"] = item.Message
		case strings.Contains(item.Message, "diagnostics were suppressed"):
			summaries["diagnostics"] = item.Message
		}
	}
	for _, key := range []string{"candidate", "accepted", "diagnostics"} {
		if summaries[key] == "" {
			t.Fatalf("missing %s summary among %d errors; the limits swallowed each other (%+v)", key, len(set.errors), set.errors)
		}
	}
	if !strings.Contains(summaries["candidate"], fmt.Sprintf("%d further candidates were not checked", wantCandidateSkipped)) {
		t.Fatalf("candidate summary = %q, want %d skipped", summaries["candidate"], wantCandidateSkipped)
	}
	if !strings.Contains(summaries["accepted"], fmt.Sprintf("%d further candidates were skipped without validation", wantAcceptedSkipped)) {
		t.Fatalf("accepted summary = %q, want %d skipped", summaries["accepted"], wantAcceptedSkipped)
	}
	if !strings.Contains(summaries["diagnostics"], fmt.Sprintf("%d further runtime indicator diagnostics were suppressed", wantDiagnosticsSuppressed)) {
		t.Fatalf("diagnostics summary = %q, want %d suppressed", summaries["diagnostics"], wantDiagnosticsSuppressed)
	}
	if len(set.errors) != maxRuntimeIndicatorDiagnostics+3 {
		t.Fatalf("errors = %d, want %d capped diagnostics plus 3 limit summaries", len(set.errors), maxRuntimeIndicatorDiagnostics+3)
	}
}
