package pineruntime

import (
	"bytes"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// TestRuntimeIndicatorSymbolicLinkIsRejectedBeforeOpen pins layer (a): a static
// symlink is rejected from the directory entry snapshot before any open, so the
// target outside the configured directory never reaches the catalog and its
// content/path never leak into the public errors.
func TestRuntimeIndicatorSymbolicLinkIsRejectedBeforeOpen(t *testing.T) {
	configDir := t.TempDir()
	outsideDir := t.TempDir()
	secretSource := "//@version=6\nindicator(\"OUTSIDE_SECRET_MARKER\", overlay = true)\nplot(close)\n"
	outsidePath := filepath.Join(outsideDir, "outside.pine")
	if err := os.WriteFile(outsidePath, []byte(secretSource), 0o600); err != nil {
		t.Fatalf("write outside file: %v", err)
	}
	isolateRuntimeIndicators(t, configDir)
	linkPath := filepath.Join(configDir, "LINKED.pine")
	if err := os.Symlink(outsidePath, linkPath); err != nil {
		t.Skipf("symlink creation unsupported on this host: %v", err)
	}

	set := scanRuntimeIndicators(configDir)
	if len(set.indicators) != 0 {
		t.Fatalf("accepted %d indicators through a symlink, want 0", len(set.indicators))
	}
	if len(set.errors) != 1 {
		t.Fatalf("errors = %+v, want exactly one symbolic-link skip", set.errors)
	}
	message := set.errors[0].Message
	if !strings.Contains(message, "LINKED.pine") || !strings.Contains(message, "symbolic link") {
		t.Fatalf("error = %q, want it to name LINKED.pine and the symbolic-link reason", message)
	}
	if strings.Contains(message, outsideDir) || strings.Contains(message, "OUTSIDE_SECRET_MARKER") {
		t.Fatalf("error leaks the outside path or the target content: %q", message)
	}

	catalog, err := indicatorCatalogWithRuntimeSources()
	if err != nil {
		t.Fatalf("merged catalog: %v", err)
	}
	encoded, err := json.Marshal(catalog)
	if err != nil {
		t.Fatalf("marshal catalog: %v", err)
	}
	if bytes.Contains(encoded, []byte("OUTSIDE_SECRET_MARKER")) {
		t.Fatal("catalog leaked the symlink target's content")
	}
	if bytes.Contains(encoded, []byte(outsideDir)) {
		t.Fatal("catalog leaked the symlink target's absolute path")
	}
	for _, definition := range catalog.Indicators {
		if definition.Type == "LINKED" {
			t.Fatal("symlinked runtime indicator reached the catalog")
		}
	}
}

// TestRuntimeIndicatorRejectsFileReplacedAfterListing reproduces the TOCTOU
// window deterministically: the directory entry snapshot is taken while the path
// is a regular file, then the path is replaced by a different object before the
// read. Layer (c) must reject it through os.SameFile instead of reading the
// replacement.
func TestRuntimeIndicatorRejectsFileReplacedAfterListing(t *testing.T) {
	dir := t.TempDir()
	isolateRuntimeIndicators(t, dir)
	writeRuntimePine(t, dir, "SWAP.pine", runtimeTestSource)

	entries, err := os.ReadDir(dir)
	if err != nil || len(entries) != 1 {
		t.Fatalf("read dir: entries=%v err=%v", entries, err)
	}
	entryInfo, err := entries[0].Info()
	if err != nil {
		t.Fatalf("entry info: %v", err)
	}

	// The replacement has the same name but is a different object (new file).
	replacement := "//@version=6\nindicator(\"REPLACEMENT_SECRET\")\nplot(close)\n"
	path := filepath.Join(dir, "SWAP.pine")
	if err := os.Remove(path); err != nil {
		t.Fatalf("remove original: %v", err)
	}
	if err := os.WriteFile(path, []byte(replacement), 0o600); err != nil {
		t.Fatalf("write replacement: %v", err)
	}

	source, readErr := readRuntimeIndicatorFile(dir, "SWAP.pine", entryInfo)
	if readErr == nil {
		t.Fatalf("replaced file was read instead of rejected (source = %q); the same-file identity check is missing", source)
	}
	if !strings.Contains(readErr.Error(), "changed while being read") {
		t.Fatalf("rejection = %q, want the changed-while-reading error", readErr)
	}
	if len(source) != 0 {
		t.Fatalf("rejection returned source = %q, want nothing read", source)
	}
}

// TestRuntimeIndicatorRejectsNonRegularOpenedHandle pins layer (b): even when the
// directory entry snapshot looked like a regular file, the opened handle's own
// mode is authoritative. A directory named *.pine is openable on every supported
// platform and must be rejected before the identity check.
func TestRuntimeIndicatorRejectsNonRegularOpenedHandle(t *testing.T) {
	dir := t.TempDir()
	isolateRuntimeIndicators(t, dir)
	expectedDir := t.TempDir()
	expectedPath := filepath.Join(expectedDir, "EXPECTED.pine")
	if err := os.WriteFile(expectedPath, []byte(runtimeTestSource), 0o600); err != nil {
		t.Fatalf("write expected file: %v", err)
	}
	expectedInfo, err := os.Lstat(expectedPath)
	if err != nil {
		t.Fatalf("expected info: %v", err)
	}
	// SUB.pine is a directory: os.Open succeeds, but the handle is not regular.
	if err := os.Mkdir(filepath.Join(dir, "SUB.pine"), 0o700); err != nil {
		t.Fatalf("mkdir SUB.pine: %v", err)
	}

	source, readErr := readRuntimeIndicatorFile(dir, "SUB.pine", expectedInfo)
	if readErr == nil {
		t.Fatalf("non-regular handle was read: %q", source)
	}
	if !strings.Contains(readErr.Error(), "is not a regular file") {
		t.Fatalf("rejection = %q, want the non-regular-handle error", readErr)
	}
}

// TestRuntimeIndicatorRejectsHandleThatStreamsMoreThanItReports exercises the
// byte budget independently of the Stat size pre-check: the opened handle claims
// a small size but streams more than maxSourceBytes, so only the LimitReader plus
// the post-read size check can reject it.
func TestRuntimeIndicatorRejectsHandleThatStreamsMoreThanItReports(t *testing.T) {
	dir := t.TempDir()
	isolateRuntimeIndicators(t, dir)
	writeRuntimePine(t, dir, "STREAM.pine", runtimeTestSource)

	// The directory entry and the fake handle's Stat() both describe this real
	// small file, so os.SameFile passes; only the byte budget can stop the stream.
	smallInfo, err := os.Stat(filepath.Join(dir, "STREAM.pine"))
	if err != nil {
		t.Fatalf("stat STREAM.pine: %v", err)
	}
	padding := maxSourceBytes/len("// padding\n") + 64
	oversized := runtimeTestSource + "\n" + strings.Repeat("// padding\n", padding)
	if len(oversized) <= maxSourceBytes {
		t.Fatalf("fake stream is %d bytes, must exceed the %d-byte limit", len(oversized), maxSourceBytes)
	}
	handle := &runtimeIndicatorFakeHandle{info: smallInfo, data: []byte(oversized)}
	stubRuntimeIndicatorOpen(t, func(path string) (runtimeIndicatorReadHandle, error) {
		if filepath.Base(path) == "STREAM.pine" {
			return handle, nil
		}
		return os.Open(path)
	})

	set := scanRuntimeIndicators(dir)
	if len(set.indicators) != 0 {
		t.Fatalf("accepted %d indicators, want 0: the streamed source is oversized", len(set.indicators))
	}
	if len(set.errors) != 1 {
		t.Fatalf("errors = %+v, want exactly one byte-limit error", set.errors)
	}
	message := set.errors[0].Message
	if !strings.Contains(message, fmt.Sprint(maxSourceBytes)) || !strings.Contains(message, "larger than") {
		t.Fatalf("error = %q, want the byte-limit rejection", message)
	}
	if !handle.closed {
		t.Fatal("handle was not closed")
	}
	// The fake handle counts how many bytes the scanner actually consumed, so the
	// io.LimitReader budget is pinned here and not only the post-read rejection:
	// a passthrough io.ReadAll(handle) would drain the whole streamed payload.
	if handle.readBytes > maxSourceBytes+1 {
		t.Fatalf("scanner read %d bytes from the handle, want at most maxSourceBytes+1 = %d: the LimitReader byte budget was bypassed", handle.readBytes, maxSourceBytes+1)
	}
	t.Logf("oversized stream: handle read %d bytes (budget %d, payload %d)", handle.readBytes, maxSourceBytes+1, len(oversized))
}

// TestRuntimeIndicatorReadIsBoundedByLimitReader pins the io.LimitReader layer
// on its own. readRuntimeIndicatorFile has two other size gates (the
// handleInfo.Size() pre-check and the post-read len(raw) check), and either of
// them still rejects an oversized file when the budget layer is removed. This
// test drives the test-only handle seam: Stat() reports the small real file while
// Read() streams far more than maxSourceBytes, so the handle's own readBytes
// counter must stop at maxSourceBytes+1. Replacing
// io.ReadAll(io.LimitReader(handle, maxSourceBytes+1)) with io.ReadAll(handle)
// makes this assertion red with the full payload byte count.
func TestRuntimeIndicatorReadIsBoundedByLimitReader(t *testing.T) {
	dir := t.TempDir()
	isolateRuntimeIndicators(t, dir)
	writeRuntimePine(t, dir, "BUDGET.pine", runtimeTestSource)

	smallInfo, err := os.Stat(filepath.Join(dir, "BUDGET.pine"))
	if err != nil {
		t.Fatalf("stat BUDGET.pine: %v", err)
	}
	payload := runtimeTestSource + "\n" + strings.Repeat("// budget padding\n", maxSourceBytes/len("// budget padding\n")+64)
	if len(payload) <= maxSourceBytes {
		t.Fatalf("payload is %d bytes, must exceed the %d-byte limit", len(payload), maxSourceBytes)
	}
	handle := &runtimeIndicatorFakeHandle{info: smallInfo, data: []byte(payload)}
	stubRuntimeIndicatorOpen(t, func(candidate string) (runtimeIndicatorReadHandle, error) {
		if filepath.Base(candidate) == "BUDGET.pine" {
			return handle, nil
		}
		return os.Open(candidate)
	})

	set := scanRuntimeIndicators(dir)
	if len(set.indicators) != 0 {
		t.Fatalf("accepted %d indicators, want 0: the streamed source is oversized", len(set.indicators))
	}
	if handle.readBytes <= 0 {
		t.Fatal("scanner never read the handle; the byte-budget assertion would be vacuous")
	}
	if handle.readBytes > maxSourceBytes+1 {
		t.Fatalf("scanner read %d bytes from the handle, want at most maxSourceBytes+1 = %d: io.LimitReader no longer bounds the stream", handle.readBytes, maxSourceBytes+1)
	}
	t.Logf("byte budget: read %d of %d payload bytes; allowed max %d", handle.readBytes, len(payload), maxSourceBytes+1)
}

// TestRuntimeIndicatorStatSizePrecheckRejectsBeforeRead pins that the
// handleInfo.Size() pre-check still rejects an oversized file on its own: the
// handle's Read must never be called.
func TestRuntimeIndicatorStatSizePrecheckRejectsBeforeRead(t *testing.T) {
	dir := t.TempDir()
	isolateRuntimeIndicators(t, dir)
	path := filepath.Join(dir, "BIG_STAT.pine")
	if err := os.WriteFile(path, bytes.Repeat([]byte("x"), maxSourceBytes+1), 0o600); err != nil {
		t.Fatalf("write oversized file: %v", err)
	}
	bigInfo, err := os.Stat(path)
	if err != nil {
		t.Fatalf("stat BIG_STAT.pine: %v", err)
	}
	handle := &runtimeIndicatorFakeHandle{info: bigInfo, data: []byte("SHOULD NOT BE READ")}
	stubRuntimeIndicatorOpen(t, func(candidate string) (runtimeIndicatorReadHandle, error) {
		if filepath.Base(candidate) == "BIG_STAT.pine" {
			return handle, nil
		}
		return os.Open(candidate)
	})

	set := scanRuntimeIndicators(dir)
	if len(set.indicators) != 0 {
		t.Fatalf("accepted %d indicators, want 0", len(set.indicators))
	}
	if len(set.errors) != 1 {
		t.Fatalf("errors = %+v, want one byte-limit error", set.errors)
	}
	if message := set.errors[0].Message; !strings.Contains(message, fmt.Sprint(maxSourceBytes)) {
		t.Fatalf("error = %q, want the byte limit", message)
	}
	if handle.readCalled {
		t.Fatal("Stat size pre-check must reject before Read is called")
	}
	if !handle.closed {
		t.Fatal("handle was not closed")
	}
}

// TestRuntimeIndicatorRejectsNonUTF8BodyWithValidEntrypoint pins the UTF-8 guard
// in isolation: the invalid bytes live in a comment line, so the indicator()
// entry point is present and the entry-point check passes. If the UTF-8 guard is
// removed, this file would be accepted and this test goes red.
func TestRuntimeIndicatorRejectsNonUTF8BodyWithValidEntrypoint(t *testing.T) {
	dir := t.TempDir()
	isolateRuntimeIndicators(t, dir)

	nonUTF8 := "//@version=6\n// \xff\xfe invalid utf-8 bytes\nindicator(\"Broken Encoding\", overlay = true)\nplot(close)\n"
	writeRuntimePine(t, dir, "NON_UTF8_BODY.pine", nonUTF8)
	// Control fixture: same bytes with the two invalid ones replaced by ASCII.
	// It must load, proving only the encoding guard rejects the bad file.
	writeRuntimePine(t, dir, "CONTROL_VALID.pine", strings.ReplaceAll(nonUTF8, "\xff\xfe", "??"))

	set := scanRuntimeIndicators(dir)
	types := runtimeIndicatorTypes(set)
	if len(types) != 1 || types[0] != "CONTROL_VALID" {
		t.Fatalf("accepted types = %v, want only CONTROL_VALID; a non-UTF-8 body must be rejected even with a valid entry point", types)
	}
	if len(set.errors) != 1 {
		t.Fatalf("scan errors = %+v, want exactly one encoding rejection", set.errors)
	}
	message := set.errors[0].Message
	if !strings.Contains(message, "NON_UTF8_BODY.pine") {
		t.Fatalf("error %q does not name the rejected file", message)
	}
	if !strings.Contains(message, "UTF-8") {
		t.Fatalf("error %q does not state the UTF-8 reason", message)
	}

	catalog, err := indicatorCatalogWithRuntimeSources()
	if err != nil {
		t.Fatalf("merged catalog: %v", err)
	}
	for _, definition := range catalog.Indicators {
		if definition.Type == "NON_UTF8_BODY" {
			t.Fatal("non-UTF-8 file reached the catalog")
		}
	}
}
