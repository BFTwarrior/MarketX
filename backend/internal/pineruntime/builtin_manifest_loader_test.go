package pineruntime

import (
	"fmt"
	"strings"
	"testing"
	"testing/fstest"
)

// manifestFixture builds an in-memory sources/ tree so the loader can be tested
// against malformed input without touching the embedded tree. Each entry is a
// folder name plus the manifest body; the pine source is stubbed with the
// minimum the loader checks for.
func manifestFixture(entries map[string]string) fstest.MapFS {
	files := fstest.MapFS{}
	for folder, manifest := range entries {
		files["sources/"+folder+"/manifest.json"] = &fstest.MapFile{Data: []byte(manifest)}
		files["sources/"+folder+"/indicator.pine"] = &fstest.MapFile{
			Data: []byte("//@version=6\nindicator(\"" + folder + "\")\nplot(close)\n"),
		}
	}
	return files
}

func manifestBody(typeName string, order int) string {
	return fmt.Sprintf(`{"type":%q,"order":%d,"description":"fixture"}`, typeName, order)
}

// TestCatalogLoaderRejectsDuplicateOrder is the check the loader was missing.
// Before this guard, two folders declaring the same position sorted by folder
// name, so a shared folder could silently land in the wrong menu slot.
func TestCatalogLoaderRejectsDuplicateOrder(t *testing.T) {
	files := manifestFixture(map[string]string{
		"AAA": manifestBody("AAA", 0),
		"BBB": manifestBody("BBB", 0),
	})
	_, err := readBuiltInCatalog(files)
	if err == nil {
		t.Fatal("duplicate order was accepted; it must be rejected")
	}
	for _, fragment := range []string{"AAA", "BBB", "order 0"} {
		if !strings.Contains(err.Error(), fragment) {
			t.Fatalf("error %q does not name %q, so the message cannot point at the clash", err, fragment)
		}
	}
}

// TestCatalogLoaderAcceptsSparseOrder pins the deliberate decision that order
// values need not be dense. A drop-in shared folder must not force a renumber of
// every other manifest.
func TestCatalogLoaderAcceptsSparseOrder(t *testing.T) {
	files := manifestFixture(map[string]string{
		"AAA": manifestBody("AAA", 3),
		"BBB": manifestBody("BBB", 91),
	})
	catalog, err := readBuiltInCatalog(files)
	if err != nil {
		t.Fatalf("sparse order rejected: %v", err)
	}
	want := []string{"AAA", "BBB"}
	if len(catalog.order) != len(want) {
		t.Fatalf("order = %v, want %v", catalog.order, want)
	}
	for index, expected := range want {
		if catalog.order[index] != expected {
			t.Fatalf("order = %v, want %v", catalog.order, want)
		}
	}
}

// TestCatalogLoaderRejectsTypeFolderMismatch covers the self-describing rule:
// a folder whose manifest names another type cannot be shared, because the
// recipient would have no way to tell which name is authoritative.
func TestCatalogLoaderRejectsTypeFolderMismatch(t *testing.T) {
	files := manifestFixture(map[string]string{
		"AAA": manifestBody("BBB", 0),
	})
	if _, err := readBuiltInCatalog(files); err == nil {
		t.Fatal("type/folder mismatch was accepted")
	}
}

// TestCatalogLoaderRejectsMissingSource makes sure a manifest without a Pine
// source fails at load time rather than at first chart render.
func TestCatalogLoaderRejectsMissingSource(t *testing.T) {
	files := fstest.MapFS{
		"sources/AAA/manifest.json": &fstest.MapFile{Data: []byte(manifestBody("AAA", 0))},
	}
	if _, err := readBuiltInCatalog(files); err == nil {
		t.Fatal("missing indicator.pine was accepted")
	}
}

// TestCatalogLoaderRejectsEmptyTree keeps an empty embed from masquerading as a
// working catalog with zero indicators.
func TestCatalogLoaderRejectsEmptyTree(t *testing.T) {
	files := fstest.MapFS{"sources/.keep": &fstest.MapFile{Data: []byte{}}}
	if _, err := readBuiltInCatalog(files); err == nil {
		t.Fatal("empty sources tree was accepted")
	}
}

// TestCatalogLoaderRejectsMissingManifest covers the folder-with-no-manifest
// case, which would otherwise produce an indicator that cannot be described.
func TestCatalogLoaderRejectsMissingManifest(t *testing.T) {
	files := fstest.MapFS{
		"sources/AAA/indicator.pine": &fstest.MapFile{Data: []byte("//@version=6\nindicator(\"AAA\")\n")},
	}
	if _, err := readBuiltInCatalog(files); err == nil {
		t.Fatal("folder without manifest.json was accepted")
	}
}
