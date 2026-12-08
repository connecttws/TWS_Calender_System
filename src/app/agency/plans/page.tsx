import { DashboardShell } from "@/components/DashboardShell";
import {
  AgencyPlansManager,
  type AgencyCustomerPlanRow,
} from "@/components/agency/AgencyPlansManager";
import { AGENCY_NAV_ITEMS } from "@/lib/agency-nav";
import { requirePageSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getRequestTenant } from "@/lib/request-tenant";
import { ROLE_GROUPS } from "@/lib/tenant-scope";

export default async function AgencyPlansPage() {
  const [session, tenant] = await Promise.all([
    requirePageSession(ROLE_GROUPS.AGENCY),
    getRequestTenant(),
  ]);

  let plans: AgencyCustomerPlanRow[] = [];
  let minFloorCents = 0;

  if (session.agencyId) {
    try {
      const [agency, rawPlans] = await Promise.all([
        prisma.agency.findUnique({
          where: { id: session.agencyId },
          select: { commercialRulesJson: true },
        }),
        prisma.plan.findMany({
          where: { scope: "AGENCY_CUSTOMER", agencyId: session.agencyId },
          include: { _count: { select: { accounts: true } } },
          orderBy: { priceMonthlyCents: "asc" },
        }),
      ]);

      const rules = (agency?.commercialRulesJson ?? {}) as {
        minCustomerMonthlyPriceCents?: number;
      };
      minFloorCents = rules.minCustomerMonthlyPriceCents ?? 0;
      plans = rawPlans.map((p) => ({
        ...p,
        limitsJson: (p.limitsJson ?? {}) as AgencyCustomerPlanRow["limitsJson"],
      }));
    } catch {
      // Graceful fallback
    }
  }

  return (
    <DashboardShell
      portalTitle="Agency Admin — Customer Pricing"
      portalSubtitle="Set retail subscription tiers for your clients within TWS commercial guardrails"
      navItems={AGENCY_NAV_ITEMS}
      session={session}
      tenant={tenant}
    >
      <AgencyPlansManager initialPlans={plans} minFloorCents={minFloorCents} />
    </DashboardShell>
  );
}
