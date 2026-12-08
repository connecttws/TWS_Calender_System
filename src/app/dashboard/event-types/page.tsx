import { DashboardShell } from "@/components/DashboardShell";
import {
  EventTypesManager,
  type EventTypeRow,
  type ScheduleOption,
} from "@/components/dashboard/EventTypesManager";
import { requirePageSession } from "@/lib/auth";
import { CUSTOMER_NAV_ITEMS } from "@/lib/customer-nav";
import type { IntakeQuestion } from "@/lib/customer-validators";
import { prisma } from "@/lib/db";
import { getRequestTenant } from "@/lib/request-tenant";
import { ROLE_GROUPS } from "@/lib/tenant-scope";

export default async function DashboardEventTypesPage() {
  const [session, tenant] = await Promise.all([
    requirePageSession(ROLE_GROUPS.CUSTOMER),
    getRequestTenant(),
  ]);

  let eventTypes: EventTypeRow[] = [];
  let schedules: ScheduleOption[] = [];
  let accountSlug = "workspace";

  if (session.accountId) {
    try {
      const [account, rawEvents, rawSchedules] = await Promise.all([
        prisma.account.findUnique({
          where: { id: session.accountId },
          select: { slug: true },
        }),
        prisma.eventType.findMany({
          where: { accountId: session.accountId },
          include: {
            schedule: { select: { id: true, name: true, timezone: true } },
            _count: { select: { bookings: true } },
          },
          orderBy: { createdAt: "desc" },
        }),
        prisma.availabilitySchedule.findMany({
          where: { accountId: session.accountId },
          select: { id: true, name: true, timezone: true },
          orderBy: { isDefault: "desc" },
        }),
      ]);

      accountSlug = account?.slug ?? "workspace";
      schedules = rawSchedules;
      eventTypes = rawEvents.map((e) => ({
        ...e,
        intakeQuestionsJson: Array.isArray(e.intakeQuestionsJson)
          ? (e.intakeQuestionsJson as IntakeQuestion[])
          : [],
      }));
    } catch {
      // Graceful fallback
    }
  }

  return (
    <DashboardShell
      portalTitle="Individual Admin — Event Types"
      portalSubtitle="Create appointment types, configure durations, buffers, and custom intake forms"
      navItems={CUSTOMER_NAV_ITEMS}
      session={session}
      tenant={tenant}
    >
      <EventTypesManager
        initialEvents={eventTypes}
        schedules={schedules}
        accountSlug={accountSlug}
      />
    </DashboardShell>
  );
}
