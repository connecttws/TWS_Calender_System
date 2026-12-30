"use client";

import { CalendarOff, CheckCircle2, Loader2, Plus, Save, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useToast } from "@/components/ui/ToastProvider";
import { WEEKDAY_KEYS, type TimeWindow, type WeeklyRules } from "@/lib/customer-validators";

const DAY_LABELS: Record<(typeof WEEKDAY_KEYS)[number], string> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
  sun: "Sunday",
};

export interface OverrideRow {
  id: string;
  date: string;
  isUnavailable: boolean;
  customWindowsJson: TimeWindow[];
}

export interface ScheduleRow {
  id: string;
  name: string;
  timezone: string;
  isDefault: boolean;
  weeklyRulesJson: WeeklyRules;
  overrides: OverrideRow[];
}

const DEFAULT_RULES: WeeklyRules = {
  mon: [{ start: "09:00", end: "17:00" }],
  tue: [{ start: "09:00", end: "17:00" }],
  wed: [{ start: "09:00", end: "17:00" }],
  thu: [{ start: "09:00", end: "17:00" }],
  fri: [{ start: "09:00", end: "17:00" }],
  sat: [],
  sun: [],
};

export function AvailabilityManager({
  initialSchedules,
}: {
  initialSchedules: ScheduleRow[];
}) {
  const toast = useToast();
  const [schedules, setSchedules] = useState<ScheduleRow[]>(initialSchedules);
  const [selectedId, setSelectedId] = useState<string>(initialSchedules[0]?.id ?? "");
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newTimezone, setNewTimezone] = useState("Asia/Kolkata");
  const [overrideDate, setOverrideDate] = useState("");
  const [overrideUnavailable, setOverrideUnavailable] = useState(true);
  const [overrideStart, setOverrideStart] = useState("10:00");
  const [overrideEnd, setOverrideEnd] = useState("14:00");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savingOverride, setSavingOverride] = useState(false);
  const [deletingOverrideId, setDeletingOverrideId] = useState<string | null>(null);

  const selected = schedules.find((s) => s.id === selectedId) ?? schedules[0] ?? null;

  async function refreshList(keepId?: string) {
    const res = await fetch("/api/dashboard/availability");
    if (res.ok) {
      const data = (await res.json()) as { schedules: ScheduleRow[] };
      setSchedules(data.schedules);
      if (keepId) setSelectedId(keepId);
      else if (!data.schedules.some((s) => s.id === selectedId)) {
        setSelectedId(data.schedules[0]?.id ?? "");
      }
    }
  }

  async function handleCreateSchedule(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    setSaving(true);
    try {
      const res = await fetch("/api/dashboard/availability", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName,
          timezone: newTimezone,
          weeklyRulesJson: DEFAULT_RULES,
          isDefault: schedules.length === 0,
        }),
      });
      const data = (await res.json()) as { error?: string; schedule?: { id: string } };
      if (!res.ok) {
        setError(data.error ?? "Failed to create schedule");
        return;
      }
      setShowCreate(false);
      setNewName("");
      await refreshList(data.schedule?.id);
      setFeedback("Availability schedule created.");
    } finally {
      setSaving(false);
    }
  }

  function updateSelectedDay(day: (typeof WEEKDAY_KEYS)[number], windows: TimeWindow[]) {
    if (!selected) return;
    setSchedules((prev) =>
      prev.map((s) =>
        s.id === selected.id
          ? { ...s, weeklyRulesJson: { ...s.weeklyRulesJson, [day]: windows } }
          : s
      )
    );
  }

  async function handleSaveSchedule() {
    if (!selected) return;
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/dashboard/availability/${selected.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: selected.name,
          timezone: selected.timezone,
          weeklyRulesJson: selected.weeklyRulesJson,
          isDefault: selected.isDefault,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to save schedule";
        setError(msg);
        toast.error(msg);
        return;
      }
      setFeedback("Weekly hours saved.");
      toast.success("Weekly hours saved.");
      await refreshList(selected.id);
    } finally {
      setSaving(false);
    }
  }

  async function handleAddOverride(e: FormEvent) {
    e.preventDefault();
    if (!selected || !overrideDate) return;
    setError(null);
    setFeedback(null);
    setSavingOverride(true);
    try {
      const res = await fetch(`/api/dashboard/availability/${selected.id}/overrides`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: overrideDate,
          isUnavailable: overrideUnavailable,
          customWindowsJson: overrideUnavailable
            ? []
            : [{ start: overrideStart, end: overrideEnd }],
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Failed to add date override");
        return;
      }
      setOverrideDate("");
      setFeedback("Date override saved.");
      await refreshList(selected.id);
    } finally {
      setSavingOverride(false);
    }
  }

  async function handleDeleteOverride(overrideId: string) {
    if (!selected) return;
    setDeletingOverrideId(overrideId);
    try {
      const res = await fetch(
        `/api/dashboard/availability/${selected.id}/overrides?overrideId=${overrideId}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        await refreshList(selected.id);
      }
    } finally {
      setDeletingOverrideId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Availability & Working Hours</h2>
          <p className="text-xs text-slate-500">
            Configure recurring weekly hours and date-specific holiday overrides.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold text-white"
          style={{ backgroundColor: "var(--brand-primary)" }}
        >
          <Plus className="h-4 w-4" />
          New Schedule
        </button>
      </div>

      {feedback ? (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4" />
          {feedback}
        </div>
      ) : null}

      {error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      {showCreate ? (
        <form
          onSubmit={handleCreateSchedule}
          className="rounded-xl border border-slate-200 bg-white p-5 flex flex-wrap items-end gap-3"
        >
          <div className="flex-1 min-w-48">
            <label className="block text-xs font-medium text-slate-700">Schedule Name</label>
            <input
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Evening Consultation Hours"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="w-56">
            <label className="block text-xs font-medium text-slate-700">Timezone</label>
            <input
              required
              value={newTimezone}
              onChange={(e) => setNewTimezone(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {saving ? "Creating..." : "Create"}
          </button>
        </form>
      ) : null}

      {schedules.length > 0 && selected ? (
        <>
          <div className="flex flex-wrap gap-2">
            {schedules.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelectedId(s.id)}
                className={`rounded-lg px-3.5 py-2 text-sm font-medium border ${
                  s.id === selected.id
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {s.name} {s.isDefault ? "(Default)" : ""}
              </button>
            ))}
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    value={selected.name}
                    onChange={(e) =>
                      setSchedules((prev) =>
                        prev.map((s) => (s.id === selected.id ? { ...s, name: e.target.value } : s))
                      )
                    }
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold"
                  />
                  <input
                    value={selected.timezone}
                    onChange={(e) =>
                      setSchedules((prev) =>
                        prev.map((s) =>
                          s.id === selected.id ? { ...s, timezone: e.target.value } : s
                        )
                      )
                    }
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono"
                  />
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveSchedule}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-60"
                >
                  {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  {saving ? "Saving..." : "Save Hours"}
                </button>
              </div>

              <div className="space-y-3">
                {WEEKDAY_KEYS.map((day) => {
                  const windows = selected.weeklyRulesJson[day] ?? [];
                  return (
                    <div
                      key={day}
                      className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3 last:border-b-0"
                    >
                      <div className="w-28 pt-1.5">
                        <span className="text-sm font-medium text-slate-800">{DAY_LABELS[day]}</span>
                      </div>
                      <div className="flex-1 space-y-2">
                        {windows.length === 0 ? (
                          <p className="text-xs text-slate-400 pt-1.5">Unavailable</p>
                        ) : (
                          windows.map((win, idx) => (
                            <div key={idx} className="flex items-center gap-2">
                              <input
                                type="time"
                                value={win.start}
                                onChange={(e) => {
                                  const next = windows.map((w, i) =>
                                    i === idx ? { ...w, start: e.target.value } : w
                                  );
                                  updateSelectedDay(day, next);
                                }}
                                className="rounded-md border border-slate-300 px-2 py-1 text-xs"
                              />
                              <span className="text-xs text-slate-400">to</span>
                              <input
                                type="time"
                                value={win.end}
                                onChange={(e) => {
                                  const next = windows.map((w, i) =>
                                    i === idx ? { ...w, end: e.target.value } : w
                                  );
                                  updateSelectedDay(day, next);
                                }}
                                className="rounded-md border border-slate-300 px-2 py-1 text-xs"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  updateSelectedDay(
                                    day,
                                    windows.filter((_, i) => i !== idx)
                                  )
                                }
                                className="text-xs text-red-600 hover:underline"
                              >
                                Remove
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          updateSelectedDay(day, [...windows, { start: "09:00", end: "17:00" }])
                        }
                        className="text-xs font-semibold text-blue-600 hover:underline pt-1.5"
                      >
                        + Add Window
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
              <div className="flex items-center gap-2">
                <CalendarOff className="h-4 w-4 text-slate-700" />
                <h3 className="text-sm font-semibold text-slate-900">Date Overrides & Holidays</h3>
              </div>

              <form onSubmit={handleAddOverride} className="space-y-3 border-b border-slate-100 pb-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Date</label>
                  <input
                    type="date"
                    required
                    value={overrideDate}
                    onChange={(e) => setOverrideDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={overrideUnavailable}
                    onChange={(e) => setOverrideUnavailable(e.target.checked)}
                  />
                  Mark entire day unavailable (Holiday)
                </label>

                {!overrideUnavailable ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="time"
                      value={overrideStart}
                      onChange={(e) => setOverrideStart(e.target.value)}
                      className="rounded-md border border-slate-300 px-2 py-1 text-xs"
                    />
                    <span className="text-xs text-slate-400">to</span>
                    <input
                      type="time"
                      value={overrideEnd}
                      onChange={(e) => setOverrideEnd(e.target.value)}
                      className="rounded-md border border-slate-300 px-2 py-1 text-xs"
                    />
                  </div>
                ) : null}

                <button
                  type="submit"
                  disabled={savingOverride}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"
                >
                  {savingOverride ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                  {savingOverride ? "Saving Override..." : "Save Date Override"}
                </button>
              </form>

              <div className="space-y-2">
                {selected.overrides.length === 0 ? (
                  <p className="text-xs text-slate-400">No date overrides added yet.</p>
                ) : (
                  selected.overrides.map((ov) => (
                    <div
                      key={ov.id}
                      className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-mono font-semibold text-slate-800">
                          {ov.date.slice(0, 10)}
                        </p>
                        <p className="text-slate-500">
                          {ov.isUnavailable
                            ? "Unavailable all day"
                            : ov.customWindowsJson.map((w) => `${w.start}-${w.end}`).join(", ")}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={deletingOverrideId === ov.id}
                        onClick={() => handleDeleteOverride(ov.id)}
                        className="text-red-600 hover:text-red-700 disabled:opacity-50"
                      >
                        {deletingOverrideId === ov.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No availability schedule found. Create your first schedule above.
        </div>
      )}
    </div>
  );
}
