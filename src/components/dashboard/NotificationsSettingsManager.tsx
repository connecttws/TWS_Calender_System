"use client";

import { Bell, CalendarCheck2, CheckCircle2, Link2, Loader2, Save, Unlink } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { dispatchNavigationStart } from "@/components/NavigationProgress";
import { useToast } from "@/components/ui/ToastProvider";
import type { NotificationPrefs } from "@/lib/customer-validators";

export function NotificationsSettingsManager({
  initialPrefs,
  connections,
}: {
  initialPrefs: NotificationPrefs;
  connections: Array<{
    id: string;
    provider: string;
    externalEmail: string;
    isPrimary: boolean;
  }>;
}) {
  const router = useRouter();
  const toast = useToast();
  const [prefs, setPrefs] = useState<NotificationPrefs>(initialPrefs);
  const [saving, setSaving] = useState(false);
  const [connectingGoogle, setConnectingGoogle] = useState(false);
  const [disconnectingId, setDisconnectingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    setError(null);
    try {
      const res = await fetch("/api/dashboard/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notificationPrefsJson: prefs }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to save notification preferences";
        setError(msg);
        toast.error(msg);
        return;
      }
      setFeedback("Notification and reminder settings saved.");
      toast.success("Notification preferences saved.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDisconnect(connectionId: string) {
    setDisconnectingId(connectionId);
    setError(null);
    try {
      const res = await fetch("/api/dashboard/integrations/google/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ connectionId }),
      });
      if (res.ok) {
        setFeedback("Google Calendar disconnected.");
        router.refresh();
      } else {
        setError("Failed to disconnect calendar.");
      }
    } finally {
      setDisconnectingId(null);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <form
        onSubmit={handleSave}
        className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs"
      >
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-slate-700" />
          <h2 className="text-sm font-semibold text-slate-900">Notifications & Reminders</h2>
        </div>

        {feedback ? (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            <CheckCircle2 className="h-4 w-4" />
            {feedback}
          </div>
        ) : null}

        {error ? (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        ) : null}

        <div className="space-y-3 text-sm">
          {[
            {
              key: "sendEmailConfirmation" as const,
              title: "Instant Email Confirmation",
              desc: "Send visitor & calendar invite (.ics) immediately upon booking.",
            },
            {
              key: "reminder24h" as const,
              title: "24-Hour Reminder",
              desc: "Remind visitors 24 hours before their scheduled slot.",
            },
            {
              key: "reminder1h" as const,
              title: "1-Hour Reminder",
              desc: "Send a final reminder 1 hour before the appointment starts.",
            },
            {
              key: "whatsappReminders" as const,
              title: "WhatsApp Reminders (TWS Connect)",
              desc: "Deliver reminders via WhatsApp when visitor provides a phone number.",
            },
            {
              key: "notifyHostOnBooking" as const,
              title: "Host Booking Alerts",
              desc: "Notify you whenever a visitor books, reschedules, or cancels.",
            },
          ].map((item) => (
            <label
              key={item.key}
              className="flex items-start gap-3 rounded-lg border border-slate-200 p-3 cursor-pointer hover:bg-slate-50"
            >
              <input
                type="checkbox"
                checked={prefs[item.key]}
                onChange={(e) => setPrefs({ ...prefs, [item.key]: e.target.checked })}
                className="mt-1"
              />
              <div>
                <p className="font-medium text-slate-900">{item.title}</p>
                <p className="text-xs text-slate-500">{item.desc}</p>
              </div>
            </label>
          ))}
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {saving ? "Saving..." : "Save Preferences"}
          </button>
        </div>
      </form>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarCheck2 className="h-4 w-4 text-slate-700" />
            <h2 className="text-sm font-semibold text-slate-900">Google Calendar Two-Way Sync</h2>
          </div>
          <button
            type="button"
            disabled={connectingGoogle}
            onClick={() => {
              setConnectingGoogle(true);
              dispatchNavigationStart();
              window.location.assign(
                `${window.location.origin}/api/dashboard/integrations/google/connect`
              );
            }}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
            style={{ backgroundColor: "var(--brand-primary)" }}
          >
            {connectingGoogle ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Link2 className="h-3.5 w-3.5" />
            )}
            {connectingGoogle
              ? "Connecting..."
              : connections.length > 0
                ? "Reconnect Google"
                : "Connect Google Calendar"}
          </button>
        </div>

        {connections.length === 0 ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs text-slate-600">
            <p className="font-semibold text-slate-800">No Google Calendar connected yet</p>
            <p>
              Click <strong>Connect Google Calendar</strong> to authorize FreeBusy conflict checking
              and automatic Google Meet link generation on bookings. (Requires Google OAuth credentials
              configured in SuperMan Admin → Platform Integrations.)
            </p>
          </div>
        ) : (
          <ul className="space-y-2">
            {connections.map((conn) => (
              <li
                key={conn.id}
                className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-xs"
              >
                <div>
                  <p className="font-semibold text-slate-900">{conn.externalEmail}</p>
                  <p className="text-slate-500">
                    {conn.provider} · {conn.isPrimary ? "Primary Calendar" : "Secondary"}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={disconnectingId === conn.id}
                  onClick={() => handleDisconnect(conn.id)}
                  className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-60"
                >
                  {disconnectingId === conn.id ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Unlink className="h-3 w-3" />
                  )}
                  {disconnectingId === conn.id ? "Disconnecting..." : "Disconnect"}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
