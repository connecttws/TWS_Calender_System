"use client";

import { ArrowLeft, Eye, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { dispatchNavigationStart } from "@/components/NavigationProgress";

interface ImpersonationBannerProps {
  actingAsEmail: string;
  actingAsRole: string;
}

export function ImpersonationBanner({ actingAsEmail, actingAsRole }: ImpersonationBannerProps) {
  const router = useRouter();
  const [exiting, setExiting] = useState(false);

  async function handleReturn() {
    setExiting(true);
    try {
      const res = await fetch("/api/auth/stop-impersonation", { method: "POST" });
      if (res.ok) {
        const data = (await res.json()) as { redirectTo?: string };
        dispatchNavigationStart();
        router.push(data.redirectTo ?? "/superman");
        router.refresh();
        return;
      }
      setExiting(false);
    } catch {
      setExiting(false);
    }
  }

  return (
    <div className="bg-amber-500 text-slate-950 px-6 py-2 text-xs font-medium flex items-center justify-between gap-4">
      <div className="flex items-center gap-2">
        <Eye className="h-4 w-4 shrink-0" />
        <span>
          Support Impersonation Active: viewing as <strong>{actingAsEmail}</strong> ({actingAsRole}
          )
        </span>
      </div>
      <button
        type="button"
        onClick={handleReturn}
        disabled={exiting}
        className="inline-flex items-center gap-1.5 rounded-md bg-slate-950 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
      >
        {exiting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArrowLeft className="h-3.5 w-3.5" />}
        {exiting ? "Returning..." : "Return to SuperMan Admin"}
      </button>
    </div>
  );
}
