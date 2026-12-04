package pineruntime

import (
	"encoding/json"
	"fmt"
	"io/fs"
	"path"
	"sort"
	"strings"
	"sync"
)

// Built-in indicators are shipped as self-contained folders so that adding or
// sharing one never requires editing shared Go code:
//
//	sources/<TYPE>/
//	    indicator.pine    plot source, compiled by the same pipeline as user scripts
//	    manifest.json     metadata that used to live in a hand-written catalog map
//
// The loader walks the embedded tree once, reads every manifest, and rebuilds
// the catalog in a deterministic order. Discovery replaces the earlier
// hand-written order slice and lookup map, which meant every new indicator
// forced an edit in two places inside one 560-line file.
//
// A folder is the whole contract: copy it in, restart, and the indicator is
// listed, compilable, and bindable. Nothing outside the folder needs editing.

// builtInManifest is the on-disk shape of sources/<TYPE>/manifest.json.
//
// Every field mirrors the metadata the runtime needs to map the legacy chart
// configuration onto Pine inputs and plot style identifiers. Fields are
// optional: an indicator with no legacy bindings simply omits them.
type builtInManifest struct {
	// Type is the catalog key (for example "SMA"). It must match the folder
	// name so a shared folder stays self-describing.
	Type string `json:"type"`
	// Order positions the entry in the catalog list. Lower sorts first.
	Order int `json:"order"`
	// Description is shown in the indicator browser.
	Description string `json:"description"`
	// Shortcut marks toolbar-favourite membership, such as "primary".
	Shortcut string `json:"shortcut,omitempty"`
	// Icon names the frontend glyph for this indicator. Empty means the
	// frontend derives one from the type. It is a name, not a file path: the
	// glyph set ships with the frontend bundle, so a shared folder stays
	// portable and never has to carry an image asset.
	Icon string `json:"icon,omitempty"`

	// ConfigInputs maps a Pine input name to a legacy config field name.
	ConfigInputs map[string]string `json:"configInputs,omitempty"`
	// InputAliases maps a definition-native input key to its Pine input name.
	InputAliases map[string]string `json:"inputAliases,omitempty"`
	// StyleAliases maps an external style key to a compiled plot target.
	StyleAliases map[string]string `json:"styleAliases,omitempty"`
	// StyleColorInputs maps an external style key to a Pine color input.
	StyleColorInputs map[string]string `json:"styleColorInputs,omitempty"`
	// StyleFieldInputs maps an external style key and field to a Pine input.
	StyleFieldInputs map[string]map[string]string `json:"styleFieldInputs,omitempty"`
	// StyleDefaults maps a compiled style target to the Pine input that owns
	// its default colour.
	StyleDefaults map[string]string `json:"styleDefaults,omitempty"`
	// HiddenInputs lists Pine inputs that only exist to feed styles, so they
	// never appear in the generic inputs UI.
	HiddenInputs map[string]bool `json:"hiddenInputs,omitempty"`
	// Styles declares plot/box groups that are not derived from the source.
	Styles []StyleDefinition `json:"styles,omitempty"`
}

// builtInPineDefinition is the runtime form: the manifest plus the embedded
// paths of the files that belong to this indicator folder.
type builtInPineDefinition struct {
	folder           string
	path             string
	description      string
	shortcut         string
	icon             string
	configInputs     map[string]string
	inputAliases     map[string]string
	styleAliases     map[string]string
	styleColorInputs map[string]string
	styleFieldInputs map[string]map[string]string
	styleDefaults    map[string]string
	hiddenInputs     map[string]bool
	styles           []StyleDefinition
}

// builtInCatalog is the loaded result, replaced wholesale on first use.
type builtInCatalog struct {
	order []string
	byType map[string]builtInPineDefinition
}

var (
	builtInCatalogOnce sync.Once
	builtInCatalogData builtInCatalog
	builtInCatalogErr  error
)

const (
	builtInManifestName = "manifest.json"
	builtInSourceName   = "indicator.pine"
)

// loadBuiltInCatalog reads sources/ once and caches the result. A malformed
// manifest is a build-time mistake, so the error surfaces on first use rather
// than being silently skipped.
func loadBuiltInCatalog() (builtInCatalog, error) {
	builtInCatalogOnce.Do(func() {
		builtInCatalogData, builtInCatalogErr = readBuiltInCatalog(builtInPineFS)
	})
	return builtInCatalogData, builtInCatalogErr
}

func readBuiltInCatalog(fsys fs.FS) (builtInCatalog, error) {
	entries, err := fs.ReadDir(fsys, "sources")
	if err != nil {
		return builtInCatalog{}, fmt.Errorf("read built-in indicator root: %w", err)
	}

	loaded := builtInCatalog{byType: make(map[string]builtInPineDefinition, len(entries))}
	type orderedEntry struct {
		typeName string
		order    int
	}
	ordered := make([]orderedEntry, 0, len(entries))

	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}
		folder := entry.Name()
		manifestPath := path.Join("sources", folder, builtInManifestName)
		raw, err := fs.ReadFile(fsys, manifestPath)
		if err != nil {
			return builtInCatalog{}, fmt.Errorf("read %s: %w", manifestPath, err)
		}
		var manifest builtInManifest
		if err := json.Unmarshal(raw, &manifest); err != nil {
			return builtInCatalog{}, fmt.Errorf("parse %s: %w", manifestPath, err)
		}
		typeName := strings.ToUpper(strings.TrimSpace(manifest.Type))
		if typeName == "" {
			return builtInCatalog{}, fmt.Errorf("%s: missing type", manifestPath)
		}
		if typeName != folder {
			return builtInCatalog{}, fmt.Errorf(
				"%s: type %q must match folder name %q so a shared folder stays self-describing",
				manifestPath, typeName, folder,
			)
		}
		if _, exists := loaded.byType[typeName]; exists {
			return builtInCatalog{}, fmt.Errorf("%s: duplicate indicator type %q", manifestPath, typeName)
		}

		sourcePath := path.Join("sources", folder, builtInSourceName)
		if _, err := fs.Stat(fsys, sourcePath); err != nil {
			return builtInCatalog{}, fmt.Errorf("missing plot source %s: %w", sourcePath, err)
		}

		definition := builtInPineDefinition{
			folder:           folder,
			path:             sourcePath,
			description:      manifest.Description,
			shortcut:         manifest.Shortcut,
			icon:             manifest.Icon,
			configInputs:     manifest.ConfigInputs,
			inputAliases:     manifest.InputAliases,
			styleAliases:     manifest.StyleAliases,
			styleColorInputs: manifest.StyleColorInputs,
			styleFieldInputs: manifest.StyleFieldInputs,
			styleDefaults:    manifest.StyleDefaults,
			hiddenInputs:     manifest.HiddenInputs,
			styles:           manifest.Styles,
		}

		loaded.byType[typeName] = definition
		ordered = append(ordered, orderedEntry{typeName: typeName, order: manifest.Order})
	}

	if len(ordered) == 0 {
		return builtInCatalog{}, fmt.Errorf("no built-in indicators found under sources/")
	}

	// Order values must be unique. A tie is not a cosmetic problem in a folder
	// model: someone dropping in a shared folder that reuses a position would
	// see the menu reshuffle by folder name instead of by declared position,
	// and nothing would say why. Fail loudly instead.
	//
	// Positions may be sparse. Requiring a dense 0..N-1 range would mean every
	// shareable folder forced a renumber of the whole catalog, which defeats
	// the point of making an indicator a drop-in folder.
	positionOf := make(map[int]string, len(ordered))
	for _, entry := range ordered {
		if previous, taken := positionOf[entry.order]; taken {
			return builtInCatalog{}, fmt.Errorf(
				"%s and %s both declare order %d; order must be unique so the catalog position is unambiguous",
				previous, entry.typeName, entry.order,
			)
		}
		positionOf[entry.order] = entry.typeName
	}

	// Ties are impossible now, so this sort is total by order alone.
	sort.Slice(ordered, func(i, j int) bool {
		return ordered[i].order < ordered[j].order
	})

	loaded.order = make([]string, 0, len(ordered))
	for _, entry := range ordered {
		loaded.order = append(loaded.order, entry.typeName)
	}
	return loaded, nil
}

// builtInCatalogOrder returns the catalog order, loading it on first use.
func builtInCatalogOrder() ([]string, error) {
	catalog, err := loadBuiltInCatalog()
	if err != nil {
		return nil, err
	}
	return catalog.order, nil
}

// builtInCatalogEntry resolves one indicator type. The lookup is
// case-insensitive and trims surrounding whitespace, matching the previous
// map-based behaviour.
func builtInCatalogEntry(indicatorType string) (builtInPineDefinition, bool, error) {
	catalog, err := loadBuiltInCatalog()
	if err != nil {
		return builtInPineDefinition{}, false, err
	}
	definition, ok := catalog.byType[strings.ToUpper(strings.TrimSpace(indicatorType))]
	return definition, ok, nil
}
