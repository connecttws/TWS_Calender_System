"use client";

import { CheckCircle2, Loader2, Plug, Save } from "lucide-react";
import { useState, type FormEvent } from "react";

export interface IntegrationItem {
  provider: "GOOGLE_CALENDAR" | "EMAIL_SMTP_RESEND" | "TWS_WHATSAPP_CONNECT" | "BILLING_GATEWAY";
  displayName: string;
  isEnabled: boolean;
  configJson: Record<string, string | number | boolean>;
  maskedSecrets: Record<string, string>;
}

const SECRET_FIELDS: Record<IntegrationItem["provider"], string[]> = {
  GOOGLE_CALENDAR: ["clientSecret"],
  EMAIL_SMTP_RESEND: ["apiKey"],
  TWS_WHATSAPP_CONNECT: ["apiKey"],
  BILLING_GATEWAY: ["secretKey", "webhookSecret"],
};

export function IntegrationsManager({
  initialIntegrations,
}: {
  initialIntegrations: IntegrationItem[];
}) {
  const [items, setItems] = useState<IntegrationItem[]>(initialIntegrations);
  const [secretInputs, setSecretInputs] = useState<Record<string, Record<string, string>>>({});
  const [savingProvider, setSavingProvider] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function updateConfigField(
    provider: IntegrationItem["provider"],
    key: string,
    value: string | boolean
  ) {
    setItems((prev) =>
      prev.map((item) =>
        item.provider === provider
          ? { ...item, configJson: { ...item.configJson, [key]: value } }
          : item
      )
    );
  }

  function toggleEnabled(provider: IntegrationItem["provider"]) {
    setItems((prev) =>
      prev.map((item) =>
        item.provider === provider ? { ...item, isEnabled: !item.isEnabled } : item
      )
    );
  }

  async function handleSave(e: FormEvent, item: IntegrationItem) {
    e.preventDefault();
    setSavingProvider(item.provider);
    setFeedback(null);
    setError(null);
    try {
      const res = await fetch("/api/superman/integrations", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: item.provider,
          displayName: item.displayName,
          isEnabled: item.isEnabled,
          configJson: item.configJson,
          secrets: secretInputs[item.provider] ?? {},
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        integration?: IntegrationItem;
      };
      if (!res.ok) {
        setError(data.error ?? "Failed to update integration");
        return;
      }
      if (data.integration) {
        setItems((prev) =>
          prev.map((x) => (x.provider === item.provider ? data.integration! : x))
        );
      }
      setSecretInputs((prev) => ({ ...prev, [item.provider]: {} }));
      setFeedback(`${item.displayName} saved.`);
    } finally {
      setSavingProvider(null);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-base font-semibold text-slate-900">Platform-Wide Integrations</h2>
        <p className="text-xs text-slate-500">
          Master credentials for Google Calendar OAuth, white-labeled Email delivery, WhatsApp
          bridge, and Billing.
        </p>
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

      <div className="grid gap-5 lg:grid-cols-2">
        {items.map((item) => (
          <form
            key={item.provider}
            onSubmit={(e) => handleSave(e, item)}
            className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-lg bg-slate-100 flex items-center justify-center text-slate-700">
                  <Plug className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">{item.displayName}</h3>
                  <p className="text-xs font-mono text-slate-400">{item.provider}</p>
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={item.isEnabled}
                  onChange={() => toggleEnabled(item.provider)}
                />
                Enabled
              </label>
            </div>

            <div className="space-y-3">
              {Object.entries(item.configJson).map(([key, value]) => (
                <div key={key}>
                  <label className="block text-xs font-medium text-slate-600">{key}</label>
                  {typeof value === "boolean" ? (
                    <input
                      type="checkbox"
                      checked={value}
                      onChange={(e) => updateConfigField(item.provider, key, e.target.checked)}
                      className="mt-1"
                    />
                  ) : (
                    <input
                      value={String(value)}
                      onChange={(e) => updateConfigField(item.provider, key, e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono"
                    />
                  )}
                </div>
              ))}

              {SECRET_FIELDS[item.provider].map((secretKey) => (
                <div key={secretKey}>
                  <label className="block text-xs font-medium text-slate-600">
                    {secretKey}{" "}
                    {item.maskedSecrets[secretKey] ? (
                      <span className="font-mono text-slate-400">
                        (current: {item.maskedSecrets[secretKey]})
                      </span>
                    ) : null}
                  </label>
                  <input
                    type="password"
                    placeholder="Enter new secret to update"
                    value={secretInputs[item.provider]?.[secretKey] ?? ""}
                    onChange={(e) =>
                      setSecretInputs((prev) => ({
                        ...prev,
                        [item.provider]: {
                          ...(prev[item.provider] ?? {}),
                          [secretKey]: e.target.value,
                        },
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono"
                  />
                </div>
              ))}
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingProvider === item.provider}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {savingProvider === item.provider ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                {savingProvider === item.provider ? "Saving..." : "Save Configuration"}
              </button>
            </div>
          </form>
        ))}
      </div>
    </div>
  );
}
