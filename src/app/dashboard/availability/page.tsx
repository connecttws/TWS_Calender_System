import { DashboardShell } from "@/components/DashboardShell";
import {
  AvailabilityManager,
  type ScheduleRow,
} from "@/components/dashboard/AvailabilityManager";
import { requirePageSession } from "@/lib/auth";
import { CUSTOMER_NAV_ITEMS } from "@/lib/customer-nav";
import type { TimeWindow, WeeklyRules } from "@/lib/customer-validators";
import { prisma } from "@/lib/db";
import { getRequestTenant } from "@/lib/request-tenant";
import { ROLE_GROUPS } from "@/lib/tenant-scope";

export default async function DashboardAvailabilityPage() {
  const [session, tenant] = await Promise.all([
    requirePageSession(ROLE_GROUPS.CUSTOMER),
    getRequestTenant(),
  ]);

  let schedules: ScheduleRow[] = [];
  if (session.accountId) {
    try {
      const raw = await prisma.availabilitySchedule.findMany({
        where: { accountId: session.accountId },
        include: { overrides: { orderBy: { date: "asc" } } },
        orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
      });

      schedules = raw.map((s) => ({
        id: s.id,
        name: s.name,
        timezone: s.timezone,
        isDefault: s.isDefault,
        weeklyRulesJson: (s.weeklyRulesJson ?? {}) as WeeklyRules,
        overrides: s.overrides.map((o) => ({
          id: o.id,
          date: o.date.toISOString(),
          isUnavailable: o.isUnavailable,
          customWindowsJson: Array.isArray(o.customWindowsJson)
            ? (o.customWindowsJson as TimeWindow[])
            : [],
        })),
      }));
    } catch {
      // Graceful fallback
    }
  }

  return (
    <DashboardShell
      portalTitle="Individual Admin — Availability"
      portalSubtitle="Set recurring working hours, timezones, and holiday overrides"
      navItems={CUSTOMER_NAV_ITEMS}
      session={session}
      tenant={tenant}
    >
      <AvailabilityManager initialSchedules={schedules} />
    </DashboardShell>
  );
}
