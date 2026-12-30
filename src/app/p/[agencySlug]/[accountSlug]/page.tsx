import { Calendar, Clock, MapPin } from "lucide-react";
import { notFound } from "next/navigation";
import type { CSSProperties } from "react";
import { PendingLink } from "@/components/NavigationProgress";
import { PublicLightTheme } from "@/components/PublicLightTheme";
import { TwsLogo } from "@/components/TwsLogo";
import { PoweredByBadge } from "@/components/public/PoweredByBadge";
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

  const showPoweredBy = true;
  const showTwsLogo = !tenant.branding.logoUrl && tenant.whitelabelMode !== "FULL";
  const themeVars = {
    "--brand-primary": tenant.branding.primaryColor,
    "--brand-accent": tenant.branding.accentColor,
    colorScheme: "light",
  } as CSSProperties;

  return (
    <div
      className="min-h-screen bg-slate-50 text-slate-900 py-12 px-4 relative overflow-hidden"
      style={themeVars}
    >
      <div
        className="pointer-events-none absolute -top-28 left-1/2 -translate-x-1/2 h-80 w-[34rem] rounded-full opacity-15 blur-3xl"
        style={{ backgroundColor: "var(--brand-primary)" }}
      />
      <PublicLightTheme />
      <div className="max-w-3xl mx-auto space-y-6 relative z-10">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center tws-elevated-card">
          {tenant.branding.logoUrl ? (
            <TwsLogo
              logoUrl={tenant.branding.logoUrl}
              brandName={tenant.branding.brandName}
              size="md"
              className="mx-auto mb-3"
            />
          ) : showTwsLogo ? (
            <TwsLogo brandName={tenant.branding.brandName} size="md" className="mx-auto mb-3" />
          ) : (
            <div
              className="mx-auto h-12 w-12 rounded-xl flex items-center justify-center text-white mb-3 shadow-xs"
              style={{ backgroundColor: "var(--brand-primary)" }}
            >
              <Calendar className="h-6 w-6" />
            </div>
          )}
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
              <PendingLink
                key={ev.id}
                href={`/p/${agencySlug}/${account.slug}/${ev.slug}`}
                className="group rounded-2xl border border-slate-200 bg-white p-5 hover:border-slate-300 tws-card-interactive flex flex-col justify-between"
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
              </PendingLink>
            ))
          )}
        </div>

        {showPoweredBy ? <PoweredByBadge variant="standalone" /> : null}
      </div>
    </div>
  );
}
