"use client";

import { CalendarClock, Check, Download, Loader2, Search, XCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useToast } from "@/components/ui/ToastProvider";

export interface BookingRow {
  id: string;
  visitorName: string;
  visitorEmail: string;
  visitorPhone: string | null;
  visitorTimezone: string;
  intakeAnswersJson: Record<string, unknown>;
  startUtc: string;
  endUtc: string;
  createdAt: string;
  status: "CONFIRMED" | "CANCELLED" | "RESCHEDULED" | "COMPLETED";
  meetingUrl: string | null;
  cancelReason: string | null;
  eventType: {
    id: string;
    title: string;
    slug: string;
    durationMinutes: number;
    locationType?: string;
    locationValue?: string | null;
    intakeQuestionsJson?: Array<{ id: string; label: string }>;
  };
}

type TabType = "upcoming" | "past" | "cancelled" | "all";

export function BookingsManager({ initialBookings }: { initialBookings: BookingRow[] }) {
  const toast = useToast();
  const [bookings, setBookings] = useState<BookingRow[]>(initialBookings);
  const [tab, setTab] = useState<TabType>("upcoming");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<BookingRow | null>(null);
  const [rescheduleIso, setRescheduleIso] = useState("");
  const [cancelReason, setCancelReason] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<"CANCEL" | "RESCHEDULE" | "COMPLETE" | null>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const searchTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (searchTimerRef.current) window.clearTimeout(searchTimerRef.current);
    };
  }, []);

  async function loadBookings(nextTab = tab, nextQuery = query) {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoadingList(true);
    try {
      const params = new URLSearchParams({ tab: nextTab });
      if (nextQuery.trim()) params.set("q", nextQuery.trim());
      const res = await fetch(`/api/dashboard/bookings?${params.toString()}`, {
        signal: controller.signal,
      });
      if (res.ok) {
        const data = (await res.json()) as { bookings: BookingRow[] };
        setBookings(data.bookings);
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setError("Unable to load bookings right now.");
      }
    } finally {
      if (abortRef.current === controller) {
        setLoadingList(false);
      }
    }
  }

  async function handleAction(
    id: string,
    action: "CANCEL" | "RESCHEDULE" | "COMPLETE",
    extra?: { cancelReason?: string; newStartUtc?: string }
  ) {
    setBusyId(id);
    setBusyAction(action);
    setError(null);
    try {
      const res = await fetch(`/api/dashboard/bookings/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...extra }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Unable to update booking";
        setError(msg);
        toast.error(msg);
        return;
      }
      toast.success(
        action === "CANCEL"
          ? "Booking cancelled."
          : action === "RESCHEDULE"
            ? "Booking rescheduled."
            : "Booking marked completed."
      );
      setSelected(null);
      setCancelReason("");
      setRescheduleIso("");
      await loadBookings(tab, query);
    } finally {
      setBusyId(null);
      setBusyAction(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(["upcoming", "past", "cancelled", "all"] as TabType[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setTab(t);
                void loadBookings(t, query);
              }}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold capitalize border ${
                tab === t
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-2.5 top-2.5" />
            <input
              value={query}
              onChange={(e) => {
                const v = e.target.value;
                setQuery(v);
                if (searchTimerRef.current) window.clearTimeout(searchTimerRef.current);
                searchTimerRef.current = window.setTimeout(() => {
                  void loadBookings(tab, v);
                }, 250);
              }}
              placeholder="Search visitor name or email..."
              className="rounded-lg border border-slate-300 bg-white pl-8 pr-8 py-1.5 text-sm w-60"
            />
            {loadingList ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400 absolute right-2.5 top-2.5" />
            ) : null}
          </div>
          <a
            href={`/api/dashboard/bookings?tab=${tab}&format=csv`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </a>
        </div>
      </div>

      {error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      {selected ? (
        <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-5 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Visitor Details: {selected.visitorName}
              </h3>
              <p className="text-xs text-slate-600">
                Email: <strong>{selected.visitorEmail}</strong> · Phone:{" "}
                <strong>{selected.visitorPhone ?? "Not provided"}</strong> · Visitor TZ:{" "}
                <strong>{selected.visitorTimezone}</strong>
              </p>
              <p className="mt-1 text-xs text-slate-600">
                Event: <strong>{selected.eventType.title}</strong> ({selected.eventType.durationMinutes}{" "}
                min · {selected.eventType.locationType?.replace("_", " ") ?? "Appointment"}
                {selected.eventType.locationValue ? ` · ${selected.eventType.locationValue}` : ""})
              </p>
              <p className="mt-1 text-xs text-slate-600">
                When:{" "}
                <strong>
                  {new Date(selected.startUtc).toLocaleString("en-US", {
                    timeZone: selected.visitorTimezone,
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}{" "}
                  ({selected.visitorTimezone})
                </strong>{" "}
                · Booked at {selected.createdAt.slice(0, 16).replace("T", " ")} UTC
              </p>
              {selected.meetingUrl ? (
                <p className="mt-1 text-xs">
                  Meeting Link:{" "}
                  <a
                    href={selected.meetingUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-blue-600 underline"
                  >
                    {selected.meetingUrl}
                  </a>
                </p>
              ) : null}
              {selected.cancelReason ? (
                <p className="mt-1 text-xs text-red-700">
                  Cancel Reason: {selected.cancelReason}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="text-xs font-medium text-slate-600 hover:underline"
            >
              Close
            </button>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs space-y-1.5">
            <p className="font-semibold text-slate-800">Intake Form Responses</p>
            {Object.keys(selected.intakeAnswersJson).length === 0 ? (
              <p className="text-slate-400">No intake responses submitted.</p>
            ) : (
              Object.entries(selected.intakeAnswersJson).map(([k, v]) => {
                const matchedQuestion = selected.eventType.intakeQuestionsJson?.find(
                  (q) => q.id === k
                );
                return (
                  <p key={k} className="text-slate-700">
                    <span className="font-semibold text-slate-800">
                      {matchedQuestion?.label ?? k}:
                    </span>{" "}
                    {String(v || "—")}
                  </p>
                );
              })
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label className="block text-xs font-medium text-slate-700">
                  Reschedule Start (Local)
                </label>
                <input
                  type="datetime-local"
                  value={rescheduleIso}
                  onChange={(e) => setRescheduleIso(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <button
                type="button"
                disabled={!rescheduleIso || busyId === selected.id}
                onClick={() =>
                  handleAction(selected.id, "RESCHEDULE", {
                    newStartUtc: new Date(rescheduleIso).toISOString(),
                  })
                }
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                {busyId === selected.id && busyAction === "RESCHEDULE" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CalendarClock className="h-3.5 w-3.5" />
                )}
                {busyId === selected.id && busyAction === "RESCHEDULE"
                  ? "Saving..."
                  : "Reschedule"}
              </button>
            </div>

            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label className="block text-xs font-medium text-slate-700">Cancel Reason</label>
                <input
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Optional reason for visitor"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <button
                type="button"
                disabled={busyId === selected.id}
                onClick={() => handleAction(selected.id, "CANCEL", { cancelReason })}
                className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-red-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                {busyId === selected.id && busyAction === "CANCEL" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <XCircle className="h-3.5 w-3.5" />
                )}
                {busyId === selected.id && busyAction === "CANCEL" ? "Cancelling..." : "Cancel"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <div
        className={`rounded-2xl border border-slate-200 bg-white shadow-xs overflow-x-auto transition-opacity ${
          loadingList ? "opacity-60" : "opacity-100"
        }`}
      >
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">Visitor</th>
              <th className="px-4 py-3 font-medium">Event</th>
              <th className="px-4 py-3 font-medium">Date & Time (UTC)</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {bookings.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                  No bookings match this filter.
                </td>
              </tr>
            ) : (
              bookings.map((b) => (
                <tr key={b.id}>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900">{b.visitorName}</p>
                    <p className="text-xs text-slate-500">
                      {b.visitorEmail} {b.visitorPhone ? `· ${b.visitorPhone}` : ""}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700">
                    <p className="font-medium">{b.eventType.title}</p>
                    <p className="text-slate-400">{b.eventType.durationMinutes} min</p>
                  </td>
                  <td className="px-4 py-3 text-xs font-mono text-slate-600">
                    {b.startUtc.replace("T", " ").slice(0, 16)}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        b.status === "CANCELLED"
                          ? "bg-red-50 text-red-700"
                          : b.status === "COMPLETED"
                            ? "bg-slate-100 text-slate-700"
                            : "bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      {b.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setSelected(b)}
                      className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Details / Manage
                    </button>
                    {b.status !== "COMPLETED" && b.status !== "CANCELLED" ? (
                      <button
                        type="button"
                        disabled={busyId === b.id}
                        onClick={() => handleAction(b.id, "COMPLETE")}
                        className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                      >
                        {busyId === b.id && busyAction === "COMPLETE" ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Check className="h-3 w-3" />
                        )}
                        {busyId === b.id && busyAction === "COMPLETE" ? "Saving..." : "Complete"}
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
