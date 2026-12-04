package execution

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gofiber/fiber/v3"
)

func TestCopyGroupRoutesRejectClientScopeAndIncompleteConfiguration(t *testing.T) {
	valid := copyGroupRequestBody(true, true)
	invalidBodies := []string{
		strings.Replace(valid, `{`, `{"ownerId":"attacker",`, 1),
		strings.Replace(valid, `{`, `{"authorizationToken":"attacker",`, 1),
		copyGroupRequestBody(true, false),
		`{"group":{"name":"Main","sourceAccountId":"source","enabled":true},"targets":[]}`,
		strings.Replace(valid, `{`, `{"groupId":"`+testCopyGroupID+`",`, 1),
		strings.Replace(valid, `"group":{`, `"group":{"expectedRevision":1,`, 1),
		strings.Replace(
			valid,
			`"allocation":{"mode":"sameQuantity"}`,
			`"allocation":{"mode":"fixedQuantity","quantity":"00.10","unit":"lots"}`,
			1,
		),
	}
	for _, body := range invalidBodies {
		gateway := &fakeGateway{}
		response, err := testApp(gateway).Test(httptest.NewRequest(
			http.MethodPost,
			"/api/v1/execution/copy-groups",
			strings.NewReader(body),
		))
		if err != nil {
			t.Fatalf("invalid upsert: %v", err)
		}
		response.Body.Close()
		if response.StatusCode != http.StatusBadRequest || gateway.copyGroupUpsertOwner != "" {
			t.Fatalf("body=%s status=%d gateway owner=%q", body, response.StatusCode, gateway.copyGroupUpsertOwner)
		}
	}
}

func TestCopyGroupActionsRejectInvalidIdentityRevisionAndScope(t *testing.T) {
	invalidActions := []string{
		`{"groupId":"group-1","expectedRevision":1,"action":"pause"}`,
		`{"groupId":"` + testCopyGroupID + `","expectedRevision":0,"action":"pause"}`,
		`{"groupId":"` + testCopyGroupID + `","expectedRevision":1,"action":"start"}`,
		`{"ownerId":"attacker","groupId":"` + testCopyGroupID + `","expectedRevision":1,"action":"pause"}`,
		`{"authorizationToken":"attacker","groupId":"` + testCopyGroupID + `","expectedRevision":1,"action":"resume"}`,
	}
	for _, body := range invalidActions {
		gateway := &fakeGateway{}
		response, err := testApp(gateway).Test(httptest.NewRequest(
			http.MethodPost,
			"/api/v1/execution/copy-groups/actions",
			strings.NewReader(body),
		))
		if err != nil {
			t.Fatalf("invalid action: %v", err)
		}
		response.Body.Close()
		if response.StatusCode != http.StatusBadRequest || gateway.copyGroupActionOwner != "" {
			t.Fatalf("body=%s status=%d gateway owner=%q", body, response.StatusCode, gateway.copyGroupActionOwner)
		}
	}
}

func TestUpdateAccountLayoutRejectsDuplicatesAndClientOwner(t *testing.T) {
	for _, body := range []string{
		`{"itemIds":["mt5_account","mt5_account"],"expectedRevision":0}`,
		`{"ownerId":"attacker","itemIds":["mt5_account"],"expectedRevision":0}`,
		`{"itemIds":["simulator:a","simulator:b"],"expectedRevision":0}`,
	} {
		gateway := &fakeGateway{}
		request := httptest.NewRequest(
			http.MethodPost,
			"/api/v1/execution/account-layout",
			strings.NewReader(body),
		)
		request.Header.Set(fiber.HeaderContentType, fiber.MIMEApplicationJSON)
		response, err := testApp(gateway).Test(request)
		if err != nil {
			t.Fatalf("request: %v", err)
		}
		response.Body.Close()
		if response.StatusCode != http.StatusBadRequest {
			t.Fatalf("body %s: status = %d, want 400", body, response.StatusCode)
		}
		if gateway.layoutUpdateCalls != 0 {
			t.Fatalf("body %s: gateway must not be called", body)
		}
	}
}

func TestPairingRejectsClientSuppliedOwner(t *testing.T) {
	gateway := &fakeGateway{}
	request := httptest.NewRequest(
		http.MethodPost,
		"/api/v1/execution/pairing-tokens",
		strings.NewReader(`{"ownerId":"attacker","expiresInSeconds":300}`),
	)
	request.Header.Set(fiber.HeaderContentType, fiber.MIMEApplicationJSON)
	response, err := testApp(gateway).Test(request)
	if err != nil {
		t.Fatalf("request: %v", err)
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400", response.StatusCode)
	}
	if gateway.pairingCalls != 0 {
		t.Fatal("gateway must not be called for a client-supplied owner")
	}
}

func TestAccountManagementRejectsInvalidIdentifierBeforeGateway(t *testing.T) {
	gateway := &fakeGateway{}
	response, err := testApp(gateway).Test(httptest.NewRequest(
		http.MethodDelete,
		"/api/v1/execution/accounts/not%20safe",
		nil,
	))
	if err != nil {
		t.Fatalf("request: %v", err)
	}
	response.Body.Close()
	if response.StatusCode != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400", response.StatusCode)
	}
	if gateway.removeOwner != "" {
		t.Fatal("invalid account id must not reach the gateway")
	}
}

func TestTradingRoutesFailClosedWithoutTradeAuthorization(t *testing.T) {
	for _, testCase := range []struct {
		path string
		body string
	}{
		{
			path: "/api/v1/execution/orders",
			body: `{"intent":{"commandId":"command-1"},"targets":[{"accountId":"mt5_account"}]}`,
		},
		{
			path: "/api/v1/execution/commands",
			body: `{"command":{"type":"cancelOrder"}}`,
		},
	} {
		t.Run(testCase.path, func(t *testing.T) {
			gateway := &fakeGateway{}
			request := httptest.NewRequest(
				http.MethodPost,
				testCase.path,
				strings.NewReader(testCase.body),
			)
			request.Header.Set(fiber.HeaderContentType, fiber.MIMEApplicationJSON)
			response, err := testAppWithoutTradeAuthorization(gateway).Test(request)
			if err != nil {
				t.Fatalf("request: %v", err)
			}
			defer response.Body.Close()
			if response.StatusCode != http.StatusPreconditionRequired {
				t.Fatalf("status = %d, want 428", response.StatusCode)
			}
			if gateway.orderOwner != "" || gateway.commandCalls != 0 {
				t.Fatal("request without trade authorization reached gateway")
			}
		})
	}
}
