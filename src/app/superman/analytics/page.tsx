import { DashboardShell } from "@/components/DashboardShell";
import { AnalyticsView } from "@/components/analytics/AnalyticsView";
import { computeBookingMetrics, getSuperManAnalytics } from "@/lib/analytics";
import { requirePageSession } from "@/lib/auth";
import { getRequestTenant } from "@/lib/request-tenant";
import { SUPERMAN_NAV_ITEMS } from "@/lib/superman-nav";
import { ROLE_GROUPS } from "@/lib/tenant-scope";

export default async function SuperManAnalyticsPage() {
  const [session, tenant] = await Promise.all([
    requirePageSession(ROLE_GROUPS.SUPER_ADMIN),
    getRequestTenant(),
  ]);

  let data = {
    metrics: computeBookingMetrics([]),
    channelSplit: { agencyBookings: 0, directBookings: 0 },
    breakdown: [] as Array<{ label: string; sublabel: string; count: number }>,
  };

  try {
    data = await getSuperManAnalytics();
  } catch {
    // Graceful fallback
  }

  return (
    <DashboardShell
      portalTitle="SuperMan Admin — Analytics"
      portalSubtitle="Cross-tier platform booking trends, B2B2B vs B2B split & top agencies"
      navItems={SUPERMAN_NAV_ITEMS}
      session={session}
      tenant={tenant}
    >
      <AnalyticsView
        metrics={data.metrics}
        breakdown={data.breakdown}
        breakdownTitle="Top Agencies by Bookings"
        channelSplit={data.channelSplit}
      />
    </DashboardShell>
  );
}
