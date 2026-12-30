import crypto from "node:crypto";
import { extractSchemaFromUrl, prisma, withDbRetry } from "@/lib/db";

const globalTokenSchema = globalThis as typeof globalThis & {
  __twsCalCrmTokenSchemaEnsured?: boolean;
  __twsCalCrmTokenSchemaPromise?: Promise<void> | null;
};

export function normalizePhoneDigits(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = String(raw).replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return null;
  return digits;
}

export function normalizePhoneTail10(raw?: string | null): string | null {
  const digits = normalizePhoneDigits(raw);
  if (!digits) return null;
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export async function ensureCalendarCrmIntegrationSchema(): Promise<void> {
  if (globalTokenSchema.__twsCalCrmTokenSchemaEnsured) return;
  if (globalTokenSchema.__twsCalCrmTokenSchemaPromise) {
    return globalTokenSchema.__twsCalCrmTokenSchemaPromise;
  }

  const p = (async () => {
    try {
      const schema = extractSchemaFromUrl(process.env.DATABASE_URL ?? "tws_calendar");
      const qSchema = `"${schema.replace(/"/g, "")}"`;

      await prisma.$executeRawUnsafe(`
        ALTER TABLE ${qSchema}."bookings"
          ADD COLUMN IF NOT EXISTS "external_lead_id" TEXT;
      `);

      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS ${qSchema}."calendar_crm_tokens" (
          "id"            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          "account_id"    UUID NOT NULL REFERENCES ${qSchema}."accounts"("id") ON DELETE CASCADE,
          "event_type_id" UUID REFERENCES ${qSchema}."event_types"("id") ON DELETE CASCADE,
          "name"          TEXT NOT NULL DEFAULT 'CRM Integration',
          "token_prefix"  TEXT NOT NULL,
          "token_hash"    TEXT NOT NULL UNIQUE,
          "is_active"     BOOLEAN NOT NULL DEFAULT true,
          "last_used_at"  TIMESTAMPTZ,
          "created_at"    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          "revoked_at"    TIMESTAMPTZ
        );
      `);

      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "idx_calendar_crm_tokens_account"
          ON ${qSchema}."calendar_crm_tokens" ("account_id", "is_active");
        CREATE INDEX IF NOT EXISTS "idx_calendar_crm_tokens_event_type"
          ON ${qSchema}."calendar_crm_tokens" ("event_type_id", "is_active");
        CREATE INDEX IF NOT EXISTS "idx_bookings_account_email"
          ON ${qSchema}."bookings" ("account_id", "visitor_email");
        CREATE INDEX IF NOT EXISTS "idx_bookings_account_phone"
          ON ${qSchema}."bookings" ("account_id", "visitor_phone");
        CREATE INDEX IF NOT EXISTS "idx_bookings_account_lead"
          ON ${qSchema}."bookings" ("account_id", "external_lead_id");
      `);

      globalTokenSchema.__twsCalCrmTokenSchemaEnsured = true;
    } catch (err) {
      console.warn("[Calendar CRM Schema Ensure]", err instanceof Error ? err.message : err);
    } finally {
      globalTokenSchema.__twsCalCrmTokenSchemaPromise = null;
    }
  })();

  globalTokenSchema.__twsCalCrmTokenSchemaPromise = p;
  return p;
}

export function hashCalendarCrmToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function generateCalendarCrmToken(): {
  rawToken: string;
  tokenPrefix: string;
  tokenHash: string;
} {
  const rawToken = `tws_cal_${crypto.randomBytes(24).toString("hex")}`;
  const tokenPrefix = `${rawToken.slice(0, 14)}...${rawToken.slice(-4)}`;
  const tokenHash = hashCalendarCrmToken(rawToken);
  return { rawToken, tokenPrefix, tokenHash };
}

export interface VerifiedCalendarCrmToken {
  tokenId: string;
  accountId: string;
  externalOrganizationId: string | null;
  accountName: string;
  accountSlug: string;
  eventTypeId: string | null;
  eventTypeTitle: string | null;
  eventTypeSlug: string | null;
}

export async function verifyCalendarCrmBearerToken(
  authHeader: string | null
): Promise<VerifiedCalendarCrmToken | null> {
  if (!authHeader) return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const rawToken = match?.[1]?.trim();
  if (!rawToken || !rawToken.startsWith("tws_cal_")) return null;

  await ensureCalendarCrmIntegrationSchema();
  const tokenHash = hashCalendarCrmToken(rawToken);

  const row = await withDbRetry((client) =>
    client.calendarCrmToken.findUnique({
      where: { tokenHash },
      include: {
        account: {
          select: {
            id: true,
            externalOrganizationId: true,
            name: true,
            slug: true,
            status: true,
          },
        },
        eventType: {
          select: {
            id: true,
            title: true,
            slug: true,
          },
        },
      },
    })
  );

  if (!row || !row.isActive || row.revokedAt || row.account.status !== "ACTIVE") {
    return null;
  }

  void prisma.calendarCrmToken
    .update({
      where: { id: row.id },
      data: { lastUsedAt: new Date() },
    })
    .catch(() => {});

  return {
    tokenId: row.id,
    accountId: row.account.id,
    externalOrganizationId: row.account.externalOrganizationId,
    accountName: row.account.name,
    accountSlug: row.account.slug,
    eventTypeId: row.eventType?.id ?? null,
    eventTypeTitle: row.eventType?.title ?? null,
    eventTypeSlug: row.eventType?.slug ?? null,
  };
}
