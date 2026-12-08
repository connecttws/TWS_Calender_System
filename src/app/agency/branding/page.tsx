import { DashboardShell } from "@/components/DashboardShell";
import { BrandingDomainManager } from "@/components/agency/BrandingDomainManager";
import { AGENCY_NAV_ITEMS } from "@/lib/agency-nav";
import { requirePageSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getRequestTenant } from "@/lib/request-tenant";
import { DEFAULT_PLATFORM_BRANDING } from "@/lib/tenant-resolver";
import { ROLE_GROUPS } from "@/lib/tenant-scope";

export default async function AgencyBrandingPage() {
  const [session, tenant] = await Promise.all([
    requirePageSession(ROLE_GROUPS.AGENCY),
    getRequestTenant(),
  ]);

  let agencySlug = tenant.agencySlug ?? "agency";
  let whitelabelMode: "FULL" | "POWERED_BY_TWS" = tenant.whitelabelMode;
  let customDomain = "";
  let domainVerified = false;
  let branding = {
    brandName: tenant.branding.brandName,
    logoUrl: tenant.branding.logoUrl ?? "",
    faviconUrl: tenant.branding.faviconUrl ?? "",
    primaryColor: tenant.branding.primaryColor,
    accentColor: tenant.branding.accentColor,
    supportEmail: tenant.branding.supportEmail,
    emailSenderName: tenant.branding.emailSenderName,
  };

  if (session.agencyId) {
    try {
      const agency = await prisma.agency.findUnique({
        where: { id: session.agencyId },
      });
      if (agency) {
        agencySlug = agency.slug;
        whitelabelMode = agency.whitelabelMode;
        customDomain = agency.customDomain ?? "";
        domainVerified = agency.domainVerified;
        const b = (agency.brandingJson ?? {}) as Record<string, unknown>;
        branding = {
          brandName: typeof b.brandName === "string" ? b.brandName : agency.name,
          logoUrl: typeof b.logoUrl === "string" ? b.logoUrl : "",
          faviconUrl: typeof b.faviconUrl === "string" ? b.faviconUrl : "",
          primaryColor:
            typeof b.primaryColor === "string"
              ? b.primaryColor
              : DEFAULT_PLATFORM_BRANDING.primaryColor,
          accentColor:
            typeof b.accentColor === "string"
              ? b.accentColor
              : DEFAULT_PLATFORM_BRANDING.accentColor,
          supportEmail:
            typeof b.supportEmail === "string"
              ? b.supportEmail
              : DEFAULT_PLATFORM_BRANDING.supportEmail,
          emailSenderName:
            typeof b.emailSenderName === "string" ? b.emailSenderName : agency.name,
        };
      }
    } catch {
      // Fallback to resolved tenant
    }
  }

  return (
    <DashboardShell
      portalTitle="Agency Admin — Branding & Domain"
      portalSubtitle="Customize your white-label portal colors, logo, support details, and custom domain"
      navItems={AGENCY_NAV_ITEMS}
      session={session}
      tenant={tenant}
    >
      <BrandingDomainManager
        agencySlug={agencySlug}
        whitelabelMode={whitelabelMode}
        initialBranding={branding}
        initialCustomDomain={customDomain}
        initialDomainVerified={domainVerified}
        platformRootDomain={process.env.PLATFORM_ROOT_DOMAIN ?? "twscalendar.com"}
      />
    </DashboardShell>
  );
}
