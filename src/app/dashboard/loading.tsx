import { PortalLoadingSkeleton } from "@/components/DashboardSkeleton";
import { CUSTOMER_NAV_ITEMS } from "@/lib/customer-nav";

export default function CustomerDashboardLoading() {
  return <PortalLoadingSkeleton portalLabel="WORKSPACE PORTAL" navItems={CUSTOMER_NAV_ITEMS} />;
}
