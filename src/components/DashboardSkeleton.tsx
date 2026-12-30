import { Loader2 } from "lucide-react";
import type { NavItem } from "@/components/DashboardShell";
import { SidebarNav } from "@/components/SidebarNav";
import { TwsLogo } from "@/components/TwsLogo";

export function PortalLoadingSkeleton({
  portalLabel,
  navItems,
}: {
  portalLabel: string;
  navItems: NavItem[];
}) {
  return (
    <div className="min-h-screen flex bg-slate-50">
      <aside className="tws-app-sidebar hidden lg:flex w-64 shrink-0 border-r border-slate-200 bg-white flex-col justify-between shadow-[4px_0_24px_-14px_rgba(15,23,42,0.1)]">
        <div>
          <div className="px-4 py-4 border-b border-slate-200 flex items-center gap-3">
            <TwsLogo size="sm" />
            <div className="min-w-0 space-y-1.5 flex-1">
              <div className="h-3.5 w-24 rounded tws-skeleton" />
              <p className="text-[10px] font-bold tracking-wider uppercase text-slate-400">
                {portalLabel}
              </p>
            </div>
          </div>
          <SidebarNav items={navItems} />
        </div>

        <div className="p-4 border-t border-slate-200">
          <div className="rounded-xl bg-slate-50 p-3 border border-slate-200 space-y-2">
            <div className="h-3 w-20 rounded tws-skeleton" />
            <div className="h-3.5 w-32 rounded tws-skeleton" />
            <div className="h-3 w-40 rounded tws-skeleton" />
          </div>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="tws-app-header h-16 border-b border-slate-200 bg-white/85 dark:bg-slate-900/95 dark:border-slate-800 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="h-4 w-44 rounded tws-skeleton" />
            <div className="h-3 w-64 max-w-[55vw] rounded tws-skeleton" />
          </div>
          <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600 shadow-xs">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
            <span>Loading...</span>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-xs"
              >
                <div className="h-3 w-24 rounded tws-skeleton" />
                <div className="h-7 w-16 rounded tws-skeleton" />
                <div className="h-3 w-32 rounded tws-skeleton" />
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
            <div className="flex items-center justify-between">
              <div className="space-y-1.5">
                <div className="h-4 w-40 rounded tws-skeleton" />
                <div className="h-3 w-56 rounded tws-skeleton" />
              </div>
              <div className="h-9 w-28 rounded-xl tws-skeleton" />
            </div>
            <div className="space-y-3 pt-2">
              {[1, 2, 3, 4, 5].map((row) => (
                <div key={row} className="h-12 rounded-xl tws-skeleton" />
              ))}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

export function PublicProfileSkeleton() {
  return (
    <div className="min-h-screen bg-slate-50 py-12 px-4" style={{ colorScheme: "light" }}>
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 tws-elevated-card flex flex-col items-center space-y-3">
          <div className="h-12 w-32 rounded-2xl tws-skeleton" />
          <div className="h-3 w-24 rounded tws-skeleton" />
          <div className="h-6 w-48 rounded tws-skeleton" />
          <div className="h-4 w-72 rounded tws-skeleton" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs"
            >
              <div className="h-5 w-40 rounded tws-skeleton" />
              <div className="h-3 w-full rounded tws-skeleton" />
              <div className="h-3 w-28 rounded tws-skeleton" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function PublicBookingSkeleton() {
  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4" style={{ colorScheme: "light" }}>
      <div className="w-full max-w-5xl mx-auto rounded-2xl border border-slate-200 bg-white tws-elevated-card overflow-hidden">
        <div className="grid lg:grid-cols-12">
          <div className="lg:col-span-4 bg-slate-50 border-b lg:border-b-0 lg:border-r border-slate-200 p-6 sm:p-7 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-24 rounded-xl tws-skeleton" />
            </div>
            <div className="h-4 w-32 rounded tws-skeleton" />
            <div className="h-7 w-48 rounded tws-skeleton" />
            <div className="space-y-2 pt-2">
              <div className="h-4 w-28 rounded tws-skeleton" />
              <div className="h-4 w-36 rounded tws-skeleton" />
            </div>
          </div>
          <div className="lg:col-span-8 p-6 sm:p-7 grid gap-6 md:grid-cols-12">
            <div className="md:col-span-7 space-y-4">
              <div className="h-5 w-40 rounded tws-skeleton" />
              <div className="grid grid-cols-7 gap-2 pt-2">
                {Array.from({ length: 28 }).map((_, i) => (
                  <div key={i} className="h-9 rounded-full tws-skeleton" />
                ))}
              </div>
            </div>
            <div className="md:col-span-5 space-y-2.5">
              <div className="h-5 w-32 rounded tws-skeleton" />
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="h-10 rounded-xl tws-skeleton" />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
