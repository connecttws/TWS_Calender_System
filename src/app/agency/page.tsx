import { DashboardShell } from "@/components/DashboardShell";
import { PendingLink } from "@/components/NavigationProgress";
import { AGENCY_NAV_ITEMS } from "@/lib/agency-nav";
import { requirePageSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatMoney } from "@/lib/format";
import { getRequestTenant } from "@/lib/request-tenant";
import { ROLE_GROUPS } from "@/lib/tenant-scope";

export default async function AgencyPage() {
  const [session, tenant] = await Promise.all([
    requirePageSession(ROLE_GROUPS.AGENCY),
    getRequestTenant(),
  ]);

  let agencyInfo: {
    name: string;
    slug: string;
    whitelabelMode: string;
    customDomain: string | null;
    domainVerified: boolean;
    maxCustomers: number | null;
    minFloorCents: number;
  } = {
    name: tenant.branding.brandName,
    slug: tenant.agencySlug ?? "agency",
    whitelabelMode: tenant.whitelabelMode,
    customDomain: null,
    domainVerified: false,
    maxCustomers: null,
    minFloorCents: 0,
  };

  let customers: Array<{
    id: string;
    name: string;
    slug: string;
    ownerEmail: string;
    status: string;
    subscriptionStatus: string;
    planName: string;
    bookingsCount: number;
    eventTypesCount: number;
  }> = [];

  let totalBookings = 0;
  let activeEventTypes = 0;
  let customerMrrCents = 0;

  if (session.agencyId) {
    try {
      const [agency, rawAccounts, bookingCount, eventCount] = await Promise.all([
        prisma.agency.findUnique({
          where: { id: session.agencyId },
          include: { plan: { select: { limitsJson: true } } },
        }),
        prisma.account.findMany({
          where: { agencyId: session.agencyId },
          include: {
            plan: { select: { name: true, priceMonthlyCents: true } },
            _count: { select: { bookings: true, eventTypes: true } },
          },
          orderBy: { createdAt: "desc" },
        }),
        prisma.booking.count({ where: { agencyId: session.agencyId } }),
        prisma.eventType.count({
          where: { account: { agencyId: session.agencyId }, isActive: true },
        }),
      ]);

      if (agency) {
        const rules = (agency.commercialRulesJson ?? {}) as {
          maxCustomers?: number;
          minCustomerMonthlyPriceCents?: number;
        };
        const planLimits = (agency.plan?.limitsJson ?? {}) as { maxCustomers?: number };
        agencyInfo = {
          name: agency.name,
          slug: agency.slug,
          whitelabelMode: agency.whitelabelMode,
          customDomain: agency.customDomain,
          domainVerified: agency.domainVerified,
          maxCustomers: rules.maxCustomers ?? planLimits.maxCustomers ?? null,
          minFloorCents: rules.minCustomerMonthlyPriceCents ?? 0,
        };
      }

      customers = rawAccounts.map((acc) => ({
        id: acc.id,
        name: acc.name,
        slug: acc.slug,
        ownerEmail: acc.ownerEmail,
        status: acc.status,
        subscriptionStatus: acc.subscriptionStatus,
        planName: acc.plan?.name ?? "Custom / Unassigned",
        bookingsCount: acc._count.bookings,
        eventTypesCount: acc._count.eventTypes,
      }));

      customerMrrCents = rawAccounts
        .filter((a) => a.status === "ACTIVE" && a.plan)
        .reduce((sum, a) => sum + (a.plan?.priceMonthlyCents ?? 0), 0);

      totalBookings = bookingCount;
      activeEventTypes = eventCount;
    } catch {
      // Graceful fallback
    }
  }

  const activeCustomers = customers.filter((c) => c.status === "ACTIVE").length;

  return (
    <DashboardShell
      portalTitle="Agency Admin"
      portalSubtitle="White-label reseller portal — manage your branding, domains, and customer accounts"
      navItems={AGENCY_NAV_ITEMS}
      session={session}
      tenant={tenant}
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 tws-card-interactive">
          <p className="text-xs font-medium text-slate-500">Customers (Active / Total)</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {activeCustomers} / {customers.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {agencyInfo.maxCustomers ? `Cap: ${agencyInfo.maxCustomers} customers` : "Unlimited cap"}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 tws-card-interactive">
          <p className="text-xs font-medium text-slate-500">Customer Bookings</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">{totalBookings}</p>
          <p className="mt-1 text-xs text-slate-500">{activeEventTypes} active booking pages</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 tws-card-interactive">
          <p className="text-xs font-medium text-slate-500">Reseller Customer MRR</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">{formatMoney(customerMrrCents)}</p>
          <p className="mt-1 text-xs text-slate-500">
            Min price floor: {formatMoney(agencyInfo.minFloorCents)}/mo
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 tws-card-interactive">
          <p className="text-xs font-medium text-slate-500">White-Label & Domain</p>
          <p className="mt-2 text-base font-bold text-slate-900">{agencyInfo.whitelabelMode}</p>
          <p className="mt-1 text-xs font-mono text-slate-500 truncate">
            {agencyInfo.customDomain
              ? `${agencyInfo.customDomain} (${agencyInfo.domainVerified ? "Verified" : "Pending"})`
              : `${agencyInfo.slug}.twscalendar.com`}
          </p>
        </div>
      </div>

      <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Your Customer Workspaces</h2>
            <p className="text-xs text-slate-500">
              Monitor bookings, subscription plans, and active booking pages.
            </p>
          </div>
          <PendingLink
            href="/agency/customers"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:underline"
          >
            <span>Manage customers →</span>
          </PendingLink>
        </div>

        {customers.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">
            No customer accounts yet. Add your first customer in the Customers tab.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="pb-2 font-medium">Customer</th>
                  <th className="pb-2 font-medium">Plan</th>
                  <th className="pb-2 font-medium">Usage</th>
                  <th className="pb-2 font-medium">Subscription</th>
                  <th className="pb-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {customers.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2.5">
                      <p className="font-medium text-slate-900">{c.name}</p>
                      <p className="text-xs text-slate-400">
                        /{c.slug} · {c.ownerEmail}
                      </p>
                    </td>
                    <td className="py-2.5 text-xs text-slate-600">{c.planName}</td>
                    <td className="py-2.5 text-xs text-slate-600">
                      {c.eventTypesCount} pages · {c.bookingsCount} bookings
                    </td>
                    <td className="py-2.5 text-xs text-slate-600">{c.subscriptionStatus}</td>
                    <td className="py-2.5">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          c.status === "ACTIVE"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-red-50 text-red-700"
                        }`}
                      >
                        {c.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </DashboardShell>
  );
}
