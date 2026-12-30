/* eslint-disable @next/next/no-img-element */
import React from "react";

interface TwsLogoProps {
  logoUrl?: string | null;
  brandName?: string;
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
}

/**
 * Renders either the tenant's custom white-label logo or the official TWS logo (`/tws-logo.png`)
 * inside a crisp light surface badge so it stays sharp in both Light and Dark themes.
 */
export function TwsLogo({
  logoUrl,
  brandName = "TWS Calendar",
  size = "md",
  className = "",
}: TwsLogoProps) {
  const sizeClasses = {
    xs: "h-5 px-1.5 py-0.5 rounded-md",
    sm: "h-8 px-2 py-1 rounded-lg",
    md: "h-10 px-2.5 py-1.5 rounded-xl",
    lg: "h-14 px-4 py-2 rounded-2xl",
  }[size];

  const src = logoUrl && logoUrl.trim() ? logoUrl : "/tws-logo.png";

  return (
    <div
      className={`tws-logo-surface inline-flex items-center justify-center bg-white border border-slate-200/80 dark:border-slate-700/80 shadow-xs shrink-0 overflow-hidden ${sizeClasses} ${className}`}
    >
      <img
        src={src}
        alt={brandName}
        className="h-full w-auto max-w-[160px] object-contain"
      />
    </div>
  );
}
