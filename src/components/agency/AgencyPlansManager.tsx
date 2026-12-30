"use client";

import { Loader2, Plus, Power } from "lucide-react";
import { useState, type FormEvent } from "react";
import { formatMoney } from "@/lib/format";

export interface AgencyCustomerPlanRow {
  id: string;
  name: string;
  slug: string;
  priceMonthlyCents: number;
  currency: string;
  isActive: boolean;
  limitsJson: {
    maxEvents?: number;
    maxBookingsPerMonth?: number;
  };
  _count: { accounts: number };
}

export function AgencyPlansManager({
  initialPlans,
  minFloorCents,
}: {
  initialPlans: AgencyCustomerPlanRow[];
  minFloorCents: number;
}) {
  const [plans, setPlans] = useState<AgencyCustomerPlanRow[]>(initialPlans);
  const [showCreate, setShowCreate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [priceInr, setPriceInr] = useState(String(Math.max(999, Math.ceil(minFloorCents / 100))));
  const [currency, setCurrency] = useState("INR");
  const [maxEvents, setMaxEvents] = useState("10");
  const [maxBookingsPerMonth, setMaxBookingsPerMonth] = useState("200");
  const [submitting, setSubmitting] = useState(false);

  async function refreshList() {
    const res = await fetch("/api/agency/plans");
    if (res.ok) {
      const data = (await res.json()) as { plans: AgencyCustomerPlanRow[] };
      setPlans(data.plans);
    }
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/agency/plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          slug: slug.trim().toLowerCase(),
          priceMonthlyCents: Math.max(0, Number(priceInr) || 0) * 100,
          currency,
          limitsJson: {
            maxEvents: Math.max(1, Number(maxEvents) || 10),
            maxBookingsPerMonth: Math.max(1, Number(maxBookingsPerMonth) || 200),
          },
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Failed to create customer plan");
        return;
      }
      setShowCreate(false);
      setName("");
      setSlug("");
      await refreshList();
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleActive(plan: AgencyCustomerPlanRow) {
    setBusyId(plan.id);
    setError(null);
    try {
      const res = await fetch(`/api/agency/plans/${plan.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !plan.isActive }),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        setError(data.error ?? "Failed to update plan");
        return;
      }
      await refreshList();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Customer Retail Pricing</h2>
          <p className="text-xs text-slate-500">
            Define packages for your customers (TWS minimum floor:{" "}
            <strong>{formatMoney(minFloorCents)}/mo</strong>).
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold text-white"
          style={{ backgroundColor: "var(--brand-primary)" }}
        >
          <Plus className="h-4 w-4" />
          New Customer Plan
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
          className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
        >
          <h3 className="text-sm font-semibold text-slate-900">Create Customer Package</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Package Name</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Clinic Pro"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Slug</label>
              <input
                required
                value={slug}
                onChange={(e) => setSlug(e.target.value.toLowerCase())}
                placeholder="clinic-pro"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Monthly Price ({currency})
              </label>
              <input
                type="number"
                required
                value={priceInr}
                onChange={(e) => setPriceInr(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Currency</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="INR">INR</option>
                <option value="USD">USD</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Max Event Types</label>
              <input
                type="number"
                value={maxEvents}
                onChange={(e) => setMaxEvents(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Max Monthly Bookings
              </label>
              <input
                type="number"
                value={maxBookingsPerMonth}
                onChange={(e) => setMaxBookingsPerMonth(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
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
              {submitting ? "Creating..." : "Create Package"}
            </button>
          </div>
        </form>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {plans.length === 0 ? (
          <div className="md:col-span-2 lg:col-span-3 rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            No retail packages defined yet. Create your first customer package above.
          </div>
        ) : (
          plans.map((plan) => (
            <div key={plan.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900">{plan.name}</h3>
                  <p className="text-xs font-mono text-slate-400">{plan.slug}</p>
                </div>
                <span
                  className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    plan.isActive ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
                  }`}
                >
                  {plan.isActive ? "ACTIVE" : "ARCHIVED"}
                </span>
              </div>

              <p className="text-2xl font-bold text-slate-900">
                {formatMoney(plan.priceMonthlyCents, plan.currency)}
                <span className="text-xs font-normal text-slate-500"> / month</span>
              </p>

              <div className="text-xs text-slate-600 space-y-1 border-t border-slate-100 pt-3">
                <p>Max Event Types: {plan.limitsJson.maxEvents ?? "Unlimited"}</p>
                <p>Max Monthly Bookings: {plan.limitsJson.maxBookingsPerMonth ?? "Unlimited"}</p>
                <p>Active Customers: {plan._count.accounts}</p>
              </div>

              <button
                type="button"
                disabled={busyId === plan.id}
                onClick={() => toggleActive(plan)}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                {busyId === plan.id ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Power className="h-3.5 w-3.5" />
                )}
                {busyId === plan.id
                  ? "Updating..."
                  : plan.isActive
                    ? "Disable Package"
                    : "Enable Package"}
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
