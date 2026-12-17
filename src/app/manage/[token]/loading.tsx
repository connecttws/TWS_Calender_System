import { Loader2 } from "lucide-react";

export default function ManageBookingLoading() {
  return (
    <div className="min-h-screen bg-slate-50 py-12 px-4" style={{ colorScheme: "light" }}>
      <div className="max-w-2xl mx-auto rounded-2xl border border-slate-200 bg-white p-6 space-y-5 shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div className="space-y-2">
            <div className="h-5 w-28 rounded-full bg-slate-200 animate-pulse" />
            <div className="h-6 w-64 rounded bg-slate-200 animate-pulse" />
            <div className="h-4 w-48 rounded bg-slate-100 animate-pulse" />
          </div>
          <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
        </div>
        <div className="grid gap-6 md:grid-cols-2">
          <div className="h-40 rounded-xl bg-slate-100 animate-pulse" />
          <div className="h-40 rounded-xl bg-slate-100 animate-pulse" />
        </div>
      </div>
    </div>
  );
}
