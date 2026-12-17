"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef } from "react";

export const NAV_START_EVENT = "tws:nav-start";

export function dispatchNavigationStart() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(NAV_START_EVENT));
}

function NavigationProgressInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const barRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const activeRef = useRef(false);

  const finishProgress = useCallback(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    const el = barRef.current;
    if (!el || !activeRef.current) return;
    activeRef.current = false;
    el.style.width = "100%";
    el.style.opacity = "1";
    window.setTimeout(() => {
      if (!barRef.current || activeRef.current) return;
      barRef.current.style.opacity = "0";
      window.setTimeout(() => {
        if (!barRef.current || activeRef.current) return;
        barRef.current.style.width = "0%";
      }, 220);
    }, 140);
  }, []);

  const startProgress = useCallback(() => {
    const el = barRef.current;
    if (!el) return;
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    activeRef.current = true;
    let width = 18;
    el.style.opacity = "1";
    el.style.width = `${width}%`;

    timerRef.current = window.setInterval(() => {
      width = Math.min(88, width + Math.max(1.5, (90 - width) * 0.14));
      if (barRef.current) {
        barRef.current.style.width = `${width.toFixed(1)}%`;
      }
    }, 140);
  }, []);

  useEffect(() => {
    finishProgress();
  }, [pathname, searchParams, finishProgress]);

  useEffect(() => {
    const onCustomStart = () => startProgress();

    const onDocumentClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
        return;
      }
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest("a");
      if (!anchor) return;
      if (anchor.target === "_blank" || anchor.hasAttribute("download")) return;

      const rawHref = anchor.getAttribute("href");
      if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("mailto:") || rawHref.startsWith("tel:")) {
        return;
      }

      try {
        const dest = new URL(anchor.href, window.location.href);
        if (dest.origin !== window.location.origin) return;
        if (dest.pathname === window.location.pathname && dest.search === window.location.search) {
          return;
        }
        startProgress();
      } catch {
        // Ignore malformed URLs
      }
    };

    window.addEventListener(NAV_START_EVENT, onCustomStart);
    document.addEventListener("click", onDocumentClick, true);
    return () => {
      window.removeEventListener(NAV_START_EVENT, onCustomStart);
      document.removeEventListener("click", onDocumentClick, true);
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, [startProgress]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden"
    >
      <div
        ref={barRef}
        className="h-full w-0 opacity-0 transition-[width,opacity] duration-200 ease-out"
        style={{ backgroundColor: "var(--brand-primary)" }}
      />
    </div>
  );
}

export function NavigationProgress() {
  return (
    <Suspense fallback={null}>
      <NavigationProgressInner />
    </Suspense>
  );
}
