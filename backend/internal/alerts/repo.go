package alerts

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Store interface {
	List(ctx context.Context, userID, status string) ([]Alert, error)
	Create(ctx context.Context, userID string, input CreateInput) (Alert, error)
	Patch(ctx context.Context, userID, ref string, input PatchInput) (Alert, error)
	Delete(ctx context.Context, userID, ref string) error
	Trigger(ctx context.Context, userID, ref string, input TriggerInput) (Alert, Event, error)
	ListEvents(ctx context.Context, userID, ref string, limit int) ([]Event, error)
	ListHistory(ctx context.Context, userID string, limit int) ([]Event, error)
	ClearHistory(ctx context.Context, userID string) error
	Snapshot(ctx context.Context, userID string) (Snapshot, error)
	UpsertPushToken(ctx context.Context, userID string, input PushTokenInput) (PushToken, error)
	DeletePushToken(ctx context.Context, userID, token string) error
	EnsurePushDevice(ctx context.Context, firebaseUID, token string) (PushDevice, error)
	GetPushDevice(ctx context.Context, firebaseUID, token string) (PushDevice, error)
	ListPushDevices(ctx context.Context) ([]PushDevice, error)
	PutPushDevice(ctx context.Context, input PushDevicePutInput) (PushDevice, error)
	DeletePushDevice(ctx context.Context, firebaseUID, token string) error
}

type Repo struct {
	pool *pgxpool.Pool
}

func NewRepo(pool *pgxpool.Pool) *Repo {
	return &Repo{pool: pool}
}

var _ Store = (*Repo)(nil)

func (r *Repo) List(ctx context.Context, userID, status string) ([]Alert, error) {
	uid, err := parseUUID(userID)
	if err != nil {
		return nil, err
	}
	status = strings.TrimSpace(status)
	if status != "" && status != "active" && status != "triggered" && status != "expired" {
		return nil, fmt.Errorf("%w: unsupported status %q", ErrBadRequest, status)
	}
	// Lazily materialize scheduled expiry; this keeps fixed-price alerts
	// consistent without adding a cron dependency.
	if _, err := r.pool.Exec(ctx, `
UPDATE alerts
SET status = 'expired'::alert_status,
    expired_at = COALESCE(expired_at, now()),
    updated_at = now()
WHERE user_id = $1
  AND status = 'active'
  AND expires_at IS NOT NULL
  AND expires_at <= now()`, uid); err != nil {
		return nil, err
	}
	rows, err := r.pool.Query(ctx, `
SELECT id, COALESCE(client_id, ''), symbol, condition::text, price, COALESCE(note, ''),
       status::text, enabled, locked, recurring,
       expiry_kind, expires_at, expired_at, COALESCE(message, ''), message_custom, notification_schedule,
       toast, sound, email, email_plain, webhook, browser, push, telegram, discord,
       trigger_price, triggered_at, created_at, updated_at, source, technical_target, arming_revision
FROM alerts
WHERE user_id = $1 AND ($2::text = '' OR status::text = $2::text)
ORDER BY created_at DESC, id`, uid, status)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []Alert{}
	for rows.Next() {
		item, _, err := scanAlert(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, item)
	}
	return out, rows.Err()
}

func (r *Repo) Create(ctx context.Context, userID string, input CreateInput) (Alert, error) {
	uid, err := parseUUID(userID)
	if err != nil {
		return Alert{}, err
	}
	input, err = normalizeCreate(input)
	if err != nil {
		return Alert{}, err
	}
	channels := *input.Channels
	if input.ClientID != "" {
		item, _, err := scanAlert(r.pool.QueryRow(ctx, `
INSERT INTO alerts (
  user_id, client_id, symbol, condition, price, note, enabled, locked, recurring,
  expiry_kind, expires_at, message, message_custom,
  toast, sound, email, email_plain, webhook, browser, push, telegram, discord,
  source, technical_target
)
VALUES ($1, NULLIF($2, ''), $3, $4, $5, NULLIF($6, ''), $7, $8, $9,
        $10, $11, NULLIF($12, ''), $13,
        $14, $15, $16, $17, $18, $19, $20, $21, $22,
        $23, $24)
ON CONFLICT (user_id, client_id) WHERE client_id IS NOT NULL DO UPDATE SET
  symbol = EXCLUDED.symbol,
  condition = EXCLUDED.condition,
  price = EXCLUDED.price,
  note = EXCLUDED.note,
  enabled = EXCLUDED.enabled,
  locked = EXCLUDED.locked,
  recurring = EXCLUDED.recurring,
  expiry_kind = EXCLUDED.expiry_kind,
  expires_at = EXCLUDED.expires_at,
  message = EXCLUDED.message,
  message_custom = EXCLUDED.message_custom,
  toast = EXCLUDED.toast,
  sound = EXCLUDED.sound,
  email = EXCLUDED.email,
  email_plain = EXCLUDED.email_plain,
  webhook = EXCLUDED.webhook,
  browser = EXCLUDED.browser,
  push = EXCLUDED.push,
  telegram = EXCLUDED.telegram,
  discord = EXCLUDED.discord,
  source = COALESCE(alerts.source, EXCLUDED.source),
  technical_target = COALESCE(EXCLUDED.technical_target, alerts.technical_target),
	arming_revision = alerts.arming_revision + CASE WHEN
		alerts.symbol IS DISTINCT FROM EXCLUDED.symbol OR
		alerts.condition IS DISTINCT FROM EXCLUDED.condition OR
		alerts.price IS DISTINCT FROM EXCLUDED.price OR
		alerts.recurring IS DISTINCT FROM EXCLUDED.recurring OR
		(EXCLUDED.technical_target IS NOT NULL AND alerts.technical_target IS DISTINCT FROM EXCLUDED.technical_target)
		THEN 1 ELSE 0 END,
  updated_at = now()
RETURNING id, COALESCE(client_id, ''), symbol, condition::text, price, COALESCE(note, ''),
          status::text, enabled, locked, recurring,
          expiry_kind, expires_at, expired_at, COALESCE(message, ''), message_custom, notification_schedule,
          toast, sound, email, email_plain, webhook, browser, push, telegram, discord,
          trigger_price, triggered_at, created_at, updated_at, source, technical_target, arming_revision`,
			uid, input.ClientID, input.Symbol, input.Condition, input.Price, input.Note,
			*input.Enabled, input.Locked, input.Recurring,
			input.ExpiryKind, input.ExpiresAt, input.Message, input.MessageCustom,
			channels.Toast, channels.Sound, channels.Email, channels.EmailPlain, channels.Webhook,
			channels.Browser, channels.Push, channels.Telegram, channels.Discord,
			input.Source, input.TechnicalTarget))
		return item, err
	}

	item, _, err := scanAlert(r.pool.QueryRow(ctx, `
INSERT INTO alerts (
  user_id, symbol, condition, price, note, enabled, locked, recurring,
  expiry_kind, expires_at, message, message_custom,
  toast, sound, email, email_plain, webhook, browser, push, telegram, discord,
  source, technical_target
)
VALUES ($1, $2, $3, $4, NULLIF($5, ''), $6, $7, $8,
        $9, $10, NULLIF($11, ''), $12,
        $13, $14, $15, $16, $17, $18, $19, $20, $21,
        $22, $23)
RETURNING id, COALESCE(client_id, ''), symbol, condition::text, price, COALESCE(note, ''),
          status::text, enabled, locked, recurring,
          expiry_kind, expires_at, expired_at, COALESCE(message, ''), message_custom, notification_schedule,
          toast, sound, email, email_plain, webhook, browser, push, telegram, discord,
          trigger_price, triggered_at, created_at, updated_at, source, technical_target, arming_revision`,
		uid, input.Symbol, input.Condition, input.Price, input.Note, *input.Enabled,
		input.Locked, input.Recurring,
		input.ExpiryKind, input.ExpiresAt, input.Message, input.MessageCustom,
		channels.Toast, channels.Sound, channels.Email, channels.EmailPlain, channels.Webhook,
		channels.Browser, channels.Push, channels.Telegram, channels.Discord,
		input.Source, input.TechnicalTarget))
	return item, err
}

func (r *Repo) Patch(ctx context.Context, userID, ref string, input PatchInput) (Alert, error) {
	uid, err := parseUUID(userID)
	if err != nil {
		return Alert{}, err
	}
	input, err = normalizePatch(input)
	if err != nil {
		return Alert{}, err
	}
	refUUID, refClientID := splitRef(ref)
	var note string
	noteSet := input.Note != nil
	if noteSet {
		note = *input.Note
	}
	var channels ChannelPatch
	if input.Channels != nil {
		channels = *input.Channels
	}
	item, _, err := scanAlert(r.pool.QueryRow(ctx, `
UPDATE alerts SET
	arming_revision = arming_revision + CASE WHEN
		($4::text IS NOT NULL AND symbol IS DISTINCT FROM $4::text) OR
		($5::text IS NOT NULL AND condition::text IS DISTINCT FROM $5::text) OR
		($6::numeric IS NOT NULL AND price IS DISTINCT FROM $6::numeric) OR
		($12::boolean IS NOT NULL AND recurring IS DISTINCT FROM $12::boolean) OR
		($18::jsonb IS NOT NULL AND technical_target IS DISTINCT FROM $18::jsonb) OR
		($9::text = 'active' AND status::text <> 'active')
		THEN 1 ELSE 0 END,
  symbol = COALESCE($4::text, symbol),
  condition = COALESCE($5::alert_condition, condition),
  price = COALESCE($6::numeric, price),
  note = CASE WHEN $7::boolean THEN NULLIF($8::text, '') ELSE note END,
  status = COALESCE($9::alert_status, status),
  enabled = COALESCE($10::boolean, enabled),
  locked = COALESCE($11::boolean, locked),
  recurring = COALESCE($12::boolean, recurring),
  sound = COALESCE($13::boolean, sound),
  browser = COALESCE($14::boolean, browser),
  push = COALESCE($15::boolean, push),
  telegram = COALESCE($16::boolean, telegram),
  discord = COALESCE($17::boolean, discord),
  technical_target = COALESCE($18::jsonb, technical_target),
  expiry_kind = COALESCE($19::text, expiry_kind),
  expires_at = CASE
    WHEN $19::text IS NULL THEN expires_at
    WHEN $19::text = 'never' THEN NULL
    ELSE $20::timestamptz
  END,
  message = CASE WHEN $21::boolean THEN NULLIF($22::text, '') ELSE message END,
  message_custom = COALESCE($23::boolean, message_custom),
  toast = COALESCE($24::boolean, toast),
  email = COALESCE($25::boolean, email),
  email_plain = COALESCE($26::boolean, email_plain),
  webhook = COALESCE($27::boolean, webhook),
  trigger_price = CASE WHEN $9::text IN ('active', 'expired') THEN NULL ELSE trigger_price END,
  triggered_at = CASE WHEN $9::text IN ('active', 'expired') THEN NULL ELSE triggered_at END,
  expired_at = CASE
    WHEN $9::text = 'active' THEN NULL
    WHEN $9::text = 'expired' THEN COALESCE(expired_at, now())
    ELSE expired_at
  END,
  updated_at = now()
WHERE user_id = $1
  AND (($2::uuid IS NOT NULL AND id = $2::uuid) OR ($3::text <> '' AND client_id = $3::text))
RETURNING id, COALESCE(client_id, ''), symbol, condition::text, price, COALESCE(note, ''),
          status::text, enabled, locked, recurring,
          expiry_kind, expires_at, expired_at, COALESCE(message, ''), message_custom, notification_schedule,
          toast, sound, email, email_plain, webhook, browser, push, telegram, discord,
          trigger_price, triggered_at, created_at, updated_at, source, technical_target, arming_revision`,
		uid, refUUID, refClientID, input.Symbol, input.Condition, input.Price, noteSet, note,
		input.Status, input.Enabled, input.Locked, input.Recurring, channels.Sound,
		channels.Browser, channels.Push, channels.Telegram, channels.Discord,
		input.TechnicalTarget, input.ExpiryKind, input.ExpiresAt,
		input.Message != nil, messageValue(input.Message), input.MessageCustom,
		channels.Toast, channels.Email, channels.EmailPlain, channels.Webhook))
	if errors.Is(err, pgx.ErrNoRows) {
		return Alert{}, ErrNotFound
	}
	return item, err
}

func (r *Repo) Delete(ctx context.Context, userID, ref string) error {
	uid, err := parseUUID(userID)
	if err != nil {
		return err
	}
	refUUID, refClientID := splitRef(ref)
	tag, err := r.pool.Exec(ctx, `
DELETE FROM alerts
WHERE user_id = $1
  AND (($2::uuid IS NOT NULL AND id = $2::uuid) OR ($3::text <> '' AND client_id = $3::text))`,
		uid, refUUID, refClientID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// triggerAlertRow is the alert row locked at the start of Trigger; every
// decision below is made against this snapshot.
type triggerAlertRow struct {
	id              pgtype.UUID
	condition       string
	targetPrice     float64
	technicalTarget *TechnicalAlertTarget
	enabled         bool
	status          string
	armingRevision  int64
	expiresAt       *time.Time
}

func (r *Repo) Trigger(ctx context.Context, userID, ref string, input TriggerInput) (Alert, Event, error) {
	input, err := normalizeTriggerInput(input)
	if err != nil {
		return Alert{}, Event{}, err
	}
	uid, err := parseUUID(userID)
	if err != nil {
		return Alert{}, Event{}, err
	}
	refUUID, refClientID := splitRef(ref)
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return Alert{}, Event{}, err
	}
	defer tx.Rollback(ctx)

	row, err := lockTriggerAlert(ctx, tx, uid, refUUID, refClientID)
	if err != nil {
		return Alert{}, Event{}, err
	}
	if input.ArmingRevision != row.armingRevision {
		return Alert{}, Event{}, fmt.Errorf("%w: stale armingRevision", ErrBadRequest)
	}
	if row.status == "active" && row.expiresAt != nil && !row.expiresAt.After(time.Now()) {
		return Alert{}, Event{}, fmt.Errorf("%w: alert has expired", ErrBadRequest)
	}
	if row.status == "triggered" {
		// The closed-browser worker and an open tab can observe the same
		// one-time crossing on adjacent ticks. Once one side commits, return the
		// canonical event to the loser instead of surfacing a misleading 400.
		existing, found, err := canonicalTriggeredEvent(ctx, tx, row.id, input.ArmingRevision)
		if err != nil {
			return Alert{}, Event{}, err
		}
		if found {
			return Alert{}, existing, ErrAlreadyTriggered
		}
		return Alert{}, Event{}, fmt.Errorf(
			"%w: triggered alert is missing its canonical event",
			ErrBadRequest,
		)
	}

	evaluated, triggeredAt, err := evaluateTriggerEvidence(row, input)
	if err != nil {
		return Alert{}, Event{}, err
	}

	// A worker can lose the HTTP response after this transaction commits and
	// retry the exact market observation. Detect that attempt while holding the
	// alert row lock so recurring alerts cannot insert duplicate history rows.
	existing, found, err := repeatedTriggerAttempt(ctx, tx, row.id, input, evaluated, triggeredAt)
	if err != nil {
		return Alert{}, Event{}, err
	}
	if found {
		return Alert{}, existing, ErrAlreadyTriggered
	}

	if !row.enabled || row.status != "active" {
		return Alert{}, Event{}, fmt.Errorf(
			"%w: only enabled active alerts can be triggered",
			ErrBadRequest,
		)
	}

	item, alertID, err := updateTriggeredAlert(ctx, tx, uid, row.id, input.Current.Price, triggeredAt)
	if err != nil {
		return Alert{}, Event{}, err
	}
	event, err := insertTriggerEvent(ctx, tx, item, alertID, uid, evaluated.TargetPrice, input, triggeredAt)
	if err != nil {
		return Alert{}, Event{}, err
	}
	if err := pruneTriggerEvents(ctx, tx, uid); err != nil {
		return Alert{}, Event{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Alert{}, Event{}, err
	}
	return item, event, nil
}

// lockTriggerAlert reads and row-locks the alert addressed by id or client id.
func lockTriggerAlert(ctx context.Context, tx pgx.Tx, uid pgtype.UUID, refUUID *pgtype.UUID, refClientID string) (triggerAlertRow, error) {
	var row triggerAlertRow
	err := tx.QueryRow(ctx, `
SELECT id, condition::text, price, technical_target, enabled, status::text, arming_revision, expires_at
FROM alerts
WHERE user_id = $1
  AND (($2::uuid IS NOT NULL AND id = $2::uuid) OR ($3::text <> '' AND client_id = $3::text))
FOR UPDATE`, uid, refUUID, refClientID).Scan(
		&row.id,
		&row.condition,
		&row.targetPrice,
		&row.technicalTarget,
		&row.enabled,
		&row.status,
		&row.armingRevision,
		&row.expiresAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return triggerAlertRow{}, ErrNotFound
	}
	if err != nil {
		return triggerAlertRow{}, err
	}
	return row, nil
}

// canonicalTriggeredEvent returns the canonical event of an already triggered
// alert. found=false with a nil error means the row has no canonical event.
func canonicalTriggeredEvent(ctx context.Context, tx pgx.Tx, alertID pgtype.UUID, armingRevision int64) (Event, bool, error) {
	existing, err := scanEvent(tx.QueryRow(ctx, `
SELECT id, alert_ref, symbol, condition::text, target_price, trigger_price,
       triggered_at, delivered, COALESCE(arming_revision, 0)
FROM alert_events
WHERE alert_id = $1 AND arming_revision = $2
ORDER BY triggered_at DESC, id DESC
LIMIT 1`, alertID, armingRevision))
	if err == nil {
		return existing, true, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return Event{}, false, err
	}
	// Events created before the arming-revision migration have a NULL
	// revision. A triggered legacy row still has one canonical event; return
	// it idempotently instead of turning a browser retry into a 400.
	existing, err = scanEvent(tx.QueryRow(ctx, `
SELECT id, alert_ref, symbol, condition::text, target_price, trigger_price,
       triggered_at, delivered, COALESCE(arming_revision, 0)
FROM alert_events
WHERE alert_id = $1 AND arming_revision IS NULL
ORDER BY triggered_at DESC, id DESC
LIMIT 1`, alertID))
	if err == nil {
		return existing, true, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return Event{}, false, err
	}
	return Event{}, false, nil
}

// evaluateTriggerEvidence resolves the immutable target, evaluates the market
// observation against it and verifies the compatibility price claims.
func evaluateTriggerEvidence(row triggerAlertRow, input TriggerInput) (technicalEvaluation, time.Time, error) {
	technicalTarget := row.technicalTarget
	if technicalTarget == nil {
		technicalTarget = fixedTechnicalTarget(row.targetPrice)
	} else if err := validateTechnicalTarget(technicalTarget); err != nil {
		return technicalEvaluation{}, time.Time{}, fmt.Errorf("invalid stored technical target: %w", err)
	}
	evaluated := evaluateTechnicalAlert(row.condition, technicalTarget, input.Previous, *input.Current)
	if !evaluated.Active {
		return technicalEvaluation{}, time.Time{}, fmt.Errorf(
			"%w: technical target is not active (%s)", ErrBadRequest, evaluated.Reason,
		)
	}
	if !evaluated.Triggered {
		return technicalEvaluation{}, time.Time{}, fmt.Errorf("%w: market evidence does not satisfy the alert", ErrBadRequest)
	}
	if input.TriggerPrice != nil && !nearlyEqual(*input.TriggerPrice, input.Current.Price) {
		return technicalEvaluation{}, time.Time{}, fmt.Errorf("%w: triggerPrice does not match current evidence", ErrBadRequest)
	}
	if input.TargetPrice != nil && !nearlyEqual(*input.TargetPrice, evaluated.TargetPrice) {
		return technicalEvaluation{}, time.Time{}, fmt.Errorf("%w: targetPrice does not match immutable technical target", ErrBadRequest)
	}
	return evaluated, evidenceTimestamp(input.Current.Timestamp), nil
}

// repeatedTriggerAttempt detects the same market observation being retried after
// a lost HTTP response. found=false with a nil error means this is a new attempt.
func repeatedTriggerAttempt(ctx context.Context, tx pgx.Tx, alertID pgtype.UUID, input TriggerInput, evaluated technicalEvaluation, triggeredAt time.Time) (Event, bool, error) {
	existing, err := scanEvent(tx.QueryRow(ctx, `
SELECT id, alert_ref, symbol, condition::text, target_price, trigger_price,
       triggered_at, delivered, COALESCE(arming_revision, 0)
FROM alert_events
WHERE alert_id = $1 AND arming_revision = $2 AND triggered_at = $3
LIMIT 1`, alertID, input.ArmingRevision, triggeredAt))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return Event{}, false, nil
		}
		return Event{}, false, err
	}
	if !nearlyEqual(existing.TriggerPrice, input.Current.Price) ||
		!nearlyEqual(existing.TargetPrice, evaluated.TargetPrice) {
		return Event{}, false, fmt.Errorf("%w: trigger attempt identity collision", ErrBadRequest)
	}
	return existing, true, nil
}

// updateTriggeredAlert flips the alert to triggered (or keeps a recurring alert
// active) and returns the updated row.
func updateTriggeredAlert(ctx context.Context, tx pgx.Tx, uid, alertID pgtype.UUID, triggerPrice float64, triggeredAt time.Time) (Alert, pgtype.UUID, error) {
	item, updatedID, err := scanAlert(tx.QueryRow(ctx, `
UPDATE alerts SET
  status = CASE WHEN recurring THEN 'active'::alert_status ELSE 'triggered'::alert_status END,
  trigger_price = $3,
  triggered_at = $4
WHERE user_id = $1 AND id = $2
RETURNING id, COALESCE(client_id, ''), symbol, condition::text, price, COALESCE(note, ''),
          status::text, enabled, locked, recurring,
          expiry_kind, expires_at, expired_at, COALESCE(message, ''), message_custom, notification_schedule,
          toast, sound, email, email_plain, webhook, browser, push, telegram, discord,
          trigger_price, triggered_at, created_at, updated_at, source, technical_target, arming_revision`, uid, alertID, triggerPrice, triggeredAt))
	if errors.Is(err, pgx.ErrNoRows) {
		return Alert{}, pgtype.UUID{}, ErrNotFound
	}
	if err != nil {
		return Alert{}, pgtype.UUID{}, err
	}
	return item, updatedID, nil
}

// insertTriggerEvent appends the immutable history event for this trigger.
func insertTriggerEvent(ctx context.Context, tx pgx.Tx, item Alert, alertID, uid pgtype.UUID, targetPrice float64, input TriggerInput, triggeredAt time.Time) (Event, error) {
	event, err := scanEvent(tx.QueryRow(ctx, `
INSERT INTO alert_events (
  alert_id, alert_ref, user_id, symbol, condition, target_price, trigger_price,
  triggered_at, arming_revision
)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
RETURNING id, alert_ref, symbol, condition::text, target_price, trigger_price,
          triggered_at, delivered, COALESCE(arming_revision, 0)`,
		alertID, alertRef(item), uid, item.Symbol, item.Condition, targetPrice,
		input.Current.Price, triggeredAt, input.ArmingRevision))
	if err != nil {
		return Event{}, err
	}
	return event, nil
}

// pruneTriggerEvents enforces the per-user history cap inside the same
// transaction.
func pruneTriggerEvents(ctx context.Context, tx pgx.Tx, uid pgtype.UUID) error {
	if _, err := tx.Exec(ctx, `
DELETE FROM alert_events
WHERE user_id = $1 AND id NOT IN (
  SELECT id FROM alert_events WHERE user_id = $1 ORDER BY triggered_at DESC, id DESC LIMIT $2
)`, uid, MaxHistory); err != nil {
		return err
	}
	return nil
}

func (r *Repo) ListEvents(ctx context.Context, userID, ref string, limit int) ([]Event, error) {
	uid, err := parseUUID(userID)
	if err != nil {
		return nil, err
	}
	refUUID, refClientID := splitRef(ref)
	limit = normalizeLimit(limit)
	rows, err := r.pool.Query(ctx, `
SELECT ae.id, ae.alert_ref, ae.symbol, ae.condition::text,
       ae.target_price, ae.trigger_price, ae.triggered_at, ae.delivered,
       COALESCE(ae.arming_revision, 0)
FROM alert_events ae
WHERE ae.user_id = $1
  AND (($2::uuid IS NOT NULL AND ae.alert_id = $2::uuid) OR ($3::text <> '' AND ae.alert_ref = $3::text))
ORDER BY ae.triggered_at DESC, ae.id DESC
LIMIT $4`, uid, refUUID, refClientID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return collectEvents(rows)
}

func (r *Repo) ListHistory(ctx context.Context, userID string, limit int) ([]Event, error) {
	uid, err := parseUUID(userID)
	if err != nil {
		return nil, err
	}
	limit = normalizeLimit(limit)
	rows, err := r.pool.Query(ctx, `
SELECT ae.id, ae.alert_ref, ae.symbol, ae.condition::text,
       ae.target_price, ae.trigger_price, ae.triggered_at, ae.delivered,
       COALESCE(ae.arming_revision, 0)
FROM alert_events ae
WHERE ae.user_id = $1
ORDER BY ae.triggered_at DESC, ae.id DESC
LIMIT $2`, uid, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return collectEvents(rows)
}

func (r *Repo) ClearHistory(ctx context.Context, userID string) error {
	uid, err := parseUUID(userID)
	if err != nil {
		return err
	}
	_, err = r.pool.Exec(ctx, `DELETE FROM alert_events WHERE user_id = $1`, uid)
	return err
}

func (r *Repo) Snapshot(ctx context.Context, userID string) (Snapshot, error) {
	items, err := r.List(ctx, userID, "")
	if err != nil {
		return Snapshot{}, err
	}
	history, err := r.ListHistory(ctx, userID, MaxHistory)
	if err != nil {
		return Snapshot{}, err
	}
	snapshot := Snapshot{
		Alerts:          []Alert{},
		TriggeredAlerts: []Alert{},
		ExpiredAlerts:   []Alert{},
		History:         history,
	}
	for _, item := range items {
		switch item.Status {
		case "triggered":
			snapshot.TriggeredAlerts = append(snapshot.TriggeredAlerts, item)
		case "expired":
			snapshot.ExpiredAlerts = append(snapshot.ExpiredAlerts, item)
		default:
			snapshot.Alerts = append(snapshot.Alerts, item)
		}
	}
	return snapshot, nil
}

func (r *Repo) UpsertPushToken(ctx context.Context, userID string, input PushTokenInput) (PushToken, error) {
	uid, err := parseUUID(userID)
	if err != nil {
		return PushToken{}, err
	}
	input, err = normalizePushToken(input)
	if err != nil {
		return PushToken{}, err
	}
	return scanPushToken(r.pool.QueryRow(ctx, `
INSERT INTO push_tokens (user_id, fcm_token, platform, permission)
VALUES ($1, $2, $3, $4)
ON CONFLICT (fcm_token) DO UPDATE SET
  user_id = EXCLUDED.user_id,
  platform = EXCLUDED.platform,
  permission = EXCLUDED.permission,
  last_seen_at = now()
RETURNING id, fcm_token, platform::text, COALESCE(permission, ''), created_at, last_seen_at`,
		uid, input.FCMToken, input.Platform, input.Permission))
}

func (r *Repo) DeletePushToken(ctx context.Context, userID, token string) error {
	uid, err := parseUUID(userID)
	if err != nil {
		return err
	}
	token = strings.TrimSpace(token)
	if token == "" {
		return fmt.Errorf("%w: token is required", ErrBadRequest)
	}
	tag, err := r.pool.Exec(ctx, `DELETE FROM push_tokens WHERE user_id = $1 AND fcm_token = $2`, uid, token)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

type rowScanner interface {
	Scan(dest ...any) error
}

func scanAlert(row rowScanner) (Alert, pgtype.UUID, error) {
	var id pgtype.UUID
	var item Alert
	err := row.Scan(
		&id, &item.ClientID, &item.Symbol, &item.Condition, &item.Price, &item.Note,
		&item.Status, &item.Enabled, &item.Locked, &item.Recurring,
		&item.ExpiryKind, &item.ExpiresAt, &item.ExpiredAt, &item.Message, &item.MessageCustom,
		&item.NotificationSchedule,
		&item.Channels.Toast, &item.Channels.Sound, &item.Channels.Email,
		&item.Channels.EmailPlain, &item.Channels.Webhook, &item.Channels.Browser,
		&item.Channels.Push, &item.Channels.Telegram, &item.Channels.Discord,
		&item.TriggerPrice, &item.TriggeredAt, &item.CreatedAt, &item.UpdatedAt,
		&item.Source, &item.TechnicalTarget, &item.ArmingRevision,
	)
	if err != nil {
		return Alert{}, pgtype.UUID{}, err
	}
	item.ID = uuidString(id)
	return item, id, nil
}

func scanEvent(row rowScanner) (Event, error) {
	var id pgtype.UUID
	var item Event
	if err := row.Scan(
		&id, &item.AlertID, &item.Symbol, &item.Condition, &item.TargetPrice,
		&item.TriggerPrice, &item.TriggeredAt, &item.Delivered, &item.ArmingRevision,
	); err != nil {
		return Event{}, err
	}
	item.ID = uuidString(id)
	return item, nil
}

func collectEvents(rows pgx.Rows) ([]Event, error) {
	out := []Event{}
	for rows.Next() {
		item, err := scanEvent(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, item)
	}
	return out, rows.Err()
}

func scanPushToken(row rowScanner) (PushToken, error) {
	var id pgtype.UUID
	var item PushToken
	if err := row.Scan(
		&id, &item.FCMToken, &item.Platform, &item.Permission,
		&item.CreatedAt, &item.LastSeenAt,
	); err != nil {
		return PushToken{}, err
	}
	item.ID = uuidString(id)
	return item, nil
}

func normalizeLimit(limit int) int {
	if limit <= 0 || limit > MaxHistory {
		return MaxHistory
	}
	return limit
}

func messageValue(value *string) string {
	if value == nil {
		return ""
	}
	return *value
}

func alertRef(item Alert) string {
	if item.ClientID != "" {
		return item.ClientID
	}
	return item.ID
}

func splitRef(ref string) (*pgtype.UUID, string) {
	ref = strings.TrimSpace(ref)
	if ref == "" {
		return nil, ""
	}
	if uuid, err := parseUUID(ref); err == nil {
		return &uuid, ""
	}
	return nil, ref
}

func parseUUID(value string) (pgtype.UUID, error) {
	var id pgtype.UUID
	if err := id.Scan(strings.TrimSpace(value)); err != nil {
		return pgtype.UUID{}, fmt.Errorf("alerts: invalid id: %w", err)
	}
	return id, nil
}

func uuidString(id pgtype.UUID) string {
	value, err := id.Value()
	if err != nil || value == nil {
		return ""
	}
	text, _ := value.(string)
	return text
}
