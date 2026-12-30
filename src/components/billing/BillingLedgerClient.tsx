"use client";

import { CheckCircle2, Loader2, Plus, Receipt } from "lucide-react";
import { useState, type FormEvent } from "react";
import { formatMoney } from "@/lib/format";

export interface InvoiceRow {
  id: string;
  scope: "PLATFORM_AGENCY" | "PLATFORM_DIRECT" | "AGENCY_CUSTOMER";
  amountCents: number;
  currency: string;
  status: "OPEN" | "PAID" | "PAST_DUE" | "VOID";
  provider: string;
  externalRef: string | null;
  createdAt: string;
  paidAt: string | null;
  agency: { name: string; slug: string } | null;
  account: { name: string; slug: string } | null;
  plan: { name: string } | null;
}

export interface InvoiceTargetOption {
  targetType: "AGENCY" | "ACCOUNT";
  targetId: string;
  label: string;
}

export function BillingLedgerClient({
  initialInvoices,
  targets,
  canCreate,
  canMutateStatus,
  heading,
  subheading,
}: {
  initialInvoices: InvoiceRow[];
  targets: InvoiceTargetOption[];
  canCreate: boolean;
  canMutateStatus: boolean;
  heading: string;
  subheading: string;
}) {
  const [invoices, setInvoices] = useState<InvoiceRow[]>(initialInvoices);
  const [showCreate, setShowCreate] = useState(false);
  const [selectedTarget, setSelectedTarget] = useState(
    targets[0] ? `${targets[0].targetType}:${targets[0].targetId}` : ""
  );
  const [amountInr, setAmountInr] = useState("1499");
  const [currency, setCurrency] = useState("INR");
  const [status, setStatus] = useState<"OPEN" | "PAID">("OPEN");
  const [externalRef, setExternalRef] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function refreshList() {
    const res = await fetch("/api/billing/invoices");
    if (res.ok) {
      const data = (await res.json()) as { invoices: InvoiceRow[] };
      setInvoices(data.invoices);
    }
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!selectedTarget) return;
    setError(null);
    setSubmitting(true);
    const [targetType, targetId] = selectedTarget.split(":") as ["AGENCY" | "ACCOUNT", string];
    try {
      const res = await fetch("/api/billing/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType,
          targetId,
          amountCents: Math.max(0, Number(amountInr) || 0) * 100,
          currency,
          status,
          externalRef: externalRef.trim() || undefined,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Failed to create invoice");
        return;
      }
      setShowCreate(false);
      setExternalRef("");
      await refreshList();
    } finally {
      setSubmitting(false);
    }
  }

  async function markStatus(id: string, nextStatus: InvoiceRow["status"]) {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/billing/invoices/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        setError(data.error ?? "Failed to update invoice");
        return;
      }
      await refreshList();
    } finally {
      setBusyId(null);
    }
  }

  const totalCollectedCents = invoices
    .filter((i) => i.status === "PAID")
    .reduce((sum, i) => sum + i.amountCents, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">{heading}</h2>
          <p className="text-xs text-slate-500">
            {subheading} · Collected: <strong>{formatMoney(totalCollectedCents)}</strong>
          </p>
        </div>
        {canCreate && targets.length > 0 ? (
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold text-white"
            style={{ backgroundColor: "var(--brand-primary)" }}
          >
            <Plus className="h-4 w-4" />
            Create Invoice
          </button>
        ) : null}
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
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="lg:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Bill To</label>
              <select
                value={selectedTarget}
                onChange={(e) => setSelectedTarget(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {targets.map((t) => (
                  <option
                    key={`${t.targetType}:${t.targetId}`}
                    value={`${t.targetType}:${t.targetId}`}
                  >
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Amount ({currency})
              </label>
              <input
                type="number"
                required
                value={amountInr}
                onChange={(e) => setAmountInr(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Initial Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as "OPEN" | "PAID")}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="OPEN">OPEN</option>
                <option value="PAID">PAID</option>
              </select>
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
            <div className="lg:col-span-2">
              <label className="block text-xs font-medium text-slate-700">
                Reference / Txn ID (Optional)
              </label>
              <input
                value={externalRef}
                onChange={(e) => setExternalRef(e.target.value)}
                placeholder="INV-2026-001"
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
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {submitting ? "Saving..." : "Save Invoice"}
            </button>
          </div>
        </form>
      ) : null}

      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">Account / Agency</th>
              <th className="px-4 py-3 font-medium">Scope & Plan</th>
              <th className="px-4 py-3 font-medium">Amount</th>
              <th className="px-4 py-3 font-medium">Provider / Ref</th>
              <th className="px-4 py-3 font-medium">Status</th>
              {canMutateStatus ? <th className="px-4 py-3 font-medium text-right">Actions</th> : null}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {invoices.length === 0 ? (
              <tr>
                <td
                  colSpan={canMutateStatus ? 6 : 5}
                  className="px-4 py-8 text-center text-slate-500"
                >
                  <Receipt className="h-5 w-5 mx-auto mb-1 text-slate-300" />
                  No billing invoices recorded yet.
                </td>
              </tr>
            ) : (
              invoices.map((inv) => (
                <tr key={inv.id}>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900">
                      {inv.account?.name ?? inv.agency?.name ?? "Account"}
                    </p>
                    <p className="text-xs text-slate-400">{inv.createdAt.slice(0, 10)}</p>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    <p className="font-medium">{inv.scope}</p>
                    <p className="text-slate-400">{inv.plan?.name ?? "Custom"}</p>
                  </td>
                  <td className="px-4 py-3 font-semibold text-slate-900">
                    {formatMoney(inv.amountCents, inv.currency)}
                  </td>
                  <td className="px-4 py-3 text-xs font-mono text-slate-500">
                    {inv.provider}
                    {inv.externalRef ? ` · ${inv.externalRef}` : ""}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        inv.status === "PAID"
                          ? "bg-emerald-50 text-emerald-700"
                          : inv.status === "PAST_DUE"
                            ? "bg-red-50 text-red-700"
                            : "bg-amber-50 text-amber-800"
                      }`}
                    >
                      {inv.status}
                    </span>
                  </td>
                  {canMutateStatus ? (
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {inv.status !== "PAID" ? (
                        <button
                          type="button"
                          disabled={busyId === inv.id}
                          onClick={() => markStatus(inv.id, "PAID")}
                          className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                        >
                          {busyId === inv.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3 w-3" />
                          )}
                          {busyId === inv.id ? "Updating..." : "Mark Paid"}
                        </button>
                      ) : null}
                    </td>
                  ) : null}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
