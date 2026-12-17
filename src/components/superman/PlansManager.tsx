"use client";

import { Loader2, Plus, Power } from "lucide-react";
import { useState, type FormEvent } from "react";
import { formatMoney } from "@/lib/format";

export interface PlanRow {
  id: string;
  name: string;
  slug: string;
  scope: "PLATFORM_AGENCY" | "PLATFORM_DIRECT";
  priceMonthlyCents: number;
  currency: string;
  allowsFullWhitelabel: boolean;
  isActive: boolean;
  limitsJson: {
    maxCustomers?: number;
    maxEvents?: number;
    maxBookingsPerMonth?: number;
  };
  _count: { agencies: number; accounts: number };
}

export function PlansManager({ initialPlans }: { initialPlans: PlanRow[] }) {
  const [plans, setPlans] = useState<PlanRow[]>(initialPlans);
  const [showCreate, setShowCreate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [scope, setScope] = useState<"PLATFORM_AGENCY" | "PLATFORM_DIRECT">("PLATFORM_AGENCY");
  const [priceInr, setPriceInr] = useState("4999");
  const [currency, setCurrency] = useState("INR");
  const [allowsFullWhitelabel, setAllowsFullWhitelabel] = useState(false);
  const [maxCustomers, setMaxCustomers] = useState("25");
  const [maxEvents, setMaxEvents] = useState("10");
  const [submitting, setSubmitting] = useState(false);

  async function refreshList() {
    const res = await fetch("/api/superman/plans");
    if (res.ok) {
      const data = (await res.json()) as { plans: PlanRow[] };
      setPlans(data.plans);
    }
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/superman/plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          slug: slug.trim().toLowerCase(),
          scope,
          priceMonthlyCents: Math.max(0, Number(priceInr) || 0) * 100,
          currency,
          allowsFullWhitelabel: scope === "PLATFORM_AGENCY" ? allowsFullWhitelabel : false,
          limitsJson:
            scope === "PLATFORM_AGENCY"
              ? { maxCustomers: Math.max(1, Number(maxCustomers) || 25) }
              : { maxEvents: Math.max(1, Number(maxEvents) || 10) },
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Failed to create plan");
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

  async function toggleActive(plan: PlanRow) {
    setBusyId(plan.id);
    setError(null);
    try {
      const res = await fetch(`/api/superman/plans/${plan.id}`, {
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
          <h2 className="text-base font-semibold text-slate-900">Subscription Plans & Pricing</h2>
          <p className="text-xs text-slate-500">
            Configure wholesale Agency Reseller tiers and Direct B2B subscription packages.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold text-white"
          style={{ backgroundColor: "var(--brand-primary)" }}
        >
          <Plus className="h-4 w-4" />
          New Plan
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
          <h3 className="text-sm font-semibold text-slate-900">Create Platform Plan</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Plan Name</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Agency Scale"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Slug</label>
              <input
                required
                value={slug}
                onChange={(e) => setSlug(e.target.value.toLowerCase())}
                placeholder="agency-scale"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Channel Scope</label>
              <select
                value={scope}
                onChange={(e) =>
                  setScope(e.target.value as "PLATFORM_AGENCY" | "PLATFORM_DIRECT")
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="PLATFORM_AGENCY">Agency Reseller (B2B2B)</option>
                <option value="PLATFORM_DIRECT">Direct Business (B2B)</option>
              </select>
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
            {scope === "PLATFORM_AGENCY" ? (
              <div>
                <label className="block text-xs font-medium text-slate-700">Max Customers</label>
                <input
                  type="number"
                  value={maxCustomers}
                  onChange={(e) => setMaxCustomers(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-700">Max Event Types</label>
                <input
                  type="number"
                  value={maxEvents}
                  onChange={(e) => setMaxEvents(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            )}
          </div>

          {scope === "PLATFORM_AGENCY" ? (
            <label className="inline-flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={allowsFullWhitelabel}
                onChange={(e) => setAllowsFullWhitelabel(e.target.checked)}
              />
              Allow FULL white-label mode (hides &quot;Powered by TWS Calendar&quot;)
            </label>
          ) : null}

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
              {submitting ? "Creating..." : "Create Plan"}
            </button>
          </div>
        </form>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {plans.map((plan) => (
          <div key={plan.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="inline-flex rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                  {plan.scope === "PLATFORM_AGENCY" ? "Agency Tier" : "Direct Tier"}
                </span>
                <h3 className="mt-1.5 text-base font-bold text-slate-900">{plan.name}</h3>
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
              {plan.scope === "PLATFORM_AGENCY" ? (
                <>
                  <p>
                    Full White-Label:{" "}
                    <strong>{plan.allowsFullWhitelabel ? "Allowed" : "Powered by TWS only"}</strong>
                  </p>
                  <p>Max Customers: {plan.limitsJson.maxCustomers ?? "Unlimited"}</p>
                  <p>Subscribers: {plan._count.agencies} agencies</p>
                </>
              ) : (
                <>
                  <p>Max Event Types: {plan.limitsJson.maxEvents ?? "Unlimited"}</p>
                  <p>Subscribers: {plan._count.accounts} direct accounts</p>
                </>
              )}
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
                  ? "Disable Plan"
                  : "Enable Plan"}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
