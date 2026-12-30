"use client";

import { Link2, Loader2, Pencil, Plus, Power, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { ConnectCrmModal } from "@/components/dashboard/ConnectCrmModal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/ToastProvider";
import type { IntakeQuestion } from "@/lib/customer-validators";

export interface EventTypeRow {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  scheduleId: string | null;
  durationMinutes: number;
  bufferBeforeMin: number;
  bufferAfterMin: number;
  minNoticeMin: number;
  maxAdvanceDays: number;
  dailyLimit: number | null;
  locationType: "GOOGLE_MEET" | "PHONE" | "IN_PERSON" | "CUSTOM";
  locationValue: string | null;
  intakeQuestionsJson: IntakeQuestion[];
  isActive: boolean;
  schedule: { id: string; name: string; timezone: string } | null;
  _count: { bookings: number };
}

export interface ScheduleOption {
  id: string;
  name: string;
  timezone: string;
}

export function EventTypesManager({
  initialEvents,
  schedules,
  accountSlug,
}: {
  initialEvents: EventTypeRow[];
  schedules: ScheduleOption[];
  accountSlug: string;
}) {
  const toast = useToast();
  const [events, setEvents] = useState<EventTypeRow[]>(initialEvents);
  const [showCreate, setShowCreate] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EventTypeRow | null>(null);
  const [crmTarget, setCrmTarget] = useState<EventTypeRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [durationMinutes, setDurationMinutes] = useState("30");
  const [bufferBeforeMin, setBufferBeforeMin] = useState("0");
  const [bufferAfterMin, setBufferAfterMin] = useState("10");
  const [minNoticeMin, setMinNoticeMin] = useState("60");
  const [maxAdvanceDays, setMaxAdvanceDays] = useState("60");
  const [dailyLimit, setDailyLimit] = useState("");
  const [locationType, setLocationType] = useState<EventTypeRow["locationType"]>("GOOGLE_MEET");
  const [locationValue, setLocationValue] = useState("");
  const [scheduleId, setScheduleId] = useState(schedules[0]?.id ?? "");
  const [questions, setQuestions] = useState<IntakeQuestion[]>([
    { id: "q-goal", label: "Notes or topic for our meeting", type: "textarea", required: false },
  ]);
  const [submitting, setSubmitting] = useState(false);

  async function refreshList() {
    const res = await fetch("/api/dashboard/event-types");
    if (res.ok) {
      const data = (await res.json()) as { eventTypes: EventTypeRow[] };
      setEvents(data.eventTypes);
    }
  }

  function addQuestion() {
    setQuestions((prev) => [
      ...prev,
      { id: `q-${Date.now()}`, label: "New question", type: "text", required: false },
    ]);
  }

  function updateQuestion(idx: number, patch: Partial<IntakeQuestion>) {
    setQuestions((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  }

  function removeQuestion(idx: number) {
    setQuestions((prev) => prev.filter((_, i) => i !== idx));
  }

  function startCreate() {
    setEditingId(null);
    setTitle("");
    setSlug("");
    setDescription("");
    setDurationMinutes("30");
    setBufferBeforeMin("0");
    setBufferAfterMin("10");
    setMinNoticeMin("60");
    setMaxAdvanceDays("60");
    setDailyLimit("");
    setLocationType("GOOGLE_MEET");
    setLocationValue("");
    setScheduleId(schedules[0]?.id ?? "");
    setQuestions([
      { id: "q-goal", label: "Notes or topic for our meeting", type: "textarea", required: false },
    ]);
    setShowCreate(true);
  }

  function startEdit(ev: EventTypeRow) {
    setEditingId(ev.id);
    setTitle(ev.title);
    setSlug(ev.slug);
    setDescription(ev.description ?? "");
    setDurationMinutes(String(ev.durationMinutes));
    setBufferBeforeMin(String(ev.bufferBeforeMin));
    setBufferAfterMin(String(ev.bufferAfterMin));
    setMinNoticeMin(String(ev.minNoticeMin));
    setMaxAdvanceDays(String(ev.maxAdvanceDays));
    setDailyLimit(ev.dailyLimit ? String(ev.dailyLimit) : "");
    setLocationType(ev.locationType);
    setLocationValue(ev.locationValue ?? "");
    setScheduleId(ev.scheduleId ?? "");
    setQuestions(
      ev.intakeQuestionsJson.length > 0
        ? ev.intakeQuestionsJson
        : [{ id: "q-goal", label: "Notes or topic for our meeting", type: "textarea", required: false }]
    );
    setShowCreate(true);
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const payload = {
        title: title.trim(),
        slug: slug.trim().toLowerCase(),
        description: description.trim() || null,
        scheduleId: scheduleId || null,
        durationMinutes: Number(durationMinutes) || 30,
        bufferBeforeMin: Number(bufferBeforeMin) || 0,
        bufferAfterMin: Number(bufferAfterMin) || 0,
        minNoticeMin: Number(minNoticeMin) || 60,
        maxAdvanceDays: Number(maxAdvanceDays) || 60,
        dailyLimit: dailyLimit.trim() ? Number(dailyLimit) : null,
        locationType,
        locationValue: locationValue.trim() || null,
        intakeQuestionsJson: questions.filter((q) => q.label.trim().length > 0),
        ...(editingId ? {} : { isActive: true }),
      };

      const res = await fetch(
        editingId ? `/api/dashboard/event-types/${editingId}` : "/api/dashboard/event-types",
        {
          method: editingId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to save event type";
        setError(msg);
        toast.error(msg);
        return;
      }
      toast.success(editingId ? "Event type updated." : "Event type created.");
      setShowCreate(false);
      setEditingId(null);
      setTitle("");
      setSlug("");
      setDescription("");
      await refreshList();
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleActive(ev: EventTypeRow) {
    setBusyId(ev.id);
    setError(null);
    try {
      const res = await fetch(`/api/dashboard/event-types/${ev.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !ev.isActive }),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        const msg = data.error ?? "Failed to update event type";
        setError(msg);
        toast.error(msg);
        return;
      }
      toast.success(ev.isActive ? `"${ev.title}" paused.` : `"${ev.title}" activated.`);
      await refreshList();
    } finally {
      setBusyId(null);
    }
  }

  async function deleteEvent(id: string) {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/dashboard/event-types/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        const msg = data.error ?? "Failed to delete event type";
        setError(msg);
        toast.error(msg);
        return;
      }
      setDeleteTarget(null);
      toast.success("Event type deleted.");
      await refreshList();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Booking Event Types</h2>
          <p className="text-xs text-slate-500">
            Configure appointment durations, buffers, location, and custom visitor intake forms.
          </p>
        </div>
        <button
          type="button"
          onClick={() => (showCreate ? setShowCreate(false) : startCreate())}
          className="inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold text-white"
          style={{ backgroundColor: "var(--brand-primary)" }}
        >
          <Plus className="h-4 w-4" />
          New Event Type
        </button>
      </div>

      {error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      {showCreate ? (
        <form
          onSubmit={handleCreate}
          className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs"
        >
          <h3 className="text-sm font-semibold text-slate-900">
            {editingId ? "Edit Event Type" : "Create Event Type"}
          </h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Title</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="30 Min Initial Consultation"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">URL Slug</label>
              <input
                required
                value={slug}
                onChange={(e) => setSlug(e.target.value.toLowerCase())}
                placeholder="initial-consultation"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Availability Schedule
              </label>
              <select
                value={scheduleId}
                onChange={(e) => setScheduleId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Default Account Hours</option>
                {schedules.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.timezone})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Duration (Minutes)</label>
              <select
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="15">15 min</option>
                <option value="30">30 min</option>
                <option value="45">45 min</option>
                <option value="60">60 min</option>
                <option value="90">90 min</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Location Type</label>
              <select
                value={locationType}
                onChange={(e) =>
                  setLocationType(e.target.value as EventTypeRow["locationType"])
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="GOOGLE_MEET">Google Meet</option>
                <option value="PHONE">Phone Call</option>
                <option value="IN_PERSON">In-Person</option>
                <option value="CUSTOM">Custom Link / Address</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Location Details (Optional)
              </label>
              <input
                value={locationValue}
                onChange={(e) => setLocationValue(e.target.value)}
                placeholder="Clinic Room 2 / Zoom URL"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">Buffer Before</label>
                <input
                  type="number"
                  value={bufferBeforeMin}
                  onChange={(e) => setBufferBeforeMin(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Buffer After</label>
                <input
                  type="number"
                  value={bufferAfterMin}
                  onChange={(e) => setBufferAfterMin(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">Min Notice (m)</label>
                <input
                  type="number"
                  value={minNoticeMin}
                  onChange={(e) => setMinNoticeMin(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Max Days Ahead</label>
                <input
                  type="number"
                  value={maxAdvanceDays}
                  onChange={(e) => setMaxAdvanceDays(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Daily Booking Cap (Optional)
              </label>
              <input
                type="number"
                value={dailyLimit}
                onChange={(e) => setDailyLimit(e.target.value)}
                placeholder="Unlimited"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Explain what visitors should prepare before booking..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="border-t border-slate-100 pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-800">Custom Visitor Intake Questions</p>
              <button
                type="button"
                onClick={addQuestion}
                className="text-xs font-semibold text-blue-600 hover:underline"
              >
                + Add Question
              </button>
            </div>
            {questions.map((q, idx) => (
              <div key={q.id} className="grid gap-2 sm:grid-cols-6 items-center">
                <input
                  value={q.label}
                  onChange={(e) => updateQuestion(idx, { label: e.target.value })}
                  className="sm:col-span-3 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  placeholder="Question label"
                />
                <select
                  value={q.type}
                  onChange={(e) =>
                    updateQuestion(idx, { type: e.target.value as IntakeQuestion["type"] })
                  }
                  className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                >
                  <option value="text">Short Text</option>
                  <option value="textarea">Long Text</option>
                  <option value="phone">Phone</option>
                </select>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={q.required}
                    onChange={(e) => updateQuestion(idx, { required: e.target.checked })}
                  />
                  Required
                </label>
                <button
                  type="button"
                  onClick={() => removeQuestion(idx)}
                  className="text-xs text-red-600 hover:underline justify-self-end"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-sm text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {submitting ? "Saving..." : editingId ? "Save Changes" : "Create Event Type"}
            </button>
          </div>
        </form>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {events.length === 0 ? (
          <div className="md:col-span-2 lg:col-span-3 rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            No event types created yet. Create your first appointment type above.
          </div>
        ) : (
          events.map((ev) => (
            <div key={ev.id} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 tws-card-interactive">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900">{ev.title}</h3>
                  <p className="text-xs font-mono text-slate-400">
                    /{accountSlug}/{ev.slug}
                  </p>
                </div>
                <span
                  className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    ev.isActive ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
                  }`}
                >
                  {ev.isActive ? "ACTIVE" : "PAUSED"}
                </span>
              </div>

              <div className="text-xs text-slate-600 space-y-1 border-t border-slate-100 pt-3">
                <p>
                  Duration: <strong>{ev.durationMinutes} min</strong> · Location:{" "}
                  {ev.locationType}
                </p>
                <p>
                  Buffers: {ev.bufferBeforeMin}m before / {ev.bufferAfterMin}m after
                </p>
                <p>
                  Schedule: {ev.schedule?.name ?? "Default"} · {ev._count.bookings} bookings
                </p>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => startEdit(ev)}
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => setCrmTarget(ev)}
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-violet-200 bg-violet-50/80 px-2.5 py-1.5 text-xs font-semibold text-violet-700 hover:bg-violet-100"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  Connect CRM
                </button>
                <button
                  type="button"
                  disabled={busyId === ev.id}
                  onClick={() => toggleActive(ev)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  {busyId === ev.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Power className="h-3.5 w-3.5" />
                  )}
                  {busyId === ev.id ? "Updating..." : ev.isActive ? "Pause" : "Activate"}
                </button>
                <button
                  type="button"
                  disabled={busyId === ev.id}
                  onClick={() => setDeleteTarget(ev)}
                  className="inline-flex items-center justify-center rounded-lg border border-red-200 px-2.5 py-1.5 text-xs text-red-600 hover:bg-red-50 disabled:opacity-60"
                >
                  {busyId === ev.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => (deleteTarget ? deleteEvent(deleteTarget.id) : undefined)}
        loading={Boolean(deleteTarget && busyId === deleteTarget.id)}
        title={`Delete "${deleteTarget?.title}"?`}
        description="This permanently removes this event type and stops its public booking link. Existing booking history remains in your ledger."
        confirmLabel="Delete Event Type"
      />

      <ConnectCrmModal
        open={Boolean(crmTarget)}
        eventTypeId={crmTarget?.id ?? null}
        eventTitle={crmTarget?.title}
        onClose={() => setCrmTarget(null)}
      />
    </div>
  );
}
