import { DashboardShell } from "@/components/DashboardShell";
import { AnalyticsView } from "@/components/analytics/AnalyticsView";
import { AGENCY_NAV_ITEMS } from "@/lib/agency-nav";
import { computeBookingMetrics, getAgencyAnalytics } from "@/lib/analytics";
import { requirePageSession } from "@/lib/auth";
import { getRequestTenant } from "@/lib/request-tenant";
import { ROLE_GROUPS } from "@/lib/tenant-scope";

export default async function AgencyAnalyticsPage() {
  const [session, tenant] = await Promise.all([
    requirePageSession(ROLE_GROUPS.AGENCY),
    getRequestTenant(),
  ]);

  let data = {
    metrics: computeBookingMetrics([]),
    breakdown: [] as Array<{ label: string; sublabel: string; count: number }>,
  };

  if (session.agencyId) {
    try {
      data = await getAgencyAnalytics(session.agencyId);
    } catch {
      // Graceful fallback
    }
  }

  return (
    <DashboardShell
      portalTitle="Agency Admin — Analytics"
      portalSubtitle="Monitor booking volume, cancellation rate, and client adoption"
      navItems={AGENCY_NAV_ITEMS}
      session={session}
      tenant={tenant}
    >
      <AnalyticsView
        metrics={data.metrics}
        breakdown={data.breakdown}
        breakdownTitle="Top Customers by Bookings"
      />
    </DashboardShell>
  );
}
