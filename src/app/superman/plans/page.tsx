import { DashboardShell } from "@/components/DashboardShell";
import { PlansManager, type PlanRow } from "@/components/superman/PlansManager";
import { requirePageSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getRequestTenant } from "@/lib/request-tenant";
import { SUPERMAN_NAV_ITEMS } from "@/lib/superman-nav";
import { ROLE_GROUPS } from "@/lib/tenant-scope";

export default async function SuperManPlansPage() {
  const [session, tenant] = await Promise.all([
    requirePageSession(ROLE_GROUPS.SUPER_ADMIN),
    getRequestTenant(),
  ]);

  let plans: PlanRow[] = [];
  try {
    const rawPlans = await prisma.plan.findMany({
      where: { scope: { in: ["PLATFORM_AGENCY", "PLATFORM_DIRECT"] } },
      include: { _count: { select: { agencies: true, accounts: true } } },
      orderBy: [{ scope: "asc" }, { priceMonthlyCents: "asc" }],
    });
    plans = rawPlans.map((p) => ({
      ...p,
      scope: p.scope as "PLATFORM_AGENCY" | "PLATFORM_DIRECT",
      limitsJson: (p.limitsJson ?? {}) as PlanRow["limitsJson"],
    }));
  } catch {
    // Graceful empty state if DB is offline
  }

  return (
    <DashboardShell
      portalTitle="SuperMan Admin — Plans & Rules"
      portalSubtitle="Configure agency reseller pricing tiers and direct customer plans"
      navItems={SUPERMAN_NAV_ITEMS}
      session={session}
      tenant={tenant}
    >
      <PlansManager initialPlans={plans} />
    </DashboardShell>
  );
}
