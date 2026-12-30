"use client";

import { Calendar, Menu, X } from "lucide-react";
import { useState } from "react";
import type { NavItem } from "@/components/DashboardShell";
import { SidebarNav } from "@/components/SidebarNav";
import { TwsLogo } from "@/components/TwsLogo";

export function DashboardMobileNav({
  brandName,
  logoUrl,
  useTwsDefaultLogo,
  primaryColor,
  accountTypeLabel,
  navItems,
  userEmail,
  userName,
  roleLabel,
}: {
  brandName: string;
  logoUrl: string | null;
  useTwsDefaultLogo?: boolean;
  primaryColor: string;
  accountTypeLabel: string;
  navItems: NavItem[];
  userName: string;
  userEmail: string;
  roleLabel: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open navigation menu"
        className="lg:hidden inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white p-2 text-slate-700 hover:bg-slate-100 shadow-xs transition"
      >
        <Menu className="h-5 w-5" />
      </button>

      {open ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-[85vw] bg-white border-r border-slate-200 flex flex-col justify-between h-full shadow-2xl">
            <div className="overflow-y-auto">
              <div className="px-4 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  {logoUrl ? (
                    <TwsLogo logoUrl={logoUrl} brandName={brandName} size="sm" />
                  ) : useTwsDefaultLogo ? (
                    <TwsLogo brandName={brandName} size="sm" />
                  ) : (
                    <div
                      className="h-8 w-8 rounded-lg flex items-center justify-center text-white font-bold overflow-hidden shrink-0 shadow-xs"
                      style={{ backgroundColor: primaryColor || "var(--brand-primary)" }}
                    >
                      <Calendar className="h-4 w-4" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 truncate">{brandName}</p>
                    <p
                      className="text-[10px] font-bold tracking-wider uppercase truncate"
                      style={{ color: primaryColor || "var(--brand-primary)" }}
                    >
                      {accountTypeLabel}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close navigation menu"
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <SidebarNav items={navItems} onNavigate={() => setOpen(false)} />
            </div>

            <div className="p-4 border-t border-slate-200">
              <div className="rounded-xl bg-slate-50 p-3 border border-slate-200 shadow-2xs">
                <p className="text-[11px] font-medium text-slate-500">{roleLabel}</p>
                <p className="mt-0.5 text-sm font-semibold text-slate-900 truncate">{userName}</p>
                <p className="text-xs text-slate-500 truncate">{userEmail}</p>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
