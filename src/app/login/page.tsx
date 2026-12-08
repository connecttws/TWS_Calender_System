import { Calendar } from "lucide-react";
import { redirect } from "next/navigation";
import { LoginForm } from "@/app/login/LoginForm";
import { ThemeToggle } from "@/components/ThemeToggle";
import { getCurrentSession } from "@/lib/auth";
import { getRequestTenant } from "@/lib/request-tenant";
import { getDashboardPathForRole } from "@/lib/tenant-scope";

export default async function LoginPage() {
  const session = await getCurrentSession();
  if (session) {
    redirect(getDashboardPathForRole(session.role));
  }

  const tenant = await getRequestTenant();
  const showPoweredBy =
    tenant.scopeType === "PLATFORM" || tenant.whitelabelMode === "POWERED_BY_TWS";

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4 relative">
      <div className="fixed top-4 right-4">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="flex flex-col items-center text-center mb-6">
          <div
            className="h-12 w-12 rounded-xl flex items-center justify-center text-white mb-3"
            style={{ backgroundColor: "var(--brand-primary)" }}
          >
            <Calendar className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">{tenant.branding.brandName}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {tenant.scopeType === "AGENCY"
              ? "Sign in to your white-label scheduling portal"
              : "Sign in to TWS Calendar"}
          </p>
        </div>

        <LoginForm brandName={tenant.branding.brandName} />

        <div className="mt-6 pt-4 border-t border-slate-100 text-center space-y-1">
          <p className="text-xs text-slate-400">
            Resolved host: <span className="font-mono">{tenant.resolvedHost}</span>
          </p>
          {showPoweredBy ? (
            <p className="text-xs text-slate-400">Powered by TWS Calendar</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
