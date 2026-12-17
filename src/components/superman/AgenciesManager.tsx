"use client";

import { Eye, Loader2, Plus, Power, Shield } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { dispatchNavigationStart } from "@/components/NavigationProgress";
import { formatMoney } from "@/lib/format";

export interface AgencyRow {
  id: string;
  name: string;
  slug: string;
  status: "ACTIVE" | "SUSPENDED" | "PENDING";
  whitelabelMode: "FULL" | "POWERED_BY_TWS";
  customDomain: string | null;
  domainVerified: boolean;
  planId: string | null;
  plan: {
    id: string;
    name: string;
    priceMonthlyCents: number;
    currency: string;
    allowsFullWhitelabel: boolean;
  } | null;
  commercialRulesJson: {
    minCustomerMonthlyPriceCents?: number;
    maxDiscountPercent?: number;
    maxCustomers?: number;
  };
  users: Array<{ id: string; name: string; email: string }>;
  _count: { accounts: number; bookings: number };
}

export interface AgencyPlanOption {
  id: string;
  name: string;
  priceMonthlyCents: number;
  currency: string;
  allowsFullWhitelabel: boolean;
}

export function AgenciesManager({
  initialAgencies,
  plans,
}: {
  initialAgencies: AgencyRow[];
  plans: AgencyPlanOption[];
}) {
  const router = useRouter();
  const [agencies, setAgencies] = useState<AgencyRow[]>(initialAgencies);
  const [showCreate, setShowCreate] = useState(false);
  const [editingAgency, setEditingAgency] = useState<AgencyRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [impersonatingId, setImpersonatingId] = useState<string | null>(null);

  // Create form state
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [adminName, setAdminName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [whitelabelMode, setWhitelabelMode] = useState<"FULL" | "POWERED_BY_TWS">("POWERED_BY_TWS");
  const [customDomain, setCustomDomain] = useState("");
  const [planId, setPlanId] = useState<string>(plans[0]?.id ?? "");
  const [minCustomerPriceInr, setMinCustomerPriceInr] = useState("499");
  const [maxDiscountPercent, setMaxDiscountPercent] = useState("20");
  const [maxCustomers, setMaxCustomers] = useState("50");
  const [submitting, setSubmitting] = useState(false);

  async function refreshList() {
    const res = await fetch("/api/superman/agencies");
    if (res.ok) {
      const data = (await res.json()) as { agencies: AgencyRow[] };
      setAgencies(data.agencies);
    }
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/superman/agencies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          slug: slug.trim().toLowerCase(),
          adminName: adminName.trim(),
          adminEmail: adminEmail.trim(),
          adminPassword,
          whitelabelMode,
          customDomain: customDomain.trim() ? customDomain.trim() : null,
          domainVerified: false,
          planId: planId || null,
          commercialRules: {
            minCustomerMonthlyPriceCents: Math.max(0, Number(minCustomerPriceInr) || 0) * 100,
            maxDiscountPercent: Math.min(100, Math.max(0, Number(maxDiscountPercent) || 0)),
            maxCustomers: Math.max(1, Number(maxCustomers) || 50),
          },
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Failed to create agency");
        return;
      }
      setShowCreate(false);
      setName("");
      setSlug("");
      setAdminName("");
      setAdminEmail("");
      setAdminPassword("");
      setCustomDomain("");
      await refreshList();
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleStatus(agency: AgencyRow) {
    setBusyId(agency.id);
    setError(null);
    const nextStatus = agency.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
    try {
      const res = await fetch(`/api/superman/agencies/${agency.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Failed to update agency status");
        return;
      }
      await refreshList();
    } finally {
      setBusyId(null);
    }
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingAgency) return;
    setBusyId(editingAgency.id);
    setError(null);
    try {
      const res = await fetch(`/api/superman/agencies/${editingAgency.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          whitelabelMode: editingAgency.whitelabelMode,
          customDomain: editingAgency.customDomain?.trim() || null,
          domainVerified: editingAgency.domainVerified,
          planId: editingAgency.planId || null,
          commercialRules: editingAgency.commercialRulesJson,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Failed to update agency settings");
        return;
      }
      setEditingAgency(null);
      await refreshList();
    } finally {
      setBusyId(null);
    }
  }

  async function handleImpersonate(agencyId: string) {
    setImpersonatingId(agencyId);
    setError(null);
    try {
      const res = await fetch("/api/superman/impersonate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetType: "AGENCY", targetId: agencyId }),
      });
      const data = (await res.json()) as { error?: string; redirectTo?: string };
      if (!res.ok) {
        setError(data.error ?? "Unable to impersonate agency");
        setImpersonatingId(null);
        return;
      }
      dispatchNavigationStart();
      router.push(data.redirectTo ?? "/agency");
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
          <h2 className="text-base font-semibold text-slate-900">Registered Agencies</h2>
          <p className="text-xs text-slate-500">
            Create white-label reseller agencies, set commercial rules, and manage domain/status.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold text-white"
          style={{ backgroundColor: "var(--brand-primary)" }}
        >
          <Plus className="h-4 w-4" />
          New Agency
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
          <h3 className="text-sm font-semibold text-slate-900">Create White-Label Agency</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Agency Name</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="ABC Marketing Agency"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Subdomain Slug</label>
              <input
                required
                value={slug}
                onChange={(e) => setSlug(e.target.value.toLowerCase())}
                placeholder="abc"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Subscription Plan</label>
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
              <label className="block text-xs font-medium text-slate-700">Primary Admin Name</label>
              <input
                required
                value={adminName}
                onChange={(e) => setAdminName(e.target.value)}
                placeholder="Rajesh Sharma"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Admin Email</label>
              <input
                type="email"
                required
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
                placeholder="admin@abcmarketing.com"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Initial Password</label>
              <input
                type="password"
                required
                minLength={8}
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                placeholder="Min 8 characters"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">White-Label Mode</label>
              <select
                value={whitelabelMode}
                onChange={(e) =>
                  setWhitelabelMode(e.target.value as "FULL" | "POWERED_BY_TWS")
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="POWERED_BY_TWS">Powered by TWS</option>
                <option value="FULL">Full White-Label</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Custom Domain (Optional)
              </label>
              <input
                value={customDomain}
                onChange={(e) => setCustomDomain(e.target.value)}
                placeholder="cal.abcmarketing.com"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-slate-700">Floor (INR)</label>
                <input
                  type="number"
                  value={minCustomerPriceInr}
                  onChange={(e) => setMinCustomerPriceInr(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-700">Max Disc %</label>
                <input
                  type="number"
                  value={maxDiscountPercent}
                  onChange={(e) => setMaxDiscountPercent(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-700">Max Cust</label>
                <input
                  type="number"
                  value={maxCustomers}
                  onChange={(e) => setMaxCustomers(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2 text-sm"
                />
              </div>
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
                "Create Agency"
              )}
            </button>
          </div>
        </form>
      ) : null}

      {editingAgency ? (
        <form
          onSubmit={handleSaveEdit}
          className="rounded-xl border border-blue-200 bg-blue-50/40 p-5 space-y-4"
        >
          <h3 className="text-sm font-semibold text-slate-900">
            Configure White-Label & Commercial Rules: {editingAgency.name}
          </h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-xs font-medium text-slate-700">White-Label Mode</label>
              <select
                value={editingAgency.whitelabelMode}
                onChange={(e) =>
                  setEditingAgency({
                    ...editingAgency,
                    whitelabelMode: e.target.value as "FULL" | "POWERED_BY_TWS",
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="POWERED_BY_TWS">POWERED_BY_TWS</option>
                <option value="FULL">FULL</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Plan</label>
              <select
                value={editingAgency.planId ?? ""}
                onChange={(e) =>
                  setEditingAgency({ ...editingAgency, planId: e.target.value || null })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">No Plan</option>
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Custom Domain</label>
              <input
                value={editingAgency.customDomain ?? ""}
                onChange={(e) =>
                  setEditingAgency({ ...editingAgency, customDomain: e.target.value })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono"
              />
            </div>
            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={editingAgency.domainVerified}
                  onChange={(e) =>
                    setEditingAgency({ ...editingAgency, domainVerified: e.target.checked })
                  }
                />
                Domain Verified
              </label>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Min Customer Price (Paise/Cents)
              </label>
              <input
                type="number"
                value={editingAgency.commercialRulesJson.minCustomerMonthlyPriceCents ?? 0}
                onChange={(e) =>
                  setEditingAgency({
                    ...editingAgency,
                    commercialRulesJson: {
                      ...editingAgency.commercialRulesJson,
                      minCustomerMonthlyPriceCents: Number(e.target.value) || 0,
                    },
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Max Discount %</label>
              <input
                type="number"
                value={editingAgency.commercialRulesJson.maxDiscountPercent ?? 20}
                onChange={(e) =>
                  setEditingAgency({
                    ...editingAgency,
                    commercialRulesJson: {
                      ...editingAgency.commercialRulesJson,
                      maxDiscountPercent: Number(e.target.value) || 0,
                    },
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Max Customers</label>
              <input
                type="number"
                value={editingAgency.commercialRulesJson.maxCustomers ?? 50}
                onChange={(e) =>
                  setEditingAgency({
                    ...editingAgency,
                    commercialRulesJson: {
                      ...editingAgency.commercialRulesJson,
                      maxCustomers: Number(e.target.value) || 1,
                    },
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingAgency(null)}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busyId === editingAgency.id}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            >
              {busyId === editingAgency.id ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                "Save Changes"
              )}
            </button>
          </div>
        </form>
      ) : null}

      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">Agency</th>
              <th className="px-4 py-3 font-medium">Primary Admin</th>
              <th className="px-4 py-3 font-medium">Plan & Rules</th>
              <th className="px-4 py-3 font-medium">White-Label / Domain</th>
              <th className="px-4 py-3 font-medium">Usage</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {agencies.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                  No agencies created yet.
                </td>
              </tr>
            ) : (
              agencies.map((agency) => (
                <tr key={agency.id}>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900">{agency.name}</p>
                    <p className="text-xs font-mono text-slate-400">{agency.slug}</p>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {agency.users[0] ? (
                      <>
                        <p className="font-medium text-slate-800">{agency.users[0].name}</p>
                        <p>{agency.users[0].email}</p>
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    <p className="font-medium text-slate-800">{agency.plan?.name ?? "Unassigned"}</p>
                    <p className="text-slate-400">
                      Floor:{" "}
                      {formatMoney(
                        agency.commercialRulesJson.minCustomerMonthlyPriceCents ?? 0
                      )}{" "}
                      · Max {agency.commercialRulesJson.maxCustomers ?? "—"}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                      <Shield className="h-3 w-3" />
                      {agency.whitelabelMode}
                    </span>
                    <p className="mt-1 font-mono text-slate-500">
                      {agency.customDomain ?? `${agency.slug}.twscalendar.com`}
                      {agency.customDomain ? (agency.domainVerified ? " ✓" : " (unverified)") : ""}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    <p>{agency._count.accounts} customers</p>
                    <p className="text-slate-400">{agency._count.bookings} bookings</p>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        agency.status === "ACTIVE"
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-red-50 text-red-700"
                      }`}
                    >
                      {agency.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setEditingAgency(agency)}
                      className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Configure
                    </button>
                    <button
                      type="button"
                      disabled={busyId === agency.id || impersonatingId === agency.id}
                      onClick={() => toggleStatus(agency)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                    >
                      {busyId === agency.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Power className="h-3 w-3" />
                      )}
                      {busyId === agency.id
                        ? "Updating..."
                        : agency.status === "ACTIVE"
                          ? "Suspend"
                          : "Activate"}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === agency.id || impersonatingId === agency.id}
                      onClick={() => handleImpersonate(agency.id)}
                      className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                    >
                      {impersonatingId === agency.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Eye className="h-3 w-3" />
                      )}
                      {impersonatingId === agency.id ? "Opening..." : "View As"}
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
