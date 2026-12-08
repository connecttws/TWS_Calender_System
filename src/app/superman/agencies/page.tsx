import { DashboardShell } from "@/components/DashboardShell";
import {
  AgenciesManager,
  type AgencyPlanOption,
  type AgencyRow,
} from "@/components/superman/AgenciesManager";
import { requirePageSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getRequestTenant } from "@/lib/request-tenant";
import { SUPERMAN_NAV_ITEMS } from "@/lib/superman-nav";
import { ROLE_GROUPS } from "@/lib/tenant-scope";

export default async function SuperManAgenciesPage() {
  const [session, tenant] = await Promise.all([
    requirePageSession(ROLE_GROUPS.SUPER_ADMIN),
    getRequestTenant(),
  ]);

  let agencies: AgencyRow[] = [];
  let plans: AgencyPlanOption[] = [];

  try {
    const [rawAgencies, rawPlans] = await Promise.all([
      prisma.agency.findMany({
        include: {
          plan: {
            select: {
              id: true,
              name: true,
              priceMonthlyCents: true,
              currency: true,
              allowsFullWhitelabel: true,
            },
          },
          users: {
            where: { role: "AGENCY_ADMIN" },
            select: { id: true, name: true, email: true },
            take: 1,
          },
          _count: { select: { accounts: true, bookings: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.plan.findMany({
        where: { scope: "PLATFORM_AGENCY", isActive: true },
        select: {
          id: true,
          name: true,
          priceMonthlyCents: true,
          currency: true,
          allowsFullWhitelabel: true,
        },
        orderBy: { priceMonthlyCents: "asc" },
      }),
    ]);

    agencies = rawAgencies.map((a) => ({
      ...a,
      commercialRulesJson: (a.commercialRulesJson ?? {}) as AgencyRow["commercialRulesJson"],
    }));
    plans = rawPlans;
  } catch {
    // Graceful empty state if DB is offline
  }

  return (
    <DashboardShell
      portalTitle="SuperMan Admin — Agencies"
      portalSubtitle="Onboard white-label agencies, configure reseller commercial rules & domains"
      navItems={SUPERMAN_NAV_ITEMS}
      session={session}
      tenant={tenant}
    >
      <AgenciesManager initialAgencies={agencies} plans={plans} />
    </DashboardShell>
  );
}
