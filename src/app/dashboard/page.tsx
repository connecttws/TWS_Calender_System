import { DashboardShell } from "@/components/DashboardShell";
import { PendingLink } from "@/components/NavigationProgress";
import { requirePageSession } from "@/lib/auth";
import { CUSTOMER_NAV_ITEMS } from "@/lib/customer-nav";
import { prisma } from "@/lib/db";
import { getRequestTenant } from "@/lib/request-tenant";
import { ROLE_GROUPS } from "@/lib/tenant-scope";

export default async function CustomerDashboardPage() {
  const [session, tenant] = await Promise.all([
    requirePageSession(ROLE_GROUPS.CUSTOMER),
    getRequestTenant(),
  ]);

  let stats = {
    activeEventTypes: 0,
    scheduleCount: 0,
    upcomingCount: 0,
    calendarConnected: false,
  };
  let accountSlug = "workspace";
  let accountTimezone = "Asia/Kolkata";
  let upcomingBookings: Array<{
    id: string;
    visitorName: string;
    visitorEmail: string;
    eventTitle: string;
    startUtc: Date;
    status: string;
  }> = [];

  if (session.accountId) {
    try {
      const now = new Date();
      const [account, activeEventTypes, scheduleCount, upcomingCount, calendarCount, recent] =
        await Promise.all([
          prisma.account.findUnique({
            where: { id: session.accountId },
            select: { slug: true, timezone: true },
          }),
          prisma.eventType.count({ where: { accountId: session.accountId, isActive: true } }),
          prisma.availabilitySchedule.count({ where: { accountId: session.accountId } }),
          prisma.booking.count({
            where: {
              accountId: session.accountId,
              status: { in: ["CONFIRMED", "RESCHEDULED"] },
              startUtc: { gte: now },
            },
          }),
          prisma.calendarConnection.count({ where: { accountId: session.accountId } }),
          prisma.booking.findMany({
            where: {
              accountId: session.accountId,
              status: { in: ["CONFIRMED", "RESCHEDULED"] },
              startUtc: { gte: now },
            },
            include: { eventType: { select: { title: true } } },
            orderBy: { startUtc: "asc" },
            take: 6,
          }),
        ]);

      if (account) {
        accountSlug = account.slug;
        accountTimezone = account.timezone;
      }
      stats = {
        activeEventTypes,
        scheduleCount,
        upcomingCount,
        calendarConnected: calendarCount > 0,
      };
      upcomingBookings = recent.map((b) => ({
        id: b.id,
        visitorName: b.visitorName,
        visitorEmail: b.visitorEmail,
        eventTitle: b.eventType.title,
        startUtc: b.startUtc,
        status: b.status,
      }));
    } catch {
      // Graceful fallback
    }
  }

  return (
    <DashboardShell
      portalTitle="Individual Admin"
      portalSubtitle="Manage your event types, availability, bookings, embeds & reminders"
      navItems={CUSTOMER_NAV_ITEMS}
      session={session}
      tenant={tenant}
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 tws-card-interactive">
          <p className="text-xs font-medium text-slate-500">Active Event Types</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">{stats.activeEventTypes}</p>
          <p className="mt-1 text-xs text-slate-500">Slug: /{accountSlug}</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 tws-card-interactive">
          <p className="text-xs font-medium text-slate-500">Upcoming Bookings</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">{stats.upcomingCount}</p>
          <p className="mt-1 text-xs text-slate-500">Timezone: {accountTimezone}</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 tws-card-interactive">
          <p className="text-xs font-medium text-slate-500">Availability Schedules</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">{stats.scheduleCount}</p>
          <p className="mt-1 text-xs text-slate-500">Weekly rules & overrides</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 tws-card-interactive">
          <p className="text-xs font-medium text-slate-500">Google Calendar</p>
          <p className="mt-2 text-lg font-bold text-slate-900">
            {stats.calendarConnected ? "Connected" : "Ready (Phase 4)"}
          </p>
          <p className="mt-1 text-xs text-slate-500">Two-way sync & Meet links</p>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Upcoming Appointments</h2>
              <p className="text-xs text-slate-500">Next scheduled visitor sessions</p>
            </div>
            <PendingLink
              href="/dashboard/bookings"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:underline"
            >
              <span>Manage all →</span>
            </PendingLink>
          </div>

          {upcomingBookings.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              No upcoming bookings yet. Share your booking page or embed it on your site!
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {upcomingBookings.map((b) => (
                <div key={b.id} className="py-3 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {b.visitorName} · <span className="font-normal">{b.eventTitle}</span>
                    </p>
                    <p className="text-xs text-slate-500">{b.visitorEmail}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-medium text-slate-800">
                      {b.startUtc.toISOString().replace("T", " ").slice(0, 16)} UTC
                    </p>
                    <span className="inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                      {b.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-xs">
          <h2 className="text-sm font-semibold text-slate-900">Quick Setup Actions</h2>
          <div className="space-y-2.5 text-sm">
            <PendingLink
              href="/dashboard/event-types"
              className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 hover:bg-slate-50 tws-card-interactive"
            >
              <div>
                <p className="font-semibold text-slate-900">1. Configure Event Types</p>
                <p className="text-xs text-slate-500">Durations, buffers, intake questions</p>
              </div>
            </PendingLink>
            <PendingLink
              href="/dashboard/availability"
              className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 hover:bg-slate-50 tws-card-interactive"
            >
              <div>
                <p className="font-semibold text-slate-900">2. Set Weekly Availability</p>
                <p className="text-xs text-slate-500">Working hours & holiday overrides</p>
              </div>
            </PendingLink>
            <PendingLink
              href="/dashboard/booking-pages"
              className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 hover:bg-slate-50 tws-card-interactive"
            >
              <div>
                <p className="font-semibold text-slate-900">3. Grab Booking Link & Embed</p>
                <p className="text-xs text-slate-500">Inline iframe, popup, floating button</p>
              </div>
            </PendingLink>
          </div>
        </div>
      </div>
    </DashboardShell>
  );
}
