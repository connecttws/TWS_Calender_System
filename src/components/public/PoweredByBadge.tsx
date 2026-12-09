import { Calendar } from "lucide-react";

export function PoweredByBadge({ variant = "bar" }: { variant?: "bar" | "standalone" }) {
  const pill = (
    <span className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-1.5 text-xs font-semibold text-slate-600 shadow-xs">
      <span
        className="inline-flex h-4 w-4 items-center justify-center rounded-full text-white shrink-0"
        style={{ backgroundColor: "var(--brand-primary)" }}
      >
        <Calendar className="h-2.5 w-2.5" />
      </span>
      <span className="tracking-tight">
        Powered by <strong className="font-extrabold text-slate-900">TWS Calendar</strong>
      </span>
    </span>
  );

  if (variant === "standalone") {
    return <div className="pt-2 flex justify-center">{pill}</div>;
  }

  return (
    <div className="border-t border-slate-200 bg-slate-50 px-6 py-3 flex items-center justify-center">
      {pill}
    </div>
  );
}
