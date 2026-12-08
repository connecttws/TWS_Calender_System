export type UserRole =
  | "SUPER_ADMIN"
  | "AGENCY_ADMIN"
  | "AGENCY_STAFF"
  | "CUSTOMER_ADMIN"
  | "CUSTOMER_STAFF";

export type WhiteLabelMode = "FULL" | "POWERED_BY_TWS";

export type TenantScopeType = "PLATFORM" | "AGENCY";

export interface BrandingConfig {
  brandName: string;
  logoUrl: string | null;
  faviconUrl: string | null;
  primaryColor: string;
  accentColor: string;
  supportEmail: string;
  emailSenderName: string;
}

export interface ResolvedTenantContext {
  scopeType: TenantScopeType;
  agencyId: string | null;
  agencySlug: string | null;
  whitelabelMode: WhiteLabelMode;
  resolvedHost: string;
  branding: BrandingConfig;
}

export interface SessionPayload {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  agencyId: string | null;
  accountId: string | null;
  impersonatedBy: string | null;
}
