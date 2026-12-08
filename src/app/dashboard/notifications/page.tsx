import { DashboardShell } from "@/components/DashboardShell";
import { NotificationsSettingsManager } from "@/components/dashboard/NotificationsSettingsManager";
import { requirePageSession } from "@/lib/auth";
import { CUSTOMER_NAV_ITEMS } from "@/lib/customer-nav";
import type { NotificationPrefs } from "@/lib/customer-validators";
import { prisma } from "@/lib/db";
import { getRequestTenant } from "@/lib/request-tenant";
import { ROLE_GROUPS } from "@/lib/tenant-scope";

const DEFAULT_PREFS: NotificationPrefs = {
  sendEmailConfirmation: true,
  reminder24h: true,
  reminder1h: true,
  whatsappReminders: false,
  notifyHostOnBooking: true,
};

export default async function DashboardNotificationsPage() {
  const [session, tenant] = await Promise.all([
    requirePageSession(ROLE_GROUPS.CUSTOMER),
    getRequestTenant(),
  ]);

  let prefs: NotificationPrefs = DEFAULT_PREFS;
  let connections: Array<{
    id: string;
    provider: string;
    externalEmail: string;
    isPrimary: boolean;
  }> = [];

  if (session.accountId) {
    try {
      const account = await prisma.account.findUnique({
        where: { id: session.accountId },
        include: {
          calendarConnections: {
            select: { id: true, provider: true, externalEmail: true, isPrimary: true },
          },
        },
      });
      if (account) {
        const raw = (account.notificationPrefsJson ?? {}) as Partial<NotificationPrefs>;
        prefs = { ...DEFAULT_PREFS, ...raw };
        connections = account.calendarConnections;
      }
    } catch {
      // Graceful fallback
    }
  }

  return (
    <DashboardShell
      portalTitle="Individual Admin — Notifications & Sync"
      portalSubtitle="Configure appointment reminders and calendar sync connections"
      navItems={CUSTOMER_NAV_ITEMS}
      session={session}
      tenant={tenant}
    >
      <NotificationsSettingsManager initialPrefs={prefs} connections={connections} />
    </DashboardShell>
  );
}
