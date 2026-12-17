import { PortalLoadingSkeleton } from "@/components/DashboardSkeleton";
import { SUPERMAN_NAV_ITEMS } from "@/lib/superman-nav";

export default function SuperManLoading() {
  return <PortalLoadingSkeleton portalLabel="SUPERMAN CONSOLE" navItems={SUPERMAN_NAV_ITEMS} />;
}
