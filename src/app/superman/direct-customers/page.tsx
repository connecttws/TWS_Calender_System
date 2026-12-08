import { DashboardShell } from "@/components/DashboardShell";
import {
  DirectCustomersManager,
  type DirectCustomerRow,
  type DirectPlanOption,
} from "@/components/superman/DirectCustomersManager";
import { requirePageSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getRequestTenant } from "@/lib/request-tenant";
import { SUPERMAN_NAV_ITEMS } from "@/lib/superman-nav";
import { ROLE_GROUPS } from "@/lib/tenant-scope";

export default async function SuperManDirectCustomersPage() {
  const [session, tenant] = await Promise.all([
    requirePageSession(ROLE_GROUPS.SUPER_ADMIN),
    getRequestTenant(),
  ]);

  let accounts: DirectCustomerRow[] = [];
  let plans: DirectPlanOption[] = [];

  try {
    const [rawAccounts, rawPlans] = await Promise.all([
      prisma.account.findMany({
        where: { agencyId: null },
        include: {
          plan: {
            select: { id: true, name: true, priceMonthlyCents: true, currency: true },
          },
          _count: { select: { eventTypes: true, bookings: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.plan.findMany({
        where: { scope: "PLATFORM_DIRECT", isActive: true },
        select: { id: true, name: true, priceMonthlyCents: true, currency: true },
        orderBy: { priceMonthlyCents: "asc" },
      }),
    ]);

    accounts = rawAccounts;
    plans = rawPlans;
  } catch {
    // Graceful empty state if DB is offline
  }

  return (
    <DashboardShell
      portalTitle="SuperMan Admin — Direct Customers"
      portalSubtitle="Manage individual B2B accounts subscribed directly to TWS Calendar"
      navItems={SUPERMAN_NAV_ITEMS}
      session={session}
      tenant={tenant}
    >
      <DirectCustomersManager initialAccounts={accounts} plans={plans} />
    </DashboardShell>
  );
}
