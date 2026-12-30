import { DashboardShell } from "@/components/DashboardShell";
import { PendingLink } from "@/components/NavigationProgress";
import { requirePageSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatMoney } from "@/lib/format";
import { getRequestTenant } from "@/lib/request-tenant";
import { SUPERMAN_NAV_ITEMS } from "@/lib/superman-nav";
import { ROLE_GROUPS } from "@/lib/tenant-scope";

export default async function SuperManPage() {
  const [session, tenant] = await Promise.all([
    requirePageSession(ROLE_GROUPS.SUPER_ADMIN),
    getRequestTenant(),
  ]);

  let dbError = false;
  let kpis = {
    totalAgencies: 0,
    activeAgencies: 0,
    agencyCustomerCount: 0,
    totalDirectCustomers: 0,
    activeDirectCustomers: 0,
    totalUsers: 0,
    totalBookings: 0,
    agencyMrrCents: 0,
    directMrrCents: 0,
  };
  let agencies: Array<{
    id: string;
    name: string;
    slug: string;
    status: string;
    whitelabelMode: string;
    planName: string;
    customerCount: number;
    bookingCount: number;
  }> = [];
  let recentLogs: Array<{
    id: string;
    action: string;
    createdAt: Date;
    actorEmail: string;
    targetLabel: string;
  }> = [];

  try {
    const [rawAgencies, directAccounts, agencyCustomerCount, totalUsers, totalBookings, logs] =
      await Promise.all([
        prisma.agency.findMany({
          include: {
            plan: { select: { name: true, priceMonthlyCents: true } },
            _count: { select: { accounts: true, bookings: true } },
          },
          orderBy: { createdAt: "desc" },
          take: 8,
        }),
        prisma.account.findMany({
          where: { agencyId: null },
          include: { plan: { select: { priceMonthlyCents: true } } },
        }),
        prisma.account.count({ where: { agencyId: { not: null } } }),
        prisma.user.count(),
        prisma.booking.count(),
        prisma.auditLog.findMany({
          take: 8,
          orderBy: { createdAt: "desc" },
          include: {
            actor: { select: { email: true } },
            agency: { select: { name: true } },
            account: { select: { name: true } },
          },
        }),
      ]);

    const agencyMrrCents = rawAgencies
      .filter((a) => a.status === "ACTIVE" && a.plan)
      .reduce((sum, a) => sum + (a.plan?.priceMonthlyCents ?? 0), 0);
    const directMrrCents = directAccounts
      .filter((d) => d.status === "ACTIVE" && d.plan)
      .reduce((sum, d) => sum + (d.plan?.priceMonthlyCents ?? 0), 0);

    kpis = {
      totalAgencies: rawAgencies.length,
      activeAgencies: rawAgencies.filter((a) => a.status === "ACTIVE").length,
      agencyCustomerCount,
      totalDirectCustomers: directAccounts.length,
      activeDirectCustomers: directAccounts.filter((d) => d.status === "ACTIVE").length,
      totalUsers,
      totalBookings,
      agencyMrrCents,
      directMrrCents,
    };

    agencies = rawAgencies.map((a) => ({
      id: a.id,
      name: a.name,
      slug: a.slug,
      status: a.status,
      whitelabelMode: a.whitelabelMode,
      planName: a.plan?.name ?? "Unassigned",
      customerCount: a._count.accounts,
      bookingCount: a._count.bookings,
    }));

    recentLogs = logs.map((l) => ({
      id: l.id,
      action: l.action,
      createdAt: l.createdAt,
      actorEmail: l.actor.email,
      targetLabel: l.agency?.name ?? l.account?.name ?? "Platform",
    }));
  } catch {
    dbError = true;
  }

  const totalMrrCents = kpis.agencyMrrCents + kpis.directMrrCents;

  return (
    <DashboardShell
      portalTitle="SuperMan Admin"
      portalSubtitle="TWS master control plane — agencies, direct accounts, pricing & platform telemetry"
      navItems={SUPERMAN_NAV_ITEMS}
      session={session}
      tenant={tenant}
    >
      {dbError ? (
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          PostgreSQL connection is not configured yet. Configure <code>DATABASE_URL</code> in{" "}
          <code>.env</code> and run <code>npm run db:push && npm run db:seed</code> to load live
          platform metrics.
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 tws-card-interactive">
          <p className="text-xs font-medium text-slate-500">Agencies (Active / Total)</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {kpis.activeAgencies} / {kpis.totalAgencies}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {kpis.agencyCustomerCount} reseller customer accounts
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 tws-card-interactive">
          <p className="text-xs font-medium text-slate-500">Direct Customers</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {kpis.activeDirectCustomers} / {kpis.totalDirectCustomers}
          </p>
          <p className="mt-1 text-xs text-slate-500">B2B accounts under TWS</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 tws-card-interactive">
          <p className="text-xs font-medium text-slate-500">Total Users & Bookings</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">{kpis.totalUsers}</p>
          <p className="mt-1 text-xs text-slate-500">{kpis.totalBookings} total bookings</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 tws-card-interactive">
          <p className="text-xs font-medium text-slate-500">Estimated Monthly MRR</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">{formatMoney(totalMrrCents)}</p>
          <p className="mt-1 text-xs text-slate-500">
            Agencies {formatMoney(kpis.agencyMrrCents)} · Direct {formatMoney(kpis.directMrrCents)}
          </p>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">White-Label Agencies</h2>
              <p className="text-xs text-slate-500">Recent reseller workspaces & usage</p>
            </div>
            <PendingLink
              href="/superman/agencies"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:underline"
            >
              <span>Manage all →</span>
            </PendingLink>
          </div>

          {agencies.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">No agencies found yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="pb-2 font-medium">Agency</th>
                    <th className="pb-2 font-medium">Plan</th>
                    <th className="pb-2 font-medium">White-Label</th>
                    <th className="pb-2 font-medium">Customers</th>
                    <th className="pb-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {agencies.map((agency) => (
                    <tr key={agency.id}>
                      <td className="py-2.5">
                        <p className="font-medium text-slate-900">{agency.name}</p>
                        <p className="text-xs text-slate-400">{agency.slug}</p>
                      </td>
                      <td className="py-2.5 text-xs text-slate-600">{agency.planName}</td>
                      <td className="py-2.5 text-xs text-slate-600">{agency.whitelabelMode}</td>
                      <td className="py-2.5 text-xs text-slate-600">{agency.customerCount}</td>
                      <td className="py-2.5">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${
                            agency.status === "ACTIVE"
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-red-50 text-red-700"
                          }`}
                        >
                          {agency.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Recent Audit Trail</h2>
              <p className="text-xs text-slate-500">Platform & impersonation events</p>
            </div>
            <PendingLink
              href="/superman/audit-logs"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:underline"
            >
              <span>View all →</span>
            </PendingLink>
          </div>

          {recentLogs.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">No audit events recorded.</p>
          ) : (
            <ul className="space-y-3">
              {recentLogs.map((log) => (
                <li key={log.id} className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800">{log.action}</span>
                    <span className="text-[11px] text-slate-400">{log.targetLabel}</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 truncate">{log.actorEmail}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </DashboardShell>
  );
}
