import { DashboardShell } from "@/components/DashboardShell";
import { requirePageSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getRequestTenant } from "@/lib/request-tenant";
import { SUPERMAN_NAV_ITEMS } from "@/lib/superman-nav";
import { ROLE_GROUPS } from "@/lib/tenant-scope";

export default async function SuperManAuditLogsPage() {
  const [session, tenant] = await Promise.all([
    requirePageSession(ROLE_GROUPS.SUPER_ADMIN),
    getRequestTenant(),
  ]);

  let logs: Array<{
    id: string;
    action: string;
    createdAt: Date;
    metadataJson: unknown;
    actor: { name: string; email: string; role: string };
    impersonator: { email: string } | null;
    agency: { name: string } | null;
    account: { name: string } | null;
  }> = [];

  try {
    logs = await prisma.auditLog.findMany({
      take: 100,
      orderBy: { createdAt: "desc" },
      include: {
        actor: { select: { name: true, email: true, role: true } },
        impersonator: { select: { email: true } },
        agency: { select: { name: true } },
        account: { select: { name: true } },
      },
    });
  } catch {
    // Graceful empty state if DB is offline
  }

  return (
    <DashboardShell
      portalTitle="SuperMan Admin — Audit Logs"
      portalSubtitle="Platform security trail covering provisioning, commercial rules & impersonation"
      navItems={SUPERMAN_NAV_ITEMS}
      session={session}
      tenant={tenant}
    >
      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">Action</th>
              <th className="px-4 py-3 font-medium">Actor</th>
              <th className="px-4 py-3 font-medium">Tenant Scope</th>
              <th className="px-4 py-3 font-medium">Details</th>
              <th className="px-4 py-3 font-medium">Timestamp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {logs.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                  No audit log entries recorded yet.
                </td>
              </tr>
            ) : (
              logs.map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900">
                    {log.action}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    <p className="font-medium text-slate-800">{log.actor.email}</p>
                    {log.impersonator ? (
                      <p className="text-amber-700">via {log.impersonator.email}</p>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {log.agency?.name ?? log.account?.name ?? "TWS Platform"}
                  </td>
                  <td className="px-4 py-3 text-xs font-mono text-slate-500 max-w-xs truncate">
                    {JSON.stringify(log.metadataJson)}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-400 whitespace-nowrap">
                    {log.createdAt.toISOString()}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </DashboardShell>
  );
}
