import { PortalLoadingSkeleton } from "@/components/DashboardSkeleton";
import { AGENCY_NAV_ITEMS } from "@/lib/agency-nav";

export default function AgencyLoading() {
  return <PortalLoadingSkeleton portalLabel="AGENCY RESELLER" navItems={AGENCY_NAV_ITEMS} />;
}
