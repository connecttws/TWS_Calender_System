"use client";

import { useEffect } from "react";

const APP_ROUTE_PREFIXES = ["/", "/login", "/superman", "/agency", "/dashboard"];

function isAppRoute(pathname: string): boolean {
  if (pathname === "/") return true;
  return APP_ROUTE_PREFIXES.some((prefix) => prefix !== "/" && pathname.startsWith(prefix));
}

export function PublicLightTheme() {
  useEffect(() => {
    const html = document.documentElement;
    html.classList.remove("dark");
    html.style.colorScheme = "light";

    return () => {
      try {
        if (isAppRoute(window.location.pathname) && localStorage.getItem("tws_theme") === "dark") {
          html.classList.add("dark");
          html.style.colorScheme = "dark";
        }
      } catch {
        // Ignore storage errors
      }
    };
  }, []);

  return null;
}
