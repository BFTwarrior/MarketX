package users

import (
	"context"
	"fmt"
	"net/url"
	"os"
	"path"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// integrationGuardedDatabaseURL returns the integration database URL or skips
// the test. It is a separate variable from DATABASE_URL on purpose so an
// ordinary test run can never mutate a configured deployment database.
//
// The guard parses the URL instead of substring matching the whole string: a
// password, a query parameter or a username that merely contains "test" must
// not be able to smuggle a production database past the check. Only the parsed
// host and the parsed database name participate in the decision.
func integrationGuardedDatabaseURL(t *testing.T) string {
	t.Helper()
	databaseURL := os.Getenv("USERS_INTEGRATION_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("USERS_INTEGRATION_DATABASE_URL is not set")
	}
	if err := validateIntegrationDatabaseURL(databaseURL); err != nil {
		t.Fatalf("refusing to run: %v", err)
	}
	return databaseURL
}

// validateIntegrationDatabaseURL is the pure half of the guard so the rules
// themselves can be unit tested without a live database. It never inspects the
// whole raw string: only the parsed host and the parsed database name decide.
func validateIntegrationDatabaseURL(databaseURL string) error {
	parsed, err := url.Parse(databaseURL)
	if err != nil {
		return fmt.Errorf("USERS_INTEGRATION_DATABASE_URL is not a valid URL: %w", err)
	}

	host := strings.ToLower(parsed.Hostname())
	if host != "127.0.0.1" && host != "localhost" && host != "::1" {
		return fmt.Errorf("host %q is not a loopback instance", host)
	}

	databaseName := strings.ToLower(strings.TrimPrefix(path.Clean(parsed.Path), "/"))
	if databaseName == "" || databaseName == "." {
		return fmt.Errorf("USERS_INTEGRATION_DATABASE_URL has no database name")
	}
	if !strings.Contains(databaseName, "test") && !strings.Contains(databaseName, "integration") {
		return fmt.Errorf("database name %q must contain test or integration", databaseName)
	}

	return nil
}

// TestRepoReadsIsGuestFromDatabase covers the read path end to end: two real
// users rows, one flagged is_guest=true and one flagged false, must come back
// with the matching auth.User.IsGuest value. The unit tests only exercise the
// in-memory mapping, so a broken SELECT/Scan pairing would slip past them.
func TestRepoReadsIsGuestFromDatabase(t *testing.T) {
	databaseURL := integrationGuardedDatabaseURL(t)

	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	t.Cleanup(cancel)
	pool, err := pgxpool.New(ctx, databaseURL)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	t.Cleanup(pool.Close)

	stamp := time.Now().UnixNano()
	// The users_guest_email_reserved check constraint only accepts
	// guest+[0-9a-f-]+@guest.marketlens.invalid, so the unique part is hex.
	guestEmail := fmt.Sprintf("guest+%x@guest.marketlens.invalid", stamp)
	memberEmail := fmt.Sprintf("users-integration-%d@example.test", stamp)

	var guestID string
	if err := pool.QueryRow(ctx, `
		INSERT INTO users (email, display_name, is_guest)
		VALUES ($1, 'Guest', true)
		RETURNING id::text
	`, guestEmail).Scan(&guestID); err != nil {
		t.Fatalf("create guest user: %v", err)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM users WHERE id = $1`, guestID)
	})

	var memberID string
	if err := pool.QueryRow(ctx, `
		INSERT INTO users (email, display_name, is_guest)
		VALUES ($1, 'Member', false)
		RETURNING id::text
	`, memberEmail).Scan(&memberID); err != nil {
		t.Fatalf("create member user: %v", err)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM users WHERE id = $1`, memberID)
	})

	repo := NewRepo(pool)

	guest, err := repo.GetUser(ctx, guestID)
	if err != nil {
		t.Fatalf("GetUser(guest): %v", err)
	}
	if !guest.IsGuest {
		t.Fatalf("GetUser returned IsGuest=false for an is_guest=true row")
	}

	member, err := repo.GetUser(ctx, memberID)
	if err != nil {
		t.Fatalf("GetUser(member): %v", err)
	}
	if member.IsGuest {
		t.Fatalf("GetUser returned IsGuest=true for an is_guest=false row")
	}
}

// TestValidateIntegrationDatabaseURLRejectsSmuggledProductionURLs locks the
// guard's rules down. The earlier implementation substring matched the whole
// URL, so a password, query parameter or username containing "test" let a
// production database through. These cases pin the parsed-host and
// parsed-database-name behaviour that replaced it.
func TestValidateIntegrationDatabaseURLRejectsSmuggledProductionURLs(t *testing.T) {
	accepted := []string{
		"postgres://postgres:postgres@127.0.0.1:5432/smc_integration_test?sslmode=disable",
		"postgres://postgres:postgres@localhost:5432/smc_test",
		"postgres://postgres:postgres@[::1]:5432/marketlens_integration",
	}
	for _, candidate := range accepted {
		if err := validateIntegrationDatabaseURL(candidate); err != nil {
			t.Fatalf("expected %q to be accepted, got: %v", candidate, err)
		}
	}

	rejected := map[string]string{
		"production database name with a test query parameter": "postgres://postgres:postgres@127.0.0.1:5432/smc?application_name=test",
		"production database name with a test password":         "postgres://postgres:test@127.0.0.1:5432/smc",
		"production database name with a test username":         "postgres://test_user:postgres@127.0.0.1:5432/smc",
		"remote host with a test database name":                 "postgres://postgres:postgres@10.0.0.5:5432/smc_test",
		"loopback without a database name":                      "postgres://postgres:postgres@127.0.0.1:5432/",
	}
	for label, candidate := range rejected {
		if err := validateIntegrationDatabaseURL(candidate); err == nil {
			t.Fatalf("%s: expected %q to be rejected, but it passed", label, candidate)
		}
	}
}