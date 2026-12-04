package pineruntime

import (
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"unicode/utf8"
)

// Runtime indicator discovery
//
// Built-in indicators are compiled into the binary from sources/ (see
// builtin_manifest.go): a folder is the whole contract and adding one is a
// rebuild. Some deployments also need to drop a shareable Pine indicator onto
// the host without rebuilding, so this file adds an optional, operator-owned
// directory that is scanned once per process for standalone *.pine files. Each
// accepted file becomes a catalog entry and compiles through the same Compile
// pipeline as every other indicator.
//
// # Safety boundary
//
// A runtime directory is untrusted input: whoever can write it can submit
// arbitrary Pine text. The boundary is deliberate and narrow:
//
//   - The directory is operator configuration only (PINERUNTIME_INDICATOR_DIR or
//     SetRuntimeIndicatorDir). No HTTP route accepts a directory or file path, so
//     a request can never point the scanner at an arbitrary location.
//   - The scan is non-recursive, and each candidate is lstat-inspected before any
//     open: fs.DirEntry.Info reports the link itself, so symlinks, devices, pipes
//     and nested trees are rejected without being followed.
//   - Opening a candidate is still defensive about replacement races. The opened
//     handle must (a) report a regular file from its own f.Stat (an os.Open of a
//     swapped symlink may reach a device or a directory), and (b) be the same
//     object the directory entry described via os.SameFile, which compares the
//     inode on Unix and the volume serial/file index on Windows. A path that was
//     swapped for a symlink or another file between listing and open is rejected,
//     never read.
//   - Reads are bounded by io.LimitReader(handle, maxSourceBytes+1), so a file
//     that is oversized or grows while being read is rejected at the byte budget
//     instead of being buffered first. The number of accepted files is capped, and
//     every file must be valid UTF-8 and declare an indicator()/study() entry
//     point. Anything else is skipped and reported.
//   - Errors exposed to the browser carry the file's base name and a reason,
//     never the operator's absolute path.
//   - Accepted source reaches only the Pine parser/VM, which has no filesystem,
//     network or process access. Candle count, per-request timeout and the job
//     cache bound execution exactly as they do for user-submitted scripts.
//   - Built-in indicators always win a type collision, so a dropped file can
//     never silently replace a shipped indicator.
//
// A malformed file never fails the catalog. It is skipped and surfaced in
// IndicatorCatalogResponse.Errors, mirroring the per-item error isolation of the
// compute endpoint.

const (
	// RuntimeIndicatorDirEnv names the optional environment variable that
	// enables runtime indicator discovery. Empty (the default) keeps discovery
	// off and makes the catalog identical to the embedded one.
	RuntimeIndicatorDirEnv = "PINERUNTIME_INDICATOR_DIR"

	runtimeIndicatorSuffix = ".pine"
	// maxRuntimeIndicatorCandidates bounds how many *.pine candidates one scan
	// inspects, independently of the accepted and diagnostics limits. Those two
	// cap what is accepted and reported, not how much directory walking and file
	// reading happens: without a candidate limit a directory holding thousands of
	// broken files would still be read end to end on the first catalog request.
	maxRuntimeIndicatorCandidates = 256
	// maxRuntimeIndicatorFiles bounds how many indicators one scan accepts so an
	// operator mistake (or a hostile drop) cannot flood the catalog.
	maxRuntimeIndicatorFiles = 128
	// maxRuntimeIndicatorDiagnostics bounds the skip diagnostics of one scan
	// independently of maxRuntimeIndicatorFiles: that limit caps accepted
	// indicators, so a directory full of broken files (zero accepted) could
	// otherwise inflate IndicatorCatalogResponse.Errors without bound. When the
	// cap is reached the scan keeps running so valid files later in name order
	// still load, and one summary entry reports how many diagnostics were dropped.
	maxRuntimeIndicatorDiagnostics = 64
	// maxRuntimeIndicatorTypeLength bounds the catalog key derived from a file
	// name, keeping the key a small, safe identifier.
	maxRuntimeIndicatorTypeLength = 64
	// runtimeIndicatorReservedType is reserved for user scripts that ship their
	// own source; a runtime file must not claim it.
	runtimeIndicatorReservedType = "CUSTOM"
)

// runtimeIndicatorTypePattern is the catalog key alphabet. Upper-case ASCII
// letters, digits and underscores only, so a file name can never inject a key
// the frontend or JSON contract cannot handle.
var runtimeIndicatorTypePattern = regexp.MustCompile(`^[A-Z][A-Z0-9_]*$`)

// runtimeIndicatorSource is one validated runtime .pine file.
type runtimeIndicatorSource struct {
	// typeName is the catalog key derived from the upper-cased file name.
	typeName string
	// fileName is the base name only. Error messages never include the
	// configured directory, so a browser cannot learn the host layout.
	fileName string
	source   string
}

// runtimeIndicatorSet is the memoized outcome of one directory scan.
type runtimeIndicatorSet struct {
	indicators []runtimeIndicatorSource
	byType     map[string]runtimeIndicatorSource
	errors     []RuntimeError
}

var runtimeIndicatorState struct {
	mu        sync.Mutex
	dir       string
	loaded    bool
	loadedFor string
	set       runtimeIndicatorSet
}

// SetRuntimeIndicatorDir overrides the runtime indicator directory for this
// process and drops the cached scan. Passing "" disables discovery. The
// environment variable takes precedence over this value so production
// configuration lives in one place; callers that manage the directory
// programmatically should leave the variable unset.
func SetRuntimeIndicatorDir(dir string) {
	dir = strings.TrimSpace(dir)

	runtimeIndicatorState.mu.Lock()
	defer runtimeIndicatorState.mu.Unlock()

	runtimeIndicatorState.dir = dir
	runtimeIndicatorState.loaded = false
	runtimeIndicatorState.loadedFor = ""
	runtimeIndicatorState.set = runtimeIndicatorSet{}
}

// runtimeIndicatorDirectory resolves the configured directory. An empty result
// means discovery is disabled.
func runtimeIndicatorDirectory() string {
	if env := strings.TrimSpace(os.Getenv(RuntimeIndicatorDirEnv)); env != "" {
		return filepath.Clean(env)
	}

	runtimeIndicatorState.mu.Lock()
	defer runtimeIndicatorState.mu.Unlock()
	return runtimeIndicatorState.dir
}

// runtimeIndicators returns the cached scan for the configured directory. The
// scan happens at most once per configured directory; adding or editing a file
// takes effect on the next process start (or after SetRuntimeIndicatorDir),
// matching the "copy a folder in, restart" contract of the embedded catalog.
func runtimeIndicators() runtimeIndicatorSet {
	dir := runtimeIndicatorDirectory()

	runtimeIndicatorState.mu.Lock()
	if runtimeIndicatorState.loaded && runtimeIndicatorState.loadedFor == dir {
		set := runtimeIndicatorState.set
		runtimeIndicatorState.mu.Unlock()
		return set
	}
	runtimeIndicatorState.mu.Unlock()

	scanned := scanRuntimeIndicators(dir)

	runtimeIndicatorState.mu.Lock()
	defer runtimeIndicatorState.mu.Unlock()
	// Another goroutine may have scanned the same directory first; keep one
	// result so every request observes the same catalog.
	if !runtimeIndicatorState.loaded || runtimeIndicatorState.loadedFor != dir {
		runtimeIndicatorState.loaded = true
		runtimeIndicatorState.loadedFor = dir
		runtimeIndicatorState.set = scanned
	}
	return runtimeIndicatorState.set
}

// scanRuntimeIndicators reads one configured directory. It is a pure function of
// the directory contents so tests and integrations can inspect a scan without
// touching the process-wide cache.
//
// Failure handling is per file: one unreadable or malformed file is skipped and
// recorded, and every other file still loads. An unset directory is the normal
// default and produces neither indicators nor errors. A configured-but-missing
// directory also stays silent so a not-yet-mounted volume cannot break the
// shipped catalog; an unreadable directory is reported instead.
func scanRuntimeIndicators(dir string) runtimeIndicatorSet {
	set := runtimeIndicatorSet{
		indicators: []runtimeIndicatorSource{},
		byType:     map[string]runtimeIndicatorSource{},
		errors:     []RuntimeError{},
	}

	dir = strings.TrimSpace(dir)
	if dir == "" {
		return set
	}

	entries, err := os.ReadDir(dir)
	if err != nil {
		if errors.Is(err, fs.ErrNotExist) {
			return set
		}
		set.errors = append(set.errors, RuntimeError{
			Message: "runtime indicator directory is not readable; runtime indicators are disabled",
		})
		return set
	}

	// Count *.pine candidates before inspecting any of them. os.ReadDir has
	// already materialised the listing, so this pre-pass costs no extra I/O; it
	// lets the scan report how many candidates were skipped and stop before
	// touching more files than the candidate limit allows.
	skippedCandidates := runtimeIndicatorSkippedCandidates(entries)

	suppressed := 0
	record := func(diagnostic RuntimeError) {
		if len(set.errors) >= maxRuntimeIndicatorDiagnostics {
			suppressed++
			return
		}
		set.errors = append(set.errors, diagnostic)
	}

	accepted := 0
	checked := 0
	acceptedSkipped := 0
	for _, entry := range entries {
		if !isRuntimeIndicatorCandidate(entry.Name()) {
			continue
		}
		if checked >= maxRuntimeIndicatorCandidates {
			// Candidate limit: stop inspecting. The listing was counted up front,
			// so the summary below reports exactly how many were left unchecked.
			break
		}
		checked++
		if accepted >= maxRuntimeIndicatorFiles {
			// Accepted limit: keep walking the candidate window so candidate
			// accounting stays exact, but skip validation of the rest. This keeps
			// a directory of broken files from blocking the scan before the
			// candidate limit is reached.
			acceptedSkipped++
			continue
		}
		source, diagnostic := inspectRuntimeIndicatorCandidate(dir, entry)
		if diagnostic != nil {
			record(*diagnostic)
			continue
		}
		if existing, duplicate := set.byType[source.typeName]; duplicate {
			record(runtimeIndicatorSkipError(source.fileName, fmt.Sprintf(
				"duplicate runtime indicator type %q already provided by %q; the first file in name order wins",
				source.typeName, existing.fileName,
			)))
			continue
		}
		set.byType[source.typeName] = source
		set.indicators = append(set.indicators, source)
		accepted++
	}

	appendRuntimeIndicatorScanDiagnostics(&set, skippedCandidates, acceptedSkipped, suppressed)

	// os.ReadDir already returns name order, but the catalog order is derived
	// from the type key, so sort explicitly to keep it deterministic even when
	// names differ only by case on a case-insensitive filesystem.
	sort.Slice(set.indicators, func(i, j int) bool {
		return set.indicators[i].typeName < set.indicators[j].typeName
	})
	return set
}

// isRuntimeIndicatorCandidate reports whether a directory entry name is a .pine
// candidate.
func isRuntimeIndicatorCandidate(name string) bool {
	return strings.EqualFold(filepath.Ext(name), runtimeIndicatorSuffix)
}

// runtimeIndicatorSkippedCandidates counts the .pine entries and returns how many
// exceed the candidate inspection budget.
func runtimeIndicatorSkippedCandidates(entries []fs.DirEntry) int {
	total := 0
	for _, entry := range entries {
		if isRuntimeIndicatorCandidate(entry.Name()) {
			total++
		}
	}
	if total > maxRuntimeIndicatorCandidates {
		return total - maxRuntimeIndicatorCandidates
	}
	return 0
}

// inspectRuntimeIndicatorCandidate validates one candidate directory entry and
// its body, returning either the accepted source or the diagnostic to record.
// The entry checks here are the first of the three layers the read path repeats
// against the opened handle, so nothing is followed before the body is read.
func inspectRuntimeIndicatorCandidate(dir string, entry fs.DirEntry) (runtimeIndicatorSource, *RuntimeError) {
	name := entry.Name()
	entryInfo, infoErr := entry.Info()
	if infoErr != nil {
		diagnostic := runtimeIndicatorSkipError(name, "cannot be inspected")
		return runtimeIndicatorSource{}, &diagnostic
	}
	if entryInfo.Mode()&fs.ModeSymlink != 0 {
		// Symlinks are never followed: a runtime source must stay inside the
		// configured directory and its target can change at any time.
		diagnostic := runtimeIndicatorSkipError(name, "is a symbolic link")
		return runtimeIndicatorSource{}, &diagnostic
	}
	if entryInfo.IsDir() {
		// A folder whose name ends in .pine is a layout mistake, not an
		// indicator; say so instead of silently skipping it.
		diagnostic := runtimeIndicatorSkipError(name, "is a directory")
		return runtimeIndicatorSource{}, &diagnostic
	}
	if !entryInfo.Mode().IsRegular() {
		diagnostic := runtimeIndicatorSkipError(name, "is not a regular file")
		return runtimeIndicatorSource{}, &diagnostic
	}
	typeName := runtimeIndicatorTypeName(name)
	if typeName == "" {
		diagnostic := runtimeIndicatorSkipError(name, fmt.Sprintf(
			"file name must map to a catalog type of 1-%d letters, digits or underscores starting with a letter",
			maxRuntimeIndicatorTypeLength,
		))
		return runtimeIndicatorSource{}, &diagnostic
	}
	if typeName == runtimeIndicatorReservedType {
		diagnostic := runtimeIndicatorSkipError(name,
			fmt.Sprintf("type %s is reserved for user scripts that ship their own source", runtimeIndicatorReservedType))
		return runtimeIndicatorSource{}, &diagnostic
	}
	source, err := readRuntimeIndicatorFile(dir, name, entryInfo)
	if err != nil {
		diagnostic := runtimeIndicatorSkipError(name, err.Error())
		return runtimeIndicatorSource{}, &diagnostic
	}
	return runtimeIndicatorSource{typeName: typeName, fileName: name, source: source}, nil
}

// appendRuntimeIndicatorScanDiagnostics appends the per-scan summaries for the
// candidate, accepted and diagnostic limits.
func appendRuntimeIndicatorScanDiagnostics(set *runtimeIndicatorSet, skippedCandidates, acceptedSkipped, suppressed int) {
	if skippedCandidates > 0 {
		set.errors = append(set.errors, RuntimeError{Message: fmt.Sprintf(
			"runtime indicator candidate limit of %d .pine files reached; %d further candidates were not checked",
			maxRuntimeIndicatorCandidates, skippedCandidates,
		)})
	}
	if acceptedSkipped > 0 {
		set.errors = append(set.errors, RuntimeError{Message: fmt.Sprintf(
			"runtime indicator accepted limit of %d indicators reached; %d further candidates were skipped without validation",
			maxRuntimeIndicatorFiles, acceptedSkipped,
		)})
	}
	if suppressed > 0 {
		set.errors = append(set.errors, RuntimeError{Message: fmt.Sprintf(
			"%d further runtime indicator diagnostics were suppressed; the first %d are listed",
			suppressed, maxRuntimeIndicatorDiagnostics,
		)})
	}
}

// runtimeIndicatorReadHandle is the minimal read-side surface the scan needs from
// an opened candidate: Stat() for the post-open checks, Read() for the byte
// budget, Close() for cleanup. *os.File is the production implementation.
type runtimeIndicatorReadHandle interface {
	Stat() (fs.FileInfo, error)
	Read([]byte) (int, error)
	Close() error
}

// runtimeIndicatorOpen opens a candidate for reading. It is a package-level test
// seam, not a production switch point: the default is os.Open, so any run that
// does not replace it behaves byte-for-byte like a direct os.Open call. Tests
// replace it (and restore it via t.Cleanup) to hand the read path a handle whose
// Stat() size stays below the limit while Read() streams more bytes, which is the
// only way to exercise the LimitReader byte budget independently of the
// handleInfo.Size() pre-check. Production code must never assign this variable.
var runtimeIndicatorOpen = func(path string) (runtimeIndicatorReadHandle, error) {
	return os.Open(path)
}

// readRuntimeIndicatorFile validates and reads one candidate. entryInfo is the
// directory entry snapshot captured by the caller before this function runs: the
// opened handle is compared against it so a path swapped for a symlink or another
// file between the listing and the open is rejected instead of followed. The
// returned error is phrased for the public catalog response: it never repeats the
// absolute path the operator configured.
func readRuntimeIndicatorFile(dir, name string, entryInfo fs.FileInfo) (string, error) {
	fullPath := filepath.Join(dir, name)

	handle, err := runtimeIndicatorOpen(fullPath)
	if err != nil {
		return "", errors.New("cannot be read")
	}
	defer handle.Close()

	// (b) The opened handle must itself be a regular file. os.Open follows a
	// symlink, so a swapped link can land on a device or a directory even though
	// the entry snapshot looked regular; the handle's own Stat is authoritative.
	handleInfo, err := handle.Stat()
	if err != nil {
		return "", errors.New("cannot be inspected")
	}
	if !handleInfo.Mode().IsRegular() {
		return "", errors.New("is not a regular file")
	}
	// (c) And it must be the same object the directory entry described.
	// os.SameFile is the cross-platform identity check: inode on Unix, volume
	// serial plus file index on Windows. It replaces O_NOFOLLOW (Linux-only) and
	// refuses a swapped symlink or replacement file without reading a byte.
	// Identity alone is not enough, though: a filesystem may recycle the freed
	// inode (or file index) of a deleted path for the very next file created in
	// the same directory — ext4 on Linux CI runners does exactly this — which
	// would make a replacement file look identical to SameFile. The size and
	// modification time captured in the same listing snapshot must therefore
	// match too; a file genuinely edited between the listing and the open is
	// precisely what this layer exists to refuse.
	if !os.SameFile(entryInfo, handleInfo) ||
		entryInfo.Size() != handleInfo.Size() ||
		!entryInfo.ModTime().Equal(handleInfo.ModTime()) {
		return "", errors.New("changed while being read")
	}
	if handleInfo.Size() > maxSourceBytes {
		return "", fmt.Errorf("is larger than the %d-byte Pine source limit", maxSourceBytes)
	}

	// Read through a hard byte budget: at most one byte past the limit is ever
	// buffered, so an oversized or growing file is rejected without being read
	// into memory first.
	raw, err := io.ReadAll(io.LimitReader(handle, maxSourceBytes+1))
	if err != nil {
		return "", errors.New("cannot be read")
	}
	if len(raw) > maxSourceBytes {
		return "", fmt.Errorf("is larger than the %d-byte Pine source limit", maxSourceBytes)
	}
	if !utf8.Valid(raw) {
		return "", errors.New("is not valid UTF-8")
	}

	source := string(raw)
	if strings.TrimSpace(source) == "" {
		return "", errors.New("is empty")
	}
	if !runtimeIndicatorDeclaresEntrypoint(source) {
		return "", errors.New("does not declare an indicator() or study() entry point")
	}
	return source, nil
}

// runtimeIndicatorDeclaresEntrypoint reuses the same declaration scan the
// embedded catalog validation uses. It is a cheap structural gate, not a full
// compile: semantic errors still surface per request through Compile, which keeps
// a half-valid script from breaking the catalog while never pretending to accept
// anything it would reject later.
func runtimeIndicatorDeclaresEntrypoint(source string) bool {
	cleaned := normalizeSource(source)
	return len(findCallBodies(cleaned, "indicator")) > 0 || len(findCallBodies(cleaned, "study")) > 0
}

// runtimeIndicatorTypeName derives the catalog key from a file name. It returns
// "" when the name cannot map to a safe catalog type.
func runtimeIndicatorTypeName(fileName string) string {
	typeName := strings.ToUpper(strings.TrimSpace(strings.TrimSuffix(fileName, filepath.Ext(fileName))))
	if typeName == "" || len(typeName) > maxRuntimeIndicatorTypeLength {
		return ""
	}
	if !runtimeIndicatorTypePattern.MatchString(typeName) {
		return ""
	}
	return typeName
}

// runtimeIndicatorSkipError builds the public per-file diagnostic. It carries the
// base name only, never the configured directory.
func runtimeIndicatorSkipError(fileName, reason string) RuntimeError {
	return RuntimeError{Message: fmt.Sprintf("runtime indicator %q skipped: %s", fileName, reason)}
}

// runtimeIndicatorByType resolves a runtime type. Every caller checks the
// embedded catalog first, so a runtime file can never shadow a built-in.
func runtimeIndicatorByType(indicatorType string) (runtimeIndicatorSource, bool) {
	typeName := strings.ToUpper(strings.TrimSpace(indicatorType))
	if typeName == "" {
		return runtimeIndicatorSource{}, false
	}
	item, ok := runtimeIndicators().byType[typeName]
	return item, ok
}

// runtimeIndicatorDefinition builds the UI/runtime contract for a runtime file.
// A runtime file has no manifest, so it exposes no legacy chart bindings and no
// hidden style inputs: every input the source declares is shown, which is the
// same shape a user-supplied script gets.
func runtimeIndicatorDefinition(item runtimeIndicatorSource) IndicatorDefinition {
	meta := ExtractMeta(item.source)
	name := strings.TrimSpace(meta.Name)
	if name == "" {
		name = item.typeName
	}
	return IndicatorDefinition{
		Type:                   item.typeName,
		Name:                   name,
		ShortTitle:             meta.ShortTitle,
		Description:            "Runtime Pine indicator " + item.fileName,
		Overlay:                meta.Overlay,
		Timeframe:              meta.Timeframe,
		Version:                meta.Version,
		Properties:             meta.Properties,
		Inputs:                 ExtractInputs(item.source),
		Styles:                 ExtractStyles(item.source),
		RequiresHistoryContext: pineSourceNeedsHistoryContext(item.source),
		SourceAvailable:        true,
	}
}

// runtimeIndicatorCompileRequest mirrors the user-source branch of
// indicatorCompileRequest: the runtime file is the source, and only the opaque
// nested input/style overrides are forwarded because there is no manifest to map
// legacy chart fields.
func runtimeIndicatorCompileRequest(request IndicatorRuntimeRequest, item runtimeIndicatorSource) CompileRequest {
	config := runtimeConfigForKey(request.Config)
	return CompileRequest{
		ScriptID:       runtimeResultID(request.IndicatorID, "runtime"),
		SourceCode:     item.source,
		Timeframe:      request.Timeframe,
		Symbol:         request.Symbol,
		SymbolType:     request.SymbolType,
		Mintick:        request.Mintick,
		Timezone:       request.Timezone,
		Candles:        request.Candles,
		InputOverrides: runtimeNestedValues(config, "inputValues"),
		StyleOverrides: runtimeNestedValues(config, "styleValues"),
		ReplayCutoff:   request.ReplayCutoff,
	}
}

// indicatorCatalogWithRuntimeSources is the catalog served to clients: the
// embedded catalog plus any accepted runtime files. Runtime scan diagnostics are
// appended to Errors instead of failing the response, so a broken drop-in never
// hides the 25 shipped indicators. When discovery is off (the default) the
// response is byte-for-byte the embedded catalog.
func indicatorCatalogWithRuntimeSources() (IndicatorCatalogResponse, error) {
	response, err := builtInIndicatorCatalog()
	if err != nil {
		return IndicatorCatalogResponse{}, err
	}

	set := runtimeIndicators()
	if len(set.indicators) == 0 && len(set.errors) == 0 {
		return response, nil
	}

	response.Errors = append(response.Errors, set.errors...)

	builtInTypes := make(map[string]bool, len(response.Indicators))
	for _, definition := range response.Indicators {
		builtInTypes[definition.Type] = true
	}
	for _, item := range set.indicators {
		if builtInTypes[item.typeName] {
			// Embedded wins: a runtime file must never change what a shipped
			// indicator means, because the frontend identity and legacy chart
			// bindings of a built-in are a build-time contract.
			response.Errors = append(response.Errors, runtimeIndicatorSkipError(item.fileName, fmt.Sprintf(
				"a built-in indicator already owns type %q; built-ins always win", item.typeName,
			)))
			continue
		}
		response.Indicators = append(response.Indicators, runtimeIndicatorDefinition(item))
	}
	return response, nil
}
