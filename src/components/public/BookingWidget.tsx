"use client";

import { Calendar, CheckCircle2, Clock, Globe, MapPin, Video } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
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
}: BookingWidgetProps) {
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
  const [selectedDate, setSelectedDate] = useState(() => {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    return tomorrow.toISOString().slice(0, 10);
  });
  const [slots, setSlots] = useState<SlotOption[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<SlotOption | null>(null);

  const [visitorName, setVisitorName] = useState("");
  const [visitorEmail, setVisitorEmail] = useState("");
  const [visitorPhone, setVisitorPhone] = useState("");
  const [intakeAnswers, setIntakeAnswers] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [confirmed, setConfirmed] = useState<{
    startUtc: string;
    meetingUrl: string | null;
    managePath: string;
  } | null>(null);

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
        error?: string;
        booking?: { startUtc: string; meetingUrl: string | null };
        managePath?: string;
      };
      if (!res.ok) {
        setError(data.error ?? "Could not confirm booking");
        return;
      }
      setConfirmed({
        startUtc: data.booking?.startUtc ?? selectedSlot.startUtc,
        meetingUrl: data.booking?.meetingUrl ?? null,
        managePath: data.managePath ?? "/",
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
      <div className="max-w-lg mx-auto rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-4 shadow-xs">
        <div className="mx-auto h-12 w-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center">
          <CheckCircle2 className="h-7 w-7" />
        </div>
        <h2 className="text-xl font-bold text-slate-900">Appointment Confirmed!</h2>
        <p className="text-sm text-slate-600">
          Your <strong>{eventTitle}</strong> with <strong>{accountName}</strong> is booked.
        </p>
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-700 space-y-1.5">
          <p className="font-semibold">
            {new Date(confirmed.startUtc).toLocaleString("en-US", {
              timeZone: visitorTimezone,
              dateStyle: "full",
              timeStyle: "short",
            })}{" "}
            ({visitorTimezone})
          </p>
          {confirmed.meetingUrl ? (
            <p className="inline-flex items-center gap-1 text-blue-600 font-medium">
              <Video className="h-3.5 w-3.5" />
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
    <div className={isEmbedded ? "w-full" : "max-w-4xl mx-auto"}>
      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden grid md:grid-cols-5">
        <div className="md:col-span-2 bg-slate-50 border-b md:border-b-0 md:border-r border-slate-200 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <div
              className="h-8 w-8 rounded-lg flex items-center justify-center text-white"
              style={{ backgroundColor: "var(--brand-primary)" }}
            >
              <Calendar className="h-4 w-4" />
            </div>
            <span className="text-xs font-semibold text-slate-500">{brandName}</span>
          </div>

          <div>
            <p className="text-sm font-medium text-slate-500">{accountName}</p>
            <h1 className="text-xl font-bold text-slate-900 mt-0.5">{eventTitle}</h1>
            {eventDescription ? (
              <p className="mt-2 text-xs text-slate-600">{eventDescription}</p>
            ) : accountBio ? (
              <p className="mt-2 text-xs text-slate-600">{accountBio}</p>
            ) : null}
          </div>

          <div className="space-y-2 pt-2 text-xs text-slate-600">
            <p className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-slate-400" />
              {durationMinutes} minutes
            </p>
            <p className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-slate-400" />
              {locationType.replace("_", " ")}
              {locationValue ? ` · ${locationValue}` : ""}
            </p>
          </div>
        </div>

        <div className="md:col-span-3 p-6 space-y-5">
          {error ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          ) : null}

          {!selectedSlot ? (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Select Date</label>
                  <input
                    type="date"
                    value={selectedDate}
                    min={new Date().toISOString().slice(0, 10)}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    <Globe className="inline h-3.5 w-3.5 mr-1" />
                    Your Timezone
                  </label>
                  <select
                    value={visitorTimezone}
                    onChange={(e) => setCustomTimezone(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    {timezoneOptions.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-700 mb-2">Available Time Slots</p>
                {loadingSlots ? (
                  <p className="text-xs text-slate-500 py-6 text-center">Loading open slots...</p>
                ) : slots.length === 0 ? (
                  <p className="text-xs text-slate-500 py-6 text-center rounded-lg border border-slate-200 bg-slate-50">
                    No open slots on this date. Please select another date.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-64 overflow-y-auto pr-1">
                    {slots.map((slot) => (
                      <button
                        key={slot.startUtc}
                        type="button"
                        onClick={() => setSelectedSlot(slot)}
                        className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-800 hover:border-slate-900 hover:bg-slate-50"
                      >
                        {slot.labelVisitorTz}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <form onSubmit={handleConfirm} className="space-y-3.5">
              <div className="flex items-center justify-between rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs">
                <span>
                  Selected:{" "}
                  <strong>
                    {selectedDate} · {selectedSlot.labelVisitorTz}
                  </strong>{" "}
                  ({visitorTimezone})
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedSlot(null)}
                  className="font-semibold text-blue-600 hover:underline"
                >
                  Change
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Your Name *</label>
                  <input
                    required
                    value={visitorName}
                    onChange={(e) => setVisitorName(e.target.value)}
                    placeholder="Full name"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Email *</label>
                  <input
                    type="email"
                    required
                    value={visitorEmail}
                    onChange={(e) => setVisitorEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Phone / WhatsApp (Optional)
                </label>
                <input
                  value={visitorPhone}
                  onChange={(e) => setVisitorPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              {intakeQuestions.map((q) => (
                <div key={q.id}>
                  <label className="block text-xs font-medium text-slate-700">
                    {q.label} {q.required ? "*" : ""}
                  </label>
                  {q.type === "textarea" ? (
                    <textarea
                      rows={2}
                      required={q.required}
                      value={intakeAnswers[q.id] ?? ""}
                      onChange={(e) =>
                        setIntakeAnswers({ ...intakeAnswers, [q.id]: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  ) : (
                    <input
                      required={q.required}
                      value={intakeAnswers[q.id] ?? ""}
                      onChange={(e) =>
                        setIntakeAnswers({ ...intakeAnswers, [q.id]: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  )}
                </div>
              ))}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
                style={{ backgroundColor: "var(--brand-primary)" }}
              >
                {submitting ? "Confirming..." : "Confirm Appointment"}
              </button>
            </form>
          )}
        </div>
      </div>

      {showPoweredBy ? (
        <p className="mt-4 text-center text-xs text-slate-400">Powered by TWS Calendar</p>
      ) : null}
    </div>
  );
}
