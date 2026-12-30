"use client";

import { CalendarClock, CheckCircle2, Loader2, XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/ToastProvider";

interface ManagedBookingData {
  id: string;
  visitorName: string;
  visitorEmail: string;
  visitorTimezone: string;
  startUtc: string;
  endUtc: string;
  status: "CONFIRMED" | "CANCELLED" | "RESCHEDULED" | "COMPLETED";
  meetingUrl: string | null;
  cancelReason: string | null;
  account: { name: string; slug: string };
  eventType: { title: string; slug: string; durationMinutes: number };
}

interface SlotOption {
  startUtc: string;
  endUtc: string;
  labelVisitorTz: string;
}

export function ManageBookingClient({
  token,
  initialBooking,
}: {
  token: string;
  initialBooking: ManagedBookingData;
}) {
  const toast = useToast();
  const [booking, setBooking] = useState<ManagedBookingData>(initialBooking);
  const [dateStr, setDateStr] = useState(() => {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    return tomorrow.toISOString().slice(0, 10);
  });
  const [slots, setSlots] = useState<SlotOption[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<"RESCHEDULE" | "CANCEL" | null>(null);
  const [reschedulingSlotUtc, setReschedulingSlotUtc] = useState<string | null>(null);
  const busy = busyAction !== null;
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (booking.status === "CANCELLED" || booking.status === "COMPLETED") return;
    let active = true;
    async function load() {
      setLoadingSlots(true);
      try {
        const params = new URLSearchParams({
          accountSlug: booking.account.slug,
          eventSlug: booking.eventType.slug,
          date: dateStr,
          tz: booking.visitorTimezone,
        });
        const res = await fetch(`/api/public/slots?${params.toString()}`);
        if (active && res.ok) {
          const data = (await res.json()) as { slots: SlotOption[] };
          setSlots(data.slots);
        }
      } finally {
        if (active) setLoadingSlots(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [
    booking.account.slug,
    booking.eventType.slug,
    booking.status,
    booking.visitorTimezone,
    dateStr,
  ]);

  async function handleReschedule(newStartUtc: string) {
    setBusyAction("RESCHEDULE");
    setReschedulingSlotUtc(newStartUtc);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/public/bookings/${token}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "RESCHEDULE", newStartUtc }),
      });
      const data = (await res.json()) as {
        error?: string;
        booking?: { startUtc: string; endUtc: string; status: ManagedBookingData["status"] };
      };
      if (!res.ok) {
        const msg = data.error ?? "Failed to reschedule appointment";
        setError(msg);
        toast.error(msg);
        return;
      }
      if (data.booking) {
        setBooking((prev) => ({
          ...prev,
          startUtc: data.booking!.startUtc,
          endUtc: data.booking!.endUtc,
          status: data.booking!.status,
        }));
      }
      setFeedback("Your appointment has been rescheduled.");
      toast.success("Appointment rescheduled.");
    } finally {
      setBusyAction(null);
      setReschedulingSlotUtc(null);
    }
  }

  async function handleCancel() {
    setBusyAction("CANCEL");
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/public/bookings/${token}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "CANCEL", cancelReason }),
      });
      const data = (await res.json()) as {
        error?: string;
        booking?: { status: ManagedBookingData["status"]; cancelReason: string | null };
      };
      if (!res.ok) {
        const msg = data.error ?? "Failed to cancel appointment";
        setError(msg);
        toast.error(msg);
        return;
      }
      if (data.booking) {
        setBooking((prev) => ({
          ...prev,
          status: data.booking!.status,
          cancelReason: data.booking!.cancelReason,
        }));
      }
      setConfirmCancelOpen(false);
      setFeedback("Your appointment has been cancelled.");
      toast.info("Appointment cancelled.");
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="max-w-2xl mx-auto rounded-2xl border border-slate-200 bg-white p-6 space-y-5 tws-elevated-card">
      <div className="border-b border-slate-100 pb-4">
        <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
          Status: {booking.status}
        </span>
        <h1 className="mt-2 text-xl font-bold text-slate-900">
          {booking.eventType.title} with {booking.account.name}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Visitor: {booking.visitorName} ({booking.visitorEmail})
        </p>
        <p className="mt-1 text-xs font-medium text-slate-700">
          Scheduled:{" "}
          {new Date(booking.startUtc).toLocaleString("en-US", {
            timeZone: booking.visitorTimezone,
            dateStyle: "full",
            timeStyle: "short",
          })}{" "}
          ({booking.visitorTimezone})
        </p>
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

      {booking.status === "CANCELLED" || booking.status === "COMPLETED" ? (
        <div className="rounded-lg bg-slate-50 border border-slate-200 p-4 text-xs text-slate-600">
          This booking is {booking.status.toLowerCase()} and can no longer be modified.
          {booking.cancelReason ? ` Reason: ${booking.cancelReason}` : ""}
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
              <CalendarClock className="h-4 w-4" />
              Reschedule to Another Time
            </div>
            <input
              type="date"
              value={dateStr}
              min={new Date().toISOString().slice(0, 10)}
              onChange={(e) => setDateStr(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            />
            {loadingSlots ? (
              <div className="grid grid-cols-2 gap-1.5">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-8 rounded-lg tws-skeleton" />
                ))}
              </div>
            ) : slots.length === 0 ? (
              <p className="text-xs text-slate-400">No slots open on this date.</p>
            ) : (
              <div className="grid grid-cols-2 gap-1.5 max-h-44 overflow-y-auto">
                {slots.map((s) => (
                  <button
                    key={s.startUtc}
                    type="button"
                    disabled={busy}
                    onClick={() => handleReschedule(s.startUtc)}
                    className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-300 px-2 py-1.5 text-xs font-medium text-slate-800 hover:border-slate-900 disabled:opacity-50"
                  >
                    {reschedulingSlotUtc === s.startUtc ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : null}
                    {reschedulingSlotUtc === s.startUtc ? "Moving..." : s.labelVisitorTz}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-red-700">
              <XCircle className="h-4 w-4" />
              Cancel Appointment
            </div>
            <textarea
              rows={3}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Optional cancellation reason..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmCancelOpen(true)}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-red-700 shadow-xs disabled:opacity-50"
            >
              {busyAction === "CANCEL" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              {busyAction === "CANCEL" ? "Cancelling..." : "Cancel Appointment"}
            </button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmCancelOpen}
        onClose={() => setConfirmCancelOpen(false)}
        onConfirm={handleCancel}
        loading={busyAction === "CANCEL"}
        title="Cancel this appointment?"
        description={`This will cancel "${booking.eventType.title}" with ${booking.account.name} and release the time slot.`}
        confirmLabel="Confirm Cancellation"
      />
    </div>
  );
}
