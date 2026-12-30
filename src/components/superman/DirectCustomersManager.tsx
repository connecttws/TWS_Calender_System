"use client";

import { Eye, Loader2, Plus, Power } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { dispatchNavigationStart } from "@/components/NavigationProgress";
import { formatMoney } from "@/lib/format";

export interface DirectCustomerRow {
  id: string;
  name: string;
  slug: string;
  ownerEmail: string;
  timezone: string;
  status: "ACTIVE" | "SUSPENDED" | "PENDING";
  subscriptionStatus: string;
  planId: string | null;
  plan: {
    id: string;
    name: string;
    priceMonthlyCents: number;
    currency: string;
  } | null;
  _count: { eventTypes: number; bookings: number };
}

export interface DirectPlanOption {
  id: string;
  name: string;
  priceMonthlyCents: number;
  currency: string;
}

export function DirectCustomersManager({
  initialAccounts,
  plans,
}: {
  initialAccounts: DirectCustomerRow[];
  plans: DirectPlanOption[];
}) {
  const router = useRouter();
  const [accounts, setAccounts] = useState<DirectCustomerRow[]>(initialAccounts);
  const [showCreate, setShowCreate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [impersonatingId, setImpersonatingId] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [password, setPassword] = useState("");
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const [planId, setPlanId] = useState(plans[0]?.id ?? "");
  const [submitting, setSubmitting] = useState(false);

  async function refreshList() {
    const res = await fetch("/api/superman/direct-customers");
    if (res.ok) {
      const data = (await res.json()) as { accounts: DirectCustomerRow[] };
      setAccounts(data.accounts);
    }
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/superman/direct-customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          slug: slug.trim().toLowerCase(),
          ownerName: ownerName.trim(),
          ownerEmail: ownerEmail.trim(),
          password,
          timezone: timezone.trim(),
          planId: planId || null,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Failed to create direct customer");
        return;
      }
      setShowCreate(false);
      setName("");
      setSlug("");
      setOwnerName("");
      setOwnerEmail("");
      setPassword("");
      await refreshList();
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleStatus(acc: DirectCustomerRow) {
    setBusyId(acc.id);
    setError(null);
    const nextStatus = acc.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
    try {
      const res = await fetch(`/api/superman/direct-customers/${acc.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Failed to update account status");
        return;
      }
      await refreshList();
    } finally {
      setBusyId(null);
    }
  }

  async function changePlan(accountId: string, nextPlanId: string) {
    setBusyId(accountId);
    setError(null);
    try {
      const res = await fetch(`/api/superman/direct-customers/${accountId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId: nextPlanId || null }),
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

  async function handleImpersonate(accountId: string) {
    setImpersonatingId(accountId);
    setError(null);
    try {
      const res = await fetch("/api/superman/impersonate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetType: "ACCOUNT", targetId: accountId }),
      });
      const data = (await res.json()) as { error?: string; redirectTo?: string };
      if (!res.ok) {
        setError(data.error ?? "Unable to impersonate customer");
        setImpersonatingId(null);
        return;
      }
      dispatchNavigationStart();
      router.push(data.redirectTo ?? "/dashboard");
      router.refresh();
    } catch {
      setError("Network error while switching workspace.");
      setImpersonatingId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Direct Individual Customers</h2>
          <p className="text-xs text-slate-500">
            Businesses subscribed directly to TWS Calendar (agencyId = null).
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold text-white"
          style={{ backgroundColor: "var(--brand-primary)" }}
        >
          <Plus className="h-4 w-4" />
          New Direct Customer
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
          <h3 className="text-sm font-semibold text-slate-900">Create Direct Business Account</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Business Name</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Consultant Vimal"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Booking Slug</label>
              <input
                required
                value={slug}
                onChange={(e) => setSlug(e.target.value.toLowerCase())}
                onBlur={() => setSlug((s) => s.trim().toLowerCase())}
                placeholder="vimal"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Plan</label>
              <select
                value={planId}
                onChange={(e) => setPlanId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">No Plan Assigned</option>
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({formatMoney(p.priceMonthlyCents, p.currency)}/mo)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Owner Full Name</label>
              <input
                required
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="Vimal Mehta"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Owner Email</label>
              <input
                type="email"
                required
                value={ownerEmail}
                onChange={(e) => setOwnerEmail(e.target.value)}
                placeholder="vimal@consulting.com"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Initial Password</label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 8 characters"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Timezone</label>
              <input
                required
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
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
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Creating...
                </>
              ) : (
                "Create Customer"
              )}
            </button>
          </div>
        </form>
      ) : null}

      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">Business</th>
              <th className="px-4 py-3 font-medium">Owner</th>
              <th className="px-4 py-3 font-medium">Plan</th>
              <th className="px-4 py-3 font-medium">Usage</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {accounts.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                  No direct customers found yet.
                </td>
              </tr>
            ) : (
              accounts.map((acc) => (
                <tr key={acc.id}>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900">{acc.name}</p>
                    <p className="text-xs font-mono text-slate-400">
                      /{acc.slug} · {acc.timezone}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">{acc.ownerEmail}</td>
                  <td className="px-4 py-3 text-xs">
                    <select
                      value={acc.planId ?? ""}
                      disabled={busyId === acc.id}
                      onChange={(e) => changePlan(acc.id, e.target.value)}
                      className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs"
                    >
                      <option value="">Unassigned</option>
                      {plans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {acc._count.eventTypes} events · {acc._count.bookings} bookings
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        acc.status === "ACTIVE"
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-red-50 text-red-700"
                      }`}
                    >
                      {acc.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                    <button
                      type="button"
                      disabled={busyId === acc.id || impersonatingId === acc.id}
                      onClick={() => toggleStatus(acc)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                    >
                      {busyId === acc.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Power className="h-3 w-3" />
                      )}
                      {busyId === acc.id
                        ? "Updating..."
                        : acc.status === "ACTIVE"
                          ? "Suspend"
                          : "Activate"}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === acc.id || impersonatingId === acc.id}
                      onClick={() => handleImpersonate(acc.id)}
                      className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                    >
                      {impersonatingId === acc.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Eye className="h-3 w-3" />
                      )}
                      {impersonatingId === acc.id ? "Opening..." : "View As"}
                    </button>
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
