-- ============================================================================
-- Full Idempotent Setup: TWS Calendar System in dedicated schema `tws_calendar`
-- Matches prisma/schema.prisma for fresh Production DB1 or new environments.
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS "tws_calendar";
SET search_path TO "tws_calendar", public;

DO $$ BEGIN CREATE TYPE "tws_calendar"."role_type" AS ENUM ('SUPER_ADMIN', 'AGENCY_ADMIN', 'AGENCY_STAFF', 'CUSTOMER_ADMIN', 'CUSTOMER_STAFF'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "tws_calendar"."account_status" AS ENUM ('ACTIVE', 'SUSPENDED', 'PENDING'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "tws_calendar"."white_label_mode" AS ENUM ('FULL', 'POWERED_BY_TWS'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "tws_calendar"."plan_scope" AS ENUM ('PLATFORM_AGENCY', 'PLATFORM_DIRECT', 'AGENCY_CUSTOMER'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "tws_calendar"."calendar_provider" AS ENUM ('GOOGLE', 'OUTLOOK'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "tws_calendar"."location_type" AS ENUM ('GOOGLE_MEET', 'PHONE', 'IN_PERSON', 'CUSTOM'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "tws_calendar"."booking_status" AS ENUM ('CONFIRMED', 'CANCELLED', 'RESCHEDULED', 'COMPLETED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "tws_calendar"."notification_channel" AS ENUM ('EMAIL', 'WHATSAPP'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "tws_calendar"."notification_type" AS ENUM ('CONFIRMATION', 'REMINDER_24H', 'REMINDER_1H', 'CANCELLED', 'RESCHEDULED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "tws_calendar"."notification_status" AS ENUM ('PENDING', 'SENT', 'FAILED', 'CANCELLED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "tws_calendar"."integration_provider" AS ENUM ('GOOGLE_CALENDAR', 'EMAIL_SMTP_RESEND', 'TWS_WHATSAPP_CONNECT', 'BILLING_GATEWAY'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "tws_calendar"."invoice_status" AS ENUM ('OPEN', 'PAID', 'PAST_DUE', 'VOID'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "tws_calendar"."plans" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "scope" "tws_calendar"."plan_scope" NOT NULL,
    "agency_id" UUID,
    "price_monthly_cents" INTEGER NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "limits_json" JSONB NOT NULL DEFAULT '{}',
    "allows_full_whitelabel" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "plans_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "tws_calendar"."agencies" (
    "id" UUID NOT NULL,
    "external_organization_id" UUID,
    "account_type" TEXT NOT NULL DEFAULT 'white_label_agency',
    "parent_agency_id" UUID,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "status" "tws_calendar"."account_status" NOT NULL DEFAULT 'ACTIVE',
    "whitelabel_mode" "tws_calendar"."white_label_mode" NOT NULL DEFAULT 'POWERED_BY_TWS',
    "custom_domain" TEXT,
    "domain_verified" BOOLEAN NOT NULL DEFAULT false,
    "branding_json" JSONB NOT NULL DEFAULT '{}',
    "commercial_rules_json" JSONB NOT NULL DEFAULT '{}',
    "plan_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "agencies_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "tws_calendar"."accounts" (
    "id" UUID NOT NULL,
    "external_organization_id" UUID,
    "account_type" TEXT NOT NULL DEFAULT 'direct_customer',
    "agency_id" UUID,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "owner_email" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "bio" TEXT,
    "notification_prefs_json" JSONB NOT NULL DEFAULT '{}',
    "status" "tws_calendar"."account_status" NOT NULL DEFAULT 'ACTIVE',
    "plan_id" UUID,
    "subscription_status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "accounts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "tws_calendar"."users" (
    "id" UUID NOT NULL,
    "external_auth_user_id" UUID,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "tws_calendar"."role_type" NOT NULL,
    "agency_id" UUID,
    "account_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "last_login_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "tws_calendar"."calendar_connections" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "provider" "tws_calendar"."calendar_provider" NOT NULL DEFAULT 'GOOGLE',
    "external_email" TEXT NOT NULL,
    "encrypted_access_token" TEXT NOT NULL,
    "encrypted_refresh_token" TEXT NOT NULL,
    "token_expires_at" TIMESTAMPTZ NOT NULL,
    "watch_channel_id" TEXT,
    "watch_expiry" TIMESTAMPTZ,
    "is_primary" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "calendar_connections_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "tws_calendar"."availability_schedules" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "weekly_rules_json" JSONB NOT NULL DEFAULT '{}',
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "availability_schedules_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "tws_calendar"."availability_overrides" (
    "id" UUID NOT NULL,
    "schedule_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "is_unavailable" BOOLEAN NOT NULL DEFAULT false,
    "custom_windows_json" JSONB NOT NULL DEFAULT '[]',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "availability_overrides_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "tws_calendar"."event_types" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "schedule_id" UUID,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "duration_minutes" INTEGER NOT NULL DEFAULT 30,
    "buffer_before_min" INTEGER NOT NULL DEFAULT 0,
    "buffer_after_min" INTEGER NOT NULL DEFAULT 0,
    "min_notice_min" INTEGER NOT NULL DEFAULT 60,
    "max_advance_days" INTEGER NOT NULL DEFAULT 60,
    "daily_limit" INTEGER,
    "location_type" "tws_calendar"."location_type" NOT NULL DEFAULT 'GOOGLE_MEET',
    "location_value" TEXT,
    "intake_questions_json" JSONB NOT NULL DEFAULT '[]',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "event_types_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "tws_calendar"."bookings" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "agency_id" UUID,
    "event_type_id" UUID NOT NULL,
    "visitor_name" TEXT NOT NULL,
    "visitor_email" TEXT NOT NULL,
    "visitor_phone" TEXT,
    "visitor_timezone" TEXT NOT NULL,
    "intake_answers_json" JSONB NOT NULL DEFAULT '{}',
    "start_utc" TIMESTAMPTZ NOT NULL,
    "end_utc" TIMESTAMPTZ NOT NULL,
    "status" "tws_calendar"."booking_status" NOT NULL DEFAULT 'CONFIRMED',
    "google_event_id" TEXT,
    "meeting_url" TEXT,
    "manage_token_hash" TEXT NOT NULL,
    "cancel_reason" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "bookings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "tws_calendar"."notification_jobs" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "channel" "tws_calendar"."notification_channel" NOT NULL DEFAULT 'EMAIL',
    "type" "tws_calendar"."notification_type" NOT NULL,
    "run_at_utc" TIMESTAMPTZ NOT NULL,
    "status" "tws_calendar"."notification_status" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "notification_jobs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "tws_calendar"."audit_logs" (
    "id" UUID NOT NULL,
    "actor_user_id" UUID NOT NULL,
    "impersonated_by" UUID,
    "agency_id" UUID,
    "account_id" UUID,
    "action" TEXT NOT NULL,
    "metadata_json" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "tws_calendar"."platform_integrations" (
    "id" UUID NOT NULL,
    "provider" "tws_calendar"."integration_provider" NOT NULL,
    "display_name" TEXT NOT NULL,
    "is_enabled" BOOLEAN NOT NULL DEFAULT false,
    "config_json" JSONB NOT NULL DEFAULT '{}',
    "secrets_configured_map" JSONB NOT NULL DEFAULT '{}',
    "secrets_json" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "platform_integrations_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "tws_calendar"."billing_invoices" (
    "id" UUID NOT NULL,
    "scope" "tws_calendar"."plan_scope" NOT NULL,
    "agency_id" UUID,
    "account_id" UUID,
    "plan_id" UUID,
    "amount_cents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "status" "tws_calendar"."invoice_status" NOT NULL DEFAULT 'OPEN',
    "provider" TEXT NOT NULL DEFAULT 'MANUAL',
    "external_ref" TEXT,
    "period_start" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "period_end" TIMESTAMPTZ,
    "paid_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "billing_invoices_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "plans_scope_slug_agency_id_key" ON "tws_calendar"."plans"("scope", "slug", "agency_id");
CREATE UNIQUE INDEX IF NOT EXISTS "agencies_external_organization_id_key" ON "tws_calendar"."agencies"("external_organization_id");
CREATE UNIQUE INDEX IF NOT EXISTS "agencies_slug_key" ON "tws_calendar"."agencies"("slug");
CREATE UNIQUE INDEX IF NOT EXISTS "agencies_custom_domain_key" ON "tws_calendar"."agencies"("custom_domain");
CREATE INDEX IF NOT EXISTS "agencies_custom_domain_idx" ON "tws_calendar"."agencies"("custom_domain");
CREATE INDEX IF NOT EXISTS "agencies_parent_agency_id_idx" ON "tws_calendar"."agencies"("parent_agency_id");
CREATE UNIQUE INDEX IF NOT EXISTS "accounts_external_organization_id_key" ON "tws_calendar"."accounts"("external_organization_id");
CREATE INDEX IF NOT EXISTS "accounts_agency_id_idx" ON "tws_calendar"."accounts"("agency_id");
CREATE INDEX IF NOT EXISTS "accounts_slug_idx" ON "tws_calendar"."accounts"("slug");
CREATE UNIQUE INDEX IF NOT EXISTS "accounts_agency_id_slug_key" ON "tws_calendar"."accounts"("agency_id", "slug");
CREATE UNIQUE INDEX IF NOT EXISTS "users_email_key" ON "tws_calendar"."users"("email");
CREATE INDEX IF NOT EXISTS "users_agency_id_idx" ON "tws_calendar"."users"("agency_id");
CREATE INDEX IF NOT EXISTS "users_account_id_idx" ON "tws_calendar"."users"("account_id");
CREATE INDEX IF NOT EXISTS "users_external_auth_user_id_idx" ON "tws_calendar"."users"("external_auth_user_id");
CREATE INDEX IF NOT EXISTS "calendar_connections_account_id_idx" ON "tws_calendar"."calendar_connections"("account_id");
CREATE INDEX IF NOT EXISTS "availability_schedules_account_id_idx" ON "tws_calendar"."availability_schedules"("account_id");
CREATE UNIQUE INDEX IF NOT EXISTS "availability_overrides_schedule_id_date_key" ON "tws_calendar"."availability_overrides"("schedule_id", "date");
CREATE INDEX IF NOT EXISTS "event_types_account_id_idx" ON "tws_calendar"."event_types"("account_id");
CREATE UNIQUE INDEX IF NOT EXISTS "event_types_account_id_slug_key" ON "tws_calendar"."event_types"("account_id", "slug");
CREATE UNIQUE INDEX IF NOT EXISTS "bookings_manage_token_hash_key" ON "tws_calendar"."bookings"("manage_token_hash");
CREATE INDEX IF NOT EXISTS "bookings_account_id_start_utc_end_utc_idx" ON "tws_calendar"."bookings"("account_id", "start_utc", "end_utc");
CREATE INDEX IF NOT EXISTS "bookings_agency_id_start_utc_idx" ON "tws_calendar"."bookings"("agency_id", "start_utc");
CREATE INDEX IF NOT EXISTS "notification_jobs_status_run_at_utc_idx" ON "tws_calendar"."notification_jobs"("status", "run_at_utc");
CREATE INDEX IF NOT EXISTS "audit_logs_agency_id_created_at_idx" ON "tws_calendar"."audit_logs"("agency_id", "created_at");
CREATE INDEX IF NOT EXISTS "audit_logs_account_id_created_at_idx" ON "tws_calendar"."audit_logs"("account_id", "created_at");
CREATE UNIQUE INDEX IF NOT EXISTS "platform_integrations_provider_key" ON "tws_calendar"."platform_integrations"("provider");
CREATE INDEX IF NOT EXISTS "billing_invoices_agency_id_created_at_idx" ON "tws_calendar"."billing_invoices"("agency_id", "created_at");
CREATE INDEX IF NOT EXISTS "billing_invoices_account_id_created_at_idx" ON "tws_calendar"."billing_invoices"("account_id", "created_at");

DO $$ BEGIN ALTER TABLE "tws_calendar"."plans" ADD CONSTRAINT "plans_agency_id_fkey" FOREIGN KEY ("agency_id") REFERENCES "tws_calendar"."agencies"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "tws_calendar"."agencies" ADD CONSTRAINT "agencies_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "tws_calendar"."plans"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "tws_calendar"."accounts" ADD CONSTRAINT "accounts_agency_id_fkey" FOREIGN KEY ("agency_id") REFERENCES "tws_calendar"."agencies"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "tws_calendar"."accounts" ADD CONSTRAINT "accounts_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "tws_calendar"."plans"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "tws_calendar"."users" ADD CONSTRAINT "users_agency_id_fkey" FOREIGN KEY ("agency_id") REFERENCES "tws_calendar"."agencies"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "tws_calendar"."users" ADD CONSTRAINT "users_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "tws_calendar"."accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "tws_calendar"."calendar_connections" ADD CONSTRAINT "calendar_connections_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "tws_calendar"."accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "tws_calendar"."calendar_connections" ADD CONSTRAINT "calendar_connections_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "tws_calendar"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "tws_calendar"."availability_schedules" ADD CONSTRAINT "availability_schedules_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "tws_calendar"."accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "tws_calendar"."availability_overrides" ADD CONSTRAINT "availability_overrides_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "tws_calendar"."availability_schedules"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "tws_calendar"."event_types" ADD CONSTRAINT "event_types_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "tws_calendar"."accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "tws_calendar"."event_types" ADD CONSTRAINT "event_types_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "tws_calendar"."availability_schedules"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "tws_calendar"."bookings" ADD CONSTRAINT "bookings_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "tws_calendar"."accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "tws_calendar"."bookings" ADD CONSTRAINT "bookings_agency_id_fkey" FOREIGN KEY ("agency_id") REFERENCES "tws_calendar"."agencies"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "tws_calendar"."bookings" ADD CONSTRAINT "bookings_event_type_id_fkey" FOREIGN KEY ("event_type_id") REFERENCES "tws_calendar"."event_types"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "tws_calendar"."notification_jobs" ADD CONSTRAINT "notification_jobs_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "tws_calendar"."bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "tws_calendar"."audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "tws_calendar"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "tws_calendar"."audit_logs" ADD CONSTRAINT "audit_logs_impersonated_by_fkey" FOREIGN KEY ("impersonated_by") REFERENCES "tws_calendar"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "tws_calendar"."audit_logs" ADD CONSTRAINT "audit_logs_agency_id_fkey" FOREIGN KEY ("agency_id") REFERENCES "tws_calendar"."agencies"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "tws_calendar"."audit_logs" ADD CONSTRAINT "audit_logs_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "tws_calendar"."accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "tws_calendar"."billing_invoices" ADD CONSTRAINT "billing_invoices_agency_id_fkey" FOREIGN KEY ("agency_id") REFERENCES "tws_calendar"."agencies"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "tws_calendar"."billing_invoices" ADD CONSTRAINT "billing_invoices_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "tws_calendar"."accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "tws_calendar"."billing_invoices" ADD CONSTRAINT "billing_invoices_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "tws_calendar"."plans"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
