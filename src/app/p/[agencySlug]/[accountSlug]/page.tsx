import { Calendar, Clock, MapPin } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { CSSProperties } from "react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { prisma } from "@/lib/db";
import { getRequestTenant } from "@/lib/request-tenant";
import { resolveTenantByAgencySlug } from "@/lib/tenant-resolver";

export default async function PathAgencyAccountProfilePage({
  params,
}: {
  params: Promise<{ agencySlug: string; accountSlug: string }>;
}) {
  const [{ agencySlug, accountSlug }, hostTenant] = await Promise.all([
    params,
    getRequestTenant(),
  ]);

  const tenant = await resolveTenantByAgencySlug(agencySlug, hostTenant.resolvedHost);
  if (!tenant || !tenant.agencyId) {
    notFound();
  }

  const account = await prisma.account.findFirst({
    where: {
      agencyId: tenant.agencyId,
      slug: accountSlug,
      status: "ACTIVE",
    },
    include: {
      eventTypes: {
        where: { isActive: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!account) {
    notFound();
  }

  const showPoweredBy = tenant.whitelabelMode === "POWERED_BY_TWS";
  const themeVars = {
    "--brand-primary": tenant.branding.primaryColor,
    "--brand-accent": tenant.branding.accentColor,
  } as CSSProperties;

  return (
    <div className="min-h-screen bg-slate-50 py-12 px-4 relative" style={themeVars}>
      <div className="fixed top-4 right-4">
        <ThemeToggle />
      </div>
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs">
          <div
            className="mx-auto h-12 w-12 rounded-xl flex items-center justify-center text-white mb-3"
            style={{ backgroundColor: "var(--brand-primary)" }}
          >
            <Calendar className="h-6 w-6" />
          </div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            {tenant.branding.brandName}
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">{account.name}</h1>
          {account.bio ? (
            <p className="mt-2 text-sm text-slate-600 max-w-xl mx-auto">{account.bio}</p>
          ) : (
            <p className="mt-2 text-sm text-slate-500">
              Select an appointment type below to schedule your time.
            </p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {account.eventTypes.length === 0 ? (
            <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              No active booking pages available right now.
            </div>
          ) : (
            account.eventTypes.map((ev) => (
              <Link
                key={ev.id}
                href={`/p/${agencySlug}/${account.slug}/${ev.slug}`}
                className="group rounded-xl border border-slate-200 bg-white p-5 hover:border-slate-400 transition shadow-xs flex flex-col justify-between"
              >
                <div>
                  <h2 className="text-base font-bold text-slate-900 group-hover:underline">
                    {ev.title}
                  </h2>
                  {ev.description ? (
                    <p className="mt-1.5 text-xs text-slate-600 line-clamp-2">{ev.description}</p>
                  ) : null}
                </div>
                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center gap-4 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" />
                    {ev.durationMinutes} min
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" />
                    {ev.locationType.replace("_", " ")}
                  </span>
                </div>
              </Link>
            ))
          )}
        </div>

        {showPoweredBy ? (
          <p className="text-center text-xs text-slate-400">Powered by TWS Calendar</p>
        ) : null}
      </div>
    </div>
  );
}
