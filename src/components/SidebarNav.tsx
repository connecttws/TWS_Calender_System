"use client";

import { Loader2 } from "lucide-react";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import type { NavItem } from "@/components/DashboardShell";

function NavSpinner({ isActive }: { isActive: boolean }) {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return (
    <Loader2
      className={`h-3.5 w-3.5 animate-spin shrink-0 ${
        isActive ? "text-white" : "text-blue-600"
      }`}
    />
  );
}

export function SidebarNav({
  items,
  onNavigate,
}: {
  items: NavItem[];
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const [clickedTarget, setClickedTarget] = useState<{ href: string; fromPathname: string } | null>(
    null
  );

  const pendingHref =
    clickedTarget && clickedTarget.fromPathname === pathname && clickedTarget.href !== pathname
      ? clickedTarget.href
      : null;

  return (
    <nav className="p-3 space-y-1">
      {items.map((item) => {
        const isActive = pendingHref ? pendingHref === item.href : pathname === item.href;
        const isNavigatingTo = pendingHref === item.href;
        return (
          <Link
            key={item.href + item.label}
            href={item.href}
            onClick={() => {
              if (item.href !== pathname) {
                setClickedTarget({ href: item.href, fromPathname: pathname });
              }
              onNavigate?.();
            }}
            className={`flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all ${
              isActive
                ? "bg-slate-900 text-white shadow-sm"
                : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <span className="truncate">{item.label}</span>
            <span className="flex items-center gap-1.5 shrink-0">
              {isNavigatingTo ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin opacity-90" />
              ) : (
                <NavSpinner isActive={isActive} />
              )}
              {item.badge ? (
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    isActive ? "bg-slate-700 text-slate-100" : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {item.badge}
                </span>
              ) : null}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
