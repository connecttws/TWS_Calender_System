import { DashboardShell } from "@/components/DashboardShell";
import { AnalyticsView } from "@/components/analytics/AnalyticsView";
import { computeBookingMetrics, getCustomerAnalytics } from "@/lib/analytics";
import { requirePageSession } from "@/lib/auth";
import { CUSTOMER_NAV_ITEMS } from "@/lib/customer-nav";
import { getRequestTenant } from "@/lib/request-tenant";
import { ROLE_GROUPS } from "@/lib/tenant-scope";

export default async function DashboardAnalyticsPage() {
  const [session, tenant] = await Promise.all([
    requirePageSession(ROLE_GROUPS.CUSTOMER),
    getRequestTenant(),
  ]);

  let data = {
    metrics: computeBookingMetrics([]),
    breakdown: [] as Array<{ label: string; sublabel: string; count: number }>,
  };

  if (session.accountId) {
    try {
      data = await getCustomerAnalytics(session.accountId);
    } catch {
      // Graceful fallback
    }
  }

  return (
    <DashboardShell
      portalTitle="Individual Admin — Analytics"
      portalSubtitle="Review booking volume, peak hours, and event type performance"
      navItems={CUSTOMER_NAV_ITEMS}
      session={session}
      tenant={tenant}
    >
      <AnalyticsView
        metrics={data.metrics}
        breakdown={data.breakdown}
        breakdownTitle="Bookings by Event Type"
      />
    </DashboardShell>
  );
}
