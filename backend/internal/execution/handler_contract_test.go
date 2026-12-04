package execution

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gofiber/fiber/v3"
	"github.com/marketx/backend/internal/auth"
)

func TestEveryExecutionRouteRequiresActiveServerSession(t *testing.T) {
	gateway := &fakeGateway{}
	app := fiber.New()
	requireAuth := func(c fiber.Ctx) error {
		c.Locals(auth.LocalUserID, "11111111-1111-4111-8111-111111111111")
		c.Locals(auth.LocalSessionID, "revoked-session")
		return c.Next()
	}
	activeChecks := 0
	requireActiveSession := func(c fiber.Ctx) error {
		activeChecks++
		return fiber.NewError(fiber.StatusUnauthorized, "unauthorized")
	}
	NewHandler(gateway, requireAuth, requireActiveSession).
		Register(app.Group("/api/v1"))

	readResponse, err := app.Test(httptest.NewRequest(
		http.MethodGet,
		"/api/v1/execution/accounts",
		nil,
	))
	if err != nil {
		t.Fatalf("read request: %v", err)
	}
	readResponse.Body.Close()
	if readResponse.StatusCode != http.StatusUnauthorized {
		t.Fatalf("read status=%d, want 401", readResponse.StatusCode)
	}
	if activeChecks != 1 {
		t.Fatalf("active checks after read=%d, want 1", activeChecks)
	}
	if gateway.accountsOwner != "" {
		t.Fatal("revoked session must not read execution accounts")
	}

	body := strings.NewReader(
		`{"intent":{"commandId":"command-1"},"targets":[{"accountId":"mt5_account"}]}`,
	)
	mutationRequest := httptest.NewRequest(
		http.MethodPost,
		"/api/v1/execution/orders",
		body,
	)
	mutationRequest.Header.Set(fiber.HeaderContentType, fiber.MIMEApplicationJSON)
	mutationResponse, err := app.Test(mutationRequest)
	if err != nil {
		t.Fatalf("mutation request: %v", err)
	}
	mutationResponse.Body.Close()
	if mutationResponse.StatusCode != http.StatusUnauthorized {
		t.Fatalf("mutation status=%d, want 401", mutationResponse.StatusCode)
	}
	if activeChecks != 2 {
		t.Fatalf("active checks=%d, want 2", activeChecks)
	}
	if gateway.orderOwner != "" {
		t.Fatal("revoked session must never reach the execution gateway")
	}

	copierResponse, err := app.Test(httptest.NewRequest(
		http.MethodGet,
		"/api/v1/execution/copy-groups",
		nil,
	))
	if err != nil {
		t.Fatalf("copier request: %v", err)
	}
	copierResponse.Body.Close()
	if copierResponse.StatusCode != http.StatusUnauthorized || activeChecks != 3 {
		t.Fatalf("copier status=%d active checks=%d", copierResponse.StatusCode, activeChecks)
	}
	if gateway.copyGroupsOwner != "" {
		t.Fatal("revoked session must not read copier groups")
	}
}

func TestListAccountsAlwaysUsesAuthenticatedOwner(t *testing.T) {
	gateway := &fakeGateway{}
	response, err := testApp(gateway).Test(
		httptest.NewRequest(http.MethodGet, "/api/v1/execution/accounts?ownerId=attacker", nil),
	)
	if err != nil {
		t.Fatalf("request: %v", err)
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, want 200", response.StatusCode)
	}
	if response.Header.Get(fiber.HeaderCacheControl) != "no-store" {
		t.Fatalf("account registry cache control = %q", response.Header.Get(fiber.HeaderCacheControl))
	}
	if gateway.accountsOwner != "11111111-1111-4111-8111-111111111111" {
		t.Fatalf("gateway owner = %q", gateway.accountsOwner)
	}
}

func TestAccountLayoutAlwaysUsesAuthenticatedOwner(t *testing.T) {
	gateway := &fakeGateway{}
	response, err := testApp(gateway).Test(
		httptest.NewRequest(http.MethodGet, "/api/v1/execution/account-layout?ownerId=attacker", nil),
	)
	if err != nil {
		t.Fatalf("request: %v", err)
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, want 200", response.StatusCode)
	}
	if gateway.layoutOwner != "11111111-1111-4111-8111-111111111111" {
		t.Fatalf("gateway owner = %q", gateway.layoutOwner)
	}
}

func TestUpdateAccountLayoutValidatesAndInjectsOwner(t *testing.T) {
	gateway := &fakeGateway{}
	request := httptest.NewRequest(
		http.MethodPost,
		"/api/v1/execution/account-layout",
		strings.NewReader(`{"itemIds":["mt5_account","simulator:local"],"expectedRevision":3}`),
	)
	request.Header.Set(fiber.HeaderContentType, fiber.MIMEApplicationJSON)
	response, err := testApp(gateway).Test(request)
	if err != nil {
		t.Fatalf("request: %v", err)
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, want 200", response.StatusCode)
	}
	if gateway.layoutOwner != "11111111-1111-4111-8111-111111111111" {
		t.Fatalf("gateway owner = %q", gateway.layoutOwner)
	}
	if gateway.layoutUpdate.ExpectedRevision != 3 ||
		strings.Join(gateway.layoutUpdate.ItemIDs, ",") != "mt5_account,simulator:local" {
		t.Fatalf("unexpected layout update: %#v", gateway.layoutUpdate)
	}
}

func TestPairingUsesAuthenticatedOwnerAndNoStore(t *testing.T) {
	gateway := &fakeGateway{}
	request := httptest.NewRequest(
		http.MethodPost,
		"/api/v1/execution/pairing-tokens",
		strings.NewReader(`{"expiresInSeconds":120}`),
	)
	request.Header.Set(fiber.HeaderContentType, fiber.MIMEApplicationJSON)
	response, err := testApp(gateway).Test(request)
	if err != nil {
		t.Fatalf("request: %v", err)
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusCreated {
		t.Fatalf("status = %d, want 201", response.StatusCode)
	}
	if gateway.pairingOwner != "11111111-1111-4111-8111-111111111111" {
		t.Fatalf("gateway owner = %q", gateway.pairingOwner)
	}
	if gateway.pairingTTL != 120 {
		t.Fatalf("pairing TTL = %d, want 120", gateway.pairingTTL)
	}
	if response.Header.Get(fiber.HeaderCacheControl) != "no-store" {
		t.Fatal("pairing token response must disable caching")
	}
}

func TestAccountManagementAlwaysUsesAuthenticatedOwner(t *testing.T) {
	gateway := &fakeGateway{}
	app := testApp(gateway)
	for _, test := range []struct {
		method string
		path   string
	}{
		{method: http.MethodPost, path: "/api/v1/execution/accounts/mt5_account/disconnect"},
		{method: http.MethodDelete, path: "/api/v1/execution/accounts/mt5_account"},
	} {
		response, err := app.Test(httptest.NewRequest(test.method, test.path, nil))
		if err != nil {
			t.Fatalf("%s %s: %v", test.method, test.path, err)
		}
		response.Body.Close()
		if response.StatusCode != http.StatusOK {
			t.Fatalf("%s %s status = %d, want 200", test.method, test.path, response.StatusCode)
		}
		if response.Header.Get(fiber.HeaderCacheControl) != "no-store" {
			t.Fatalf("%s %s must disable caching", test.method, test.path)
		}
	}
	const owner = "11111111-1111-4111-8111-111111111111"
	if gateway.disconnectOwner != owner || gateway.disconnectAccount != "mt5_account" {
		t.Fatalf("unexpected disconnect scope: owner=%q account=%q", gateway.disconnectOwner, gateway.disconnectAccount)
	}
	if gateway.removeOwner != owner || gateway.removeAccount != "mt5_account" {
		t.Fatalf("unexpected remove scope: owner=%q account=%q", gateway.removeOwner, gateway.removeAccount)
	}
}

func TestGatewayAuthenticationFailureIsNotExposedToBrowser(t *testing.T) {
	gateway := &fakeGateway{err: &GatewayError{Status: http.StatusUnauthorized}}
	response, err := testApp(gateway).Test(
		httptest.NewRequest(http.MethodGet, "/api/v1/execution/accounts", nil),
	)
	if err != nil {
		t.Fatalf("request: %v", err)
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusServiceUnavailable {
		t.Fatalf("status = %d, want 503", response.StatusCode)
	}
	if errors.Is(gateway.err, context.Canceled) {
		t.Fatal("unexpected error mutation")
	}
}

func TestOrderOwnerAlwaysComesFromAuthenticatedSession(t *testing.T) {
	gateway := &fakeGateway{}
	request := httptest.NewRequest(
		http.MethodPost,
		"/api/v1/execution/orders",
		strings.NewReader(
			`{"intent":{"commandId":"command-1"},"targets":[{"accountId":"mt5_account"}]}`,
		),
	)
	request.Header.Set(fiber.HeaderContentType, fiber.MIMEApplicationJSON)
	response, err := testApp(gateway).Test(request)
	if err != nil {
		t.Fatalf("request: %v", err)
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusAccepted {
		t.Fatalf("status = %d, want 202", response.StatusCode)
	}
	if gateway.orderOwner != "11111111-1111-4111-8111-111111111111" {
		t.Fatalf("gateway owner = %q", gateway.orderOwner)
	}
	if gateway.orderAuthorization.AuthorizationSessionID !=
		"22222222-2222-4222-8222-222222222222" {
		t.Fatalf("authorization session = %q", gateway.orderAuthorization.AuthorizationSessionID)
	}

	attackerRequest := httptest.NewRequest(
		http.MethodPost,
		"/api/v1/execution/orders",
		strings.NewReader(
			`{"ownerId":"attacker","intent":{},"targets":[]}`,
		),
	)
	attackerRequest.Header.Set(fiber.HeaderContentType, fiber.MIMEApplicationJSON)
	attackerResponse, err := testApp(gateway).Test(attackerRequest)
	if err != nil {
		t.Fatalf("attacker request: %v", err)
	}
	defer attackerResponse.Body.Close()
	if attackerResponse.StatusCode != http.StatusBadRequest {
		t.Fatalf("attacker status = %d, want 400", attackerResponse.StatusCode)
	}
}

func TestAccountStateAndCommandAlwaysUseAuthenticatedOwner(t *testing.T) {
	gateway := &fakeGateway{}
	response, err := testApp(gateway).Test(httptest.NewRequest(
		http.MethodGet,
		"/api/v1/execution/account-state?accountId=mt5_account&ownerId=attacker",
		nil,
	))
	if err != nil || response.StatusCode != http.StatusOK {
		t.Fatalf("state status=%d err=%v", response.StatusCode, err)
	}
	if gateway.stateOwner != "11111111-1111-4111-8111-111111111111" ||
		gateway.stateAccount != "mt5_account" {
		t.Fatalf("unexpected account state scope: %+v", gateway)
	}

	request := httptest.NewRequest(
		http.MethodPost,
		"/api/v1/execution/commands",
		strings.NewReader(`{"command":{"type":"cancelOrder"}}`),
	)
	request.Header.Set(fiber.HeaderContentType, fiber.MIMEApplicationJSON)
	response, err = testApp(gateway).Test(request)
	if err != nil || response.StatusCode != http.StatusAccepted {
		t.Fatalf("command status=%d err=%v", response.StatusCode, err)
	}
	if gateway.commandOwner != "11111111-1111-4111-8111-111111111111" {
		t.Fatalf("unexpected command owner=%q", gateway.commandOwner)
	}

	attacker := httptest.NewRequest(
		http.MethodPost,
		"/api/v1/execution/commands",
		strings.NewReader(`{"ownerId":"attacker","command":{}}`),
	)
	attacker.Header.Set(fiber.HeaderContentType, fiber.MIMEApplicationJSON)
	response, err = testApp(gateway).Test(attacker)
	if err != nil || response.StatusCode != http.StatusBadRequest {
		t.Fatalf("attacker command status=%d err=%v", response.StatusCode, err)
	}
	if gateway.commandCalls != 1 {
		t.Fatalf("invalid command reached gateway %d times", gateway.commandCalls)
	}
}

func TestPropRiskAlwaysUsesAuthenticatedOwner(t *testing.T) {
	gateway := &fakeGateway{}
	response, err := testApp(gateway).Test(httptest.NewRequest(
		http.MethodGet,
		"/api/v1/execution/prop-risk?accountId=mt5_account&ownerId=attacker",
		nil,
	))
	if err != nil || response.StatusCode != http.StatusOK {
		t.Fatalf("prop risk status=%d err=%v", response.StatusCode, err)
	}
	response.Body.Close()
	if gateway.propRiskOwner != "11111111-1111-4111-8111-111111111111" ||
		gateway.propRiskAccount != "mt5_account" {
		t.Fatalf("unexpected prop risk scope: %+v", gateway)
	}

	request := httptest.NewRequest(
		http.MethodPost,
		"/api/v1/execution/prop-risk",
		strings.NewReader(`{
			"accountId":"mt5_account",
			"enabled":true,
			"profileId":"ftmo_2_step_step_1",
			"initialBalance":"100000",
			"timezone":"Europe/Prague",
			"rules":{"dailyLossLimitBasisPoints":500},
			"actions":{"blockNewOrders":true}
		}`),
	)
	request.Header.Set(fiber.HeaderContentType, fiber.MIMEApplicationJSON)
	response, err = testApp(gateway).Test(request)
	if err != nil || response.StatusCode != http.StatusOK {
		t.Fatalf("update prop risk status=%d err=%v", response.StatusCode, err)
	}
	response.Body.Close()
	if gateway.propRiskOwner != "11111111-1111-4111-8111-111111111111" ||
		gateway.propRiskUpdate.AccountID != "mt5_account" ||
		gateway.propRiskUpdateCalls != 1 {
		t.Fatalf("unexpected prop risk update scope: %+v", gateway)
	}

	attacker := httptest.NewRequest(
		http.MethodPost,
		"/api/v1/execution/prop-risk",
		strings.NewReader(`{
			"ownerId":"attacker",
			"accountId":"mt5_account",
			"enabled":true,
			"profileId":"ftmo_2_step_step_1",
			"initialBalance":"100000",
			"timezone":"Europe/Prague",
			"rules":{},
			"actions":{}
		}`),
	)
	attacker.Header.Set(fiber.HeaderContentType, fiber.MIMEApplicationJSON)
	response, err = testApp(gateway).Test(attacker)
	if err != nil || response.StatusCode != http.StatusBadRequest {
		t.Fatalf("attacker prop risk status=%d err=%v", response.StatusCode, err)
	}
	response.Body.Close()
	if gateway.propRiskUpdateCalls != 1 {
		t.Fatalf("invalid prop risk update reached gateway %d times", gateway.propRiskUpdateCalls)
	}
}

func TestSymbolMappingAlwaysUsesAuthenticatedOwner(t *testing.T) {
	gateway := &fakeGateway{}
	response, err := testApp(gateway).Test(httptest.NewRequest(
		http.MethodGet,
		"/api/v1/execution/instruments?accountId=mt5_account&ownerId=attacker",
		nil,
	))
	if err != nil || response.StatusCode != http.StatusOK {
		t.Fatalf("instruments status=%d err=%v", response.StatusCode, err)
	}
	if gateway.instrumentOwner != "11111111-1111-4111-8111-111111111111" ||
		gateway.instrumentAccount != "mt5_account" {
		t.Fatalf("unexpected instrument scope: %+v", gateway)
	}

	request := httptest.NewRequest(
		http.MethodPost,
		"/api/v1/execution/symbol-mappings",
		strings.NewReader(
			`{"accountId":"mt5_account","canonicalSymbol":"EURUSD","venueSymbol":"EURUSDm"}`,
		),
	)
	request.Header.Set(fiber.HeaderContentType, fiber.MIMEApplicationJSON)
	response, err = testApp(gateway).Test(request)
	if err != nil || response.StatusCode != http.StatusOK {
		t.Fatalf("mapping status=%d err=%v", response.StatusCode, err)
	}
	if gateway.mappingOwner != "11111111-1111-4111-8111-111111111111" ||
		gateway.mappingRequest.AccountID != "mt5_account" {
		t.Fatalf("unexpected mapping scope: %+v", gateway)
	}

	attacker := httptest.NewRequest(
		http.MethodPost,
		"/api/v1/execution/symbol-mappings",
		strings.NewReader(
			`{"ownerId":"attacker","accountId":"mt5_account","canonicalSymbol":"EURUSD","venueSymbol":"EURUSDm"}`,
		),
	)
	attacker.Header.Set(fiber.HeaderContentType, fiber.MIMEApplicationJSON)
	response, err = testApp(gateway).Test(attacker)
	if err != nil || response.StatusCode != http.StatusBadRequest {
		t.Fatalf("attacker mapping status=%d err=%v", response.StatusCode, err)
	}
}
