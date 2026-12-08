import { DashboardShell } from "@/components/DashboardShell";
import {
  AgencyCustomersManager,
  type AgencyCustomerPlanOption,
  type AgencyCustomerRow,
} from "@/components/agency/AgencyCustomersManager";
import { AGENCY_NAV_ITEMS } from "@/lib/agency-nav";
import { requirePageSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getRequestTenant } from "@/lib/request-tenant";
import { ROLE_GROUPS } from "@/lib/tenant-scope";

export default async function AgencyCustomersPage() {
  const [session, tenant] = await Promise.all([
    requirePageSession(ROLE_GROUPS.AGENCY),
    getRequestTenant(),
  ]);

  let accounts: AgencyCustomerRow[] = [];
  let plans: AgencyCustomerPlanOption[] = [];
  let maxCustomers: number | null = null;

  if (session.agencyId) {
    try {
      const [agency, rawAccounts, rawPlans] = await Promise.all([
        prisma.agency.findUnique({
          where: { id: session.agencyId },
          include: { plan: { select: { limitsJson: true } } },
        }),
        prisma.account.findMany({
          where: { agencyId: session.agencyId },
          include: {
            plan: {
              select: { id: true, name: true, priceMonthlyCents: true, currency: true },
            },
            _count: { select: { eventTypes: true, bookings: true } },
          },
          orderBy: { createdAt: "desc" },
        }),
        prisma.plan.findMany({
          where: {
            scope: "AGENCY_CUSTOMER",
            agencyId: session.agencyId,
            isActive: true,
          },
          select: { id: true, name: true, priceMonthlyCents: true, currency: true },
          orderBy: { priceMonthlyCents: "asc" },
        }),
      ]);

      const rules = (agency?.commercialRulesJson ?? {}) as { maxCustomers?: number };
      const planLimits = (agency?.plan?.limitsJson ?? {}) as { maxCustomers?: number };
      maxCustomers = rules.maxCustomers ?? planLimits.maxCustomers ?? null;
      accounts = rawAccounts;
      plans = rawPlans;
    } catch {
      // Graceful fallback
    }
  }

  return (
    <DashboardShell
      portalTitle="Agency Admin — Customers"
      portalSubtitle="Create, activate, suspend, and manage subscriptions for your client accounts"
      navItems={AGENCY_NAV_ITEMS}
      session={session}
      tenant={tenant}
    >
      <AgencyCustomersManager
        initialAccounts={accounts}
        plans={plans}
        maxCustomers={maxCustomers}
      />
    </DashboardShell>
  );
}
