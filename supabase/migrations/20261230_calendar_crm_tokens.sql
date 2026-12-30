-- ============================================================================
-- ADDITIVE MIGRATION: Per-Event CRM Integration Tokens & Lead Matching Columns
-- Safe to run multiple times (idempotent).
-- ============================================================================

ALTER TABLE "tws_calendar"."bookings"
  ADD COLUMN IF NOT EXISTS "external_lead_id" TEXT;

CREATE INDEX IF NOT EXISTS "idx_bookings_account_email"
  ON "tws_calendar"."bookings" ("account_id", "visitor_email");

CREATE INDEX IF NOT EXISTS "idx_bookings_account_phone"
  ON "tws_calendar"."bookings" ("account_id", "visitor_phone");

CREATE INDEX IF NOT EXISTS "idx_bookings_account_lead"
  ON "tws_calendar"."bookings" ("account_id", "external_lead_id");

CREATE TABLE IF NOT EXISTS "tws_calendar"."calendar_crm_tokens" (
  "id"            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "account_id"    UUID NOT NULL REFERENCES "tws_calendar"."accounts"("id") ON DELETE CASCADE,
  "event_type_id" UUID REFERENCES "tws_calendar"."event_types"("id") ON DELETE CASCADE,
  "name"          TEXT NOT NULL DEFAULT 'CRM Integration',
  "token_prefix"  TEXT NOT NULL,
  "token_hash"    TEXT NOT NULL UNIQUE,
  "is_active"     BOOLEAN NOT NULL DEFAULT true,
  "last_used_at"  TIMESTAMPTZ,
  "created_at"    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "revoked_at"    TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS "idx_calendar_crm_tokens_account"
  ON "tws_calendar"."calendar_crm_tokens" ("account_id", "is_active");

CREATE INDEX IF NOT EXISTS "idx_calendar_crm_tokens_event_type"
  ON "tws_calendar"."calendar_crm_tokens" ("event_type_id", "is_active");
