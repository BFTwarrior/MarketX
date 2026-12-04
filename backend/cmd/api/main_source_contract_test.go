package main

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

func TestManagedMT5IdentityKeyIsIndependentFromAdminTokenRotation(t *testing.T) {
	source := readRepositorySource(t, "internal", "execution", "handler.go")

	if strings.Contains(source, "WithMT5ConnectorVault(vaultClient, cfg.ExecutionAdminToken)") {
		t.Fatal("rotatable execution admin token still supplies the durable MT5 identity key")
	}
	if !strings.Contains(source, `ReadMT5IdentityHMACKey(os.Getenv("EXECUTION_MT5_IDENTITY_HMAC_KEY_FILE"))`) {
		t.Fatal("connector handler does not load the dedicated stable identity key file")
	}
}

func TestManagedMT5StartupUsesCredentialManagerProbeWithoutVault(t *testing.T) {
	mainSource := readRepositorySource(t, "cmd", "api", "main.go")
	handlerSource := readRepositorySource(t, "internal", "execution", "handler.go")

	for _, forbidden := range []string{
		"internal/mt5vault",
		"MT5Vault",
		"WithMT5ConnectorVault",
		"vaultClient",
		"credential vault",
	} {
		if strings.Contains(mainSource+handlerSource, forbidden) {
			t.Fatalf("API startup still contains Vault dependency %q", forbidden)
		}
	}
	if strings.Contains(mainSource, "mt5credentials.NewStore") || strings.Contains(mainSource, "credentialStore.Probe") {
		t.Fatal("API main bypasses the tested execution-handler readiness boundary")
	}
	for _, required := range []string{
		"mt5credentials.NewStore",
		"store.Probe",
		"if storeErr != nil {",
		"WithMT5CredentialStore",
		"EnableMT5Connector",
	} {
		if !strings.Contains(handlerSource, required) {
			t.Fatalf("API startup is missing credential-store readiness step %q", required)
		}
	}
}

func TestGuestSessionStackDoesNotRequireFirebaseAdmin(t *testing.T) {
	mainSource := readRepositorySource(t, "cmd", "api", "main.go")
	configSource := readRepositorySource(t, "internal", "config", "config.go")

	if strings.Contains(mainSource, "case !cfg.FirebaseConfigured()") {
		t.Fatal("Firebase Admin is still a startup gate for protected guest APIs")
	}
	for _, required := range []string{
		"case len(cfg.AuthJWTSecret) < 32:",
		"if cfg.FirebaseConfigured() {",
		"auth.NewService(verifier, users.NewRepo(pool.Pool), sessions, tokens)",
	} {
		if !strings.Contains(mainSource, required) {
			t.Fatalf("API startup is missing guest-auth boundary %q", required)
		}
	}
	for _, forbidden := range []string{
		`"FIREBASE_PROJECT_ID":`,
		`"FIREBASE_CLIENT_EMAIL":`,
		`"FIREBASE_PRIVATE_KEY":`,
	} {
		if strings.Contains(configSource, forbidden) {
			t.Fatalf("production configuration still requires Firebase Admin variable %s", forbidden)
		}
	}
}

func TestGuestPrincipalAndInitialSessionAreCreatedAtomically(t *testing.T) {
	repoSource := readRepositorySource(t, "internal", "users", "repo.go")
	start := strings.Index(repoSource, "func (r *Repo) CreateGuestUserAndSession(")
	if start < 0 {
		t.Fatal("guest repository creator is missing")
	}
	end := strings.Index(repoSource[start:], "\nfunc parseSessionIP(")
	if end < 0 {
		t.Fatal("guest repository creator boundary is missing")
	}
	creator := repoSource[start : start+end]

	steps := []string{
		"r.pool.Begin(ctx)",
		"INSERT INTO users",
		"r.q.WithTx(tx)",
		"queries.CreateSession(ctx",
		"tx.Commit(ctx)",
	}
	previous := -1
	for _, step := range steps {
		index := strings.Index(creator, step)
		if index < 0 || index <= previous {
			t.Fatalf("guest creation must order transaction step %q after the prior step", step)
		}
		previous = index
	}
	if !strings.Contains(creator, "defer tx.Rollback(ctx)") {
		t.Fatal("guest creation must roll back partial user/session inserts")
	}
}

func TestGoogleEmailLookupCannotClaimGuestPrincipals(t *testing.T) {
	queries := readRepositorySource(t, "internal", "db", "queries", "users.sql")
	if !strings.Contains(queries, "WHERE email = $1 AND is_guest = false") {
		t.Fatal("Google email linking can still select a guest principal")
	}
}

func readRepositorySource(t *testing.T, parts ...string) string {
	t.Helper()
	_, currentFile, _, ok := runtime.Caller(0)
	if !ok {
		t.Fatal("resolve API source test path")
	}
	pathParts := append([]string{filepath.Dir(currentFile), "..", ".."}, parts...)
	sourceBytes, err := os.ReadFile(filepath.Join(pathParts...))
	if err != nil {
		t.Fatalf("read repository source: %v", err)
	}
	return string(sourceBytes)
}
