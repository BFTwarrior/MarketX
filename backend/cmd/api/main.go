package main

import (
	"context"
	"fmt"
	stdlog "log"
	"os"
	"os/signal"
	"syscall"

	"github.com/marketx/backend/internal/alerts"
	"github.com/marketx/backend/internal/alertworker"
	"github.com/marketx/backend/internal/auth"
	"github.com/marketx/backend/internal/config"
	"github.com/marketx/backend/internal/db"
	"github.com/marketx/backend/internal/db/gen"
	"github.com/marketx/backend/internal/drawings"
	"github.com/marketx/backend/internal/execution"
	"github.com/marketx/backend/internal/httpserver"
	"github.com/marketx/backend/internal/indicators"
	"github.com/marketx/backend/internal/journal"
	"github.com/marketx/backend/internal/layouts"
	"github.com/marketx/backend/internal/mt5stream"
	"github.com/marketx/backend/internal/pineruntime"
	"github.com/marketx/backend/internal/pinescripts"
	"github.com/marketx/backend/internal/replay"
	"github.com/marketx/backend/internal/settings"
	"github.com/marketx/backend/internal/simtrading"
	objectstorage "github.com/marketx/backend/internal/storage"
	"github.com/marketx/backend/internal/tradeauth"
	"github.com/marketx/backend/internal/users"
	"github.com/marketx/backend/internal/watchlists"
	"github.com/marketx/backend/internal/workspace"
	"github.com/rs/zerolog/log"
)

// runtimeServices groups the long-lived background services that start before
// the database and whose handlers are handed to the HTTP server.
type runtimeServices struct {
	mt5Service         *mt5stream.Service
	mt5Handler         *mt5stream.Handler
	pineRuntimeHandler *pineruntime.Handler
}

// apiHandlers groups every protected-API handler assembled during startup. A nil
// handler keeps the matching route family unmounted.
type apiHandlers struct {
	authHandler        *auth.Handler
	settingsHandler    *settings.Handler
	watchlistsHandler  *watchlists.Handler
	drawingsHandler    *drawings.Handler
	indicatorsHandler  *indicators.Handler
	pineScriptsHandler *pinescripts.Handler
	alertsHandler      *alerts.Handler
	layoutsHandler     *layouts.Handler
	workspaceHandler   *workspace.Handler
	journalHandler     *journal.Handler
	simTradingHandler  *simtrading.Handler
	executionHandler   *execution.Handler
	tradeAuthHandler   *tradeauth.Handler
	replayHandler      *replay.Handler
	apiDisabledReason  string
}

func main() {
	cfg := loadConfig()
	ctx, cancel := newSignalContext()
	defer cancel()

	runtime := startRuntimeServices(ctx, cfg)
	pool := openDatabase(ctx, cfg)
	if pool != nil {
		defer pool.Close()
	}
	signer := newScreenshotSigner(cfg)
	pineScriptsStore, pineScriptsHandler := openPineScriptsStore(pool)
	api := assembleProtectedAPI(ctx, cfg, pool, signer, pineScriptsStore, pineScriptsHandler, runtime.mt5Service)
	srv := newHTTPServer(cfg, pool, api, runtime)

	if err := srv.Start(ctx); err != nil {
		stdlog.Fatalf("server error: %v", err)
	}

	fmt.Println("shutdown complete")
}

// loadConfig reads the process configuration and terminates the process on
// failure, exactly like the original inline startup code did.
func loadConfig() config.Config {
	cfg, err := config.Load()
	if err != nil {
		stdlog.Fatalf("config error: %v", err)
	}
	return cfg
}

// newSignalContext wires interrupt and SIGTERM to a cancellable context.
func newSignalContext() (context.Context, context.CancelFunc) {
	return signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
}

// startRuntimeServices starts the alert worker and the MT5 stream service before
// any database work, then builds the handlers that do not need a database.
func startRuntimeServices(ctx context.Context, cfg config.Config) runtimeServices {
	alertworker.New(alertworker.Config{
		Enabled: cfg.AlertEvaluatorEnabled, URL: cfg.AlertEvaluatorURL,
		Secret: cfg.PushWorkerSecret, Interval: cfg.AlertEvaluatorInterval,
		Timeout: cfg.AlertEvaluatorTimeout,
	}).Start(ctx)

	mt5Service := mt5stream.NewService(mt5stream.Config{
		Enabled:        cfg.MT5StreamAPIEnabled,
		BridgeURL:      cfg.MT5BridgeWSURL,
		DialTimeout:    cfg.MT5BridgeDialTimeout,
		ReadLimitBytes: cfg.MT5BridgeReadLimitBytes,
		ReconnectMin:   cfg.MT5BridgeReconnectMin,
		ReconnectMax:   cfg.MT5BridgeReconnectMax,
	})
	mt5Service.Start(ctx)
	return runtimeServices{
		mt5Service:         mt5Service,
		mt5Handler:         mt5stream.NewHandler(mt5Service),
		pineRuntimeHandler: pineruntime.NewHandler(),
	}
}

// openDatabase connects to Postgres when a URL is configured. In local dev
// without a DB, the server still boots and /health/ready reports the DB as
// unconfigured. The caller owns closing a non-nil pool.
func openDatabase(ctx context.Context, cfg config.Config) *db.Pool {
	if cfg.DatabaseURL == "" {
		log.Warn().Msg("DATABASE_URL not set; starting without a database (readiness will report unconfigured)")
		return nil
	}
	pool, err := db.New(ctx, cfg.DatabaseURL)
	if err != nil {
		stdlog.Fatalf("database error: %v", err)
	}
	log.Info().Msg("connected to database")
	return pool
}

// newScreenshotSigner builds the object-storage signer used for journal
// screenshots. An unconfigured deployment keeps it nil.
func newScreenshotSigner(cfg config.Config) objectstorage.Signer {
	if !cfg.ObjectStorageConfigured() {
		return nil
	}
	signer, err := objectstorage.NewS3Signer(objectstorage.Config{
		Endpoint: cfg.ObjectStorageEndpoint, Bucket: cfg.ObjectStorageBucket,
		Region: cfg.ObjectStorageRegion, AccessKey: cfg.ObjectStorageAccessKey,
		SecretKey: cfg.ObjectStorageSecretKey, SessionToken: cfg.ObjectStorageSessionToken,
		PathStyle: cfg.ObjectStoragePathStyle,
	})
	if err != nil {
		stdlog.Fatalf("object storage init error: %v", err)
	}
	return signer
}

// openPineScriptsStore creates the Pine script repository and its pre-auth
// handler. Both stay nil when no database is configured.
func openPineScriptsStore(pool *db.Pool) (*pinescripts.Repo, *pinescripts.Handler) {
	if pool == nil {
		return nil, nil
	}
	store := pinescripts.NewRepo(pool.Pool)
	return store, pinescripts.NewHandler(store, nil)
}

// assembleProtectedAPI mounts the database-backed route families when a signed
// session stack can be built and records why they stay disabled otherwise.
func assembleProtectedAPI(ctx context.Context, cfg config.Config, pool *db.Pool, screenshotSigner objectstorage.Signer, pineScriptsStore *pinescripts.Repo, pineScriptsHandler *pinescripts.Handler, mt5Service *mt5stream.Service) apiHandlers {
	api := apiHandlers{pineScriptsHandler: pineScriptsHandler}
	switch {
	case pool == nil:
		api.apiDisabledReason = "no database configured"
		log.Warn().Msg("protected api routes disabled: no database configured")
	// Unreachable in practice: a non-nil pool implies DATABASE_URL is set, and
	// config.Load already rejects an AUTH_JWT_SECRET shorter than 32 characters
	// whenever a database URL is configured. Kept as defence in depth so that
	// relaxing that config check cannot silently fall through to a misleading
	// 404. The reason is assigned here for the same reason pool == nil assigns it:
	// the HTTP server only mounts the disabled-API fallback when it is non-empty.
	case len(cfg.AuthJWTSecret) < 32:
		api.apiDisabledReason = "AUTH_JWT_SECRET is missing or too short"
		log.Warn().Msg("protected api routes disabled: AUTH_JWT_SECRET is missing or too short")
	default:
		api = wireProtectedAPI(ctx, cfg, pool, screenshotSigner, pineScriptsStore, mt5Service)
		log.Info().Msg("protected api routes enabled")
	}
	return api
}

// wireProtectedAPI assembles the Firebase-optional auth stack and every
// database-backed handler. Firebase is optional and only enables the legacy
// Google identity proof; guest sessions use the server-created principal and the
// same protected cookie/session middleware.
func wireProtectedAPI(ctx context.Context, cfg config.Config, pool *db.Pool, screenshotSigner objectstorage.Signer, pineScriptsStore *pinescripts.Repo, mt5Service *mt5stream.Service) apiHandlers {
	api := apiHandlers{}
	var verifier *auth.Verifier
	if cfg.FirebaseConfigured() {
		var err error
		verifier, err = auth.NewVerifier(ctx, cfg)
		if err != nil {
			stdlog.Fatalf("auth init error: %v", err)
		}
	} else {
		log.Warn().Msg("Firebase identity verification disabled; guest sessions remain available")
	}
	tokens := auth.NewTokenService(cfg)
	sessions := auth.NewSessionService(auth.NewPgSessionStore(gen.New(pool.Pool)), cfg)
	svc := auth.NewService(verifier, users.NewRepo(pool.Pool), sessions, tokens)
	api.authHandler = auth.NewHandler(svc, tokens, cfg)

	requireAuth := auth.RequireAuth(tokens)
	requireActiveSession := auth.RequireActiveSession(sessions)
	settingsStore := settings.NewRepo(pool.Pool)
	secretBox, secretErr := settings.NewSecretBox(cfg.AuthJWTSecret)
	if secretErr != nil {
		stdlog.Fatalf("integration settings encryption init error: %v", secretErr)
	}
	api.settingsHandler = settings.NewHandler(settingsStore, requireAuth).
		WithIntegrations(
			settings.NewIntegrationRepo(pool.Pool), secretBox, cfg.PushWorkerSecret, cfg.ChartTimeZone,
		)
	watchlistsStore := watchlists.NewRepo(pool.Pool)
	api.watchlistsHandler = watchlists.NewHandler(watchlistsStore, requireAuth)
	drawingsStore := drawings.NewRepo(pool.Pool)
	api.drawingsHandler = drawings.NewHandler(drawingsStore, requireAuth)
	indicatorsStore := indicators.NewRepo(pool.Pool)
	api.indicatorsHandler = indicators.NewHandler(indicatorsStore, requireAuth)
	api.pineScriptsHandler = pinescripts.NewHandler(pineScriptsStore, requireAuth)
	alertsStore := alerts.NewRepo(pool.Pool)
	api.alertsHandler = alerts.NewHandler(alertsStore, requireAuth).WithWorkerTrigger(
		cfg.PushWorkerSecret, secretBox.VerifyDeliveryToken,
	)
	layoutsStore := layouts.NewRepo(pool.Pool)
	api.layoutsHandler = layouts.NewHandler(layoutsStore, requireAuth)
	api.workspaceHandler = workspace.NewHandler(settingsStore, watchlistsStore, drawingsStore, indicatorsStore, pineScriptsStore, alertsStore, layoutsStore, requireAuth)
	api.journalHandler = journal.NewHandler(journal.NewRepo(pool.Pool), screenshotSigner, requireAuth)
	api.simTradingHandler = simtrading.NewHandler(simtrading.NewRepo(pool.Pool), requireAuth)
	if cfg.ExecutionAdminToken != "" {
		tradeAuthService := tradeauth.NewService(pool.Pool, svc, cfg)
		api.tradeAuthHandler = tradeauth.NewHandler(
			tradeAuthService,
			requireAuth,
			requireActiveSession,
			cfg,
		)
		executionClient, executionErr := execution.NewClient(
			cfg.ExecutionAdminURL,
			cfg.ExecutionAdminToken,
		)
		if executionErr != nil {
			stdlog.Fatalf("execution gateway client init error: %v", executionErr)
		}
		executionEAProxy, executionEAErr := execution.NewEAProxy(cfg.ExecutionEAURL)
		if executionEAErr != nil {
			stdlog.Fatalf("execution EA proxy init error: %v", executionEAErr)
		}
		api.executionHandler = execution.NewHandler(
			executionClient,
			requireAuth,
			requireActiveSession,
		).
			WithEAProxy(executionEAProxy)
	} else {
		log.Warn().Msg("execution API routes disabled: EXECUTION_ADMIN_TOKEN not configured")
	}
	if cfg.ReplayEngineEnabled {
		replayStore := replay.NewRepo(pool.Pool)
		replayService := replay.NewService(replayStore, mt5Service, cfg.ReplayMaxBars, cfg.ReplayMaxTracks)
		replayEngine := replay.NewEngine(replayStore, cfg.ReplayDisconnectGrace, cfg.ReplayActorLeaseTTL)
		if err := replayEngine.Start(ctx); err != nil {
			stdlog.Fatalf("replay engine init error: %v", err)
		}
		api.replayHandler = replay.NewHandler(replayService, requireAuth, replayEngine)
		replay.NewCleaner(replayStore, cfg.ReplayCleanupInterval, cfg.ReplaySessionRetention, cfg.ReplayDatasetRetention).Start(ctx)
		log.Info().Int("max_bars", cfg.ReplayMaxBars).Int("max_tracks", cfg.ReplayMaxTracks).Msg("backend replay Phase 5 enabled")
	}
	return api
}

// newHTTPServer builds the HTTP server, mounting the disabled-API fallback when
// startup recorded a reason.
func newHTTPServer(cfg config.Config, pool *db.Pool, api apiHandlers, runtime runtimeServices) *httpserver.Server {
	var serverOptions []httpserver.Option
	if api.apiDisabledReason != "" {
		serverOptions = append(serverOptions, httpserver.WithAPIDisabled(api.apiDisabledReason))
	}
	return httpserver.New(
		cfg,
		pool,
		api.authHandler,
		api.settingsHandler,
		api.watchlistsHandler,
		api.drawingsHandler,
		api.indicatorsHandler,
		api.pineScriptsHandler,
		api.alertsHandler,
		api.layoutsHandler,
		api.workspaceHandler,
		api.journalHandler,
		api.simTradingHandler,
		api.executionHandler,
		api.tradeAuthHandler,
		api.replayHandler,
		runtime.mt5Handler,
		runtime.pineRuntimeHandler,
		serverOptions...,
	)
}
