import { DashboardShell } from "@/components/DashboardShell";
import { BookingsManager, type BookingRow } from "@/components/dashboard/BookingsManager";
import { requirePageSession } from "@/lib/auth";
import { CUSTOMER_NAV_ITEMS } from "@/lib/customer-nav";
import { prisma } from "@/lib/db";
import { getRequestTenant } from "@/lib/request-tenant";
import { ROLE_GROUPS } from "@/lib/tenant-scope";

export default async function DashboardBookingsPage() {
  const [session, tenant] = await Promise.all([
    requirePageSession(ROLE_GROUPS.CUSTOMER),
    getRequestTenant(),
  ]);

  let bookings: BookingRow[] = [];
  if (session.accountId) {
    try {
      const now = new Date();
      const raw = await prisma.booking.findMany({
        where: {
          accountId: session.accountId,
          status: { in: ["CONFIRMED", "RESCHEDULED"] },
          startUtc: { gte: now },
        },
        include: {
          eventType: {
            select: {
              id: true,
              title: true,
              slug: true,
              durationMinutes: true,
              locationType: true,
              locationValue: true,
              intakeQuestionsJson: true,
            },
          },
        },
        orderBy: { startUtc: "asc" },
        take: 100,
      });

      bookings = raw.map((b) => ({
        id: b.id,
        visitorName: b.visitorName,
        visitorEmail: b.visitorEmail,
        visitorPhone: b.visitorPhone,
        visitorTimezone: b.visitorTimezone,
        intakeAnswersJson: (b.intakeAnswersJson ?? {}) as Record<string, unknown>,
        startUtc: b.startUtc.toISOString(),
        endUtc: b.endUtc.toISOString(),
        createdAt: b.createdAt.toISOString(),
        status: b.status,
        meetingUrl: b.meetingUrl,
        cancelReason: b.cancelReason,
        eventType: {
          ...b.eventType,
          intakeQuestionsJson: Array.isArray(b.eventType.intakeQuestionsJson)
            ? (b.eventType.intakeQuestionsJson as Array<{ id: string; label: string }>)
            : [],
        },
      }));
    } catch {
      // Graceful fallback
    }
  }

  return (
    <DashboardShell
      portalTitle="Individual Admin — Bookings"
      portalSubtitle="View visitor intake details, reschedule, cancel, or export appointments"
      navItems={CUSTOMER_NAV_ITEMS}
      session={session}
      tenant={tenant}
    >
      <BookingsManager initialBookings={bookings} />
    </DashboardShell>
  );
}
