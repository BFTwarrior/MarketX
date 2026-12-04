package httpserver

import (
	"reflect"
	"sort"
	"strings"
	"testing"

	"github.com/gofiber/fiber/v3"
	"github.com/marketx/backend/internal/alerts"
	"github.com/marketx/backend/internal/auth"
	"github.com/marketx/backend/internal/config"
	"github.com/marketx/backend/internal/drawings"
	"github.com/marketx/backend/internal/execution"
	"github.com/marketx/backend/internal/indicators"
	"github.com/marketx/backend/internal/journal"
	"github.com/marketx/backend/internal/layouts"
	"github.com/marketx/backend/internal/mt5stream"
	"github.com/marketx/backend/internal/pineruntime"
	"github.com/marketx/backend/internal/pinescripts"
	"github.com/marketx/backend/internal/replay"
	"github.com/marketx/backend/internal/settings"
	"github.com/marketx/backend/internal/simtrading"
	"github.com/marketx/backend/internal/tradeauth"
	"github.com/marketx/backend/internal/watchlists"
	"github.com/marketx/backend/internal/workspace"
)

// nonDatabaseAPIPrefixes are the /api/v1 subtrees that are mounted even when no
// database is configured. They are deliberately excluded from the disabled-API
// fallback, so the route-vs-fallback consistency test ignores them.
var nonDatabaseAPIPrefixes = map[string]bool{
	"chart":             true, // chart time navigation (pure computation)
	"mt5":               true, // MT5 stream proxy
	"indicator-runtime": true, // Pine runtime indicator catalog/compute
	"pine-runtime":      true, // Pine runtime capabilities/compile (no database)
}

// newFullRouteServer assembles every handler (stores intentionally nil, since
// only route registration is exercised) so the test can read the real route
// table of a fully configured deployment.
func newFullRouteServer(t *testing.T) *Server {
	t.Helper()
	cfg := config.Config{
		CORSAllowedOrigins: []string{"http://localhost:3000"},
		ChartTimeZone:      "UTC",
	}
	// Route registration only stores this middleware; it is never executed.
	fakeAuth := func(c fiber.Ctx) error { return c.Next() }

	return New(
		cfg,
		nil, // database pool
		auth.NewHandler(nil, nil, cfg),
		settings.NewHandler(nil, fakeAuth),
		watchlists.NewHandler(nil, fakeAuth),
		drawings.NewHandler(nil, fakeAuth),
		indicators.NewHandler(nil, fakeAuth),
		pinescripts.NewHandler(nil, fakeAuth),
		alerts.NewHandler(nil, fakeAuth),
		layouts.NewHandler(nil, fakeAuth),
		workspace.NewHandler(nil, nil, nil, nil, nil, nil, nil, fakeAuth),
		journal.NewHandler(nil, nil, fakeAuth),
		simtrading.NewHandler(nil, fakeAuth),
		execution.NewHandler(nil, fakeAuth, fakeAuth),
		tradeauth.NewHandler(nil, fakeAuth, fakeAuth, cfg),
		replay.NewHandler(nil, fakeAuth),
		mt5stream.NewHandler(mt5stream.NewService(mt5stream.Config{})),
		pineruntime.NewHandler(),
	)
}

// registeredProtectedPrefixes derives the set of database-backed /api/v1
// subtrees from the actually registered route table, excluding the groups that
// work without a database.
func registeredProtectedPrefixes(server *Server) []string {
	const apiPrefix = "/api/v1/"
	seen := map[string]bool{}
	for _, route := range server.app.GetRoutes() {
		if !strings.HasPrefix(route.Path, apiPrefix) {
			continue
		}
		segment := strings.SplitN(strings.TrimPrefix(route.Path, apiPrefix), "/", 2)[0]
		if segment == "" || nonDatabaseAPIPrefixes[segment] {
			continue
		}
		seen["/"+segment] = true
	}
	prefixes := make([]string, 0, len(seen))
	for prefix := range seen {
		prefixes = append(prefixes, prefix)
	}
	sort.Strings(prefixes)
	return prefixes
}

// TestAPIDisabledPrefixesMatchRegisteredProtectedRoutes locks the fallback list
// against route drift (Zcode option 2): the prefixes answered with 503 must be
// exactly the prefixes that a configured deployment actually protects. Adding a
// database-backed route without updating apiDisabledPrefixes (or deleting an
// entry from the list) turns this test red.
func TestAPIDisabledPrefixesMatchRegisteredProtectedRoutes(t *testing.T) {
	server := newFullRouteServer(t)

	registered := registeredProtectedPrefixes(server)
	documented := append([]string(nil), apiDisabledPrefixes...)
	sort.Strings(documented)

	if len(registered) == 0 {
		t.Fatal("route probing found no database-backed /api/v1 prefixes; the consistency check is not exercising anything")
	}
	if len(documented) == 0 {
		t.Fatal("apiDisabledPrefixes is empty; the disabled-API fallback would cover nothing")
	}
	if !reflect.DeepEqual(registered, documented) {
		t.Fatalf("disabled-API fallback drifted from the registered routes\n  registered routes: %v\n  apiDisabledPrefixes: %v\n  only registered: %v\n  only fallback: %v",
			registered, documented, difference(registered, documented), difference(documented, registered))
	}
}

// difference returns the elements of a that are not present in b.
func difference(a, b []string) []string {
	set := make(map[string]bool, len(b))
	for _, item := range b {
		set[item] = true
	}
	out := make([]string, 0)
	for _, item := range a {
		if !set[item] {
			out = append(out, item)
		}
	}
	return out
}
