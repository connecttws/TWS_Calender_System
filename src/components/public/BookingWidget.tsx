"use client";

import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Globe,
  Loader2,
  MapPin,
  Video,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import type { IntakeQuestion } from "@/lib/customer-validators";

const COMMON_TIMEZONES = [
  "Asia/Kolkata",
  "America/New_York",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Berlin",
  "Asia/Dubai",
  "Asia/Singapore",
  "UTC",
];

const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

interface SlotOption {
  startUtc: string;
  endUtc: string;
  labelVisitorTz: string;
}

interface BookingWidgetProps {
  brandName: string;
  showPoweredBy: boolean;
  isEmbedded: boolean;
  agencySlug?: string;
  accountSlug: string;
  accountName: string;
  accountBio: string | null;
  eventSlug: string;
  eventTitle: string;
  eventDescription: string | null;
  durationMinutes: number;
  locationType: string;
  locationValue: string | null;
  intakeQuestions: IntakeQuestion[];
  initialVisitorName?: string;
  initialVisitorEmail?: string;
  initialVisitorPhone?: string;
}

function postParentEvent(payload: Record<string, unknown>) {
  if (typeof window === "undefined" || window.parent === window) return;
  try {
    window.parent.postMessage(payload, "*");
  } catch {
    // Ignore cross-origin postMessage restrictions
  }
}

function toIsoDateLocal(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function getInitialBookingDate(): Date {
  const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const day = d.getUTCDay();
  if (day === 6) d.setUTCDate(d.getUTCDate() + 2);
  else if (day === 0) d.setUTCDate(d.getUTCDate() + 1);
  return d;
}

export function BookingWidget({
  brandName,
  showPoweredBy,
  isEmbedded,
  agencySlug,
  accountSlug,
  accountName,
  accountBio,
  eventSlug,
  eventTitle,
  eventDescription,
  durationMinutes,
  locationType,
  locationValue,
  intakeQuestions,
  initialVisitorName = "",
  initialVisitorEmail = "",
  initialVisitorPhone = "",
}: BookingWidgetProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);

  const detectedTimezone = useSyncExternalStore(
    () => () => {},
    () => {
      try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
      } catch {
        return "Asia/Kolkata";
      }
    },
    () => "Asia/Kolkata"
  );

  const [customTimezone, setCustomTimezone] = useState<string | null>(null);
  const visitorTimezone = customTimezone ?? detectedTimezone;

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [selectedDate, setSelectedDate] = useState(() =>
    getInitialBookingDate().toISOString().slice(0, 10)
  );

  const [viewMonth, setViewMonth] = useState(() => {
    const d = getInitialBookingDate();
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
  });

  const [slots, setSlots] = useState<SlotOption[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<SlotOption | null>(null);

  const [visitorName, setVisitorName] = useState(initialVisitorName);
  const [visitorEmail, setVisitorEmail] = useState(initialVisitorEmail);
  const [visitorPhone, setVisitorPhone] = useState(initialVisitorPhone);
  const [intakeAnswers, setIntakeAnswers] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [confirmed, setConfirmed] = useState<{
    startUtc: string;
    meetingUrl: string | null;
    managePath: string;
  } | null>(null);

  // Notify embedding landing page that widget loaded & observe height changes
  useEffect(() => {
    postParentEvent({ event: "calendly.event_type_viewed" });

    const el = rootRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;

    const sendHeight = () => {
      const h = Math.max(el.scrollHeight, document.documentElement.scrollHeight);
      postParentEvent({
        event: "calendly.page_height",
        payload: { height: h },
      });
    };

    sendHeight();
    const observer = new ResizeObserver(sendHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, [selectedSlot, confirmed, slots.length, error]);

  useEffect(() => {
    let active = true;
    async function fetchSlots() {
      setLoadingSlots(true);
      setSelectedSlot(null);
      setError(null);
      try {
        const params = new URLSearchParams({
          accountSlug,
          eventSlug,
          date: selectedDate,
          tz: visitorTimezone,
        });
        if (agencySlug) params.set("agencySlug", agencySlug);
        const res = await fetch(`/api/public/slots?${params.toString()}`);
        const data = (await res.json()) as { slots?: SlotOption[]; error?: string };
        if (active) {
          if (res.ok) {
            setSlots(data.slots ?? []);
          } else {
            setSlots([]);
            setError(data.error ?? "Unable to load slots");
          }
        }
      } finally {
        if (active) setLoadingSlots(false);
      }
    }
    void fetchSlots();
    return () => {
      active = false;
    };
  }, [accountSlug, agencySlug, eventSlug, selectedDate, visitorTimezone]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(Date.UTC(viewMonth.year, viewMonth.month, 1));
    const startWeekday = firstDay.getUTCDay();
    const daysInMonth = new Date(Date.UTC(viewMonth.year, viewMonth.month + 1, 0)).getUTCDate();

    const cells: Array<{ day: number | null; iso: string | null }> = [];
    for (let i = 0; i < startWeekday; i++) {
      cells.push({ day: null, iso: null });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      cells.push({ day, iso: toIsoDateLocal(viewMonth.year, viewMonth.month, day) });
    }
    return cells;
  }, [viewMonth.month, viewMonth.year]);

  const monthHeading = useMemo(() => {
    const d = new Date(Date.UTC(viewMonth.year, viewMonth.month, 1));
    return new Intl.DateTimeFormat("en-US", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(d);
  }, [viewMonth.month, viewMonth.year]);

  const selectedDateLabel = useMemo(() => {
    const d = new Date(`${selectedDate}T12:00:00.000Z`);
    return new Intl.DateTimeFormat("en-US", {
      weekday: "long",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    }).format(d);
  }, [selectedDate]);

  function handleSelectSlot(slot: SlotOption) {
    setSelectedSlot(slot);
    postParentEvent({
      event: "calendly.date_and_time_selected",
      payload: { startUtc: slot.startUtc, date: selectedDate },
    });
  }

  function stepMonth(delta: number) {
    setViewMonth((prev) => {
      const next = new Date(Date.UTC(prev.year, prev.month + delta, 1));
      return { year: next.getUTCFullYear(), month: next.getUTCMonth() };
    });
  }

  async function handleConfirm(e: FormEvent) {
    e.preventDefault();
    if (!selectedSlot) return;
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/public/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountSlug,
          eventSlug,
          ...(agencySlug ? { agencySlug } : {}),
          startUtc: selectedSlot.startUtc,
          visitorName,
          visitorEmail,
          visitorPhone: visitorPhone.trim() || undefined,
          visitorTimezone,
          intakeAnswers,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        status?: number;
        error?: string;
        booking?: { id?: string; startUtc: string; endUtc?: string; meetingUrl: string | null };
        managePath?: string;
      };
      if (!res.ok) {
        setError(data.error ?? "Could not confirm booking");
        return;
      }

      const confirmedStart = data.booking?.startUtc ?? selectedSlot.startUtc;
      const managePath = data.managePath ?? "/";
      setConfirmed({
        startUtc: confirmedStart,
        meetingUrl: data.booking?.meetingUrl ?? null,
        managePath,
      });

      // Notify parent landing page (HTTP 200 success -> trigger next page / thank-you)
      postParentEvent({
        event: "calendly.event_scheduled",
        type: "booking_confirmed",
        status: 200,
        payload: {
          bookingId: data.booking?.id,
          startUtc: confirmedStart,
          endUtc: data.booking?.endUtc,
          meetingUrl: data.booking?.meetingUrl ?? null,
          managePath,
        },
      });
    } finally {
      setSubmitting(false);
    }
  }

  const timezoneOptions = COMMON_TIMEZONES.includes(visitorTimezone)
    ? COMMON_TIMEZONES
    : [visitorTimezone, ...COMMON_TIMEZONES];

  if (confirmed) {
    return (
      <div
        ref={rootRef}
        className="max-w-lg mx-auto rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-4 shadow-xs"
      >
        <div className="mx-auto h-14 w-14 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center">
          <CheckCircle2 className="h-8 w-8" />
        </div>
        <h2 className="text-xl font-bold text-slate-900">Appointment Confirmed!</h2>
        <p className="text-sm text-slate-600">
          Your <strong>{eventTitle}</strong> with <strong>{accountName}</strong> is booked.
        </p>
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-700 space-y-1.5">
          <p className="font-semibold text-sm text-slate-900">
            {new Date(confirmed.startUtc).toLocaleString("en-US", {
              timeZone: visitorTimezone,
              dateStyle: "full",
              timeStyle: "short",
            })}
          </p>
          <p className="text-slate-500">Timezone: {visitorTimezone}</p>
          {confirmed.meetingUrl ? (
            <p className="pt-1 inline-flex items-center gap-1.5 text-blue-600 font-semibold">
              <Video className="h-4 w-4" />
              <a href={confirmed.meetingUrl} target="_blank" rel="noreferrer" className="underline">
                Join Google Meet
              </a>
            </p>
          ) : null}
        </div>
        <div className="pt-2">
          <Link
            href={confirmed.managePath}
            className="inline-flex items-center justify-center rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Need to Reschedule or Cancel?
          </Link>
        </div>
        {showPoweredBy ? (
          <p className="text-[11px] text-slate-400 pt-2">Powered by TWS Calendar</p>
        ) : null}
      </div>
    );
  }

  return (
    <div ref={rootRef} className={isEmbedded ? "w-full max-w-5xl mx-auto" : "max-w-5xl mx-auto"}>
      <div
        className={
          isEmbedded
            ? "bg-white overflow-hidden grid lg:grid-cols-12"
            : "rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden grid lg:grid-cols-12"
        }
      >
        {/* Left Sidebar: Host & Event Summary */}
        <div className="lg:col-span-4 bg-slate-50/70 border-b lg:border-b-0 lg:border-r border-slate-200 p-6 sm:p-7 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <div
                className="h-9 w-9 rounded-xl flex items-center justify-center text-white shadow-xs shrink-0"
                style={{ backgroundColor: "var(--brand-primary)" }}
              >
                <Calendar className="h-4 w-4" />
              </div>
              <span className="text-xs font-semibold tracking-wide uppercase text-slate-500">
                {brandName}
              </span>
            </div>

            <div>
              <p className="text-sm font-medium text-slate-500">{accountName}</p>
              <h1 className="text-2xl font-bold text-slate-900 mt-1 leading-snug">
                {eventTitle}
              </h1>
              {eventDescription ? (
                <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">{eventDescription}</p>
              ) : accountBio ? (
                <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">{accountBio}</p>
              ) : null}
            </div>

            <div className="space-y-2.5 pt-2 text-sm text-slate-600">
              <div className="flex items-center gap-2.5">
                <Clock className="h-4 w-4 text-slate-400 shrink-0" />
                <span className="font-medium">{durationMinutes} minutes</span>
              </div>
              <div className="flex items-center gap-2.5">
                <MapPin className="h-4 w-4 text-slate-400 shrink-0" />
                <span>
                  {locationType.replace("_", " ")}
                  {locationValue ? ` · ${locationValue}` : ""}
                </span>
              </div>
            </div>
          </div>

          {selectedSlot ? (
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs space-y-1">
              <p className="font-semibold text-slate-900">{selectedDateLabel}</p>
              <p className="text-slate-600 font-medium">
                {selectedSlot.labelVisitorTz} ({visitorTimezone})
              </p>
            </div>
          ) : null}
        </div>

        {/* Right Workspace: Calendar + Time Slots OR Visitor Form */}
        <div className="lg:col-span-8 p-6 sm:p-7">
          {error ? (
            <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
              {error}
            </div>
          ) : null}

          {!selectedSlot ? (
            <div className="grid gap-6 md:grid-cols-12">
              {/* Interactive Month Calendar */}
              <div className="md:col-span-7 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-slate-900">Select a Date &amp; Time</h2>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => stepMonth(-1)}
                      aria-label="Previous month"
                      className="h-8 w-8 rounded-full border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <span className="px-2 text-xs font-semibold text-slate-700 min-w-28 text-center">
                      {monthHeading}
                    </span>
                    <button
                      type="button"
                      onClick={() => stepMonth(1)}
                      aria-label="Next month"
                      className="h-8 w-8 rounded-full border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-7 gap-1 text-center">
                  {WEEKDAY_SHORT.map((wd) => (
                    <div
                      key={wd}
                      className="py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400"
                    >
                      {wd}
                    </div>
                  ))}

                  {calendarCells.map((cell, idx) => {
                    if (!cell.day || !cell.iso) {
                      return <div key={`empty-${idx}`} className="h-10" />;
                    }
                    const isPast = cell.iso < todayIso;
                    const isSelected = cell.iso === selectedDate;
                    const isToday = cell.iso === todayIso;

                    return (
                      <button
                        key={cell.iso}
                        type="button"
                        disabled={isPast}
                        onClick={() => setSelectedDate(cell.iso!)}
                        className={`relative mx-auto h-10 w-10 rounded-full text-sm font-semibold transition flex items-center justify-center ${
                          isSelected
                            ? "text-white shadow-sm"
                            : isPast
                              ? "text-slate-300 cursor-not-allowed"
                              : "text-slate-700 hover:bg-slate-100"
                        }`}
                        style={isSelected ? { backgroundColor: "var(--brand-primary)" } : undefined}
                      >
                        {cell.day}
                        {isToday && !isSelected ? (
                          <span
                            className="absolute bottom-1 h-1 w-1 rounded-full"
                            style={{ backgroundColor: "var(--brand-primary)" }}
                          />
                        ) : null}
                      </button>
                    );
                  })}
                </div>

                {/* Timezone Picker */}
                <div className="pt-2 border-t border-slate-100">
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    <Globe className="inline h-3.5 w-3.5 mr-1 -mt-0.5" />
                    Time Zone
                  </label>
                  <select
                    value={visitorTimezone}
                    onChange={(e) => setCustomTimezone(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {timezoneOptions.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Available Time Slots Column */}
              <div className="md:col-span-5 flex flex-col">
                <p className="text-sm font-semibold text-slate-800 mb-3">{selectedDateLabel}</p>

                {loadingSlots ? (
                  <div className="space-y-2">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <div
                        key={n}
                        className="h-10 rounded-xl bg-slate-100 animate-pulse"
                      />
                    ))}
                  </div>
                ) : slots.length === 0 ? (
                  <div className="flex-1 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 flex flex-col items-center justify-center text-center">
                    <p className="text-xs font-semibold text-slate-600">
                      No open times on this date
                    </p>
                    <p className="mt-1 text-[11px] text-slate-400">
                      Try selecting another weekday on the calendar.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                    {slots.map((slot) => (
                      <button
                        key={slot.startUtc}
                        type="button"
                        onClick={() => handleSelectSlot(slot)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:border-slate-900 hover:bg-slate-50 transition tabular-nums text-center"
                      >
                        {slot.labelVisitorTz}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <form onSubmit={handleConfirm} className="space-y-4">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Enter Your Details</h2>
                  <p className="text-xs text-slate-500">
                    {selectedDateLabel} · {selectedSlot.labelVisitorTz} ({visitorTimezone})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedSlot(null)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Change Time
                </button>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Your Name *</label>
                  <input
                    required
                    value={visitorName}
                    onChange={(e) => setVisitorName(e.target.value)}
                    placeholder="Full name"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Email *</label>
                  <input
                    type="email"
                    required
                    value={visitorEmail}
                    onChange={(e) => setVisitorEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Phone / WhatsApp (Optional)
                </label>
                <input
                  value={visitorPhone}
                  onChange={(e) => setVisitorPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {intakeQuestions.map((q) => (
                <div key={q.id}>
                  <label className="block text-xs font-semibold text-slate-700">
                    {q.label} {q.required ? "*" : ""}
                  </label>
                  {q.type === "textarea" ? (
                    <textarea
                      rows={3}
                      required={q.required}
                      value={intakeAnswers[q.id] ?? ""}
                      onChange={(e) =>
                        setIntakeAnswers({ ...intakeAnswers, [q.id]: e.target.value })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  ) : (
                    <input
                      required={q.required}
                      value={intakeAnswers[q.id] ?? ""}
                      onChange={(e) =>
                        setIntakeAnswers({ ...intakeAnswers, [q.id]: e.target.value })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  )}
                </div>
              ))}

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-60 transition"
                style={{ backgroundColor: "var(--brand-primary)" }}
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Confirming Appointment...
                  </>
                ) : (
                  "Confirm Appointment"
                )}
              </button>
            </form>
          )}
        </div>
      </div>

      {showPoweredBy ? (
        <p className="mt-3 text-center text-[11px] text-slate-400">Powered by TWS Calendar</p>
      ) : null}
    </div>
  );
}
