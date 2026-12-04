package pineruntime

import (
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"testing"
)

// runtimeTestSource is a minimal valid Pine v6 indicator: it declares an
// indicator() entry point, one input and one plot, which is the smallest shape
// the runtime source scanner accepts.
const runtimeTestSource = `//@version=6
indicator("Runtime Counter", shorttitle = "RC", overlay = true)
length = input.int(9, "Length")
plot(ta.sma(close, length))
`

// runtimeIndicatorFakeHandle is a test-only read handle whose Stat and Read can
// disagree: it is the seam that makes the byte budget observable without a real
// growing file.
type runtimeIndicatorFakeHandle struct {
	info       fs.FileInfo
	data       []byte
	readCalled bool
	// readBytes is the cumulative number of bytes this handle has handed to the
	// reader. It is the only seam through which the scanner's io.LimitReader byte
	// budget is observable: the post-read len(raw) check rejects an oversized
	// stream even when the budget layer is missing entirely.
	readBytes int
	closed    bool
}

func (handle *runtimeIndicatorFakeHandle) Stat() (fs.FileInfo, error) { return handle.info, nil }

func (handle *runtimeIndicatorFakeHandle) Read(buffer []byte) (int, error) {
	handle.readCalled = true
	if len(handle.data) == 0 {
		return 0, io.EOF
	}
	written := copy(buffer, handle.data)
	handle.data = handle.data[written:]
	handle.readBytes += written
	return written, nil
}

func (handle *runtimeIndicatorFakeHandle) Close() error {
	handle.closed = true
	return nil
}

// stubRuntimeIndicatorOpen swaps the open seam for one test and restores it
// afterwards. Tests in this package run sequentially, so the package variable is
// safe here.
func stubRuntimeIndicatorOpen(t *testing.T, replace func(path string) (runtimeIndicatorReadHandle, error)) {
	t.Helper()
	previous := runtimeIndicatorOpen
	runtimeIndicatorOpen = replace
	t.Cleanup(func() { runtimeIndicatorOpen = previous })
}

func writeRuntimePine(t *testing.T, dir, name, content string) {
	t.Helper()
	if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o600); err != nil {
		t.Fatalf("write runtime pine %q: %v", name, err)
	}
}

// isolateRuntimeIndicators keeps the process-wide runtime source cache and the
// environment variable from leaking between tests.
func isolateRuntimeIndicators(t *testing.T, dir string) {
	t.Helper()
	t.Setenv(RuntimeIndicatorDirEnv, "")
	t.Cleanup(func() { SetRuntimeIndicatorDir("") })
	SetRuntimeIndicatorDir(dir)
}

func findCatalogDefinition(t *testing.T, catalog IndicatorCatalogResponse, indicatorType string) IndicatorDefinition {
	t.Helper()
	for _, definition := range catalog.Indicators {
		if definition.Type == indicatorType {
			return definition
		}
	}
	t.Fatalf("catalog has no definition for %q", indicatorType)
	return IndicatorDefinition{}
}

func containsString(values []string, want string) bool {
	for _, value := range values {
		if value == want {
			return true
		}
	}
	return false
}

func runtimeIndicatorTypes(set runtimeIndicatorSet) []string {
	types := make([]string, 0, len(set.indicators))
	for _, item := range set.indicators {
		types = append(types, item.typeName)
	}
	return types
}

func runtimeErrorMessages(errors []RuntimeError) []string {
	messages := make([]string, 0, len(errors))
	for _, item := range errors {
		messages = append(messages, item.Message)
	}
	return messages
}
