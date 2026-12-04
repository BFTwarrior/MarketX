package pineruntime

import (
	"strings"
	"testing"
)

// The folder migration moved every legacy binding from a hand-written Go map
// into per-indicator manifest.json files, generated once by a script. A typo in
// a generated map would not fail the build and would not fail the structural
// tests: the catalog would still load, the chart would still compile, and the
// only symptom would be a setting that silently stops reaching the script.
//
// This test closes that hole by resolving every binding against the Pine source
// it claims to talk to. Each key must exist in the source, so a renamed input or
// a dropped style shows up here instead of in a chart that quietly ignores a
// user's colour choice.
func TestEveryManifestBindingResolvesToARealSourceSymbol(t *testing.T) {
	order, err := builtInCatalogOrder()
	if err != nil {
		t.Fatalf("load built-in catalog: %v", err)
	}

	for _, indicatorType := range order {
		t.Run(indicatorType, func(t *testing.T) {
			definition, ok, err := builtInCatalogEntry(indicatorType)
			if err != nil {
				t.Fatalf("catalog entry: %v", err)
			}
			if !ok {
				t.Fatal("catalog entry missing")
			}
			source, ok, err := builtInPineSource(indicatorType)
			if err != nil || !ok {
				t.Fatalf("pine source: ok=%v err=%v", ok, err)
			}

			inputs := map[string]bool{}
			for _, input := range ExtractInputs(source) {
				inputs[input.Key] = true
			}
			compiledStyles := map[string]bool{}
			for _, style := range ExtractStyles(source) {
				compiledStyles[style.Key] = true
			}

			// configInputs maps a Pine input to the legacy chart config key that
			// feeds it. Both halves matter: a missing input means the binding is
			// dead, an empty config key means the input is never populated.
			for inputKey, configKey := range definition.configInputs {
				if !inputs[inputKey] {
					t.Errorf("configInputs names input %q which the Pine source does not declare", inputKey)
				}
				if strings.TrimSpace(configKey) == "" {
					t.Errorf("configInputs[%q] has an empty config key", inputKey)
				}
			}

			// inputAliases maps a config-side key onto a Pine input name.
			for alias, inputKey := range definition.inputAliases {
				if strings.TrimSpace(alias) == "" {
					t.Errorf("inputAliases has an empty alias")
				}
				if !inputs[inputKey] {
					t.Errorf("inputAliases[%q] points at input %q which the Pine source does not declare", alias, inputKey)
				}
			}

			// hiddenInputs suppresses style-owned inputs from the generic input
			// list, so each key must be a real input or nothing is suppressed.
			for inputKey := range definition.hiddenInputs {
				if !inputs[inputKey] {
					t.Errorf("hiddenInputs names input %q which the Pine source does not declare", inputKey)
				}
			}

			// styleAliases renames a compiled plot key to the legacy style key.
			for legacy, compiled := range definition.styleAliases {
				if strings.TrimSpace(legacy) == "" {
					t.Errorf("styleAliases has an empty legacy key")
				}
				if !compiledStyles[compiled] {
					t.Errorf("styleAliases[%q] points at compiled style %q which the Pine source does not declare", legacy, compiled)
				}
			}

			// styleDefaults reads a plot's default colour from an input.
			for compiled, inputKey := range definition.styleDefaults {
				if !compiledStyles[compiled] {
					t.Errorf("styleDefaults names compiled style %q which the Pine source does not declare", compiled)
				}
				if !inputs[inputKey] {
					t.Errorf("styleDefaults[%q] reads input %q which the Pine source does not declare", compiled, inputKey)
				}
			}

			// The manifest-declared styles are the external surface; their keys
			// are what styleColorInputs and styleFieldInputs are keyed by.
			declaredStyles := map[string]bool{}
			for _, style := range definition.styles {
				if strings.TrimSpace(style.Key) == "" {
					t.Errorf("manifest style has an empty key")
				}
				if declaredStyles[style.Key] {
					t.Errorf("manifest declares style %q twice", style.Key)
				}
				declaredStyles[style.Key] = true
			}

			for styleKey, inputKey := range definition.styleColorInputs {
				if !declaredStyles[styleKey] {
					t.Errorf("styleColorInputs key %q has no matching manifest style", styleKey)
				}
				if !inputs[inputKey] {
					t.Errorf("styleColorInputs[%q] points at input %q which the Pine source does not declare", styleKey, inputKey)
				}
			}

			for styleKey, fields := range definition.styleFieldInputs {
				if !declaredStyles[styleKey] {
					t.Errorf("styleFieldInputs key %q has no matching manifest style", styleKey)
				}
				for field, inputKey := range fields {
					if strings.TrimSpace(field) == "" {
						t.Errorf("styleFieldInputs[%q] has an empty field name", styleKey)
					}
					if !inputs[inputKey] {
						t.Errorf("styleFieldInputs[%q][%q] points at input %q which the Pine source does not declare", styleKey, field, inputKey)
					}
				}
			}
		})
	}
}
