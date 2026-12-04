package execution

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/gofiber/fiber/v3"
	"github.com/marketx/backend/internal/auth"
)

const testCopyGroupID = "33333333-3333-4333-8333-333333333333"

type fakeGateway struct {
	accountsOwner        string
	layoutOwner          string
	layoutUpdate         AccountLayoutUpdate
	layoutUpdateCalls    int
	pairingOwner         string
	pairingTTL           int
	pairingCalls         int
	disconnectOwner      string
	disconnectAccount    string
	removeOwner          string
	removeAccount        string
	orderOwner           string
	orderAuthorization   OrderRequest
	stateOwner           string
	stateAccount         string
	propRiskOwner        string
	propRiskAccount      string
	propRiskUpdate       PropRiskUpdate
	propRiskUpdateCalls  int
	commandOwner         string
	commandAuthorization CommandRequest
	commandCalls         int
	instrumentOwner      string
	instrumentAccount    string
	mappingOwner         string
	mappingRequest       SymbolMappingRequest
	copyGroupsOwner      string
	copyGroupsGroupID    string
	copyGroupUpsertOwner string
	copyGroupUpsert      CopyGroupUpsertRequest
	copyGroupActionOwner string
	copyGroupAction      CopyGroupActionRequest
	err                  error
}

func (f *fakeGateway) ListCopyGroups(_ context.Context, ownerID, groupID string) ([]CopyGroupView, error) {
	f.copyGroupsOwner = ownerID
	f.copyGroupsGroupID = groupID
	return []CopyGroupView{{Group: CopyGroupDefinition{ID: "group-1", OwnerID: ownerID}}}, f.err
}

func (f *fakeGateway) UpsertCopyGroup(_ context.Context, ownerID string, request CopyGroupUpsertRequest) (CopyGroupView, error) {
	f.copyGroupUpsertOwner = ownerID
	f.copyGroupUpsert = request
	return CopyGroupView{Group: CopyGroupDefinition{ID: "group-1", OwnerID: ownerID}}, f.err
}

func (f *fakeGateway) ApplyCopyGroupAction(_ context.Context, ownerID string, request CopyGroupActionRequest) (CopyGroupView, error) {
	f.copyGroupActionOwner = ownerID
	f.copyGroupAction = request
	return CopyGroupView{Group: CopyGroupDefinition{ID: request.GroupID, OwnerID: ownerID}}, f.err
}

func (f *fakeGateway) PropRisk(
	_ context.Context,
	ownerID string,
	accountID string,
) (json.RawMessage, error) {
	f.propRiskOwner = ownerID
	f.propRiskAccount = accountID
	return json.RawMessage(`{"profiles":[],"assignment":null}`), f.err
}

func (f *fakeGateway) UpdatePropRisk(
	_ context.Context,
	ownerID string,
	request PropRiskUpdate,
) (json.RawMessage, error) {
	f.propRiskOwner = ownerID
	f.propRiskUpdate = request
	f.propRiskUpdateCalls++
	return json.RawMessage(`{"profiles":[],"assignment":null}`), f.err
}

func (f *fakeGateway) AccountState(
	_ context.Context,
	ownerID string,
	accountID string,
) (json.RawMessage, error) {
	f.stateOwner = ownerID
	f.stateAccount = accountID
	return json.RawMessage(`{"accountId":"mt5_account","positions":[],"pendingOrders":[]}`), f.err
}

func (f *fakeGateway) QueueCommand(
	_ context.Context,
	ownerID string,
	request CommandRequest,
) (json.RawMessage, error) {
	f.commandOwner = ownerID
	f.commandAuthorization = request
	f.commandCalls++
	return json.RawMessage(`{"ok":true}`), f.err
}

func (f *fakeGateway) AccountInstruments(
	_ context.Context,
	ownerID string,
	accountID string,
) (json.RawMessage, error) {
	f.instrumentOwner = ownerID
	f.instrumentAccount = accountID
	return json.RawMessage(`{"accountId":"mt5_account","instruments":[],"mappings":[]}`), f.err
}

func (f *fakeGateway) UpsertSymbolMapping(
	_ context.Context,
	ownerID string,
	request SymbolMappingRequest,
) (json.RawMessage, error) {
	f.mappingOwner = ownerID
	f.mappingRequest = request
	return json.RawMessage(`{"canonicalSymbol":"EURUSD","venueSymbol":"EURUSDm","mappingSource":"user"}`), f.err
}

func (f *fakeGateway) RouteOrder(
	_ context.Context,
	ownerID string,
	request OrderRequest,
) (json.RawMessage, error) {
	f.orderOwner = ownerID
	f.orderAuthorization = request
	return json.RawMessage(`{"commandId":"command-1","targets":[]}`), f.err
}

func (f *fakeGateway) ListAccounts(_ context.Context, ownerID string) ([]Account, error) {
	f.accountsOwner = ownerID
	return []Account{{ID: "mt5_account", VenueKind: "metatrader5"}}, f.err
}

func (f *fakeGateway) AccountLayout(_ context.Context, ownerID string) (AccountLayout, error) {
	f.layoutOwner = ownerID
	return AccountLayout{ItemIDs: []string{"simulator:local", "mt5_account"}, Revision: 2}, f.err
}

func (f *fakeGateway) UpdateAccountLayout(
	_ context.Context,
	ownerID string,
	request AccountLayoutUpdate,
) (AccountLayout, error) {
	f.layoutOwner = ownerID
	f.layoutUpdate = request
	f.layoutUpdateCalls++
	return AccountLayout{ItemIDs: request.ItemIDs, Revision: request.ExpectedRevision + 1}, f.err
}

func (f *fakeGateway) IssuePairingToken(
	_ context.Context,
	ownerID string,
	expiresInSeconds int,
) (PairingToken, error) {
	f.pairingCalls++
	f.pairingOwner = ownerID
	f.pairingTTL = expiresInSeconds
	return PairingToken{Token: "secret", ExpiresAtMS: 123}, f.err
}

func (f *fakeGateway) DisconnectAccount(
	_ context.Context,
	ownerID string,
	accountID string,
) error {
	f.disconnectOwner = ownerID
	f.disconnectAccount = accountID
	return f.err
}

func (f *fakeGateway) RemoveAccount(
	_ context.Context,
	ownerID string,
	accountID string,
) error {
	f.removeOwner = ownerID
	f.removeAccount = accountID
	return f.err
}

func testApp(gateway Gateway) *fiber.App {
	app := fiber.New()
	requireAuth := func(c fiber.Ctx) error {
		c.Locals(auth.LocalUserID, "11111111-1111-4111-8111-111111111111")
		c.Locals(auth.LocalSessionID, "22222222-2222-4222-8222-222222222222")
		c.Request().Header.Set(
			tradeAuthorizationHeader,
			"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
		)
		return c.Next()
	}
	requireActiveSession := func(c fiber.Ctx) error { return c.Next() }
	NewHandler(gateway, requireAuth, requireActiveSession).Register(app.Group("/api/v1"))
	return app
}

func testAppWithoutTradeAuthorization(gateway Gateway) *fiber.App {
	app := fiber.New()
	requireAuth := func(c fiber.Ctx) error {
		c.Locals(auth.LocalUserID, "11111111-1111-4111-8111-111111111111")
		c.Locals(auth.LocalSessionID, "22222222-2222-4222-8222-222222222222")
		return c.Next()
	}
	NewHandler(gateway, requireAuth, func(c fiber.Ctx) error {
		return c.Next()
	}).Register(app.Group("/api/v1"))
	return app
}

func copyGroupRequestBody(groupEnabled, targetEnabled bool) string {
	return fmt.Sprintf(`{
		"group":{
			"name":"Main",
			"sourceAccountId":"source",
			"enabled":%t,
			"config":{
				"copyMarketOrders":true,
				"copyPendingOrders":true,
				"copyStopLossTakeProfit":true,
				"copyModifications":true,
				"copyPartialCloses":true,
				"maxSlippagePoints":30,
				"staleAfterMs":30000,
				"reconciliationIntervalMs":5000
			}
		},
		"targets":[{
			"accountId":"target",
			"enabled":%t,
			"config":{
				"allocation":{"mode":"sameQuantity"},
				"reverseTrade":false,
				"symbolMapping":{},
				"protection":{
					"brokerMarginCap":{"basis":"balance","basisPoints":3500,"alert":false},
					"trailingStopPoints":0,
					"trailingStepPoints":5,
					"trailingStartPoints":0,
					"breakevenTriggerPoints":0,
					"breakevenOffsetPoints":1
				}
			}
		}]
	}`, groupEnabled, targetEnabled)
}
