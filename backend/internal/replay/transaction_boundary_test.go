package replay

import (
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"sort"
	"strings"
	"testing"
)

// transaction_boundary_test.go guards the replay command transaction boundary.
//
// A replay command opens exactly one database transaction inside applyCommand
// and passes the tx handle (or the WithTx query wrapper built from it) into
// helpers. Any helper that reaches for Repo.pool or Repo.queries instead of the
// injected handle silently escapes that transaction, which is the failure mode
// the backend split plan calls out as the riskiest part of the replay package.
//
// The rules are enforced over the whole package source with go/ast. The walk
// covers every executable body, not only top-level FuncDecl nodes: a function
// literal stored in a package-level var is an unregistered function, so R5
// reports its Repo handle access. Type resolution treats structs that embed Repo
// (directly, by value or through an embedding chain) and values produced by a
// type assertion or type switch on a Repo type as Repo handles, because Go field
// promotion and assertion results reach the same unexported fields. A regression
// in any covered form fails this test; the Limits section below lists what is
// deliberately out of scope.
//
//	R1  only registered functions may touch Repo.pool
//	R2  r.queries may only be used as WithTx(tx) from registered entry points;
//	    direct r.queries.Method calls are limited to the registered read paths,
//	    and applyCommand may only use r.queries.WithTx(tx)
//	R3  Begin may only be called from applyCommand and the registered repo
//	    transaction owners
//	R4  Commit and Rollback may only appear in those same transaction owners,
//	    and every owner must pair Begin with a deferred Rollback and a Commit
//	R5  Repo handle access from a package-level function literal is a violation;
//	    the literal is not a declared function, so no allowlist entry can cover
//	    it and none is accepted
//
// Registered entries are asserted to still exist, so a whitelist cannot rot
// into a silent permission for a function that was renamed or removed.
//
// Limits: this is a source-level scan of one package, not a whole-program alias
// analysis. It does not follow a Repo handle stored in or loaded from maps,
// slices, channels or interface-typed fields, it does not resolve interface
// method dispatch, reflection or unsafe, and it does not inspect other packages.
// A multi-value call is assumed to return its Repo value first. Those forms are
// outside this guard and must be caught by review.
const (
	rulePoolEscape     = "R1"
	ruleQueriesEscape  = "R2"
	ruleBeginLocation  = "R3"
	ruleCommitRollback = "R4"
	ruleLiteralEscape  = "R5"
)

// poolAllowed lists the only functions allowed to reference Repo.pool. Entries
// are transaction owners or explicit non-transactional repo calls that already
// existed before the split. Command helpers must never be added here.
var poolAllowed = map[string]string{
	"(*Repo).Prepare":           "repo transaction owner; opens its own pool transaction",
	"(*Repo).Fork":              "repo transaction owner; opens its own pool transaction",
	"(*Repo).Report":            "read-only report path runs outside the command transaction",
	"(*Repo).getByIDs":          "read-only snapshot path runs outside the command transaction",
	"(*Repo).ApplyCommand":      "public command entry; hands Repo.pool to applyCommand as the transaction starter",
	"(*Repo).RenewActorLease":   "single-statement lease renewal outside the command transaction",
	"(*Repo).ReleaseActorLease": "single-statement lease release outside the command transaction",
}

// withTxAllowed lists the functions allowed to build a WithTx query wrapper.
var withTxAllowed = map[string]string{
	"(*Repo).Prepare":      "repo transaction owner; wraps its own transaction",
	"(*Repo).Fork":         "repo transaction owner; wraps its own transaction",
	"(*Repo).applyCommand": "the only place allowed to wrap the command transaction",
}

// directQueriesAllowed lists the existing repo read paths that query without a
// command transaction. These are reads, not command-side mutations.
var directQueriesAllowed = map[string]string{
	"(*Repo).Bars":                   "read-only dataset reads",
	"(*Repo).Close":                  "single-statement session close",
	"(*Repo).Report":                 "read-only report reads",
	"(*Repo).getByIDs":               "read-only snapshot reads",
	"(*Repo).Cleanup":                "bounded retention cleanup queries",
	"(*Repo).Events":                 "event replay read path",
	"(*Repo).VerifyLatestCheckpoint": "checkpoint verification read",
	"(*Repo).PlayingSessions":        "scheduler read path",
}

// beginAllowed lists the functions allowed to start a transaction.
var beginAllowed = map[string]string{
	"(*Repo).Prepare":      "repo transaction owner",
	"(*Repo).Fork":         "repo transaction owner",
	"(*Repo).applyCommand": "the only place allowed to start the command transaction",
}

// transactionOwners must each hold Begin, defer Rollback and at least one
// Commit in the same function body.
var transactionOwners = map[string]string{
	"(*Repo).Prepare":      "repo transaction owner",
	"(*Repo).Fork":         "repo transaction owner",
	"(*Repo).applyCommand": "the command transaction must start, roll back and commit in one function",
}

type transactionBoundaryHit struct {
	rule   string
	key    string
	file   string
	line   int
	detail string
}

func (h transactionBoundaryHit) String() string {
	return fmt.Sprintf("%s func=%s file=%s:%d %s", h.rule, h.key, h.file, h.line, h.detail)
}

type transactionFuncScan struct {
	beginCalls       int
	commitCalls      int
	rollbackCalls    int
	deferredRollback bool
	withTxCalls      int
}

func TestTransactionBoundary(t *testing.T) {
	files := transactionBoundaryFiles(t)
	fset := token.NewFileSet()
	parsed := make([]*ast.File, 0, len(files))
	for _, name := range files {
		file, err := parser.ParseFile(fset, name, nil, 0)
		if err != nil {
			t.Fatalf("parse %s: %v", name, err)
		}
		parsed = append(parsed, file)
	}

	hits, seen, scans := transactionBoundaryScanFiles(fset, files, parsed)
	hits = append(hits, transactionBoundaryCheckOwners(seen, scans)...)
	if len(hits) > 0 {
		sort.Slice(hits, func(i, j int) bool {
			if hits[i].key != hits[j].key {
				return hits[i].key < hits[j].key
			}
			return hits[i].line < hits[j].line
		})
		lines := make([]string, 0, len(hits))
		for _, hit := range hits {
			lines = append(lines, hit.String())
		}
		t.Fatalf("transaction boundary violations: %d\n%s", len(hits), strings.Join(lines, "\n"))
	}
}

// transactionBoundaryFiles returns the non-test Go files of this package.
func transactionBoundaryFiles(t *testing.T) []string {
	t.Helper()
	entries, err := os.ReadDir(".")
	if err != nil {
		t.Fatalf("read package directory: %v", err)
	}
	var files []string
	for _, entry := range entries {
		name := entry.Name()
		if entry.IsDir() || !strings.HasSuffix(name, ".go") || strings.HasSuffix(name, "_test.go") {
			continue
		}
		files = append(files, name)
	}
	sort.Strings(files)
	if len(files) == 0 {
		t.Fatal("no package Go files found")
	}
	return files
}

// transactionBoundaryScanFiles scans every executable entry point of a parsed
// package. It deliberately scans more than ast.FuncDecl nodes: a function literal
// stored in a package-level var is not a FuncDecl, so a FuncDecl-only walk let
// such a closure touch pool/queries completely unseen (blind spot (a)).
func transactionBoundaryScanFiles(fset *token.FileSet, names []string, parsed []*ast.File) ([]transactionBoundaryHit, map[string]bool, map[string]*transactionFuncScan) {
	index := transactionBoundaryIndexTypes(parsed)
	seen := make(map[string]bool)
	scans := make(map[string]*transactionFuncScan)
	var hits []transactionBoundaryHit
	for i, file := range parsed {
		hits = append(hits, transactionBoundaryScanPackageVarLiterals(fset, names[i], file, index, scans)...)
		for _, decl := range file.Decls {
			fn, ok := decl.(*ast.FuncDecl)
			if !ok || fn.Body == nil {
				continue
			}
			key := transactionBoundaryFuncKey(fn)
			seen[key] = true
			scan := &transactionFuncScan{}
			scans[key] = scan
			hits = append(hits, transactionBoundaryScanFunc(fset, names[i], key, fn, scan, index)...)
		}
	}
	return hits, seen, scans
}

// transactionBoundaryScanPackageVarLiterals scans function literals stored in
// package-level var initialisers (blind spot (a)). Each literal is scanned under a
// pseudo key derived from the var name with packageLiteral set, so its handle
// access is reported as R5 and can never be whitelisted as a function.
func transactionBoundaryScanPackageVarLiterals(fset *token.FileSet, file string, parsed *ast.File, index transactionBoundaryTypeIndex, scans map[string]*transactionFuncScan) []transactionBoundaryHit {
	var hits []transactionBoundaryHit
	for _, decl := range parsed.Decls {
		gen, ok := decl.(*ast.GenDecl)
		if !ok || gen.Tok != token.VAR {
			continue
		}
		for _, spec := range gen.Specs {
			value, ok := spec.(*ast.ValueSpec)
			if !ok {
				continue
			}
			for i, expr := range value.Values {
				if expr == nil {
					continue
				}
				key := transactionBoundaryPackageLiteralKey(value, i)
				ast.Inspect(expr, func(node ast.Node) bool {
					literal, isLiteral := node.(*ast.FuncLit)
					if !isLiteral {
						return true
					}
					scan := &transactionFuncScan{}
					scans[key] = scan
					scope := transactionBoundaryScopeFromSignature(nil, literal.Type.Params, literal.Body, index)
					hits = append(hits, transactionBoundaryScanBlock(fset, file, key, literal.Body, scope, scan, index, true)...)
					// Nested literals are scanned by ScanBlock with the captured
					// scope, so do not scan them twice here.
					return false
				})
			}
		}
	}
	return hits
}

func transactionBoundaryPackageLiteralKey(value *ast.ValueSpec, i int) string {
	if i < len(value.Names) && len(value.Names) == len(value.Values) {
		if name := value.Names[i].Name; name != "" && name != "_" {
			return "package var " + name
		}
	}
	if len(value.Names) == 1 {
		if name := value.Names[0].Name; name != "" && name != "_" {
			return "package var " + name
		}
	}
	return "package var literal"
}

func transactionBoundaryFuncKey(fn *ast.FuncDecl) string {
	if fn.Recv == nil || len(fn.Recv.List) == 0 {
		return fn.Name.Name
	}
	receiver := ""
	switch expr := fn.Recv.List[0].Type.(type) {
	case *ast.StarExpr:
		if ident, ok := expr.X.(*ast.Ident); ok {
			receiver = "*" + ident.Name
		}
	case *ast.Ident:
		receiver = expr.Name
	}
	if receiver == "" {
		receiver = "?"
	}
	return "(" + receiver + ")." + fn.Name.Name
}

// transactionBoundaryRepoType reports whether an expression names a type that
// exposes the Repo handle fields. index.repo carries the resolved type-name set
// from transactionBoundaryIndexTypes, so aliases (type RepoAlias = Repo) and
// defined types copied from Repo count exactly like the literal Repo type;
// index.holders adds struct types that embed such a type (blind spot (b)) because
// field promotion makes w.pool / w.queries reach the same handles. Anonymous
// struct types are resolved structurally.
func transactionBoundaryRepoType(expr ast.Expr, index transactionBoundaryTypeIndex) bool {
	switch typed := expr.(type) {
	case *ast.Ident:
		return index.repo[typed.Name] || index.holders[typed.Name]
	case *ast.StarExpr:
		return transactionBoundaryRepoType(typed.X, index)
	case *ast.ParenExpr:
		return transactionBoundaryRepoType(typed.X, index)
	case *ast.StructType:
		return transactionBoundaryStructEmbedsRepo(typed, index)
	}
	return false
}

// transactionBoundaryStructEmbedsRepo reports whether a struct type embeds a type
// that exposes the Repo handle fields, which promotes those fields onto the struct.
func transactionBoundaryStructEmbedsRepo(structType *ast.StructType, index transactionBoundaryTypeIndex) bool {
	if structType == nil || structType.Fields == nil {
		return false
	}
	for _, field := range structType.Fields.List {
		if len(field.Names) != 0 {
			continue
		}
		if transactionBoundaryRepoType(field.Type, index) {
			return true
		}
	}
	return false
}

// transactionBoundaryReturnsRepo reports whether a function returns a type that
// exposes the Repo handle fields, so calling it can seed an alias.
func transactionBoundaryReturnsRepo(fn *ast.FuncDecl, index transactionBoundaryTypeIndex) bool {
	if fn.Type == nil || fn.Type.Results == nil {
		return false
	}
	for _, field := range fn.Type.Results.List {
		if transactionBoundaryRepoType(field.Type, index) {
			return true
		}
	}
	return false
}

// transactionBoundaryRepoScope collects the identifiers that hold a Repo value in
// one declared function: receiver, parameters and Repo-typed variables.
func transactionBoundaryRepoScope(fn *ast.FuncDecl, index transactionBoundaryTypeIndex) map[string]string {
	var params *ast.FieldList
	if fn.Type != nil {
		params = fn.Type.Params
	}
	return transactionBoundaryScopeFromSignature(fn.Recv, params, fn.Body, index)
}

// transactionBoundaryScopeFromSignature collects the identifiers that hold a Repo
// value in one function body: the receiver, Repo-typed parameters, variables
// declared with a resolved Repo type, and any assignment whose right side is a
// Repo expression. Collection runs to a fixpoint so alias chains (a := r; b := a)
// are tracked. Type assertions, comma-ok assertions and type switch bindings are
// treated as Repo sources (blind spot (c)); a multi-value call is assumed to
// return its Repo value first, which is the only shape the package uses for its
// constructors. Keying the handle rules on this set instead of the literal
// receiver name r is what closes the alias bypass.
func transactionBoundaryScopeFromSignature(recv *ast.FieldList, params *ast.FieldList, body ast.Node, index transactionBoundaryTypeIndex) map[string]string {
	scope := make(map[string]string)
	add := func(name, source string) bool {
		if name == "" || name == "_" {
			return false
		}
		if _, exists := scope[name]; exists {
			return false
		}
		scope[name] = source
		return true
	}
	if recv != nil {
		for _, field := range recv.List {
			if !transactionBoundaryRepoType(field.Type, index) {
				continue
			}
			for _, name := range field.Names {
				add(name.Name, "receiver")
			}
		}
	}
	if params != nil {
		for _, field := range params.List {
			if !transactionBoundaryRepoType(field.Type, index) {
				continue
			}
			for _, name := range field.Names {
				add(name.Name, "parameter")
			}
		}
	}
	for changed := true; changed; {
		changed = false
		ast.Inspect(body, func(node ast.Node) bool {
			switch typed := node.(type) {
			case *ast.AssignStmt:
				if len(typed.Rhs) == 1 && len(typed.Lhs) >= 2 {
					if lhs, ok := typed.Lhs[0].(*ast.Ident); ok && transactionBoundaryRepoExpression(typed.Rhs[0], scope, index) {
						if add(lhs.Name, "alias") {
							changed = true
						}
					}
					return true
				}
				if len(typed.Lhs) != len(typed.Rhs) {
					return true
				}
				for i, rhs := range typed.Rhs {
					lhs, ok := typed.Lhs[i].(*ast.Ident)
					if !ok || !transactionBoundaryRepoExpression(rhs, scope, index) {
						continue
					}
					if add(lhs.Name, "alias") {
						changed = true
					}
				}
			case *ast.ValueSpec:
				for i, name := range typed.Names {
					var repoValue bool
					if typed.Type != nil {
						repoValue = transactionBoundaryRepoType(typed.Type, index)
					} else if i < len(typed.Values) {
						repoValue = transactionBoundaryRepoExpression(typed.Values[i], scope, index)
					}
					if repoValue && add(name.Name, "variable") {
						changed = true
					}
				}
			case *ast.TypeSwitchStmt:
				for _, name := range transactionBoundaryTypeSwitchRepoVars(typed, index) {
					if add(name, "type switch") {
						changed = true
					}
				}
			}
			return true
		})
	}
	return scope
}

// transactionBoundaryTypeSwitchRepoVars returns the type switch variable when one
// of its case clauses binds a type that exposes the Repo handle fields.
func transactionBoundaryTypeSwitchRepoVars(stmt *ast.TypeSwitchStmt, index transactionBoundaryTypeIndex) []string {
	if stmt == nil {
		return nil
	}
	assign, ok := stmt.Assign.(*ast.AssignStmt)
	if !ok || len(assign.Lhs) != 1 || len(assign.Rhs) != 1 {
		return nil
	}
	assertion, ok := assign.Rhs[0].(*ast.TypeAssertExpr)
	if !ok || assertion.Type != nil {
		return nil
	}
	ident, ok := assign.Lhs[0].(*ast.Ident)
	if !ok {
		return nil
	}
	for _, clause := range stmt.Body.List {
		caseClause, ok := clause.(*ast.CaseClause)
		if !ok {
			continue
		}
		for _, expr := range caseClause.List {
			if transactionBoundaryRepoType(expr, index) {
				return []string{ident.Name}
			}
		}
	}
	return nil
}

// transactionBoundaryRepoExpression reports whether an expression evaluates to a
// Repo value: a known Repo identifier, a parenthesised form, a pointer to or a
// literal of a resolved Repo type, a Repo type assertion, or a call to a package
// function returning one.
func transactionBoundaryRepoExpression(expr ast.Expr, scope map[string]string, index transactionBoundaryTypeIndex) bool {
	switch typed := expr.(type) {
	case *ast.Ident:
		_, ok := scope[typed.Name]
		return ok
	case *ast.ParenExpr:
		return transactionBoundaryRepoExpression(typed.X, scope, index)
	case *ast.UnaryExpr:
		return typed.Op == token.AND && transactionBoundaryRepoExpression(typed.X, scope, index)
	case *ast.CompositeLit:
		return transactionBoundaryRepoType(typed.Type, index)
	case *ast.TypeAssertExpr:
		return typed.Type != nil && transactionBoundaryRepoType(typed.Type, index)
	case *ast.CallExpr:
		if ident, ok := typed.Fun.(*ast.Ident); ok {
			return index.returns[ident.Name]
		}
	}
	return false
}

func transactionBoundaryScanFunc(fset *token.FileSet, file, key string, fn *ast.FuncDecl, scan *transactionFuncScan, index transactionBoundaryTypeIndex) []transactionBoundaryHit {
	scope := transactionBoundaryRepoScope(fn, index)
	return transactionBoundaryScanBlock(fset, file, key, fn.Body, scope, scan, index, false)
}

// transactionBoundaryScanBlock walks one executable body. Nested function
// literals are scanned recursively with their own parameter scope merged into the
// captured scope of the enclosing body, so a closure that takes a Repo parameter
// cannot hide a handle access. packageLiteral marks a body that belongs to a
// package-level literal: its handle access is reported as R5.
func transactionBoundaryScanBlock(fset *token.FileSet, file, key string, body ast.Node, scope map[string]string, scan *transactionFuncScan, index transactionBoundaryTypeIndex, packageLiteral bool) []transactionBoundaryHit {
	var hits []transactionBoundaryHit
	report := func(rule string, node ast.Node, alias string, assertion bool, detail string) {
		if assertion {
			detail += " (reached through a Repo type assertion)"
		}
		position := fset.Position(node.Pos())
		if alias != "" && alias != "r" {
			detail = detail + ` via Repo alias "` + alias + `"`
		}
		hits = append(hits, transactionBoundaryHit{rule: rule, key: key, file: file, line: position.Line, detail: detail})
	}
	handleOf := func(expr ast.Expr) (string, bool, bool) {
		if ident, ok := expr.(*ast.Ident); ok {
			if _, found := scope[ident.Name]; found {
				return ident.Name, false, true
			}
			return "", false, false
		}
		if asserted, ok := expr.(*ast.TypeAssertExpr); ok && asserted.Type != nil && transactionBoundaryRepoType(asserted.Type, index) {
			return "", true, true
		}
		return "", false, false
	}
	poolRule := rulePoolEscape
	queriesRule := ruleQueriesEscape
	detailFor := func(base string) string {
		if packageLiteral {
			return "package-level function literal: " + base
		}
		return base
	}
	if packageLiteral {
		poolRule = ruleLiteralEscape
		queriesRule = ruleLiteralEscape
	}

	var stack []ast.Node
	ast.Inspect(body, func(node ast.Node) bool {
		if node == nil {
			stack = stack[:len(stack)-1]
			return false
		}
		if literal, isLiteral := node.(*ast.FuncLit); isLiteral {
			literalScope := transactionBoundaryScopeFromSignature(nil, literal.Type.Params, literal.Body, index)
			for name, source := range scope {
				if _, exists := literalScope[name]; !exists {
					literalScope[name] = source
				}
			}
			hits = append(hits, transactionBoundaryScanBlock(fset, file, key, literal.Body, literalScope, scan, index, packageLiteral)...)
			return false
		}
		var parent, grandparent ast.Node
		if len(stack) > 0 {
			parent = stack[len(stack)-1]
		}
		if len(stack) > 1 {
			grandparent = stack[len(stack)-2]
		}

		switch typed := node.(type) {
		case *ast.DeferStmt:
			if call, ok := typed.Call.Fun.(*ast.SelectorExpr); ok && call.Sel.Name == "Rollback" {
				scan.deferredRollback = true
			}
		case *ast.SelectorExpr:
			if alias, assertion, ok := handleOf(typed.X); ok {
				switch typed.Sel.Name {
				case "pool":
					if _, allowed := poolAllowed[key]; !allowed {
						report(poolRule, typed, alias, assertion, detailFor("references Repo.pool outside the registered allowlist (transaction escape)"))
					}
				case "queries":
					selector, isSelector := parent.(*ast.SelectorExpr)
					if !isSelector || selector.X != typed {
						if _, allowed := directQueriesAllowed[key]; !allowed {
							report(queriesRule, typed, alias, assertion, detailFor("uses Repo.queries as a value outside the registered read paths"))
						}
					} else if _, isCall := grandparent.(*ast.CallExpr); !isCall {
						if _, allowed := directQueriesAllowed[key]; !allowed {
							report(queriesRule, typed, alias, assertion, detailFor("uses Repo.queries as a method value outside the registered read paths"))
						}
					}
				}
			}
		case *ast.CallExpr:
			selector, ok := typed.Fun.(*ast.SelectorExpr)
			if !ok {
				break
			}
			switch selector.Sel.Name {
			case "Begin":
				scan.beginCalls++
				if _, allowed := beginAllowed[key]; !allowed {
					report(ruleBeginLocation, typed, "", false, "starts a transaction outside applyCommand and the registered repo owners")
				}
			case "Commit":
				scan.commitCalls++
				if _, allowed := transactionOwners[key]; !allowed {
					report(ruleCommitRollback, typed, "", false, "commits outside a registered transaction owner")
				}
			case "Rollback":
				scan.rollbackCalls++
				if _, allowed := transactionOwners[key]; !allowed {
					report(ruleCommitRollback, typed, "", false, "rolls back outside a registered transaction owner")
				}
			}
			if inner, isInner := selector.X.(*ast.SelectorExpr); isInner {
				if alias, assertion, isRepo := handleOf(inner.X); isRepo && inner.Sel.Name == "queries" {
					if method := selector.Sel.Name; method == "WithTx" {
						scan.withTxCalls++
						if _, allowed := withTxAllowed[key]; !allowed {
							report(queriesRule, typed, alias, assertion, detailFor("builds r.queries.WithTx outside the registered transaction entry points"))
						}
					} else if _, allowed := directQueriesAllowed[key]; !allowed {
						detail := "calls r.queries." + method + " directly instead of using the injected transaction handle"
						if key == "(*Repo).applyCommand" {
							detail = "applyCommand may only use r.queries.WithTx(tx), found r.queries." + method
						}
						report(queriesRule, typed, alias, assertion, detailFor(detail))
					}
				}
			}
		}

		stack = append(stack, node)
		return true
	})
	return hits
}

// transactionBoundaryCheckOwners verifies every registered transaction owner
// still starts, rolls back and commits in one function, and that no registered
// whitelist entry silently points at a function that no longer exists.
func transactionBoundaryCheckOwners(seen map[string]bool, scans map[string]*transactionFuncScan) []transactionBoundaryHit {
	var hits []transactionBoundaryHit
	whitelists := []struct {
		name    string
		entries map[string]string
	}{
		{"pool", poolAllowed},
		{"withTx", withTxAllowed},
		{"directQueries", directQueriesAllowed},
		{"begin", beginAllowed},
		{"transactionOwners", transactionOwners},
	}
	for _, whitelist := range whitelists {
		keys := make([]string, 0, len(whitelist.entries))
		for key := range whitelist.entries {
			keys = append(keys, key)
		}
		sort.Strings(keys)
		for _, key := range keys {
			if seen[key] {
				continue
			}
			hits = append(hits, transactionBoundaryHit{
				rule:   "whitelist",
				key:    key,
				file:   "transaction_boundary_test.go",
				line:   0,
				detail: fmt.Sprintf("stale %s allowlist entry for a function that no longer exists", whitelist.name),
			})
		}
	}
	keys := make([]string, 0, len(transactionOwners))
	for key := range transactionOwners {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	for _, key := range keys {
		scan, ok := scans[key]
		if !ok {
			continue
		}
		if scan.beginCalls == 0 {
			hits = append(hits, transactionBoundaryHit{rule: ruleBeginLocation, key: key, file: "transaction_boundary_test.go", detail: "registered transaction owner never calls Begin"})
		}
		if scan.withTxCalls == 0 {
			hits = append(hits, transactionBoundaryHit{rule: ruleQueriesEscape, key: key, file: "transaction_boundary_test.go", detail: "registered transaction owner never wraps its transaction with r.queries.WithTx"})
		}
		if scan.rollbackCalls == 0 || !scan.deferredRollback {
			hits = append(hits, transactionBoundaryHit{rule: ruleCommitRollback, key: key, file: "transaction_boundary_test.go", detail: "registered transaction owner must defer Rollback in the same function"})
		}
		if scan.commitCalls == 0 {
			hits = append(hits, transactionBoundaryHit{rule: ruleCommitRollback, key: key, file: "transaction_boundary_test.go", detail: "registered transaction owner never calls Commit"})
		}
	}
	return hits
}

// transactionBoundaryTypeIndex is the package-wide type knowledge the scanner
// needs: the set of type names that expose the Repo handle fields, the set of
// struct types that embed one of those (field promotion), plus the set of package
// functions that return such a type (constructor aliases).
type transactionBoundaryTypeIndex struct {
	repo    map[string]bool
	holders map[string]bool
	returns map[string]bool
}

// transactionBoundaryIndexTypes resolves the type names declared by the package
// that expose the Repo handle fields. Four forms are tracked:
//
//   - the literal Repo type itself;
//   - aliases: type RepoAlias = Repo / type RepoAlias = *Repo, including
//     alias-to-alias chains (type B = A). An alias IS Repo, so its method set and
//     the unexported handle fields are reachable directly;
//   - defined types: type RepoCopy Repo. A defined type is not an alias and does
//     not inherit Repo's methods, but selector lookup on it follows the underlying
//     struct, so repoCopy.pool / repoCopy.queries still reach the handles;
//   - holders: type embedded struct { *Repo }. Field promotion puts pool and
//     queries on the embedding struct, so its selectors reach the same handles
//     (blind spot (b)); embedding chains are resolved to a fixpoint.
//
// Unrelated declarations (type X int, type X struct{}, interface types, ...) are
// ignored, so the index never degrades into "any named type is a Repo" heuristic.
func transactionBoundaryIndexTypes(files []*ast.File) transactionBoundaryTypeIndex {
	index := transactionBoundaryTypeIndex{
		repo:    map[string]bool{"Repo": true},
		holders: map[string]bool{},
		returns: map[string]bool{},
	}
	type typeDecl struct {
		name  string
		value ast.Expr
	}
	var decls []typeDecl
	for _, file := range files {
		for _, decl := range file.Decls {
			gen, ok := decl.(*ast.GenDecl)
			if !ok || gen.Tok != token.TYPE {
				continue
			}
			for _, spec := range gen.Specs {
				typed, ok := spec.(*ast.TypeSpec)
				if !ok {
					continue
				}
				decls = append(decls, typeDecl{name: typed.Name.Name, value: typed.Type})
			}
		}
	}
	for changed := true; changed; {
		changed = false
		for _, decl := range decls {
			if index.repo[decl.name] || index.holders[decl.name] {
				continue
			}
			if structType, ok := decl.value.(*ast.StructType); ok {
				if transactionBoundaryStructEmbedsRepo(structType, index) {
					index.holders[decl.name] = true
					changed = true
				}
				continue
			}
			if transactionBoundaryRepoType(decl.value, index) {
				index.repo[decl.name] = true
				changed = true
			}
		}
	}
	for _, file := range files {
		for _, decl := range file.Decls {
			fn, ok := decl.(*ast.FuncDecl)
			if !ok || fn.Body == nil || !transactionBoundaryReturnsRepo(fn, index) {
				continue
			}
			index.returns[fn.Name.Name] = true
		}
	}
	return index
}
