package execution

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gofiber/fiber/v3"
)

func TestCopyGroupRoutesInjectAuthenticatedOwner(t *testing.T) {
	gateway := &fakeGateway{}
	app := testApp(gateway)
	response, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/v1/execution/copy-groups?groupId="+testCopyGroupID, nil))
	if err != nil || response.StatusCode != http.StatusOK {
		t.Fatalf("GET copy groups: status=%d err=%v", response.StatusCode, err)
	}
	response.Body.Close()
	if gateway.copyGroupsOwner != "11111111-1111-4111-8111-111111111111" ||
		gateway.copyGroupsGroupID != testCopyGroupID {
		t.Fatalf("unexpected list scope: owner=%q group=%q", gateway.copyGroupsOwner, gateway.copyGroupsGroupID)
	}
	body := copyGroupRequestBody(true, true)
	response, err = app.Test(httptest.NewRequest(http.MethodPost, "/api/v1/execution/copy-groups", strings.NewReader(body)))
	if err != nil || response.StatusCode != http.StatusOK {
		t.Fatalf("POST copy groups: status=%d err=%v", response.StatusCode, err)
	}
	response.Body.Close()
	if gateway.copyGroupUpsertOwner != "11111111-1111-4111-8111-111111111111" ||
		gateway.copyGroupUpsert.Group.Name != "Main" ||
		gateway.copyGroupUpsert.AuthorizationToken != "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" ||
		gateway.copyGroupUpsert.AuthorizationSessionID != "22222222-2222-4222-8222-222222222222" {
		t.Fatalf("unexpected upsert scope: owner=%q request=%+v", gateway.copyGroupUpsertOwner, gateway.copyGroupUpsert)
	}
	action := `{"groupId":"` + testCopyGroupID + `","expectedRevision":1,"action":"pause"}`
	response, err = app.Test(httptest.NewRequest(http.MethodPost, "/api/v1/execution/copy-groups/actions", strings.NewReader(action)))
	if err != nil || response.StatusCode != http.StatusOK {
		t.Fatalf("POST copy-group action: status=%d err=%v", response.StatusCode, err)
	}
	response.Body.Close()
	if gateway.copyGroupActionOwner != "11111111-1111-4111-8111-111111111111" ||
		gateway.copyGroupAction.Action != CopyGroupActionPause ||
		gateway.copyGroupAction.AuthorizationToken != "" {
		t.Fatalf("unexpected action scope: owner=%q request=%+v", gateway.copyGroupActionOwner, gateway.copyGroupAction)
	}
	resume := `{"groupId":"` + testCopyGroupID + `","expectedRevision":2,"action":"resume"}`
	response, err = app.Test(httptest.NewRequest(http.MethodPost, "/api/v1/execution/copy-groups/actions", strings.NewReader(resume)))
	if err != nil || response.StatusCode != http.StatusOK {
		t.Fatalf("POST resume copy-group action: status=%d err=%v", response.StatusCode, err)
	}
	response.Body.Close()
	if gateway.copyGroupAction.AuthorizationToken != "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" ||
		gateway.copyGroupAction.AuthorizationSessionID != "22222222-2222-4222-8222-222222222222" {
		t.Fatalf("unexpected resume authorization: %+v", gateway.copyGroupAction)
	}
}

func TestCopyGroupRiskIncreasingMutationsRequireAuthorization(t *testing.T) {
	gateway := &fakeGateway{}
	app := testAppWithoutTradeAuthorization(gateway)

	response, err := app.Test(httptest.NewRequest(
		http.MethodPost,
		"/api/v1/execution/copy-groups",
		strings.NewReader(copyGroupRequestBody(true, true)),
	))
	if err != nil {
		t.Fatalf("enabled upsert: %v", err)
	}
	response.Body.Close()
	if response.StatusCode != http.StatusPreconditionRequired || gateway.copyGroupUpsertOwner != "" {
		t.Fatalf("enabled upsert status=%d gateway owner=%q", response.StatusCode, gateway.copyGroupUpsertOwner)
	}

	response, err = app.Test(httptest.NewRequest(
		http.MethodPost,
		"/api/v1/execution/copy-groups/actions",
		strings.NewReader(`{"groupId":"`+testCopyGroupID+`","expectedRevision":1,"action":"resume"}`),
	))
	if err != nil {
		t.Fatalf("resume: %v", err)
	}
	response.Body.Close()
	if response.StatusCode != http.StatusPreconditionRequired || gateway.copyGroupActionOwner != "" {
		t.Fatalf("resume status=%d gateway owner=%q", response.StatusCode, gateway.copyGroupActionOwner)
	}

	response, err = app.Test(httptest.NewRequest(
		http.MethodPost,
		"/api/v1/execution/copy-groups",
		strings.NewReader(copyGroupRequestBody(false, false)),
	))
	if err != nil {
		t.Fatalf("disabled upsert: %v", err)
	}
	response.Body.Close()
	if response.StatusCode != http.StatusOK || gateway.copyGroupUpsert.AuthorizationToken != "" {
		t.Fatalf("disabled upsert status=%d authorization=%q", response.StatusCode, gateway.copyGroupUpsert.AuthorizationToken)
	}
}

func TestTradingMutationRateLimitIsScopedAfterAuthentication(t *testing.T) {
	gateway := &fakeGateway{}
	app := testApp(gateway)
	orderBody := `{"intent":{"commandId":"command-1"},"targets":[{"accountId":"mt5_account"}]}`

	for requestNumber := 0; requestNumber < executionTradingRateLimitMax; requestNumber++ {
		request := httptest.NewRequest(
			http.MethodPost,
			"/api/v1/execution/orders",
			strings.NewReader(orderBody),
		)
		request.Header.Set(fiber.HeaderContentType, fiber.MIMEApplicationJSON)
		response, err := app.Test(request)
		if err != nil {
			t.Fatalf("request %d: %v", requestNumber+1, err)
		}
		response.Body.Close()
		if response.StatusCode != http.StatusAccepted {
			t.Fatalf("request %d status=%d, want 202", requestNumber+1, response.StatusCode)
		}
	}

	blocked := httptest.NewRequest(
		http.MethodPost,
		"/api/v1/execution/orders",
		strings.NewReader(orderBody),
	)
	blocked.Header.Set(fiber.HeaderContentType, fiber.MIMEApplicationJSON)
	response, err := app.Test(blocked)
	if err != nil {
		t.Fatalf("limited request: %v", err)
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusTooManyRequests {
		t.Fatalf("limited status=%d, want 429", response.StatusCode)
	}
}
