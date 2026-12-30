import { Loader2 } from "lucide-react";

export default function LoginLoading() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 tws-elevated-card space-y-5">
        <div className="flex flex-col items-center space-y-3">
          <div className="h-14 w-36 rounded-2xl tws-skeleton" />
          <div className="h-5 w-36 rounded tws-skeleton" />
          <div className="h-3.5 w-48 rounded tws-skeleton" />
        </div>
        <div className="space-y-4">
          <div className="h-10 rounded-xl tws-skeleton" />
          <div className="h-10 rounded-xl tws-skeleton" />
          <div className="h-10 rounded-xl tws-skeleton flex items-center justify-center">
            <Loader2 className="h-4 w-4 animate-spin text-slate-500" />
          </div>
        </div>
      </div>
    </div>
  );
}
