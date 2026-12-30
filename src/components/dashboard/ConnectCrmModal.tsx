"use client";

import {
  AlertTriangle,
  Check,
  Copy,
  KeyRound,
  Link2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useToast } from "@/components/ui/ToastProvider";

interface CrmTokenInfo {
  id: string;
  name: string;
  tokenPrefix: string;
  lastUsedAt: string | null;
  createdAt: string;
}

interface CrmTokenStatusResponse {
  eventType: { id: string; title: string; slug: string; isActive: boolean };
  account: { id: string; externalOrganizationId: string | null; name: string; slug: string };
  connection: {
    baseUrl: string;
    bookingsEndpoint: string;
    publicBookingUrl: string;
  };
  activeToken: CrmTokenInfo | null;
}

export function ConnectCrmModal({
  open,
  eventTypeId,
  eventTitle,
  onClose,
}: {
  open: boolean;
  eventTypeId: string | null;
  eventTitle?: string;
  onClose: () => void;
}) {
  const toast = useToast();
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<CrmTokenStatusResponse | null>(null);
  const [newRawToken, setNewRawToken] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !eventTypeId) {
      setNewRawToken(null);
      setError(null);
      return;
    }

    let cancelled = false;
    async function loadStatus() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/dashboard/event-types/${eventTypeId}/crm-token`, {
          cache: "no-store",
        });
        const json = (await res.json()) as CrmTokenStatusResponse & { error?: string };
        if (cancelled) return;
        if (!res.ok) {
          setError(json.error ?? "Unable to load CRM integration details.");
          return;
        }
        setData(json);
      } catch {
        if (!cancelled) setError("Network error loading CRM connection details.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadStatus();
    return () => {
      cancelled = true;
    };
  }, [open, eventTypeId]);

  if (!open || !eventTypeId) return null;

  async function handleGenerateToken() {
    if (!eventTypeId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/dashboard/event-types/${eventTypeId}/crm-token`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = (await res.json()) as {
        error?: string;
        rawToken?: string;
        activeToken?: CrmTokenInfo;
        connection?: CrmTokenStatusResponse["connection"];
      };
      if (!res.ok || !json.rawToken) {
        setError(json.error ?? "Could not generate CRM token.");
        return;
      }
      setNewRawToken(json.rawToken);
      setData((prev) =>
        prev
          ? {
              ...prev,
              activeToken: json.activeToken ?? prev.activeToken,
              connection: json.connection ?? prev.connection,
            }
          : prev
      );
      toast.success("Calendar CRM token generated! Copy it now — it will only be shown once.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRevokeToken() {
    if (!eventTypeId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/dashboard/event-types/${eventTypeId}/crm-token`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        setError(json.error ?? "Failed to revoke token.");
        return;
      }
      setNewRawToken(null);
      setData((prev) => (prev ? { ...prev, activeToken: null } : prev));
      toast.info("Calendar CRM token revoked.");
    } finally {
      setBusy(false);
    }
  }

  function copyValue(key: string, val: string, label: string) {
    void navigator.clipboard?.writeText(val);
    setCopiedKey(key);
    toast.info(`${label} copied.`);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 max-w-xl w-full p-6 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-violet-50 dark:bg-violet-950/60 border border-violet-200 dark:border-violet-800 flex items-center justify-center text-violet-600 dark:text-violet-400">
              <Link2 className="h-4.5 w-4.5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Connect with TWS CRM
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Isolated API credentials scoped strictly to{" "}
                <strong className="text-slate-700 dark:text-slate-200">
                  {data?.eventType.title || eventTitle || "this event type"}
                </strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loading ? (
          <div className="py-10 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Loading connection details...</span>
          </div>
        ) : (
          <>
            {error ? (
              <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/40 dark:border-red-800 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                {error}
              </div>
            ) : null}

            <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-3 flex items-start gap-2.5 text-xs text-emerald-900 dark:text-emerald-200">
              <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
              <span>
                This token exposes bookings only for <strong>this exact Event Type</strong> inside your workspace. Other event types and tenants remain completely isolated.
              </span>
            </div>

            {data ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Calendar System URL
                    </label>
                    <div className="mt-1 flex items-center gap-1.5">
                      <input
                        readOnly
                        value={data.connection.baseUrl}
                        className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-mono text-slate-800 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => copyValue("baseUrl", data.connection.baseUrl, "Calendar System URL")}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        {copiedKey === "baseUrl" ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Event Type ID (Scoped)
                    </label>
                    <div className="mt-1 flex items-center gap-1.5">
                      <input
                        readOnly
                        value={data.eventType.id}
                        className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-mono text-slate-800 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => copyValue("eventId", data.eventType.id, "Event Type ID")}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        {copiedKey === "eventId" ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Public Booking Link
                  </label>
                  <div className="mt-1 flex items-center gap-1.5">
                    <input
                      readOnly
                      value={data.connection.publicBookingUrl}
                      className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-mono text-slate-800 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        copyValue("pubUrl", data.connection.publicBookingUrl, "Public Booking Link")
                      }
                      className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      {copiedKey === "pubUrl" ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>

                {newRawToken ? (
                  <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-3.5 space-y-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-200">
                      <AlertTriangle className="h-4 w-4 text-amber-600" />
                      <span>Copy your Calendar CRM API Token now — shown once only</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        readOnly
                        value={newRawToken}
                        className="flex-1 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-mono font-semibold text-slate-900 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => copyValue("rawToken", newRawToken, "Calendar API Token")}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900 dark:bg-violet-600 px-3 py-2 text-xs font-semibold text-white"
                      >
                        {copiedKey === "rawToken" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        {copiedKey === "rawToken" ? "Copied" : "Copy"}
                      </button>
                    </div>
                  </div>
                ) : data.activeToken ? (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
                        <KeyRound className="h-3.5 w-3.5 text-emerald-600" />
                        <span>Active Token: </span>
                        <code className="rounded bg-white dark:bg-slate-900 px-1.5 py-0.5 border border-slate-200 dark:border-slate-700">
                          {data.activeToken.tokenPrefix}
                        </code>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                        Created {new Date(data.activeToken.createdAt).toLocaleDateString()}
                        {data.activeToken.lastUsedAt
                          ? ` · Last used ${new Date(data.activeToken.lastUsedAt).toLocaleString()}`
                          : " · Not used by CRM yet"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleGenerateToken()}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                      >
                        <RefreshCw className="h-3 w-3" />
                        Regenerate
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRevokeToken()}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-800 px-2.5 py-1.5 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50"
                      >
                        <Trash2 className="h-3 w-3" />
                        Revoke
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-4 text-center space-y-2.5">
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      No CRM token generated yet. Generate one and paste both the <strong>Calendar System URL</strong> and <strong>API Token</strong> inside <strong>TWS CRM → Connect Systems</strong>.
                    </p>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleGenerateToken()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
                    >
                      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5" />}
                      Generate CRM Token
                    </button>
                  </div>
                )}

                <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                  Tip: Pass <code className="font-mono">?lead_id=&lt;CRM_LEAD_ID&gt;&amp;name=...&amp;email=...&amp;phone=...</code> when redirecting from Form System or Landing Page to pre-fill details and sync straight to the CRM Leads Pipeline.
                </p>
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
