"use client";

import { Calendar, CheckCircle2, Globe, Loader2, Palette, RefreshCw, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { TwsLogo } from "@/components/TwsLogo";
import { useToast } from "@/components/ui/ToastProvider";

interface BrandingDomainProps {
  agencySlug: string;
  whitelabelMode: "FULL" | "POWERED_BY_TWS";
  initialBranding: {
    brandName: string;
    logoUrl: string;
    faviconUrl: string;
    primaryColor: string;
    accentColor: string;
    supportEmail: string;
    emailSenderName: string;
  };
  initialCustomDomain: string;
  initialDomainVerified: boolean;
  platformRootDomain: string;
}

export function BrandingDomainManager({
  agencySlug,
  whitelabelMode,
  initialBranding,
  initialCustomDomain,
  initialDomainVerified,
  platformRootDomain,
}: BrandingDomainProps) {
  const router = useRouter();
  const toast = useToast();
  const [branding, setBranding] = useState(initialBranding);
  const [customDomain, setCustomDomain] = useState(initialCustomDomain);
  const [domainVerified, setDomainVerified] = useState(initialDomainVerified);
  const [savingBrand, setSavingBrand] = useState(false);
  const [savingDomain, setSavingDomain] = useState(false);
  const [verifyingDns, setVerifyingDns] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSaveBranding(e: FormEvent) {
    e.preventDefault();
    setSavingBrand(true);
    setFeedback(null);
    setError(null);
    try {
      const res = await fetch("/api/agency/branding", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...branding,
          logoUrl: branding.logoUrl.trim() || null,
          faviconUrl: branding.faviconUrl.trim() || null,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        const msg = data.error ?? "Failed to update branding";
        setError(msg);
        toast.error(msg);
        return;
      }
      setFeedback("White-label branding updated.");
      toast.success("White-label branding updated.");
      router.refresh();
    } finally {
      setSavingBrand(false);
    }
  }

  async function handleSaveDomain(e: FormEvent) {
    e.preventDefault();
    setSavingDomain(true);
    setFeedback(null);
    setError(null);
    try {
      const res = await fetch("/api/agency/domain", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customDomain: customDomain.trim() || null }),
      });
      const data = (await res.json()) as {
        error?: string;
        agency?: { customDomain: string | null; domainVerified: boolean };
      };
      if (!res.ok) {
        setError(data.error ?? "Failed to update custom domain");
        return;
      }
      setDomainVerified(Boolean(data.agency?.domainVerified));
      setFeedback("Custom domain saved. Point your CNAME record and click Verify DNS.");
      router.refresh();
    } finally {
      setSavingDomain(false);
    }
  }

  async function handleVerifyDns() {
    setVerifyingDns(true);
    setFeedback(null);
    setError(null);
    try {
      const res = await fetch("/api/agency/domain", { method: "POST" });
      const data = (await res.json()) as { error?: string; verified?: boolean; detail?: string };
      if (!res.ok) {
        setError(data.error ?? "DNS verification failed");
        return;
      }
      setDomainVerified(Boolean(data.verified));
      if (data.verified) {
        setFeedback(data.detail ?? "Custom domain verified.");
      } else {
        setError(data.detail ?? "CNAME not pointing to platform yet.");
      }
      router.refresh();
    } finally {
      setVerifyingDns(false);
    }
  }

  return (
    <div className="space-y-6">
      {feedback ? (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {feedback}
        </div>
      ) : null}

      {error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <form
          onSubmit={handleSaveBranding}
          className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Palette className="h-4 w-4 text-slate-700" />
              <h2 className="text-sm font-semibold text-slate-900">Brand Identity & Support</h2>
            </div>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
              Mode: {whitelabelMode}
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">Brand Name</label>
              <input
                required
                value={branding.brandName}
                onChange={(e) => setBranding({ ...branding, brandName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Email Sender Name</label>
              <input
                required
                value={branding.emailSenderName}
                onChange={(e) => setBranding({ ...branding, emailSenderName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Support Email</label>
              <input
                type="email"
                required
                value={branding.supportEmail}
                onChange={(e) => setBranding({ ...branding, supportEmail: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Logo URL (Optional)</label>
              <input
                value={branding.logoUrl}
                onChange={(e) => setBranding({ ...branding, logoUrl: e.target.value })}
                placeholder="https://cdn.youragency.com/logo.png"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Primary Brand Color</label>
              <div className="mt-1 flex items-center gap-2">
                <input
                  type="color"
                  value={branding.primaryColor}
                  onChange={(e) => setBranding({ ...branding, primaryColor: e.target.value })}
                  className="h-9 w-12 rounded border border-slate-300"
                />
                <input
                  value={branding.primaryColor}
                  onChange={(e) => setBranding({ ...branding, primaryColor: e.target.value })}
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Accent Color</label>
              <div className="mt-1 flex items-center gap-2">
                <input
                  type="color"
                  value={branding.accentColor}
                  onChange={(e) => setBranding({ ...branding, accentColor: e.target.value })}
                  className="h-9 w-12 rounded border border-slate-300"
                />
                <input
                  value={branding.accentColor}
                  onChange={(e) => setBranding({ ...branding, accentColor: e.target.value })}
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingBrand}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {savingBrand ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              {savingBrand ? "Saving..." : "Save Branding"}
            </button>
          </div>
        </form>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900">Live White-Label Preview</h3>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3 shadow-2xs">
            <div className="flex items-center gap-2.5">
              {branding.logoUrl ? (
                <TwsLogo logoUrl={branding.logoUrl} brandName={branding.brandName} size="sm" />
              ) : whitelabelMode === "POWERED_BY_TWS" ? (
                <TwsLogo brandName={branding.brandName} size="sm" />
              ) : (
                <div
                  className="h-9 w-9 rounded-lg flex items-center justify-center text-white"
                  style={{ backgroundColor: branding.primaryColor }}
                >
                  <Calendar className="h-5 w-5" />
                </div>
              )}
              <div>
                <p className="text-sm font-bold text-slate-900">{branding.brandName}</p>
                <p className="text-xs text-slate-500">{branding.supportEmail}</p>
              </div>
            </div>
            <div className="rounded-lg bg-white p-3 border border-slate-200 space-y-2 shadow-2xs">
              <p className="text-xs font-semibold text-slate-800">30 Min Discovery Call</p>
              <button
                type="button"
                className="w-full rounded-md px-3 py-1.5 text-xs font-semibold text-white"
                style={{ backgroundColor: branding.primaryColor }}
              >
                Confirm Appointment
              </button>
            </div>
            {whitelabelMode === "POWERED_BY_TWS" ? (
              <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
                <span>Powered by</span>
                <TwsLogo size="xs" />
              </div>
            ) : (
              <p className="text-[11px] text-center text-emerald-600 font-medium">
                Full White-Label (TWS attribution hidden)
              </p>
            )}
          </div>
        </div>
      </div>

      <form
        onSubmit={handleSaveDomain}
        className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs"
      >
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-slate-700" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Portal Subdomain & Custom Domain</h2>
              <p className="text-xs text-slate-500">
                Built-in subdomain:{" "}
                <span className="font-mono text-slate-700">
                  {agencySlug}.{platformRootDomain}
                </span>
              </p>
            </div>
          </div>
          <span
            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
              domainVerified ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
            }`}
          >
            {customDomain
              ? domainVerified
                ? "Custom Domain Verified"
                : "DNS Verification Pending"
              : "Using Built-in Subdomain"}
          </span>
        </div>

        <div className="grid gap-4 sm:grid-cols-3 items-end">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700">Custom Domain</label>
            <input
              value={customDomain}
              onChange={(e) => setCustomDomain(e.target.value.toLowerCase())}
              placeholder="cal.abcmarketing.com"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={savingDomain}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {savingDomain ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {savingDomain ? "Saving..." : "Save Domain"}
            </button>
            <button
              type="button"
              disabled={verifyingDns || !customDomain}
              onClick={handleVerifyDns}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${verifyingDns ? "animate-spin" : ""}`} />
              {verifyingDns ? "Checking..." : "Verify DNS"}
            </button>
          </div>
        </div>

        <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600">
          <strong>DNS Setup:</strong> Add a <code>CNAME</code> record for{" "}
          <code>{customDomain || "cal.yourdomain.com"}</code> pointing to{" "}
          <code>
            {agencySlug}.{platformRootDomain}
          </code>
          .
        </div>
      </form>
    </div>
  );
}
