import type { IntegrationProvider } from "@prisma/client";
import { DashboardShell } from "@/components/DashboardShell";
import {
  IntegrationsManager,
  type IntegrationItem,
} from "@/components/superman/IntegrationsManager";
import { maskSecretValues } from "@/lib/audit";
import { requirePageSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getRequestTenant } from "@/lib/request-tenant";
import { SUPERMAN_NAV_ITEMS } from "@/lib/superman-nav";
import { ROLE_GROUPS } from "@/lib/tenant-scope";

const DEFAULTS: Array<{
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

export default async function SuperManIntegrationsPage() {
  const [session, tenant] = await Promise.all([
    requirePageSession(ROLE_GROUPS.SUPER_ADMIN),
    getRequestTenant(),
  ]);

  let integrations: IntegrationItem[] = DEFAULTS.map((d) => ({
    provider: d.provider,
    displayName: d.displayName,
    isEnabled: false,
    configJson: d.configJson,
    maskedSecrets: {},
  }));

  try {
    const existing = await prisma.platformIntegration.findMany();
    const byProvider = new Map(existing.map((item) => [item.provider, item]));
    integrations = DEFAULTS.map((def) => {
      const rec = byProvider.get(def.provider);
      return {
        provider: def.provider,
        displayName: rec?.displayName ?? def.displayName,
        isEnabled: rec?.isEnabled ?? false,
        configJson:
          (rec?.configJson as Record<string, string | number | boolean>) ?? def.configJson,
        maskedSecrets: maskSecretValues(rec?.secretsJson),
      };
    });
  } catch {
    // Graceful fallback if DB is offline
  }

  return (
    <DashboardShell
      portalTitle="SuperMan Admin — Platform Integrations"
      portalSubtitle="Configure global OAuth, email delivery, WhatsApp reminders, and billing"
      navItems={SUPERMAN_NAV_ITEMS}
      session={session}
      tenant={tenant}
    >
      <IntegrationsManager initialIntegrations={integrations} />
    </DashboardShell>
  );
}
