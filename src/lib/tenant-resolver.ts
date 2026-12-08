import { cacheGet, cacheSet } from "@/lib/cache";
import { prisma } from "@/lib/db";
import type { BrandingConfig, ResolvedTenantContext, WhiteLabelMode } from "@/types/tenant";

export const DEFAULT_PLATFORM_BRANDING: BrandingConfig = {
  brandName: "TWS Calendar",
  logoUrl: null,
  faviconUrl: null,
  primaryColor: "#2563EB",
  accentColor: "#0F172A",
  supportEmail: "support@twscalendar.com",
  emailSenderName: "TWS Calendar",
};

/**
 * Strips port and normalizes hostname to lowercase.
 */
export function normalizeHost(rawHost: string | null | undefined): string {
  if (!rawHost) return "localhost";
  const firstHost = rawHost.split(",")[0]?.trim().toLowerCase() ?? "localhost";
  return firstHost.replace(/:\d+$/, "");
}

/**
 * Extracts agency slug when host is a subdomain of PLATFORM_ROOT_DOMAIN
 * (e.g., "abc.twscalendar.com" -> "abc"), ignoring reserved subdomains.
 */
export function extractAgencySubdomainSlug(
  normalizedHost: string,
  rootDomain = process.env.PLATFORM_ROOT_DOMAIN ?? "twscalendar.com"
): string | null {
  const reserved = new Set(["app", "book", "www", "api", "admin", "superman"]);
  const normalizedRoot = rootDomain.toLowerCase();

  if (normalizedHost === normalizedRoot || normalizedHost === "localhost" || normalizedHost === "127.0.0.1") {
    return null;
  }

  // Support local subdomain testing such as abc.localhost
  if (normalizedHost.endsWith(".localhost")) {
    const sub = normalizedHost.slice(0, -".localhost".length);
    if (!sub || sub.includes(".") || reserved.has(sub)) return null;
    return sub;
  }

  if (normalizedHost.endsWith(`.${normalizedRoot}`)) {
    const sub = normalizedHost.slice(0, -(`.${normalizedRoot}`).length);
    if (!sub || sub.includes(".") || reserved.has(sub)) return null;
    return sub;
  }

  return null;
}

function parseBrandingJson(raw: unknown, fallbackName: string): BrandingConfig {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    brandName: typeof obj.brandName === "string" && obj.brandName.trim() ? obj.brandName : fallbackName,
    logoUrl: typeof obj.logoUrl === "string" && obj.logoUrl.trim() ? obj.logoUrl : null,
    faviconUrl: typeof obj.faviconUrl === "string" && obj.faviconUrl.trim() ? obj.faviconUrl : null,
    primaryColor:
      typeof obj.primaryColor === "string" && /^#[0-9a-fA-F]{3,8}$/.test(obj.primaryColor)
        ? obj.primaryColor
        : DEFAULT_PLATFORM_BRANDING.primaryColor,
    accentColor:
      typeof obj.accentColor === "string" && /^#[0-9a-fA-F]{3,8}$/.test(obj.accentColor)
        ? obj.accentColor
        : DEFAULT_PLATFORM_BRANDING.accentColor,
    supportEmail:
      typeof obj.supportEmail === "string" && obj.supportEmail.trim()
        ? obj.supportEmail
        : DEFAULT_PLATFORM_BRANDING.supportEmail,
    emailSenderName:
      typeof obj.emailSenderName === "string" && obj.emailSenderName.trim()
        ? obj.emailSenderName
        : fallbackName,
  };
}

export function buildPlatformTenantContext(resolvedHost: string): ResolvedTenantContext {
  return {
    scopeType: "PLATFORM",
    agencyId: null,
    agencySlug: null,
    whitelabelMode: "POWERED_BY_TWS",
    resolvedHost,
    branding: DEFAULT_PLATFORM_BRANDING,
  };
}

/**
 * Resolves the incoming Host header to either the TWS platform context or
 * an active Agency white-label context (via verified custom domain or subdomain).
 */
export async function resolveTenantByHost(rawHost: string | null | undefined): Promise<ResolvedTenantContext> {
  const host = normalizeHost(rawHost);
  const cacheKey = `tenant:host:${host}`;

  const cached = await cacheGet<ResolvedTenantContext>(cacheKey);
  if (cached) return cached;

  const subdomainSlug = extractAgencySubdomainSlug(host);

  try {
    const agency = await prisma.agency.findFirst({
      where: subdomainSlug
        ? { slug: subdomainSlug, status: "ACTIVE" }
        : { customDomain: host, domainVerified: true, status: "ACTIVE" },
      select: {
        id: true,
        name: true,
        slug: true,
        whitelabelMode: true,
        brandingJson: true,
      },
    });

    if (!agency) {
      const platformCtx = buildPlatformTenantContext(host);
      await cacheSet(cacheKey, platformCtx, 30);
      return platformCtx;
    }

    const context: ResolvedTenantContext = {
      scopeType: "AGENCY",
      agencyId: agency.id,
      agencySlug: agency.slug,
      whitelabelMode: agency.whitelabelMode as WhiteLabelMode,
      resolvedHost: host,
      branding: parseBrandingJson(agency.brandingJson, agency.name),
    };

    await cacheSet(cacheKey, context, 60);
    return context;
  } catch {
    // Graceful fallback if DB is not yet migrated during initial setup
    return buildPlatformTenantContext(host);
  }
}

/**
 * Resolves an active Agency white-label context by slug (used for path-based
 * routing on single-domain deployments like *.vercel.app).
 */
export async function resolveTenantByAgencySlug(
  agencySlug: string,
  rawHost: string | null | undefined
): Promise<ResolvedTenantContext | null> {
  const host = normalizeHost(rawHost);
  const slug = agencySlug.trim().toLowerCase();
  if (!slug) return null;

  const cacheKey = `tenant:slug:${slug}:${host}`;
  const cached = await cacheGet<ResolvedTenantContext>(cacheKey);
  if (cached) return cached;

  try {
    const agency = await prisma.agency.findFirst({
      where: { slug, status: "ACTIVE" },
      select: {
        id: true,
        name: true,
        slug: true,
        whitelabelMode: true,
        brandingJson: true,
      },
    });
    if (!agency) return null;

    const context: ResolvedTenantContext = {
      scopeType: "AGENCY",
      agencyId: agency.id,
      agencySlug: agency.slug,
      whitelabelMode: agency.whitelabelMode as WhiteLabelMode,
      resolvedHost: host,
      branding: parseBrandingJson(agency.brandingJson, agency.name),
    };
    await cacheSet(cacheKey, context, 60);
    return context;
  } catch {
    return null;
  }
}
