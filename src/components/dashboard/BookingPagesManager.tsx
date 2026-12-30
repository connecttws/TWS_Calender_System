"use client";

import { CheckCircle2, Code2, Copy, ExternalLink, Loader2, Save } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useToast } from "@/components/ui/ToastProvider";
import { buildEmbedSnippets } from "@/lib/customer-validators";

interface EventSlugOption {
  id: string;
  title: string;
  slug: string;
}

export function BookingPagesManager({
  initialName,
  initialSlug,
  initialTimezone,
  initialBio,
  publicBaseUrl,
  events,
}: {
  initialName: string;
  initialSlug: string;
  initialTimezone: string;
  initialBio: string;
  publicBaseUrl: string;
  events: EventSlugOption[];
}) {
  const toast = useToast();
  const [name, setName] = useState(initialName);
  const [slug, setSlug] = useState(initialSlug);
  const [timezone, setTimezone] = useState(initialTimezone);
  const [bio, setBio] = useState(initialBio);
  const [selectedEventSlug, setSelectedEventSlug] = useState(events[0]?.slug ?? "");
  const [saving, setSaving] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const snippets = buildEmbedSnippets(
    publicBaseUrl,
    slug || "workspace",
    selectedEventSlug || undefined
  );

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    setError(null);
    try {
      const res = await fetch("/api/dashboard/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          slug: slug.trim().toLowerCase(),
          timezone: timezone.trim(),
          bio: bio.trim() || null,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to update booking page settings";
        setError(msg);
        toast.error(msg);
        return;
      }
      setFeedback("Booking page profile saved.");
      toast.success("Booking page profile saved.");
    } finally {
      setSaving(false);
    }
  }

  async function copyText(key: string, text: string) {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    toast.info("Copied to clipboard.");
    setTimeout(() => setCopiedKey(null), 1800);
  }

  return (
    <div className="space-y-6">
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

      <form
        onSubmit={handleSave}
        className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs"
      >
        <h2 className="text-sm font-semibold text-slate-900">Public Booking Page Profile</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-medium text-slate-700">Display Name</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Page Slug</label>
            <input
              required
              value={slug}
              onChange={(e) => setSlug(e.target.value.toLowerCase())}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Default Timezone</label>
            <input
              required
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700">Welcome Bio</label>
          <textarea
            rows={2}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Welcome to my scheduling page. Choose a convenient time slot below."
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {saving ? "Saving..." : "Save Profile"}
          </button>
        </div>
      </form>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Code2 className="h-4 w-4 text-slate-700" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Share Link & Website Embeds</h2>
              <p className="text-xs text-slate-500">
                Drop these snippets into WordPress, Webflow, React, or any HTML site.
              </p>
            </div>
          </div>

          <select
            value={selectedEventSlug}
            onChange={(e) => setSelectedEventSlug(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
          >
            <option value="">All Event Types (Profile Page)</option>
            {events.map((ev) => (
              <option key={ev.id} value={ev.slug}>
                {ev.title} (/{ev.slug})
              </option>
            ))}
          </select>
        </div>

        <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-mono text-slate-700 truncate">{snippets.bookingUrl}</span>
          <div className="flex items-center gap-2">
            <a
              href={snippets.bookingUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <ExternalLink className="h-3 w-3" />
              Open Page
            </a>
            <button
              type="button"
              onClick={() => copyText("url", snippets.bookingUrl)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Copy className="h-3 w-3" />
              {copiedKey === "url" ? "Copied" : "Copy Link"}
            </button>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          {[
            { key: "inline", title: "Inline Iframe Embed", code: snippets.inlineIframe },
            { key: "popup", title: "Booking Button Link", code: snippets.popupLink },
            { key: "widget", title: "Floating Corner Button", code: snippets.floatingWidget },
          ].map((block) => (
            <div key={block.key} className="rounded-lg border border-slate-200 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-800">{block.title}</p>
                <button
                  type="button"
                  onClick={() => copyText(block.key, block.code)}
                  className="text-xs font-semibold text-blue-600 hover:underline"
                >
                  {copiedKey === block.key ? "Copied!" : "Copy Code"}
                </button>
              </div>
              <pre className="rounded bg-slate-950 p-2.5 text-[11px] text-slate-100 overflow-x-auto max-h-44">
                {block.code}
              </pre>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
