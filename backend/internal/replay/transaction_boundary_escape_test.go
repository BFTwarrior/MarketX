package replay

import (
	"strings"
	"testing"
)

// transaction_boundary_escape_test.go covers the three escape forms that the
// original guard silently accepted. Every case below must be reported; the
// corresponding real-package test stays green because the replay package does
// not contain these forms today.
const escapeProbeRepoType = "type Repo struct {\n\tpool    int\n\tqueries int\n}\n\n"

// TestTransactionBoundaryEscapePackageFuncLiteral proves a package-level
// function literal is scanned as an unregistered function. No allowlist entry
// can cover it, so a Repo handle access inside one is an R5 violation.
func TestTransactionBoundaryEscapePackageFuncLiteral(t *testing.T) {
	cases := []struct {
		name string
		src  string
		rule string
		key  string
	}{
		{
			name: "direct var literal",
			rule: ruleLiteralEscape,
			key:  "packageLiteralEscape",
			src: escapeProbeRepoType + `var packageLiteralEscape = func(r *Repo) {
	_ = r.pool
}
`,
		},
		{
			name: "literal nested in call expression",
			rule: ruleLiteralEscape,
			key:  "wrappedLiteralEscape",
			src: escapeProbeRepoType + `func decorate(fn func(*Repo)) func(*Repo) { return fn }

var wrappedLiteralEscape = decorate(func(r *Repo) {
	_ = r.pool
})
`,
		},
		{
			name: "nested closure inside literal",
			rule: ruleLiteralEscape,
			key:  "nestedLiteralEscape",
			src: escapeProbeRepoType + `var nestedLiteralEscape = func() func(*Repo) {
	return func(r *Repo) {
		_ = r.pool
	}
}
`,
		},
		{
			name: "queries escape inside literal",
			rule: ruleLiteralEscape,
			key:  "packageLiteralQueries",
			src: escapeProbeRepoType + `var packageLiteralQueries = func(r *Repo) {
	_ = r.queries.Foo()
}
`,
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			hits := transactionBoundaryScanSource(t, tc.src)
			for _, hit := range hits {
				if hit.rule == tc.rule && strings.Contains(hit.key, tc.key) {
					return
				}
			}
			t.Fatalf("package-level func literal escape not reported as %s in %s, got %v", tc.rule, tc.key, hits)
		})
	}
}

// TestTransactionBoundaryEscapeEmbeddedRepo proves a struct that embeds Repo
// (directly, by value, through an embedding chain, or anonymously) resolves to
// the Repo handle set, so its handle selectors are reported by R1/R2.
func TestTransactionBoundaryEscapeEmbeddedRepo(t *testing.T) {
	cases := []struct {
		name string
		src  string
		rule string
		key  string
	}{
		{
			name: "pointer embedding",
			rule: rulePoolEscape,
			key:  "embeddedPointerEscape",
			src: escapeProbeRepoType + `type embeddedPointer struct {
	*Repo
}

func embeddedPointerEscape(w *embeddedPointer) {
	_ = w.pool
}
`,
		},
		{
			name: "value embedding",
			rule: rulePoolEscape,
			key:  "embeddedValueEscape",
			src: escapeProbeRepoType + `type embeddedValue struct {
	Repo
}

func embeddedValueEscape(w embeddedValue) {
	_ = w.pool
}
`,
		},
		{
			name: "embedding chain",
			rule: rulePoolEscape,
			key:  "embeddedChainEscape",
			src: escapeProbeRepoType + `type embeddedBase struct {
	*Repo
}

type embeddedMiddle struct {
	embeddedBase
}

func embeddedChainEscape(w *embeddedMiddle) {
	_ = w.pool
}
`,
		},
		{
			name: "anonymous struct embedding",
			rule: rulePoolEscape,
			key:  "anonymousEmbedEscape",
			src: escapeProbeRepoType + `func anonymousEmbedEscape(w struct{ *Repo }) {
	_ = w.pool
}
`,
		},
		{
			name: "queries escape",
			rule: ruleQueriesEscape,
			key:  "embeddedQueriesEscape",
			src: escapeProbeRepoType + `type embeddedQueries struct {
	*Repo
}

func embeddedQueriesEscape(w *embeddedQueries) {
	_ = w.queries.Foo()
}
`,
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			hits := transactionBoundaryScanSource(t, tc.src)
			for _, hit := range hits {
				if hit.rule == tc.rule && strings.Contains(hit.key, tc.key) {
					return
				}
			}
			t.Fatalf("embedded Repo escape not reported as %s in %s, got %v", tc.rule, tc.key, hits)
		})
	}

	t.Run("plain struct stays clean", func(t *testing.T) {
		src := escapeProbeRepoType + `type plainStruct struct {
	pool int
}

func plainStructRead(w *plainStruct) {
	_ = w.pool
}
`
		if hits := transactionBoundaryScanSource(t, src); len(hits) != 0 {
			t.Fatalf("plain struct reported as violation: %v", hits)
		}
	})
}

// TestTransactionBoundaryEscapeTypeAssertion proves type assertions on Repo seed
// a Repo value for the handle rules: a direct selector, an assigned assertion, a
// comma-ok assertion and a type switch case must all be reported, while an
// assertion to an unrelated type stays clean.
func TestTransactionBoundaryEscapeTypeAssertion(t *testing.T) {
	cases := []struct {
		name string
		src  string
		rule string
		key  string
	}{
		{
			name: "direct assertion selector",
			rule: rulePoolEscape,
			key:  "directAssertionEscape",
			src: escapeProbeRepoType + `func directAssertionEscape(handle any) {
	_ = handle.(*Repo).pool
}
`,
		},
		{
			name: "assigned assertion",
			rule: rulePoolEscape,
			key:  "assignedAssertionEscape",
			src: escapeProbeRepoType + `func assignedAssertionEscape(handle any) {
	repo := handle.(*Repo)
	_ = repo.pool
}
`,
		},
		{
			name: "comma-ok assertion",
			rule: rulePoolEscape,
			key:  "commaOKAssertionEscape",
			src: escapeProbeRepoType + `func commaOKAssertionEscape(handle any) {
	repo, ok := handle.(*Repo)
	if ok {
		_ = repo.pool
	}
}
`,
		},
		{
			name: "type switch case",
			rule: rulePoolEscape,
			key:  "typeSwitchEscape",
			src: escapeProbeRepoType + `func typeSwitchEscape(handle any) {
	switch repo := handle.(type) {
	case *Repo:
		_ = repo.pool
	}
}
`,
		},
		{
			name: "queries through assertion",
			rule: ruleQueriesEscape,
			key:  "assertionQueriesEscape",
			src: escapeProbeRepoType + `func assertionQueriesEscape(handle any) {
	_ = handle.(*Repo).queries.Foo()
}
`,
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			hits := transactionBoundaryScanSource(t, tc.src)
			for _, hit := range hits {
				if hit.rule == tc.rule && strings.Contains(hit.key, tc.key) {
					return
				}
			}
			t.Fatalf("type assertion escape not reported as %s in %s, got %v", tc.rule, tc.key, hits)
		})
	}

	t.Run("unrelated assertion stays clean", func(t *testing.T) {
		src := escapeProbeRepoType + `type otherHandle struct {
	pool int
}

func unrelatedAssertion(handle any) {
	other := handle.(*otherHandle)
	_ = other.pool
}
`
		if hits := transactionBoundaryScanSource(t, src); len(hits) != 0 {
			t.Fatalf("unrelated assertion reported as violation: %v", hits)
		}
	})
}
