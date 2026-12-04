package auth

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gofiber/fiber/v3"

	"github.com/marketx/backend/internal/config"
)

// fakeGoogleVerifier returns a fixed identity for the token "good-token".
type fakeGoogleVerifier struct{}

func (fakeGoogleVerifier) VerifyGoogleToken(_ context.Context, idToken string) (Identity, error) {
	if idToken != "good-token" {
		return Identity{}, ErrUnauthorized
	}
	return Identity{
		UID:           "uid-1",
		ProviderUID:   "sub-1",
		Email:         "trader@example.com",
		EmailVerified: true,
		Name:          "Jane Trader",
		PhotoURL:      "https://example.com/p.png",
	}, nil
}

// fakeRepo is an in-memory UserUpserter.
type fakeRepo struct {
	isNew    bool
	users    map[string]User
	guestSeq int
	sessions *fakeSessionStore
}

func newFakeRepo(isNew bool) *fakeRepo {
	return &fakeRepo{isNew: isNew, users: map[string]User{}}
}

func (f *fakeRepo) UpsertFromIdentity(_ context.Context, id Identity) (User, bool, error) {
	u := User{
		ID:            "user-1",
		Email:         id.Email,
		DisplayName:   id.Name,
		PhotoURL:      id.PhotoURL,
		EmailVerified: id.EmailVerified,
		CreatedAt:     time.Unix(0, 0).UTC(),
	}
	f.users[u.ID] = u
	return u, f.isNew, nil
}

func (f *fakeRepo) GetUser(_ context.Context, userID string) (User, error) {
	u, ok := f.users[userID]
	if !ok {
		return User{}, ErrUnauthorized
	}
	return u, nil
}

func (f *fakeRepo) CreateGuestUserAndSession(ctx context.Context, params GuestSessionParams) (User, Session, error) {
	f.guestSeq++
	u := User{ID: fmt.Sprintf("guest-%d", f.guestSeq), DisplayName: "Guest", IsGuest: true}
	f.users[u.ID] = u
	if f.sessions == nil {
		return User{}, Session{}, fmt.Errorf("fake guest session store is not configured")
	}
	session, err := f.sessions.CreateSession(ctx, CreateSessionParams{
		UserID: u.ID, RefreshHash: params.RefreshHash, UserAgent: params.UserAgent,
		IP: params.IP, ExpiresAt: params.ExpiresAt,
	})
	if err != nil {
		delete(f.users, u.ID)
		return User{}, Session{}, err
	}
	return u, session, nil
}

func newTestApp(isNewUser bool) *fiber.App {
	app, _, _ := newTestAppWithDependencies(isNewUser)
	return app
}

func newTestAppWithDependencies(isNewUser bool) (*fiber.App, *fakeSessionStore, *fakeRepo) {
	cfg := config.Config{
		Env:            "development",
		AuthJWTSecret:  "test-secret-at-least-32-bytes-long-xx",
		AuthAccessTTL:  15 * time.Minute,
		AuthRefreshTTL: 720 * time.Hour,
		CORSAllowedOrigins: []string{"http://localhost:3000"},
	}
	tokens := NewTokenService(cfg)
	store := newFakeStore()
	repo := newFakeRepo(isNewUser)
	repo.sessions = store
	sessions := NewSessionService(store, cfg)
	svc := NewService(fakeGoogleVerifier{}, repo, sessions, tokens)
	h := NewHandler(svc, tokens, cfg)

	app := fiber.New()
	h.Register(app.Group("/api/v1"))
	return app, store, repo
}

func cookieValue(resp *http.Response, name string) string {
	for _, ck := range resp.Cookies() {
		if ck.Name == name {
			return ck.Value
		}
	}
	return ""
}

func responseCookie(resp *http.Response, name string) *http.Cookie {
	for _, cookie := range resp.Cookies() {
		if cookie.Name == name {
			return cookie
		}
	}
	return nil
}

func TestAuthFlow_GoogleLoginMeRefreshLogout(t *testing.T) {
	app := newTestApp(true)

	// 1. POST /auth/google → 200, sets both cookies, returns user + isNewUser.
	req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/google",
		strings.NewReader(`{"idToken":"good-token"}`))
	req.Header.Set("Content-Type", "application/json")
	resp, err := app.Test(req)
	if err != nil {
		t.Fatalf("google: %v", err)
	}
	if resp.StatusCode != 200 {
		t.Fatalf("google status = %d, want 200", resp.StatusCode)
	}

	var loginBody struct {
		User      map[string]any `json:"user"`
		IsNewUser bool           `json:"isNewUser"`
	}
	json.NewDecoder(resp.Body).Decode(&loginBody)
	if !loginBody.IsNewUser {
		t.Fatal("want isNewUser=true")
	}
	if loginBody.User["email"] != "trader@example.com" {
		t.Fatalf("unexpected user email: %v", loginBody.User["email"])
	}

	access := cookieValue(resp, AccessCookieName)
	refresh := cookieValue(resp, RefreshCookieName)
	if access == "" || refresh == "" {
		t.Fatalf("expected both cookies, got access=%q refresh=%q", access, refresh)
	}
	if cookie := responseCookie(resp, AccessCookieName); cookie == nil ||
		!cookie.HttpOnly || cookie.SameSite != http.SameSiteStrictMode {
		t.Fatalf("access cookie is not HttpOnly/SameSite=Strict: %+v", cookie)
	}
	if cookie := responseCookie(resp, RefreshCookieName); cookie == nil ||
		!cookie.HttpOnly || cookie.SameSite != http.SameSiteStrictMode {
		t.Fatalf("refresh cookie is not HttpOnly/SameSite=Strict: %+v", cookie)
	}

	// 2. GET /auth/me with the access cookie → 200 user.
	req = httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
	req.AddCookie(&http.Cookie{Name: AccessCookieName, Value: access})
	resp, _ = app.Test(req)
	if resp.StatusCode != 200 {
		t.Fatalf("me status = %d, want 200", resp.StatusCode)
	}
	var meBody map[string]any
	json.NewDecoder(resp.Body).Decode(&meBody)
	if meBody["email"] != "trader@example.com" {
		t.Fatalf("me email = %v", meBody["email"])
	}
	// Clients read isGuest as a required boolean and treat a missing value as
	// true, so the registered branch has to state it explicitly.
	if isGuest, present := meBody["isGuest"]; !present || isGuest != false {
		t.Fatalf("me isGuest = %v (present=%v), want explicit false", isGuest, present)
	}

	// 3. GET /auth/me without a cookie → 401.
	req = httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
	resp, _ = app.Test(req)
	if resp.StatusCode != 401 {
		t.Fatalf("me (no cookie) status = %d, want 401", resp.StatusCode)
	}

	// 4. POST /auth/refresh with the refresh cookie → 200, new cookies.
	req = httptest.NewRequest(http.MethodPost, "/api/v1/auth/refresh", nil)
	req.AddCookie(&http.Cookie{Name: RefreshCookieName, Value: refresh})
	resp, _ = app.Test(req)
	if resp.StatusCode != 200 {
		t.Fatalf("refresh status = %d, want 200", resp.StatusCode)
	}
	if cookieValue(resp, AccessCookieName) == "" {
		t.Fatal("refresh should set a new access cookie")
	}

	// 5. POST /auth/logout with the access cookie → 200 and clears cookies.
	req = httptest.NewRequest(http.MethodPost, "/api/v1/auth/logout", nil)
	req.AddCookie(&http.Cookie{Name: AccessCookieName, Value: access})
	resp, _ = app.Test(req)
	if resp.StatusCode != 200 {
		t.Fatalf("logout status = %d, want 200", resp.StatusCode)
	}
	expiredCookies := map[string]bool{
		AccessCookieName:      false,
		RefreshCookieName:     false,
		tradeUnlockCookieName: false,
	}
	for _, cookie := range resp.Cookies() {
		if _, expected := expiredCookies[cookie.Name]; expected && cookie.MaxAge < 0 {
			expiredCookies[cookie.Name] = true
		}
	}
	for name, expired := range expiredCookies {
		if !expired {
			t.Fatalf("logout did not expire %s", name)
		}
	}
}

func TestAuthGoogle_BadToken(t *testing.T) {
	app := newTestApp(false)

	req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/google",
		strings.NewReader(`{"idToken":"nope"}`))
	req.Header.Set("Content-Type", "application/json")
	resp, _ := app.Test(req)
	if resp.StatusCode != 401 {
		t.Fatalf("bad token status = %d, want 401", resp.StatusCode)
	}
}

func TestAuthGoogle_MissingToken(t *testing.T) {
	app := newTestApp(false)

	req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/google",
		strings.NewReader(`{}`))
	req.Header.Set("Content-Type", "application/json")
	resp, _ := app.Test(req)
	if resp.StatusCode != 400 {
		t.Fatalf("missing token status = %d, want 400", resp.StatusCode)
	}
}

func TestAuthSession_ReusesThenRotatesWithoutProbeFailures(t *testing.T) {
	app, store, _ := newTestAppWithDependencies(false)

	req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/session",
		strings.NewReader(`{"idToken":"good-token"}`))
	req.Header.Set("Content-Type", "application/json")
	resp, err := app.Test(req)
	if err != nil {
		t.Fatalf("create session: %v", err)
	}
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("create session status = %d, want 200", resp.StatusCode)
	}
	access := cookieValue(resp, AccessCookieName)
	refresh := cookieValue(resp, RefreshCookieName)
	if access == "" || refresh == "" || store.seq != 1 {
		t.Fatalf("expected one new cookie session, access=%t refresh=%t sessions=%d", access != "", refresh != "", store.seq)
	}

	req = httptest.NewRequest(http.MethodPost, "/api/v1/auth/session",
		strings.NewReader(`{"idToken":"good-token"}`))
	req.Header.Set("Content-Type", "application/json")
	req.AddCookie(&http.Cookie{Name: AccessCookieName, Value: access})
	req.AddCookie(&http.Cookie{Name: RefreshCookieName, Value: refresh})
	resp, _ = app.Test(req)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("reuse session status = %d, want 200", resp.StatusCode)
	}
	if store.seq != 1 {
		t.Fatalf("valid access cookie created an unnecessary session; sessions=%d", store.seq)
	}
	if cookieValue(resp, AccessCookieName) != "" || cookieValue(resp, RefreshCookieName) != "" {
		t.Fatal("valid access reuse should not rewrite auth cookies")
	}

	req = httptest.NewRequest(http.MethodPost, "/api/v1/auth/session",
		strings.NewReader(`{"idToken":"good-token"}`))
	req.Header.Set("Content-Type", "application/json")
	req.AddCookie(&http.Cookie{Name: AccessCookieName, Value: "expired-or-invalid"})
	req.AddCookie(&http.Cookie{Name: RefreshCookieName, Value: refresh})
	resp, _ = app.Test(req)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("rotate session status = %d, want 200", resp.StatusCode)
	}
	if cookieValue(resp, AccessCookieName) == "" || cookieValue(resp, RefreshCookieName) == "" {
		t.Fatal("refresh rotation should replace both auth cookies")
	}
	if store.seq != 2 {
		t.Fatalf("refresh rotation sessions=%d, want 2", store.seq)
	}
}

func TestAuthSession_RejectsInvalidOrOversizedFirebaseToken(t *testing.T) {
	app := newTestApp(false)
	for _, tc := range []struct {
		name, token string
		want        int
	}{
		{name: "invalid", token: "nope", want: http.StatusUnauthorized},
		{name: "oversized", token: strings.Repeat("x", MaxIDTokenLength+1), want: http.StatusBadRequest},
	} {
		t.Run(tc.name, func(t *testing.T) {
			body, _ := json.Marshal(map[string]string{"idToken": tc.token})
			req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/session", strings.NewReader(string(body)))
			req.Header.Set("Content-Type", "application/json")
			resp, _ := app.Test(req)
			if resp.StatusCode != tc.want {
				t.Fatalf("status = %d, want %d", resp.StatusCode, tc.want)
			}
		})
	}
}

func TestAuthSession_RateLimitsRepeatedAttempts(t *testing.T) {
	app := newTestApp(false)
	for attempt := 0; attempt < authRateLimitMax; attempt++ {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/session",
			strings.NewReader(`{"idToken":"nope"}`))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("CF-Connecting-IP", "203.0.113.10")
		resp, _ := app.Test(req)
		if resp.StatusCode != http.StatusUnauthorized {
			t.Fatalf("attempt %d status = %d, want 401", attempt+1, resp.StatusCode)
		}
	}

	req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/session",
		strings.NewReader(`{"idToken":"nope"}`))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("CF-Connecting-IP", "203.0.113.10")
	resp, _ := app.Test(req)
	if resp.StatusCode != http.StatusTooManyRequests {
		t.Fatalf("rate-limited status = %d, want 429", resp.StatusCode)
	}
}

func TestAuthRefresh_NoCookie(t *testing.T) {
	app := newTestApp(false)

	req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/refresh", nil)
	resp, _ := app.Test(req)
	if resp.StatusCode != 401 {
		t.Fatalf("refresh (no cookie) status = %d, want 401", resp.StatusCode)
	}
}

func TestAuthError_IdentityProviderUnavailableIsRetryable(t *testing.T) {
	err := authError(ErrIdentityProviderUnavailable)
	fiberErr, ok := err.(*fiber.Error)
	if !ok || fiberErr.Code != http.StatusServiceUnavailable {
		t.Fatalf("authError = %#v, want Fiber 503", err)
	}
}

func TestGuestSession_BootstrapsSilentlyAndReusesSameProfile(t *testing.T) {
	app, store, _ := newTestAppWithDependencies(false)
	requestGuest := func(access, refresh string) *http.Response {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/guest", nil)
		req.Header.Set("Origin", "http://localhost:3000")
		if access != "" {
			req.AddCookie(&http.Cookie{Name: AccessCookieName, Value: access})
		}
		if refresh != "" {
			req.AddCookie(&http.Cookie{Name: RefreshCookieName, Value: refresh})
		}
		resp, err := app.Test(req)
		if err != nil {
			t.Fatalf("guest bootstrap: %v", err)
		}
		return resp
	}

	first := requestGuest("", "")
	if first.StatusCode != http.StatusOK {
		t.Fatalf("guest bootstrap status = %d, want 200", first.StatusCode)
	}
	access := cookieValue(first, AccessCookieName)
	refresh := cookieValue(first, RefreshCookieName)
	if access == "" || refresh == "" || store.seq != 1 {
		t.Fatalf("guest cookies/session = access:%t refresh:%t sessions:%d, want two cookies and one session", access != "", refresh != "", store.seq)
	}
	var body struct {
		User map[string]any `json:"user"`
	}
	if err := json.NewDecoder(first.Body).Decode(&body); err != nil {
		t.Fatalf("decode guest response: %v", err)
	}
	if body.User["isGuest"] != true || body.User["displayName"] != "Guest" || body.User["id"] == "" {
		t.Fatalf("guest response did not identify an anonymous server principal: %#v", body.User)
	}
	if body.User["email"] != nil && body.User["email"] != "" {
		t.Fatalf("guest response exposed an email field: %#v", body.User["email"])
	}

	second := requestGuest(access, refresh)
	if second.StatusCode != http.StatusOK {
		t.Fatalf("guest reuse status = %d, want 200", second.StatusCode)
	}
	if store.seq != 1 {
		t.Fatalf("valid guest cookies opened another session: sessions=%d", store.seq)
	}
	if cookieValue(second, AccessCookieName) != "" || cookieValue(second, RefreshCookieName) != "" {
		t.Fatal("valid guest session should be reused without rotating cookies")
	}

	me := httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
	me.AddCookie(&http.Cookie{Name: AccessCookieName, Value: access})
	meResponse, _ := app.Test(me)
	if meResponse.StatusCode != http.StatusOK {
		t.Fatalf("authenticated guest /me status = %d, want 200", meResponse.StatusCode)
	}
	var meBody map[string]any
	if err := json.NewDecoder(meResponse.Body).Decode(&meBody); err != nil || meBody["isGuest"] != true {
		t.Fatalf("/me did not preserve guest identity: body=%#v err=%v", meBody, err)
	}
}

func TestGuestSession_RepairsRefreshCookieWithoutChangingGuestPrincipal(t *testing.T) {
	for _, tc := range []struct {
		name         string
		refreshCookie string
	}{
		{name: "missing refresh cookie"},
		{name: "invalid refresh cookie", refreshCookie: "not-a-refresh-token"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			app, store, repo := newTestAppWithDependencies(false)
			bootstrap := func(access, refresh string) *http.Response {
				req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/guest", nil)
				req.Header.Set("Origin", "http://localhost:3000")
				if access != "" {
					req.AddCookie(&http.Cookie{Name: AccessCookieName, Value: access})
				}
				if refresh != "" {
					req.AddCookie(&http.Cookie{Name: RefreshCookieName, Value: refresh})
				}
				resp, err := app.Test(req)
				if err != nil {
					t.Fatalf("guest bootstrap: %v", err)
				}
				return resp
			}

			first := bootstrap("", "")
			if first.StatusCode != http.StatusOK {
				t.Fatalf("initial guest bootstrap status = %d, want 200", first.StatusCode)
			}
			firstAccess := cookieValue(first, AccessCookieName)
			var firstBody struct {
				User map[string]any `json:"user"`
			}
			if err := json.NewDecoder(first.Body).Decode(&firstBody); err != nil {
				t.Fatalf("decode initial guest response: %v", err)
			}
			guestID, ok := firstBody.User["id"].(string)
			if !ok || guestID == "" {
				t.Fatalf("initial guest response has no principal id: %#v", firstBody.User)
			}

			repaired := bootstrap(firstAccess, tc.refreshCookie)
			if repaired.StatusCode != http.StatusOK {
				t.Fatalf("guest session repair status = %d, want 200", repaired.StatusCode)
			}
			newAccess := cookieValue(repaired, AccessCookieName)
			newRefresh := cookieValue(repaired, RefreshCookieName)
			if newAccess == "" || newRefresh == "" {
				t.Fatal("session repair did not issue replacement access and refresh cookies")
			}
			var repairedBody struct {
				User map[string]any `json:"user"`
			}
			if err := json.NewDecoder(repaired.Body).Decode(&repairedBody); err != nil {
				t.Fatalf("decode repaired guest response: %v", err)
			}
			if repairedBody.User["id"] != guestID || repairedBody.User["isGuest"] != true {
				t.Fatalf("repair changed the guest principal: before=%#v after=%#v", firstBody.User, repairedBody.User)
			}
			if repo.guestSeq != 1 || store.seq != 2 {
				t.Fatalf("repair created a new guest or wrong session count: guests=%d sessions=%d", repo.guestSeq, store.seq)
			}
			if old := store.byID["sess-1"]; old == nil || old.RevokedAt == nil {
				t.Fatalf("previous session was not revoked after repair: %#v", old)
			}

			me := httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
			me.AddCookie(&http.Cookie{Name: AccessCookieName, Value: newAccess})
			meResp, err := app.Test(me)
			if err != nil {
				t.Fatalf("/me with repaired access: %v", err)
			}
			var meBody map[string]any
			if err := json.NewDecoder(meResp.Body).Decode(&meBody); err != nil {
				t.Fatalf("decode /me response: %v", err)
			}
			if meResp.StatusCode != http.StatusOK || meBody["id"] != guestID || meBody["isGuest"] != true {
				t.Fatalf("repaired session lost guest identity: status=%d body=%#v", meResp.StatusCode, meBody)
			}
		})
	}
}

func TestGuestSession_RejectsCrossOriginAndClientIdentity(t *testing.T) {
	app, store, repo := newTestAppWithDependencies(false)
	for _, tc := range []struct {
		name, origin, body string
		want               int
	}{
		{name: "foreign origin", origin: "https://attacker.example", want: http.StatusForbidden},
		{name: "missing origin", want: http.StatusForbidden},
		{name: "client supplied identity", origin: "http://localhost:3000", body: `{"userId":"victim","email":"victim@example.com","guestId":"victim"}`, want: http.StatusBadRequest},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var body io.Reader
			if tc.body != "" {
				body = strings.NewReader(tc.body)
			}
			req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/guest", body)
			if tc.body != "" {
				req.Header.Set("Content-Type", "application/json")
			}
			if tc.origin != "" {
				req.Header.Set("Origin", tc.origin)
			}
			resp, _ := app.Test(req)
			if resp.StatusCode != tc.want {
				t.Fatalf("status = %d, want %d", resp.StatusCode, tc.want)
			}
			if len(resp.Cookies()) != 0 {
				t.Fatalf("rejected bootstrap set auth cookies: %#v", resp.Cookies())
			}
		})
	}
	if store.seq != 0 || repo.guestSeq != 0 {
		t.Fatalf("rejected input created guest data: sessions=%d guests=%d", store.seq, repo.guestSeq)
	}
}

func TestGuestSession_DoesNotReuseRegisteredAccountCookies(t *testing.T) {
	app, store, _ := newTestAppWithDependencies(false)
	loginReq := httptest.NewRequest(http.MethodPost, "/api/v1/auth/google", strings.NewReader(`{"idToken":"good-token"}`))
	loginReq.Header.Set("Content-Type", "application/json")
	loginResp, _ := app.Test(loginReq)
	if loginResp.StatusCode != http.StatusOK {
		t.Fatalf("seed registered session status = %d", loginResp.StatusCode)
	}
	registeredAccess := cookieValue(loginResp, AccessCookieName)
	registeredRefresh := cookieValue(loginResp, RefreshCookieName)

	req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/guest", nil)
	req.Header.Set("Origin", "http://localhost:3000")
	req.AddCookie(&http.Cookie{Name: AccessCookieName, Value: registeredAccess})
	req.AddCookie(&http.Cookie{Name: RefreshCookieName, Value: registeredRefresh})
	resp, _ := app.Test(req)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("guest bootstrap over old account cookies status = %d", resp.StatusCode)
	}
	if store.seq != 2 {
		t.Fatalf("guest bootstrap reused/rotated registered session; sessions=%d, want separate guest session", store.seq)
	}
	guestAccess := cookieValue(resp, AccessCookieName)
	meReq := httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
	meReq.AddCookie(&http.Cookie{Name: AccessCookieName, Value: guestAccess})
	meResp, _ := app.Test(meReq)
	var meBody map[string]any
	_ = json.NewDecoder(meResp.Body).Decode(&meBody)
	if meResp.StatusCode != http.StatusOK || meBody["isGuest"] != true {
		t.Fatalf("old account cookies were not replaced by isolated guest: status=%d body=%#v", meResp.StatusCode, meBody)
	}
}
