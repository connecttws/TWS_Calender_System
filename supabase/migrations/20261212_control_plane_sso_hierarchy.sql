-- ============================================================================
-- Migration: Isolate TWS Calendar & add Control Plane SSO / Account-Type fields
-- Safe and idempotent; preserves all existing rows on both `tws_calendar` and `tws-calender`.
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS tws_calendar;

-- Canonical `tws_calendar` schema
ALTER TABLE IF EXISTS tws_calendar.agencies
  ADD COLUMN IF NOT EXISTS external_organization_id UUID UNIQUE,
  ADD COLUMN IF NOT EXISTS account_type             TEXT NOT NULL DEFAULT 'white_label_agency',
  ADD COLUMN IF NOT EXISTS parent_agency_id         UUID;

ALTER TABLE IF EXISTS tws_calendar.accounts
  ADD COLUMN IF NOT EXISTS external_organization_id UUID UNIQUE,
  ADD COLUMN IF NOT EXISTS account_type             TEXT NOT NULL DEFAULT 'direct_customer';

ALTER TABLE IF EXISTS tws_calendar.users
  ADD COLUMN IF NOT EXISTS external_auth_user_id UUID;

DO $$
BEGIN
  IF to_regclass('tws_calendar.agencies') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_cal_agencies_parent ON tws_calendar.agencies(parent_agency_id);
  END IF;
  IF to_regclass('tws_calendar.users') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_cal_users_ext_auth ON tws_calendar.users(external_auth_user_id);
  END IF;
END $$;

-- Legacy dev schema `"tws-calender"` (DB2 compatibility)
ALTER TABLE IF EXISTS "tws-calender".agencies
  ADD COLUMN IF NOT EXISTS external_organization_id UUID UNIQUE,
  ADD COLUMN IF NOT EXISTS account_type             TEXT NOT NULL DEFAULT 'white_label_agency',
  ADD COLUMN IF NOT EXISTS parent_agency_id         UUID;

ALTER TABLE IF EXISTS "tws-calender".accounts
  ADD COLUMN IF NOT EXISTS external_organization_id UUID UNIQUE,
  ADD COLUMN IF NOT EXISTS account_type             TEXT NOT NULL DEFAULT 'direct_customer';

ALTER TABLE IF EXISTS "tws-calender".users
  ADD COLUMN IF NOT EXISTS external_auth_user_id UUID;

DO $$
BEGIN
  IF to_regclass('"tws-calender".agencies') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_cal_legacy_agencies_parent ON "tws-calender".agencies(parent_agency_id);
  END IF;
  IF to_regclass('"tws-calender".users') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_cal_legacy_users_ext_auth ON "tws-calender".users(external_auth_user_id);
  END IF;
END $$;
