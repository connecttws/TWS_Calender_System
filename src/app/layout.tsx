import type { Metadata } from "next";
import type { CSSProperties } from "react";
import { getRequestTenant } from "@/lib/request-tenant";
import "./globals.css";

const THEME_INIT_SCRIPT = `(function(){try{var q=new URLSearchParams(window.location.search);var p=q.get('theme');var emb=q.get('embed')==='inline';var s=localStorage.getItem('tws_theme');var d=p==='dark'||(!p&&!emb&&(s==='dark'||(!s&&window.matchMedia('(prefers-color-scheme: dark)').matches)));if(p==='light'){d=false;}document.documentElement.classList.toggle('dark',d);}catch(e){}})();`;

export async function generateMetadata(): Promise<Metadata> {
  const tenant = await getRequestTenant();
  return {
    title: `${tenant.branding.brandName} — Scheduling Platform`,
    description: "Multi-tenant white-label appointment scheduling SaaS",
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const tenant = await getRequestTenant();

  const themeVars = {
    "--brand-primary": tenant.branding.primaryColor,
    "--brand-accent": tenant.branding.accentColor,
  } as CSSProperties;

  return (
    <html lang="en" style={themeVars} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen antialiased bg-slate-50 text-slate-900" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
