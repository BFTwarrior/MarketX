package users

import (
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/marketx/backend/internal/db/gen"
)

// TestToAuthUserCarriesIsGuest guards the field mapping that the sqlc
// regeneration introduced. Before the fix, gen.User had no IsGuest column and
// GetUser issued a second hand-written SELECT to fetch it; the mapping now has
// to carry the column through in both directions.
func TestToAuthUserCarriesIsGuest(t *testing.T) {
	createdAt := time.Date(2026, 11, 23, 0, 0, 0, 0, time.UTC)
	displayName := "Guest"

	mapped := toAuthUser(gen.User{
		ID:            pgtype.UUID{Bytes: [16]byte{0x01}, Valid: true},
		Email:         "guest+abc@guest.marketlens.invalid",
		DisplayName:   &displayName,
		PhotoUrl:      nil,
		EmailVerified: false,
		Status:        gen.UserStatusActive,
		CreatedAt:     pgtype.Timestamptz{Time: createdAt, Valid: true},
		IsGuest:       true,
	})

	if !mapped.IsGuest {
		t.Fatalf("toAuthUser dropped IsGuest: got false, want true")
	}
	if mapped.DisplayName != displayName {
		t.Fatalf("DisplayName = %q, want %q", mapped.DisplayName, displayName)
	}
	if !mapped.CreatedAt.Equal(createdAt) {
		t.Fatalf("CreatedAt = %v, want %v", mapped.CreatedAt, createdAt)
	}
}

// TestToAuthUserKeepsRegisteredUsersNonGuest guards the opposite polarity: a
// registered user must never be reported as a guest.
func TestToAuthUserKeepsRegisteredUsersNonGuest(t *testing.T) {
	mapped := toAuthUser(gen.User{
		ID:      pgtype.UUID{Bytes: [16]byte{0x02}, Valid: true},
		Email:   "user@example.com",
		Status:  gen.UserStatusActive,
		IsGuest: false,
	})

	if mapped.IsGuest {
		t.Fatalf("toAuthUser reported a registered user as guest")
	}
}
