"use client";

import React, { createContext, useCallback, useContext, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";

export type ToastVariant = "success" | "error" | "warning" | "info";

interface ToastItem {
  id: string;
  title?: string;
  message: string;
  variant: ToastVariant;
}

interface ToastContextValue {
  toast: (opts: { message: string; title?: string; variant?: ToastVariant; durationMs?: number }) => void;
  success: (message: string, title?: string) => void;
  error: (message: string, title?: string) => void;
  warning: (message: string, title?: string) => void;
  info: (message: string, title?: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback(
    ({
      message,
      title,
      variant = "info",
      durationMs = 4000,
    }: {
      message: string;
      title?: string;
      variant?: ToastVariant;
      durationMs?: number;
    }) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, message, variant }]);
      if (durationMs > 0) {
        setTimeout(() => dismiss(id), durationMs);
      }
    },
    [dismiss]
  );

  const value: ToastContextValue = {
    toast,
    success: (message, title) => toast({ message, title, variant: "success" }),
    error: (message, title) => toast({ message, title, variant: "error", durationMs: 5500 }),
    warning: (message, title) => toast({ message, title, variant: "warning", durationMs: 5000 }),
    info: (message, title) => toast({ message, title, variant: "info" }),
  };

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2.5 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
      >
        {toasts.map((item) => {
          const styles = {
            success:
              "bg-white/95 dark:bg-emerald-950/95 border-emerald-200 dark:border-emerald-700/60 text-slate-900 dark:text-emerald-100",
            error:
              "bg-white/95 dark:bg-red-950/95 border-red-200 dark:border-red-700/60 text-slate-900 dark:text-red-100",
            warning:
              "bg-white/95 dark:bg-amber-950/95 border-amber-200 dark:border-amber-700/60 text-slate-900 dark:text-amber-100",
            info:
              "bg-white/95 dark:bg-slate-900/95 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100",
          }[item.variant];

          const Icon = {
            success: CheckCircle2,
            error: XCircle,
            warning: AlertTriangle,
            info: Info,
          }[item.variant];

          const iconColor = {
            success: "text-emerald-600 dark:text-emerald-400",
            error: "text-red-600 dark:text-red-400",
            warning: "text-amber-600 dark:text-amber-400",
            info: "text-blue-600 dark:text-blue-400",
          }[item.variant];

          return (
            <div
              key={item.id}
              role="status"
              className={`pointer-events-auto rounded-2xl border p-3.5 shadow-xl backdrop-blur-md flex items-start gap-3 transition-all ${styles}`}
            >
              <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${iconColor}`} />
              <div className="flex-1 min-w-0 text-xs">
                {item.title ? <p className="font-semibold text-sm">{item.title}</p> : null}
                <p className="opacity-90 leading-relaxed break-words">{item.message}</p>
              </div>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 opacity-70 hover:opacity-100 transition"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within ToastProvider");
  }
  return ctx;
}
