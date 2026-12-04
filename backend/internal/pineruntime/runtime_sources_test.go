package pineruntime

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
)

func TestRuntimeIndicatorDiscoveryIsDisabledByDefault(t *testing.T) {
	isolateRuntimeIndicators(t, "")

	set := scanRuntimeIndicators("")
	if len(set.indicators) != 0 || len(set.errors) != 0 {
		t.Fatalf("unset directory must stay silent: %d indicators, %d errors", len(set.indicators), len(set.errors))
	}

	baseline, err := builtInIndicatorCatalog()
	if err != nil {
		t.Fatalf("built-in catalog: %v", err)
	}
	if len(baseline.Indicators) == 0 {
		t.Fatal("embedded catalog is empty")
	}
	merged, err := indicatorCatalogWithRuntimeSources()
	if err != nil {
		t.Fatalf("merged catalog: %v", err)
	}
	if len(merged.Indicators) != len(baseline.Indicators) {
		t.Fatalf("disabled discovery changed the catalog: %d definitions, want %d", len(merged.Indicators), len(baseline.Indicators))
	}
	if len(merged.Errors) != 0 {
		t.Fatalf("disabled discovery reported errors: %+v", merged.Errors)
	}
}

func TestRuntimeIndicatorMissingDirectoryStaysSilent(t *testing.T) {
	missing := filepath.Join(t.TempDir(), "not-mounted-yet")
	isolateRuntimeIndicators(t, "")
	t.Setenv(RuntimeIndicatorDirEnv, missing)

	set := scanRuntimeIndicators(missing)
	if len(set.indicators) != 0 || len(set.errors) != 0 {
		t.Fatalf("missing directory must stay silent: %d indicators, %d errors", len(set.indicators), len(set.errors))
	}

	baseline, err := builtInIndicatorCatalog()
	if err != nil {
		t.Fatalf("built-in catalog: %v", err)
	}
	merged, err := indicatorCatalogWithRuntimeSources()
	if err != nil {
		t.Fatalf("merged catalog: %v", err)
	}
	if len(merged.Indicators) != len(baseline.Indicators) || len(merged.Errors) != 0 {
		t.Fatalf("missing directory changed the catalog: %d definitions, %d errors", len(merged.Indicators), len(merged.Errors))
	}
}

func TestRuntimeIndicatorBadFilesAreIsolatedAndReported(t *testing.T) {
	dir := t.TempDir()
	isolateRuntimeIndicators(t, dir)

	writeRuntimePine(t, dir, "GOOD_A.pine", runtimeTestSource)
	writeRuntimePine(t, dir, "GOOD_B.pine", strings.Replace(runtimeTestSource, "Runtime Counter", "Runtime Second", 1))
	writeRuntimePine(t, dir, "broken.pine", "this is not a pine script\n")
	writeRuntimePine(t, dir, "empty.pine", "")
	writeRuntimePine(t, dir, "nonutf8.pine", "\xff\xfe\x00binary junk")
	writeRuntimePine(t, dir, "huge.pine", strings.Repeat("// padding\n", 40960))
	writeRuntimePine(t, dir, "notes.txt", "not an indicator")
	if err := os.Mkdir(filepath.Join(dir, "folder.pine"), 0o700); err != nil {
		t.Fatalf("mkdir folder.pine: %v", err)
	}

	set := scanRuntimeIndicators(dir)
	if len(set.indicators) != 2 {
		t.Fatalf("loadable indicators = %d (%v), want 2", len(set.indicators), runtimeIndicatorTypes(set))
	}
	if set.indicators[0].typeName != "GOOD_A" || set.indicators[1].typeName != "GOOD_B" {
		t.Fatalf("indicator order = %v, want [GOOD_A GOOD_B]", runtimeIndicatorTypes(set))
	}
	if len(set.errors) != 5 {
		t.Fatalf("scan errors = %d (%+v), want 5 (broken, empty, nonutf8, huge, folder)", len(set.errors), set.errors)
	}

	wantNames := []string{"broken.pine", "empty.pine", "folder.pine", "huge.pine", "nonutf8.pine"}
	for index, wantName := range wantNames {
		message := set.errors[index].Message
		if !strings.Contains(message, wantName) {
			t.Fatalf("error %d = %q, want it to name %q", index, message, wantName)
		}
		if strings.Contains(message, dir) {
			t.Fatalf("error %d leaks the configured directory: %q", index, message)
		}
	}
	if !strings.Contains(set.errors[3].Message, fmt.Sprint(maxSourceBytes)) {
		t.Fatalf("oversized file error = %q, want the byte limit", set.errors[3].Message)
	}

	// The same isolation must hold at the catalog boundary: the shipped
	// indicators plus both good files survive, and the bad files only show up
	// as per-file diagnostics.
	baseline, err := builtInIndicatorCatalog()
	if err != nil {
		t.Fatalf("built-in catalog: %v", err)
	}
	catalog, err := indicatorCatalogWithRuntimeSources()
	if err != nil {
		t.Fatalf("merged catalog: %v", err)
	}
	if len(catalog.Indicators) != len(baseline.Indicators)+2 {
		t.Fatalf("merged catalog definitions = %d, want %d", len(catalog.Indicators), len(baseline.Indicators)+2)
	}
	if len(catalog.Errors) != len(set.errors) {
		t.Fatalf("catalog errors = %d, want the %d per-file scan errors", len(catalog.Errors), len(set.errors))
	}
}

func TestRuntimeIndicatorFileNameRules(t *testing.T) {
	dir := t.TempDir()
	isolateRuntimeIndicators(t, dir)

	writeRuntimePine(t, dir, "lowercase.pine", runtimeTestSource)
	writeRuntimePine(t, dir, "A_B9.pine", runtimeTestSource)
	writeRuntimePine(t, dir, "bad-name.pine", runtimeTestSource)
	writeRuntimePine(t, dir, "1LEADING.pine", runtimeTestSource)
	writeRuntimePine(t, dir, "CUSTOM.pine", runtimeTestSource)

	set := scanRuntimeIndicators(dir)
	types := runtimeIndicatorTypes(set)
	if len(types) != 2 || types[0] != "A_B9" || types[1] != "LOWERCASE" {
		t.Fatalf("accepted types = %v, want [A_B9 LOWERCASE]", types)
	}
	if len(set.errors) != 3 {
		t.Fatalf("scan errors = %d (%+v), want 3", len(set.errors), set.errors)
	}
	joined := strings.Join(runtimeErrorMessages(set.errors), "\n")
	for _, wantName := range []string{"bad-name.pine", "1LEADING.pine", "CUSTOM.pine"} {
		if !strings.Contains(joined, wantName) {
			t.Fatalf("rejection for %q missing from %q", wantName, joined)
		}
	}
}

func TestRuntimeIndicatorsCoexistWithBuiltInsAndNeverShadowThem(t *testing.T) {
	dir := t.TempDir()
	isolateRuntimeIndicators(t, dir)

	writeRuntimePine(t, dir, "RUNTIME_ONLY.pine", runtimeTestSource)
	writeRuntimePine(t, dir, "SMA.pine", "//@version=6\nindicator(\"Shadow SMA\", overlay = false)\nplot(close)\n")

	baseline, err := builtInIndicatorCatalog()
	if err != nil {
		t.Fatalf("built-in catalog: %v", err)
	}
	merged, err := indicatorCatalogWithRuntimeSources()
	if err != nil {
		t.Fatalf("merged catalog: %v", err)
	}
	if len(merged.Indicators) != len(baseline.Indicators)+1 {
		t.Fatalf("merged definitions = %d, want %d (built-ins %d + 1 runtime, SMA collision skipped)",
			len(merged.Indicators), len(baseline.Indicators)+1, len(baseline.Indicators))
	}

	// No built-in may be missing or rewritten by a runtime drop-in.
	for _, builtIn := range baseline.Indicators {
		if got := findCatalogDefinition(t, merged, builtIn.Type); got.Name != builtIn.Name || got.Description != builtIn.Description {
			t.Fatalf("built-in %s was shadowed: got %+v, want %+v", builtIn.Type, got, builtIn)
		}
	}
	runtimeOnly := findCatalogDefinition(t, merged, "RUNTIME_ONLY")
	if runtimeOnly.Name != "Runtime Counter" || !runtimeOnly.SourceAvailable || !runtimeOnly.RequiresHistoryContext {
		t.Fatalf("runtime definition = %+v", runtimeOnly)
	}
	if len(merged.Errors) != 1 {
		t.Fatalf("collision errors = %d (%+v), want 1", len(merged.Errors), merged.Errors)
	}
	if message := merged.Errors[0].Message; !strings.Contains(message, "SMA.pine") || !strings.Contains(message, "built-in") {
		t.Fatalf("collision error = %q", message)
	}
}

func TestRuntimeIndicatorResolvesForDefinitionAndCompile(t *testing.T) {
	dir := t.TempDir()
	isolateRuntimeIndicators(t, dir)
	writeRuntimePine(t, dir, "MY_RUNTIME.pine", runtimeTestSource)

	definition, err := indicatorDefinition(IndicatorDefinitionRequest{IndicatorType: "my_runtime"})
	if err != nil {
		t.Fatalf("definition: %v", err)
	}
	if definition.Type != "MY_RUNTIME" || definition.Name != "Runtime Counter" || !definition.SourceAvailable {
		t.Fatalf("definition = %+v", definition)
	}
	if len(definition.Inputs) != 1 || definition.Inputs[0].Key != "length" {
		t.Fatalf("definition inputs = %+v", definition.Inputs)
	}

	request, err := indicatorCompileRequest(IndicatorRuntimeRequest{IndicatorType: "MY_RUNTIME", IndicatorID: "chart-1"})
	if err != nil {
		t.Fatalf("compile request: %v", err)
	}
	if request.ScriptID != "chart-1" || !strings.Contains(request.SourceCode, "Runtime Counter") {
		t.Fatalf("compile request = %+v", request)
	}

	// The embedded catalog keeps its own resolution path even when a runtime
	// directory is configured.
	builtInRequest, err := indicatorCompileRequest(IndicatorRuntimeRequest{IndicatorType: "SMA"})
	if err != nil {
		t.Fatalf("built-in compile request: %v", err)
	}
	if !strings.Contains(builtInRequest.SourceCode, "Moving Average Simple") {
		t.Fatal("built-in SMA no longer resolves the embedded source")
	}

	if _, err := indicatorCompileRequest(IndicatorRuntimeRequest{IndicatorType: "UNKNOWN_RUNTIME"}); err == nil {
		t.Fatal("unknown runtime type compiled instead of erroring")
	}
	if _, err := indicatorDefinition(IndicatorDefinitionRequest{IndicatorType: "UNKNOWN_RUNTIME"}); err == nil {
		t.Fatal("unknown runtime type returned a definition instead of erroring")
	}
}

func TestRuntimeIndicatorScanIsCachedUntilReconfigured(t *testing.T) {
	dir := t.TempDir()
	isolateRuntimeIndicators(t, dir)
	writeRuntimePine(t, dir, "FIRST.pine", runtimeTestSource)
	if got := len(runtimeIndicators().indicators); got != 1 {
		t.Fatalf("first scan indicators = %d, want 1", got)
	}

	writeRuntimePine(t, dir, "SECOND.pine", runtimeTestSource)
	if got := len(runtimeIndicators().indicators); got != 1 {
		t.Fatalf("cached scan picked up a new file without reconfigure: %d", got)
	}

	SetRuntimeIndicatorDir(dir)
	if got := len(runtimeIndicators().indicators); got != 2 {
		t.Fatalf("reconfigured scan indicators = %d, want 2", got)
	}
}

func TestRuntimeIndicatorEnvironmentOverridesProgrammaticDirectory(t *testing.T) {
	programmaticDir := t.TempDir()
	envDir := t.TempDir()
	writeRuntimePine(t, programmaticDir, "FROM_PROGRAMMATIC.pine", runtimeTestSource)
	writeRuntimePine(t, envDir, "FROM_ENV.pine", runtimeTestSource)

	isolateRuntimeIndicators(t, programmaticDir)
	t.Setenv(RuntimeIndicatorDirEnv, envDir)

	set := runtimeIndicators()
	if types := runtimeIndicatorTypes(set); len(types) != 1 || types[0] != "FROM_ENV" {
		t.Fatalf("scanned types = %v, want the environment directory only", types)
	}
}

func TestRuntimeIndicatorScanIsSafeForConcurrentRequests(t *testing.T) {
	dir := t.TempDir()
	isolateRuntimeIndicators(t, dir)
	writeRuntimePine(t, dir, "CONCURRENT.pine", runtimeTestSource)

	var wait sync.WaitGroup
	for worker := 0; worker < 8; worker++ {
		wait.Add(1)
		go func() {
			defer wait.Done()
			for request := 0; request < 5; request++ {
				if len(runtimeIndicators().indicators) != 1 {
					t.Errorf("concurrent scan lost the runtime indicator")
					return
				}
				catalog, err := indicatorCatalogWithRuntimeSources()
				if err != nil {
					t.Errorf("concurrent catalog: %v", err)
					return
				}
				if catalog.Indicators[len(catalog.Indicators)-1].Type != "CONCURRENT" {
					t.Errorf("concurrent catalog lost the runtime indicator")
					return
				}
			}
		}()
	}
	wait.Wait()
}

// TestRuntimeIndicatorScanDoesNotRecurseIntoSubdirectories pins the non-recursive
// contract: only regular *.pine files directly inside the configured directory are
// accepted. It also keeps a healthy top-level file so a recursive mutation makes
// the scan find the nested file instead of merely breaking the scan.
func TestRuntimeIndicatorScanDoesNotRecurseIntoSubdirectories(t *testing.T) {
	dir := t.TempDir()
	isolateRuntimeIndicators(t, dir)

	nested := filepath.Join(dir, "nested")
	if err := os.Mkdir(nested, 0o700); err != nil {
		t.Fatalf("mkdir nested: %v", err)
	}
	writeRuntimePine(t, nested, "NESTED.pine", runtimeTestSource)
	writeRuntimePine(t, dir, "TOP_LEVEL.pine", runtimeTestSource)

	set := scanRuntimeIndicators(dir)
	types := runtimeIndicatorTypes(set)
	if len(types) != 1 || types[0] != "TOP_LEVEL" {
		t.Fatalf("scan types = %v, want only TOP_LEVEL; a nested subdirectory must not be scanned", types)
	}
	if len(set.errors) != 0 {
		t.Fatalf("scan errors = %+v, want none for a nested fixture", set.errors)
	}

	catalog, err := indicatorCatalogWithRuntimeSources()
	if err != nil {
		t.Fatalf("merged catalog: %v", err)
	}
	for _, definition := range catalog.Indicators {
		if definition.Type == "NESTED" {
			t.Fatal("nested subdirectory indicator reached the catalog")
		}
	}
}
