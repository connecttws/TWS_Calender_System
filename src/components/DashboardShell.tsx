import { Calendar, ShieldCheck, Building2, UserCheck, ExternalLink } from "lucide-react";
import { DashboardMobileNav } from "@/components/DashboardMobileNav";
import { ImpersonationBanner } from "@/components/ImpersonationBanner";
import { SidebarNav } from "@/components/SidebarNav";
import { SignOutButton } from "@/components/SignOutButton";
import { ThemeToggle } from "@/components/ThemeToggle";
import { TwsLogo } from "@/components/TwsLogo";
import { cacheGet, cacheSet, getShellBrandingVersion } from "@/lib/cache";
import { prisma } from "@/lib/db";
import type { ResolvedTenantContext, SessionPayload } from "@/types/tenant";

export interface NavItem {
  label: string;
  href: string;
  badge?: string;
}

interface DashboardShellProps {
  portalTitle: string;
  portalSubtitle: string;
  navItems: NavItem[];
  session: SessionPayload;
  tenant: ResolvedTenantContext;
  children: React.ReactNode;
}

function getRoleBadge(role: SessionPayload["role"]) {
  if (role === "SUPER_ADMIN") {
    return { label: "SuperMan Admin", Icon: ShieldCheck };
  }
  if (role === "AGENCY_ADMIN" || role === "AGENCY_STAFF") {
    return { label: "Agency Reseller", Icon: Building2 };
  }
  return { label: "Individual Workspace", Icon: UserCheck };
}

function formatAccountTypeLabel(
  rawAccountType: string | null | undefined,
  role: SessionPayload["role"]
): string {
  if (role === "SUPER_ADMIN") return "SUPERMAN CONSOLE";
  const acct = String(rawAccountType || "").trim().toLowerCase();
  switch (acct) {
    case "white_label_agency":
      return "WHITE-LABEL AGENCY";
    case "non_white_label_agency":
      return "NON-WHITE-LABEL AGENCY";
    case "agency_client":
      return "CLIENT WORKSPACE";
    case "agency_client_white_label":
      return "CLIENT ORG-ADMIN (SEMI WHITE-LABEL)";
    case "internal_tws":
      return "TWS INTERNAL";
    case "internal_client":
      return "TWS INTERNAL CLIENT";
    case "org_admin":
      return "ORG ADMIN";
    case "org_admin_white_label":
      return "ORG ADMIN (SEMI WHITE-LABEL)";
    case "direct_customer":
      return "DIRECT CUSTOMER";
    default:
      return role === "AGENCY_ADMIN" || role === "AGENCY_STAFF"
        ? "WHITE-LABEL AGENCY"
        : "ORG-ADMIN PORTAL";
  }
}

async function resolveSessionBranding(session: SessionPayload, tenant: ResolvedTenantContext) {
  const scopeKey = session.accountId
    ? `acc:${session.accountId}`
    : session.agencyId
      ? `ag:${session.agencyId}`
      : "platform";
  const brandVer = await getShellBrandingVersion(scopeKey);
  const cacheKey = `shell:brand:${session.role}:${scopeKey}:${tenant.resolvedHost}:v${brandVer}`;
  const cached = await cacheGet<{
    brandName: string;
    logoUrl: string | null;
    primaryColor: string;
    whitelabelMode: ResolvedTenantContext["whitelabelMode"];
    accountTypeLabel: string;
  }>(cacheKey);
  if (cached) return cached;

  let brandName = tenant.branding.brandName;
  let logoUrl = tenant.branding.logoUrl;
  let primaryColor = tenant.branding.primaryColor;
  let whitelabelMode = tenant.whitelabelMode;
  let accountType: string | null = null;
  let externalOrgId: string | null = null;

  try {
    if (session.agencyId && !session.accountId) {
      const ag = await prisma.agency.findUnique({
        where: { id: session.agencyId },
        select: {
          name: true,
          accountType: true,
          whitelabelMode: true,
          brandingJson: true,
          externalOrganizationId: true,
        },
      });
      if (ag) {
        accountType = ag.accountType;
        externalOrgId = ag.externalOrganizationId;
        whitelabelMode = ag.whitelabelMode;
        const b = (ag.brandingJson && typeof ag.brandingJson === "object"
          ? (ag.brandingJson as Record<string, unknown>)
          : {}) as Record<string, unknown>;
        if (typeof b.brandName === "string" && b.brandName.trim()) {
          brandName = b.brandName.trim();
        } else if (tenant.scopeType === "PLATFORM") {
          brandName = ag.name;
        }
        if (typeof b.logoUrl === "string" && b.logoUrl.trim()) logoUrl = b.logoUrl.trim();
        if (typeof b.primaryColor === "string" && b.primaryColor.trim()) {
          primaryColor = b.primaryColor.trim();
        }
      }
    } else if (session.accountId) {
      const acc = await prisma.account.findUnique({
        where: { id: session.accountId },
        include: {
          agency: {
            select: { name: true, whitelabelMode: true, brandingJson: true },
          },
        },
      });
      if (acc) {
        accountType = acc.accountType;
        externalOrgId = acc.externalOrganizationId;
        if (acc.agency) {
          whitelabelMode = acc.agency.whitelabelMode;
          const b = (acc.agency.brandingJson && typeof acc.agency.brandingJson === "object"
            ? (acc.agency.brandingJson as Record<string, unknown>)
            : {}) as Record<string, unknown>;
          if (typeof b.brandName === "string" && b.brandName.trim()) {
            brandName = b.brandName.trim();
          }
          if (typeof b.logoUrl === "string" && b.logoUrl.trim()) logoUrl = b.logoUrl.trim();
          if (typeof b.primaryColor === "string" && b.primaryColor.trim()) {
            primaryColor = b.primaryColor.trim();
          }
        } else if (tenant.scopeType === "PLATFORM") {
          brandName = acc.name;
        }
      }
    }

    // Live 1-DB fallback sync from Control Plane public tables
    if (externalOrgId) {
      const cpRows = await prisma.$queryRawUnsafe<
        Array<{
          account_type: string | null;
          brand_name: string | null;
          logo_url: string | null;
          whitelabel_mode: string | null;
          primary_color: string | null;
        }>
      >(
        `SELECT o.account_type::text AS account_type, b.brand_name, b.logo_url, b.whitelabel_mode, b.primary_color
         FROM public.organizations o
         LEFT JOIN public.org_brandings b ON b.organization_id = o.id
         WHERE o.id = $1::uuid LIMIT 1`,
        externalOrgId
      ).catch(() => []);
      const cp = cpRows[0];
      if (cp) {
        if (cp.account_type) accountType = cp.account_type;
        if (cp.brand_name?.trim()) brandName = cp.brand_name.trim();
        if (cp.logo_url?.trim()) logoUrl = cp.logo_url.trim();
        if (cp.primary_color?.trim()) primaryColor = cp.primary_color.trim();
        if (cp.whitelabel_mode === "FULL") whitelabelMode = "FULL";
      }
    }
  } catch {
    // Non-fatal fallback to host-resolved branding
  }

  const resolvedBranding = {
    brandName,
    logoUrl,
    primaryColor,
    whitelabelMode,
    accountTypeLabel: formatAccountTypeLabel(accountType, session.role),
  };
  await cacheSet(cacheKey, resolvedBranding, 45);
  return resolvedBranding;
}

export async function DashboardShell({
  portalTitle,
  portalSubtitle,
  navItems,
  session,
  tenant,
  children,
}: DashboardShellProps) {
  const [{ label: roleLabel, Icon: RoleIcon }, brandCtx] = await Promise.all([
    Promise.resolve(getRoleBadge(session.role)),
    resolveSessionBranding(session, tenant),
  ]);
  const showPoweredBy =
    brandCtx.whitelabelMode !== "FULL" &&
    (tenant.scopeType === "PLATFORM" || brandCtx.whitelabelMode === "POWERED_BY_TWS");
  const useTwsDefaultLogo =
    !brandCtx.logoUrl && (brandCtx.whitelabelMode !== "FULL" || session.role === "SUPER_ADMIN");

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {session.impersonatedBy ? (
        <ImpersonationBanner actingAsEmail={session.email} actingAsRole={session.role} />
      ) : null}

      <div className="flex-1 flex">
        <aside className="tws-app-sidebar hidden lg:flex w-64 shrink-0 border-r border-slate-200 bg-white flex-col justify-between shadow-[4px_0_24px_-14px_rgba(15,23,42,0.12)] z-10">
          <div>
            <div className="px-4 py-4 border-b border-slate-200 flex items-center gap-3">
              {brandCtx.logoUrl ? (
                <TwsLogo logoUrl={brandCtx.logoUrl} brandName={brandCtx.brandName} size="sm" />
              ) : useTwsDefaultLogo ? (
                <TwsLogo brandName={brandCtx.brandName} size="sm" />
              ) : (
                <div
                  className="h-9 w-9 rounded-xl flex items-center justify-center text-white font-bold overflow-hidden shrink-0 shadow-xs"
                  style={{ backgroundColor: brandCtx.primaryColor || "var(--brand-primary)" }}
                >
                  <Calendar className="h-5 w-5" />
                </div>
              )}
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 truncate">
                  {brandCtx.brandName}
                </p>
                <p
                  className="text-[10px] font-bold tracking-wider uppercase truncate"
                  style={{ color: brandCtx.primaryColor || "var(--brand-primary)" }}
                >
                  {brandCtx.accountTypeLabel}
                </p>
              </div>
            </div>

            <SidebarNav items={navItems} />
          </div>

          <div className="p-4 border-t border-slate-200 space-y-3">
            {process.env.NEXT_PUBLIC_AGENCY_PORTAL_URL &&
            (showPoweredBy || session.role === "SUPER_ADMIN") ? (
              <a
                href={process.env.NEXT_PUBLIC_AGENCY_PORTAL_URL}
                className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 shadow-2xs transition"
              >
                <span>TWS Agency Portal</span>
                <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
              </a>
            ) : null}
            <div className="rounded-xl bg-slate-50 p-3 border border-slate-200 shadow-2xs">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
                <RoleIcon className="h-3.5 w-3.5 text-blue-600" />
                <span>{roleLabel}</span>
              </div>
              <p className="mt-1 text-sm font-semibold text-slate-900 truncate">{session.name}</p>
              <p className="text-xs text-slate-500 truncate">{session.email}</p>
            </div>
            {showPoweredBy ? (
              <div className="flex items-center justify-center gap-1.5 pt-0.5">
                <span className="text-[11px] text-slate-400">Powered by</span>
                <TwsLogo size="xs" />
              </div>
            ) : null}
          </div>
        </aside>

        <div className="flex-1 flex flex-col min-w-0">
          <header className="tws-app-header min-h-16 border-b border-slate-200 bg-white/90 dark:bg-slate-900/95 dark:border-slate-800 backdrop-blur-md px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3 sticky top-0 z-20 shadow-[0_1px_12px_-4px_rgba(15,23,42,0.06)]">
            <div className="flex items-center gap-3 min-w-0">
              <DashboardMobileNav
                brandName={brandCtx.brandName}
                logoUrl={brandCtx.logoUrl}
                useTwsDefaultLogo={useTwsDefaultLogo}
                primaryColor={brandCtx.primaryColor}
                accountTypeLabel={brandCtx.accountTypeLabel}
                navItems={navItems}
                userName={session.name}
                userEmail={session.email}
                roleLabel={roleLabel}
              />
              <div className="min-w-0">
                <h1 className="text-base font-semibold text-slate-900 truncate">{portalTitle}</h1>
                <p className="text-xs text-slate-500 truncate hidden sm:block">{portalSubtitle}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
              <span
                className="hidden sm:inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-bold tracking-wider uppercase border shadow-2xs"
                style={{
                  color: brandCtx.primaryColor || "var(--brand-primary)",
                  borderColor: "rgba(148, 163, 184, 0.35)",
                  backgroundColor: "rgba(37, 99, 235, 0.06)",
                }}
              >
                {brandCtx.accountTypeLabel}
              </span>
              <span className="hidden md:inline-flex items-center rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                Host: {tenant.resolvedHost}
              </span>
              <ThemeToggle />
              <SignOutButton />
            </div>
          </header>

          <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">{children}</main>
        </div>
      </div>
    </div>
  );
}
