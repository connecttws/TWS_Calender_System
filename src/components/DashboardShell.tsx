import { Calendar, ShieldCheck, Building2, UserCheck } from "lucide-react";
import { ImpersonationBanner } from "@/components/ImpersonationBanner";
import { SidebarNav } from "@/components/SidebarNav";
import { SignOutButton } from "@/components/SignOutButton";
import { ThemeToggle } from "@/components/ThemeToggle";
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

export function DashboardShell({
  portalTitle,
  portalSubtitle,
  navItems,
  session,
  tenant,
  children,
}: DashboardShellProps) {
  const { label: roleLabel, Icon: RoleIcon } = getRoleBadge(session.role);
  const showPoweredBy =
    tenant.scopeType === "PLATFORM" || tenant.whitelabelMode === "POWERED_BY_TWS";

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {session.impersonatedBy ? (
        <ImpersonationBanner actingAsEmail={session.email} actingAsRole={session.role} />
      ) : null}

      <div className="flex-1 flex">
        <aside className="w-64 shrink-0 border-r border-slate-200 bg-white flex flex-col justify-between">
          <div>
            <div className="px-5 py-5 border-b border-slate-200 flex items-center gap-3">
              <div
                className="h-9 w-9 rounded-lg flex items-center justify-center text-white font-bold"
                style={{ backgroundColor: "var(--brand-primary)" }}
              >
                <Calendar className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 truncate">
                  {tenant.branding.brandName}
                </p>
                <p className="text-xs text-slate-500 truncate">{portalTitle}</p>
              </div>
            </div>

            <SidebarNav items={navItems} />
          </div>

          <div className="p-4 border-t border-slate-200 space-y-3">
            <div className="rounded-lg bg-slate-50 p-3 border border-slate-200">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
                <RoleIcon className="h-3.5 w-3.5" />
                <span>{roleLabel}</span>
              </div>
              <p className="mt-1 text-sm font-semibold text-slate-900 truncate">{session.name}</p>
              <p className="text-xs text-slate-500 truncate">{session.email}</p>
            </div>
            {showPoweredBy ? (
              <p className="text-[11px] text-center text-slate-400">Powered by TWS Calendar</p>
            ) : null}
          </div>
        </aside>

        <div className="flex-1 flex flex-col min-w-0">
          <header className="h-16 border-b border-slate-200 bg-white px-6 flex items-center justify-between">
            <div>
              <h1 className="text-base font-semibold text-slate-900">{portalTitle}</h1>
              <p className="text-xs text-slate-500">{portalSubtitle}</p>
            </div>
            <div className="flex items-center gap-3">
              <span className="hidden sm:inline-flex items-center rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                Host: {tenant.resolvedHost}
              </span>
              <ThemeToggle />
              <SignOutButton />
            </div>
          </header>

          <main className="flex-1 p-6 max-w-7xl w-full mx-auto">{children}</main>
        </div>
      </div>
    </div>
  );
}
