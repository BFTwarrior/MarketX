package replay

import (
	"go/ast"
	"go/parser"
	"go/token"
	"strings"
	"testing"
)

// transactionBoundaryScanSource parses a synthetic source and returns the guard
// violations it reports, so type handling and every scanned body shape can be
// tested without touching the real package.
func transactionBoundaryScanSource(t *testing.T, src string) []transactionBoundaryHit {
	t.Helper()
	fset := token.NewFileSet()
	file, err := parser.ParseFile(fset, "probe_source.go", "package probe\n\n"+src, 0)
	if err != nil {
		t.Fatalf("parse probe source: %v", err)
	}
	hits, _, _ := transactionBoundaryScanFiles(fset, []string{"probe_source.go"}, []*ast.File{file})
	return hits
}

// TestTransactionBoundaryAliasDetection proves the scanner tracks Repo aliases
// instead of only the literal receiver name r. Every case must be reported with
// the expected rule and name the alias, and a benign alias must stay clean.
func TestTransactionBoundaryAliasDetection(t *testing.T) {
	const repoType = "type Repo struct {\n\tpool    int\n\tqueries int\n\tpoolSize int\n}\n\n"
	cases := []struct {
		name  string
		src   string
		rule  string
		alias string
	}{
		{
			name:  "direct alias",
			rule:  rulePoolEscape,
			alias: "repoAlias",
			src: repoType + `func directAlias(r *Repo) {
	repoAlias := r
	_ = repoAlias.pool
}
`,
		},
		{
			name:  "repo passed as parameter",
			rule:  rulePoolEscape,
			alias: "repo",
			src: repoType + `func argumentAlias(repo *Repo) {
	_ = repo.pool
}
`,
		},
		{
			name:  "multi hop alias chain",
			rule:  rulePoolEscape,
			alias: "third",
			src: repoType + `func multiHopAlias(r *Repo) {
	first := r
	second := first
	third := second
	_ = third.pool
}
`,
		},
		{
			name:  "plain assignment alias",
			rule:  rulePoolEscape,
			alias: "alias",
			src: repoType + `func plainAssignmentAlias(r *Repo) {
	var alias *Repo
	alias = r
	_ = alias.pool
}
`,
		},
		{
			name:  "constructor alias",
			rule:  rulePoolEscape,
			alias: "repoAlias",
			src: repoType + `func NewRepo() *Repo { return nil }

func constructorAlias() {
	repoAlias := NewRepo()
	_ = repoAlias.pool
}
`,
		},
		{
			name:  "alias queries escape",
			rule:  ruleQueriesEscape,
			alias: "repoAlias",
			src: repoType + `func aliasQueriesEscape(r *Repo) {
	repoAlias := r
	_ = repoAlias.queries.Foo()
}
`,
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			hits := transactionBoundaryScanSource(t, tc.src)
			if len(hits) == 0 {
				t.Fatalf("alias bypass not detected: no violation reported")
			}
			for _, hit := range hits {
				if hit.rule == tc.rule && strings.Contains(hit.detail, `"`+tc.alias+`"`) {
					return
				}
			}
			t.Fatalf("expected %s naming alias %q, got %v", tc.rule, tc.alias, hits)
		})
	}

	t.Run("benign alias keeps clean", func(t *testing.T) {
		src := repoType + `func benignAlias(r *Repo) {
	repoAlias := r
	_ = repoAlias.poolSize
	_ = repoAlias.queriesSize
}
`
		if hits := transactionBoundaryScanSource(t, src); len(hits) != 0 {
			t.Fatalf("benign alias reported as violation: %v", hits)
		}
	})
}

// TestTransactionBoundaryTypeAliasDetection proves the guard resolves Go type
// declarations: aliases of Repo (and of *Repo) used as receivers, parameters,
// local variables and alias chains are tracked, while unrelated types are not.
func TestTransactionBoundaryTypeAliasDetection(t *testing.T) {
	const repoType = "type Repo struct {\n\tpool    int\n\tqueries int\n}\n\n"
	cases := []struct {
		name        string
		src         string
		rule        string
		funcName    string
		noViolation bool
	}{
		{
			name:     "alias receiver",
			rule:     rulePoolEscape,
			funcName: "aliasReceiver",
			src: repoType + `type RepoAlias = Repo

func (r *RepoAlias) aliasReceiver() {
	_ = r.pool
}
`,
		},
		{
			name:     "alias parameter",
			rule:     rulePoolEscape,
			funcName: "aliasParameter",
			src: repoType + `type RepoAlias = Repo

func aliasParameter(alias *RepoAlias) {
	_ = alias.pool
}
`,
		},
		{
			name:     "alias local variable",
			rule:     rulePoolEscape,
			funcName: "aliasLocalVariable",
			src: repoType + `type RepoAlias = Repo

func aliasLocalVariable() {
	var local RepoAlias
	_ = local.pool
}
`,
		},
		{
			name:     "alias chain",
			rule:     rulePoolEscape,
			funcName: "aliasChain",
			src: repoType + `type RepoAlias = Repo

type RepoAliasChain = RepoAlias

func aliasChain(v *RepoAliasChain) {
	_ = v.pool
}
`,
		},
		{
			name:     "pointer alias",
			rule:     rulePoolEscape,
			funcName: "pointerAlias",
			src: repoType + `type RepoPointer = *Repo

func pointerAlias(p RepoPointer) {
	_ = p.pool
}
`,
		},
		{
			name:     "alias queries escape",
			rule:     ruleQueriesEscape,
			funcName: "aliasQueries",
			src: repoType + `type RepoAlias = Repo

func aliasQueries(v *RepoAlias) {
	_ = v.queries.Foo()
}
`,
		},
		{
			// Defined (non-alias) type: tracked on purpose because selector lookup
			// follows the underlying Repo struct, so the handle fields stay reachable.
			name:     "defined type is tracked",
			rule:     rulePoolEscape,
			funcName: "definedTypeEscape",
			src: repoType + `type RepoCopy Repo

func definedTypeEscape(v *RepoCopy) {
	_ = v.pool
}
`,
		},
		{
			name:        "unrelated defined type stays clean",
			funcName:    "benignDefinedType",
			noViolation: true,
			src: repoType + `type Other struct {
	pool int
}

type OtherCopy Other

func benignDefinedType(v OtherCopy) {
	_ = v.pool
}
`,
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			hits := transactionBoundaryScanSource(t, tc.src)
			if tc.noViolation {
				if len(hits) != 0 {
					t.Fatalf("unrelated type reported as violation: %v", hits)
				}
				return
			}
			for _, hit := range hits {
				if hit.rule == tc.rule && strings.Contains(hit.key, tc.funcName) {
					return
				}
			}
			t.Fatalf("expected %s in %s, got %v", tc.rule, tc.funcName, hits)
		})
	}
}
