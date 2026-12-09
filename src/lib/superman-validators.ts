import { z } from "zod";
import { isValidIanaTimezone } from "@/lib/timezone";
import type { WhiteLabelMode } from "@/types/tenant";

export const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const normalizedSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(50)
  .regex(slugRegex, "Slug must be lowercase alphanumeric with hyphens");

export const commercialRulesSchema = z.object({
  minCustomerMonthlyPriceCents: z.number().int().min(0).default(0),
  maxDiscountPercent: z.number().int().min(0).max(100).default(20),
  maxCustomers: z.number().int().min(1).max(10000).default(50),
});

export const agencyBrandingSchema = z.object({
  brandName: z.string().min(2).max(80).optional(),
  primaryColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{3,8}$/)
    .optional(),
  accentColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{3,8}$/)
    .optional(),
  supportEmail: z.string().email().optional(),
  emailSenderName: z.string().min(2).max(80).optional(),
  logoUrl: z.string().url().nullable().optional(),
  faviconUrl: z.string().url().nullable().optional(),
});

export const createAgencySchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: normalizedSlugSchema,
  whitelabelMode: z.enum(["FULL", "POWERED_BY_TWS"]).default("POWERED_BY_TWS"),
  customDomain: z.string().trim().min(3).max(120).nullable().optional(),
  domainVerified: z.boolean().optional().default(false),
  planId: z.string().uuid().nullable().optional(),
  adminName: z.string().trim().min(2).max(100),
  adminEmail: z.string().trim().email(),
  adminPassword: z.string().min(8).max(100),
  branding: agencyBrandingSchema.optional(),
  commercialRules: commercialRulesSchema.optional(),
});

export const updateAgencySchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  status: z.enum(["ACTIVE", "SUSPENDED", "PENDING"]).optional(),
  whitelabelMode: z.enum(["FULL", "POWERED_BY_TWS"]).optional(),
  customDomain: z.string().trim().min(3).max(120).nullable().optional(),
  domainVerified: z.boolean().optional(),
  planId: z.string().uuid().nullable().optional(),
  branding: agencyBrandingSchema.optional(),
  commercialRules: commercialRulesSchema.optional(),
});

export const createDirectCustomerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: normalizedSlugSchema,
  ownerName: z.string().trim().min(2).max(100),
  ownerEmail: z.string().trim().email(),
  password: z.string().min(8).max(100),
  timezone: z.string().trim().min(2).max(60).default("Asia/Kolkata").refine(isValidIanaTimezone, "Invalid timezone"),
  planId: z.string().uuid().nullable().optional(),
});

export const updateDirectCustomerSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  timezone: z.string().trim().min(2).max(60).refine(isValidIanaTimezone, "Invalid timezone").optional(),
  status: z.enum(["ACTIVE", "SUSPENDED", "PENDING"]).optional(),
  planId: z.string().uuid().nullable().optional(),
  subscriptionStatus: z.enum(["ACTIVE", "PAST_DUE", "CANCELLED", "TRIALING"]).optional(),
});

export const createPlanSchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: normalizedSlugSchema,
  scope: z.enum(["PLATFORM_AGENCY", "PLATFORM_DIRECT"]),
  priceMonthlyCents: z.number().int().min(0),
  currency: z.string().trim().min(3).max(5).default("INR"),
  allowsFullWhitelabel: z.boolean().default(false),
  limitsJson: z
    .object({
      maxCustomers: z.number().int().min(0).optional(),
      maxEvents: z.number().int().min(1).optional(),
      maxBookingsPerMonth: z.number().int().min(1).optional(),
    })
    .default({}),
  isActive: z.boolean().default(true),
});

export const updatePlanSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  priceMonthlyCents: z.number().int().min(0).optional(),
  currency: z.string().min(3).max(5).optional(),
  allowsFullWhitelabel: z.boolean().optional(),
  limitsJson: z
    .object({
      maxCustomers: z.number().int().min(0).optional(),
      maxEvents: z.number().int().min(1).optional(),
      maxBookingsPerMonth: z.number().int().min(1).optional(),
    })
    .optional(),
  isActive: z.boolean().optional(),
});

export const updateIntegrationSchema = z.object({
  provider: z.enum([
    "GOOGLE_CALENDAR",
    "EMAIL_SMTP_RESEND",
    "TWS_WHATSAPP_CONNECT",
    "BILLING_GATEWAY",
  ]),
  displayName: z.string().min(2).max(80).optional(),
  isEnabled: z.boolean(),
  configJson: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
  secrets: z.record(z.string(), z.string()).optional(),
});

export function validateAgencyPlanEntitlement(
  requestedMode: WhiteLabelMode,
  plan: { allowsFullWhitelabel: boolean } | null
): { ok: true } | { ok: false; error: string } {
  if (requestedMode === "FULL" && plan && !plan.allowsFullWhitelabel) {
    return {
      ok: false,
      error: "Selected agency plan does not permit FULL white-label mode.",
    };
  }
  return { ok: true };
}
