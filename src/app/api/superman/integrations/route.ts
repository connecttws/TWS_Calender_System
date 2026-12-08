import type { IntegrationProvider, Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requireApiSession } from "@/lib/api-auth";
import { maskSecretValues, recordAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { updateIntegrationSchema } from "@/lib/superman-validators";
import { ROLE_GROUPS } from "@/lib/tenant-scope";

const DEFAULT_PROVIDERS: Array<{
  provider: IntegrationProvider;
  displayName: string;
  configJson: Record<string, string | boolean>;
}> = [
  {
    provider: "GOOGLE_CALENDAR",
    displayName: "Google Calendar & Meet OAuth",
    configJson: { clientId: "", redirectUri: "", scopes: "calendar.events,calendar.readonly" },
  },
  {
    provider: "EMAIL_SMTP_RESEND",
    displayName: "Platform Email Delivery (Resend / SMTP)",
    configJson: { driver: "RESEND", defaultFromEmail: "notifications@twscalendar.com" },
  },
  {
    provider: "TWS_WHATSAPP_CONNECT",
    displayName: "TWS WhatsApp Connect Bridge",
    configJson: { baseUrl: "http://localhost:3001", dispatchReminders: false },
  },
  {
    provider: "BILLING_GATEWAY",
    displayName: "Platform Billing Gateway (Stripe / Razorpay)",
    configJson: { gateway: "RAZORPAY", mode: "TEST" },
  },
];

export async function GET() {
  try {
    await requireApiSession(ROLE_GROUPS.SUPER_ADMIN);

    const existing = await prisma.platformIntegration.findMany({
      orderBy: { provider: "asc" },
    });

    const byProvider = new Map(existing.map((item) => [item.provider, item]));
    const integrations = DEFAULT_PROVIDERS.map((def) => {
      const record = byProvider.get(def.provider);
      return {
        provider: def.provider,
        displayName: record?.displayName ?? def.displayName,
        isEnabled: record?.isEnabled ?? false,
        configJson: (record?.configJson as Record<string, unknown>) ?? def.configJson,
        maskedSecrets: maskSecretValues(record?.secretsJson),
        updatedAt: record?.updatedAt ?? null,
      };
    });

    return NextResponse.json({ integrations });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await requireApiSession(ROLE_GROUPS.SUPER_ADMIN);
    const body = await request.json();
    const parsed = updateIntegrationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid integration payload" },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const def = DEFAULT_PROVIDERS.find((p) => p.provider === input.provider);
    const existing = await prisma.platformIntegration.findUnique({
      where: { provider: input.provider },
    });

    const existingSecrets =
      existing?.secretsJson && typeof existing.secretsJson === "object"
        ? (existing.secretsJson as Record<string, string>)
        : {};

    const mergedSecrets: Record<string, string> = { ...existingSecrets };
    if (input.secrets) {
      for (const [k, v] of Object.entries(input.secrets)) {
        if (v.trim().length > 0 && !v.startsWith("••••")) {
          mergedSecrets[k] = v.trim();
        }
      }
    }

    const configuredMap: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(mergedSecrets)) {
      configuredMap[k] = Boolean(v);
    }

    const saved = await prisma.platformIntegration.upsert({
      where: { provider: input.provider },
      create: {
        provider: input.provider,
        displayName: input.displayName ?? def?.displayName ?? input.provider,
        isEnabled: input.isEnabled,
        configJson: input.configJson as Prisma.InputJsonValue,
        secretsJson: mergedSecrets as Prisma.InputJsonValue,
        secretsConfiguredMap: configuredMap as Prisma.InputJsonValue,
      },
      update: {
        ...(input.displayName ? { displayName: input.displayName } : {}),
        isEnabled: input.isEnabled,
        configJson: input.configJson as Prisma.InputJsonValue,
        secretsJson: mergedSecrets as Prisma.InputJsonValue,
        secretsConfiguredMap: configuredMap as Prisma.InputJsonValue,
      },
    });

    await recordAuditLog({
      actorUserId: session.userId,
      action: "PLATFORM_INTEGRATION_UPDATED",
      metadata: {
        provider: saved.provider,
        isEnabled: saved.isEnabled,
      },
    });

    return NextResponse.json({
      integration: {
        provider: saved.provider,
        displayName: saved.displayName,
        isEnabled: saved.isEnabled,
        configJson: saved.configJson,
        maskedSecrets: maskSecretValues(saved.secretsJson),
        updatedAt: saved.updatedAt,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
