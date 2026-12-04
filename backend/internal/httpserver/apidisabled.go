package httpserver

import "github.com/gofiber/fiber/v3"

// apiDisabledPrefixes lists the /api/v1 subtrees that are only mounted when the
// database-backed handlers can be assembled. When the API is disabled these
// paths would otherwise fall through to a 404, which makes a configuration
// problem look like a missing route/client bug; the fallback answers with a
// standard 503 envelope instead. Routes that do not need a database
// (chart time navigation, the MT5 stream proxy, the Pine runtime catalog and the
// app-level health probes) are intentionally absent from this list.
var apiDisabledPrefixes = []string{
	"/auth",
	"/settings",
	"/watchlists",
	"/drawings",
	"/drawing-templates",
	"/drawing-tool-favorites",
	"/indicators",
	"/indicator-store",
	"/pine-scripts",
	"/alerts",
	"/push",
	"/layouts",
	"/sync",
	"/journal",
	"/screenshots",
	"/sim",
	"/execution",
	"/replay",
}

// serverOptions holds optional Server wiring.
type serverOptions struct {
	apiDisabledReason string
}

// Option configures optional Server behavior.
type Option func(*serverOptions)

// WithAPIDisabled makes the server answer 503 api_disabled on every
// database-backed /api/v1 route instead of letting those paths 404. reason is
// included in the client-facing message so a misconfiguration is visible.
func WithAPIDisabled(reason string) Option {
	return func(o *serverOptions) {
		o.apiDisabledReason = reason
	}
}

// apiDisabledMessage builds the client-facing detail for a disabled API.
func apiDisabledMessage(reason string) string {
	if reason == "" {
		reason = "no database configured"
	}
	return reason + "; protected API is disabled"
}

// registerAPIDisabledFallback mounts the 503 handler on every database-backed
// /api/v1 prefix. It must run after the regular route registration so the
// wildcards never shadow a mounted handler.
func registerAPIDisabledFallback(api fiber.Router, reason string) {
	handler := func(c fiber.Ctx) error {
		return WriteError(c, fiber.StatusServiceUnavailable, "api_disabled", apiDisabledMessage(reason))
	}
	for _, prefix := range apiDisabledPrefixes {
		api.All(prefix, handler)
		api.All(prefix+"/*", handler)
	}
}