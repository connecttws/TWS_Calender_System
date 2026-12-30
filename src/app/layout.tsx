import type { Metadata } from "next";
import type { CSSProperties } from "react";
import { NavigationProgress } from "@/components/NavigationProgress";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { getRequestTenant } from "@/lib/request-tenant";
import "./globals.css";

const THEME_INIT_SCRIPT = `(function(){try{var pn=window.location.pathname;var isApp=pn==='/'||pn.indexOf('/login')===0||pn.indexOf('/superman')===0||pn.indexOf('/agency')===0||pn.indexOf('/dashboard')===0;if(!isApp){document.documentElement.classList.remove('dark');document.documentElement.style.colorScheme='light';return;}var q=new URLSearchParams(window.location.search);var p=q.get('theme');var s=localStorage.getItem('tws_theme');var d=p==='dark'||(!p&&(s==='dark'||(!s&&window.matchMedia('(prefers-color-scheme: dark)').matches)));if(p==='light'){d=false;}document.documentElement.classList.toggle('dark',d);}catch(e){}})();`;

export async function generateMetadata(): Promise<Metadata> {
  const tenant = await getRequestTenant();
  return {
    title: `${tenant.branding.brandName} — Scheduling Platform`,
    description: "Multi-tenant white-label appointment scheduling SaaS",
    icons: tenant.branding.faviconUrl ? { icon: tenant.branding.faviconUrl } : undefined,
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
        <ToastProvider>
          <NavigationProgress />
          {children}
        </ToastProvider>
      </body>
    </html>
  );
}
