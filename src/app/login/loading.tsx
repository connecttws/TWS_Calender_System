import { Loader2 } from "lucide-react";

export default function LoginLoading() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm space-y-5">
        <div className="flex flex-col items-center space-y-3">
          <div className="h-12 w-12 rounded-xl bg-slate-200 animate-pulse" />
          <div className="h-5 w-36 rounded bg-slate-200 animate-pulse" />
          <div className="h-3.5 w-48 rounded bg-slate-100 animate-pulse" />
        </div>
        <div className="space-y-4">
          <div className="h-10 rounded-lg bg-slate-100 animate-pulse" />
          <div className="h-10 rounded-lg bg-slate-100 animate-pulse" />
          <div className="h-10 rounded-lg bg-slate-200 animate-pulse flex items-center justify-center">
            <Loader2 className="h-4 w-4 animate-spin text-slate-500" />
          </div>
        </div>
      </div>
    </div>
  );
}
